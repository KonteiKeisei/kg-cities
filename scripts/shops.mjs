// A store's shop: its actor, run by Peddler or by Item Piles, whichever that actor is set up in.
// With both, Peddler's opens (a world moving its shops over keeps the old Item Piles data on them).
//
// The GM opens shops, players do not: for the players of the selected party or characters, or for
// every connected player when none is selected, each on their own screen as their own character,
// with the shop's own GM window for the GM. Nobody connected: the GM shops as a player's
// character, so there is always someone in the shop. The GM's right-click menu
// (shopMenu) also views the shop as one player's character, and opens its settings.
//
// Peddler's documented API (wiki.3deathsaves.com/peddler/api-and-hooks): getShopConfig(actor) is
// null when the actor is not a shop; openShop({ shopUuid }) opens it for this user, null when
// entry is refused; openShopSettings(actor) is the GM's window (its Queue and History tabs show who
// is shopping). Peddler takes no buyer: it looks for the user's assigned character, then their
// selected token, and turns away anyone with neither. So each is given theirs, on their own client
// only (enterAs).

import { isMerchant, itemPiles } from "./bank.mjs";
import { groupMembers } from "./party.mjs";

const ID = "kg-cities";
const SOCKET = `module.${ID}`;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/** Peddler's API, or null when it is off or not ready yet. */
export function peddler() {
  const mod = game.modules.get("peddler");
  const api = mod?.active ? mod.api ?? globalThis.Peddler : null;
  return typeof api?.openShop === "function" && typeof api.getShopConfig === "function" ? api : null;
}

/** What runs this actor's shop: "peddler", "item-piles", or null when it is no shop here. */
export function shopKind(actor) {
  if (actor?.documentName !== "Actor") return null;
  try { if (peddler()?.getShopConfig(actor)) return "peddler"; } catch (err) { console.warn(`${ID} | Peddler shop`, err); }
  return itemPiles() && isMerchant(actor) ? "item-piles" : null;
}

/** A point of interest's shop actor, or null when it has none that opens. */
export function shopActorOf(lm) {
  if (!lm?.chainActor) return null;
  const actor = fromUuidSync(lm.chainActor, { strict: false });
  return shopKind(actor) ? actor : null;
}

/* ---------------------------------------- */
/*  Who shops                                */
/* ---------------------------------------- */

/** The character a user shops as: their assigned one, else one they own (theirs by name before one everybody owns). */
export function shopperOf(user) {
  if (user.character) return user.character;
  const own = game.actors.filter((a) => a.type === "character" && a.testUserPermission(user, "OWNER"));
  return own.find((a) => a.ownership?.[user.id] >= 3) ?? own[0] ?? null;
}

// Foundry may let go of the selected tokens on the very click that opens a store: what was selected
// as the button went down, and what is held for the store that click was on.
let before = [], held = [];
const controlled = () => (canvas.tokens?.controlled ?? []).map((t) => t.actor).filter(Boolean);
function noteSelection(e) {
  if (e.target !== canvas.app?.view) return;
  before = controlled();
  held = [];
}
/** The click was on a place: its shop opens for whoever was selected before it. */
export function holdSelection() { held = before; }

/** The player characters of the tokens the GM has selected: a party token stands for its members. */
export function selectedCharacters() {
  const now = controlled();
  const actors = (now.length ? now : held).flatMap((a) => (a.type === "group" ? groupMembers(a) : [a]));
  return [...new Set(actors)].filter((a) => a?.type === "character" && a.hasPlayerOwner);
}

/** The players a character is: the one it is assigned to, else the owners by name, else any owner. */
function playersOf(pc) {
  const players = game.users.filter((u) => !u.isGM);
  for (const is of [(u) => u.character?.id === pc.id, (u) => pc.ownership?.[u.id] >= 3, (u) => pc.testUserPermission(u, "OWNER")]) {
    const found = players.filter(is);
    if (found.length) return found;
  }
  return [];
}

