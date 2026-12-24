// Badges on tokens for working communication devices: green for short range (radios), amber for long range
// (pagers). A device counts while it is switched on with power in it. A group's token counts its members.

import { batteryState, commOf, enabled } from "./power.mjs";
import { groupMembers, isVehicle } from "./party.mjs";

const ID = "kg-cities";
const SHOW = "commBadges";
const DARK = 0x12160f;
const COLORS = { short: 0x5fd38a, long: 0xf2b64a };

const working = item => (item.system.quantity ?? 1) > 0 && batteryState(item).on;

/** An actor's working devices: { short: [items], long: [items] }. */
export function commsOf(actor) {
  const found = { short: [], long: [] };
  for (const item of actor?.items ?? []) {
    const range = commOf(item);
    if (found[range] && working(item)) found[range].push(item);
  }
  return found;
}

/** The badges for a token's actor: [{ range, count, of }]. "of" is null for one person, else the group's size. */
export function badgesOf(actor) {
  const group = actor?.type === "group";
  const people = group ? groupMembers(actor).filter(member => !isVehicle(member)) : [actor];
  const all = people.map(commsOf);
  return ["short", "long"].map(range => ({ range, count: all.filter(comms => comms[range].length).length, of: group ? people.length : null }))
    .filter(badge => badge.count);
}

const shown = () => enabled() && game.settings.get(ID, SHOW);
// Players see badges where they may see the character, so an enemy's radio stays a surprise.
const mayRead = actor => !!actor && (game.user.isGM || actor.testUserPermission(game.user, "OBSERVER"));

/** The device, drawn in a box of side s at x, y. Its screen and buttons show the badge behind it. */
function drawIcon(g, range, x, y, s, color, back) {
  const box = (fill, left, top, width, height, radius = 0) =>
    g.beginFill(fill).drawRoundedRect(x + left * s, y + top * s, width * s, height * s, radius * s).endFill();
  if (range === "short") {
    box(color, 0.25, 0.02, 0.12, 0.4);
    box(color, 0.2, 0.28, 0.6, 0.7, 0.08);
    box(back, 0.32, 0.4, 0.36, 0.18);
    for (const top of [0.67, 0.8]) box(back, 0.32, top, 0.36, 0.07);
  } else {
    box(color, 0.04, 0.18, 0.92, 0.64, 0.1);
    box(back, 0.17, 0.3, 0.66, 0.22);
    for (const left of [0.17, 0.4, 0.68]) box(back, left, 0.62, 0.15, 0.1);
  }
}

function clear(token) {
  token.kgcComms?.destroy({ children: true });
  token.kgcComms = null;
  token.kgcCommsKey = "";
}

/** Above everything else drawn on the token, such as a group's portraits, which arrive later. */
export function keepOnTop(token) {
  if (token.kgcComms && token.children.at(-1) !== token.kgcComms) token.addChild(token.kgcComms);
}

const isFar = token => (token.kgcFitFactor ?? 1) > 1;

function draw(token) {
  if (!token || token.destroyed) return;
  const badges = shown() && mayRead(token.actor) ? badgesOf(token.actor) : [];
  // On a zoomed-out city map a party token is drawn at its smallest: its badges are larger, to be read.
  const w = token.w, h = token.h, far = isFar(token);
  const key = badges.length ? JSON.stringify([badges, w, h, far]) : "";
  token.kgcCommsFar = far;
  token.kgcCommsNow ??= () => draw(token);
  if ((token.kgcCommsKey ?? "") === key && (!key || token.kgcComms?.parent === token)) return keepOnTop(token);
  clear(token);
  if (!key) return;
  const root = token.kgcComms = new PIXI.Container();
  root.eventMode = "none";
  const size = Math.min(w, h), high = size * (far ? 0.48 : 0.3), gap = high * 0.15, icon = high * 0.72;
  let x = 0;
  for (const { range, count, of } of badges) {
    // Solid when everyone has one, outlined when only some do.
    const all = of === null || count === of;
    const color = COLORS[range], back = all ? color : DARK, ink = all ? DARK : color;
    const g = new PIXI.Graphics();
    const label = of === null ? null : new PIXI.Text(count + "/" + of, { fontFamily: "Signika, Arial", fontWeight: "bold", fontSize: 48, fill: ink });
    if (label) label.scale.set(high * 0.68 / label.height);
    const wide = label ? high * 0.14 + icon + high * 0.06 + label.width + high * 0.24 : high;
    g.lineStyle({ width: high * 0.08, color: ink, alignment: 0.5 }).beginFill(back).drawRoundedRect(0, 0, wide, high, high * 0.3).endFill();
    g.lineStyle(0);
    drawIcon(g, range, label ? high * 0.14 : (high - icon) / 2, (high - icon) / 2, icon, ink, back);
    g.position.set(x, 0);
    root.addChild(g);
    if (label) {
      label.position.set(x + high * 0.2 + icon, (high - label.height) / 2);
      root.addChild(label);
    }
    x += wide + gap;
  }
  // Drawn in place inside a holder the token's size, so that zoomed-out party tokens scale both together.
  for (const child of root.children) child.position.set(child.x + (w - x + gap) / 2, child.y + h - size * 0.27);
  token.kgcCommsKey = key;
  token.addChild(root);
  token.kgcFitNow?.();
}