/**
 * Who a shop opens for: [{ user, pc }], connected players only. The selected characters' players,
 * as those characters; every player, as their own, when none is selected or none of those is on.
 */
export function shoppers() {
  const on = game.users.filter((u) => !u.isGM && u.active), out = new Map();
  for (const pc of selectedCharacters()) for (const user of playersOf(pc)) {
    if (user.active && (!out.has(user.id) || user.character?.id === pc.id)) out.set(user.id, { user, pc });
  }
  return out.size ? [...out.values()] : on.map((user) => ({ user, pc: shopperOf(user) }));
}

/** The characters the GM can view a shop as: the selected ones first, then each player's own. */
export function viewers() {
  const players = game.users.filter((u) => !u.isGM);
  const own = players.map((user) => ({ user, pc: shopperOf(user) })).filter((s) => s.pc);
  const all = [...selectedCharacters().map((pc) => ({ pc, user: playersOf(pc)[0] ?? null })), ...own];
  return all.filter((s, i) => all.findIndex((x) => x.pc.id === s.pc.id) === i);
}

// This user's own assigned character while they shop as another: an id, null for none, undefined
// when they are themselves.
let self, opening = false;

function beSelf() {
  if (self === undefined) return;
  game.user.updateSource({ character: self });
  self = undefined;
}

/**
 * Enter a Peddler shop as this character: set on this client's own copy of the user, nothing
 * saved or sent, and put back after the visit. A player with no character assigned keeps it until
 * they reload: one waiting in Peddler's queue is let in later.
 */
async function enterAs(shopUuid, pc) {
  const keep = () => self === null && !game.user.isGM;
  opening = true;
  try {
    if (self === undefined) self = game.user.character?.id ?? null;
    if (game.user.character?.id !== pc.id) game.user.updateSource({ character: pc.id });
    if (!(await peddler().openShop({ shopUuid })) && !keep()) beSelf();
  } catch (err) {
    beSelf();
    throw err;
  } finally { opening = false; }
}

/* ---------------------------------------- */
/*  Opening                                  */
/* ---------------------------------------- */

const failed = (err) => { console.error(`${ID} | shop`, err); ui.notifications.error(`KG Cities: could not open the shop (${err?.message ?? err}).`); };

/** The GM's own window on a shop: Peddler's Shop Settings, or the Item Piles merchant. */
export async function openForGM(shop) {
  if (shopKind(shop) === "peddler") return peddler().openShopSettings(shop);
  return itemPiles().renderItemPileInterface(shop, {});
}

/** The GM opens a shop: on its shoppers' screens, and its GM window on their own. */
export async function openForAll(shop) {
  if (!game.user.isGM) return;
  const kind = shopKind(shop);
  if (!kind) return ui.notifications.warn("This store has no shop to open.");
  const here = shoppers(), going = here.filter((s) => s.pc), without = here.filter((s) => !s.pc);
  if (without.length) ui.notifications.warn(`${without.map((s) => s.user.name).join(", ")} ${without.length === 1 ? "has" : "have"} no character to shop with.`);
  if (!going.length) {
    // Nobody to open it for: the GM goes in as the selected character, or a player's.
    const pc = viewers()[0]?.pc;
    if (!pc) return ui.notifications.warn("There is no player character in this world to shop with.");
    ui.notifications.info(`No player is connected to shop: you see ${shop.name} as ${pc.name}.`);
    return viewAs(shop, pc);
  }
  if (kind === "peddler") game.socket.emit(SOCKET, { action: "shop", shop: shop.uuid, buyers: Object.fromEntries(going.map((s) => [s.user.id, s.pc.id])) });
  // Not waited for: Item Piles answers once the window is closed.
  else for (const { user, pc } of going) Promise.resolve(itemPiles().renderItemPileInterface(shop, { userIds: [user.id], inspectingTarget: pc })).catch(failed);
  ui.notifications.info(`${shop.name} is open for ${going.map((s) => s.pc.name).join(", ")}.`);
  try { await openForGM(shop); } catch (err) { failed(err); }
}

/** The GM goes into a shop as a player's character. What they buy is really bought. */
export async function viewAs(shop, pc) {
  if (!game.user.isGM || !pc) return;
  try {
    if (shopKind(shop) === "peddler") await enterAs(shop.uuid, pc);
    else await itemPiles().renderItemPileInterface(shop, { inspectingTarget: pc });
  } catch (err) { failed(err); }
}

/** Players' clients: a Peddler shop the GM opened. Everyone: themselves again after a visit. Call once, at ready. */
export function listenForShops() {
  if (game.user.isGM) document.addEventListener("pointerdown", noteSelection, true);
  Hooks.on("peddler.sessionEnd", () => { if (!opening && (self !== null || game.user.isGM)) beSelf(); });
  game.socket.on(SOCKET, (msg, senderId) => {
    if (msg?.action !== "shop" || game.user.isGM || (senderId && !game.users.get(senderId)?.isGM)) return;
    const pc = game.actors.get(msg.buyers?.[game.user.id]);
    if (pc && peddler()) enterAs(msg.shop, pc).catch(failed);
  });
}

/* ---------------------------------------- */
/*  The GM's right-click menu                */
/* ---------------------------------------- */

let menu = null, off = null;
export function closeShopMenu() {
  off?.();
  menu?.remove();
  menu = off = null;
}

/** The menu's lines for a shop: [{ icon, label, run } | { title }]. */
export function shopActions(shop) {
  const inPeddler = shopKind(shop) === "peddler";
  const views = viewers(), chosen = selectedCharacters();
  return [
    { icon: "fa-users", label: chosen.length ? `Open for ${shoppers().filter((s) => s.pc).map((s) => s.pc.name).join(", ") || chosen[0].name}` : "Open for all players", run: () => openForAll(shop) },
    { title: "View the shop as a player" },
    ...views.map(({ user, pc }) => ({ icon: "fa-eye", label: pc.name, note: user?.name, run: () => viewAs(shop, pc) })),
    ...(views.length ? [] : [{ icon: "fa-user-slash", label: "No player has a character", run: null }]),
    { title: inPeddler ? "Peddler" : "Item Piles" },
    { icon: "fa-gear", label: inPeddler ? "Shop settings" : "Merchant window", run: () => openForGM(shop) },
    { icon: "fa-user", label: "Shop actor's sheet", run: () => shop.sheet.render(true, { bypassItemPiles: true }) }
  ];
}

/** Open the menu at a point on the page. */
export function shopMenu(shop, { x, y }) {
  closeShopMenu();
  if (!game.user.isGM || !shopKind(shop)) return;
  const actions = shopActions(shop);
  menu = document.createElement("div");
  menu.className = "kgc-ui kgc-panel kgc-menu kgc-shop-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = `<div class="head"><b>${esc(shop.name)}</b></div>${actions.map((a, i) => (a.title ? `<div class="title">${esc(a.title)}</div>`
    : `<div class="item ${a.run ? "" : "off"}" role="menuitem" ${a.run ? `tabindex="0" data-i="${i}"` : ""}><i class="fa-solid ${a.icon}"></i><span>${esc(a.label)}</span>${a.note ? `<small>${esc(a.note)}</small>` : ""}</div>`)).join("")}`;
  document.body.append(menu);
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;
  const pick = (e) => {
    const action = actions[e.target.closest?.("[data-i]")?.dataset.i];
    if (!action) return;
    closeShopMenu();
    Promise.resolve().then(action.run).catch(failed);
  };
  menu.addEventListener("click", pick);
  menu.addEventListener("contextmenu", (e) => e.preventDefault());
  const outside = (e) => { if (!menu?.contains(e.target)) closeShopMenu(); };
  const key = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeShopMenu(); }
    else if ((e.key === "Enter" || e.key === " ") && menu?.contains(e.target)) { e.preventDefault(); e.stopPropagation(); pick(e); }
  };
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", key, true);
  off = () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", key, true); };
}