const nameOf = item => item.getFlag(ID, "powerProfile")?.label ?? item.name.replace(/^Realistic /, "").split(",")[0];

/** Who in a group has what, for the box shown while its token is hovered. */
export function groupRows(actor) {
  return groupMembers(actor).filter(member => !isVehicle(member)).map(member => {
    const comms = commsOf(member);
    return { name: member.name, short: comms.short.map(nameOf), long: comms.long.map(nameOf) };
  });
}

let box = null, hovered = null;
function hide() {
  box?.remove();
  box = hovered = null;
}

function show(token) {
  hide();
  if (token.actor?.type !== "group" || !shown() || !mayRead(token.actor)) return;
  const rows = groupRows(token.actor);
  if (!rows.length) return;
  hovered = token;
  const make = (tag, name, text = "") => Object.assign(document.createElement(tag), { className: name, textContent: text });
  box = make("aside", "kgc-comms-box");
  box.append(make("strong", "", "Communications"));
  for (const row of rows) {
    const line = make("div", "kgc-comms-row");
    line.append(make("span", "", row.name));
    const has = make("span", "kgc-comms-has");
    for (const range of ["short", "long"]) for (const name of row[range]) has.append(make("em", "is-" + range, name));
    if (!has.childElementCount) has.append(make("em", "is-none", "None"));
    line.append(has);
    box.append(line);
  }
  document.body.append(box);
  const grown = ((token.kgcFitFactor || 1) - 1) / 2;
  const at = canvas.clientCoordinatesFromCanvas({ x: token.x + token.w * (1 + grown), y: token.y - token.h * grown });
  const left = canvas.clientCoordinatesFromCanvas({ x: token.x - token.w * grown, y: token.y }).x;
  const over = at.x + 12 + box.offsetWidth > innerWidth;
  box.style.left = Math.max(4, over ? left - 12 - box.offsetWidth : at.x + 12) + "px";
  box.style.top = Math.max(4, Math.min(at.y, innerHeight - box.offsetHeight - 4)) + "px";
}

let frame = 0;
function redraw() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    for (const token of canvas.tokens?.placeables ?? []) draw(token);
    if (hovered && !hovered.destroyed) show(hovered);
  });
}

export function registerComms() {
  Hooks.once("init", () => game.settings.register(ID, SHOW, {
    scope: "client", config: true, type: Boolean, default: true, onChange: () => { hide(); redraw(); },
    name: "Communication badges on tokens",
    hint: "Marks tokens whose radio (green) or pager (amber) is switched on. A group's token counts its members, and lists them when hovered. Needs Battery power.",
  }));
  Hooks.once("ready", () => {
    if (!enabled()) return;
    for (const event of ["drawToken", "refreshToken"]) Hooks.on(event, draw);
    for (const event of ["updateItem", "createItem", "deleteItem", "updateActor", "updateWorldTime", "canvasReady"]) Hooks.on(event, redraw);
    Hooks.on("destroyToken", token => { if (token === hovered) hide(); token.kgcComms = null; });
    Hooks.on("hoverToken", (token, over) => over ? show(token) : hide());
    for (const event of ["canvasPan", "canvasTearDown"]) Hooks.on(event, hide);
    redraw();
  });
}
