// A store's shop opens in Peddler or Item Piles, whichever its actor is set up in. The GM opens it:
// for the selected party's or characters' players, else for every connected player, each as their
// own character; with nobody connected the GM goes in as one. Foundry, Peddler and Item Piles are
// stood in for.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

let calls, active, me, docs, users, pcs, sent, hooks, socketed, refuse, down;
const said = (level) => calls.filter((c) => c[0] === level).map((c) => c[1]);
const shop = (id, { peddler = false, pile = null } = {}) => ({ documentName: "Actor", type: "npc", uuid: `Actor.${id}`, name: id, peddler, flags: pile ? { "item-piles": { data: pile } } : {} });
const MERCHANT = { enabled: true, type: "merchant" };
const character = (id, ownership = {}) => ({ id, name: id, type: "character", ownership, get hasPlayerOwner() { return users.some((u) => !u.isGM && this.testUserPermission(u)); }, testUserPermission(u) { return (ownership[u.id] ?? ownership.default ?? 0) >= 3; } });
const user = (id, { pc = null, isGM = false, on = true } = {}) => ({ id, name: `${id}!`, isGM, active: on, character: pc, updateSource({ character: c }) { this.character = pcs.find((p) => p.id === c) ?? null; } });
// Peddler's own rule: a user with no assigned character has nobody to shop with.
const peddlerApi = {
  getShopConfig: (a) => (a.peddler ? {} : null),
  openShop: async ({ shopUuid }) => { calls.push(["enter", shopUuid, me.character?.id ?? "NOBODY"]); return refuse ? null : {}; },
  openShopSettings: async (a) => { calls.push(["settings", a.uuid]); }
};
const VIEW = {};
globalThis.document = { addEventListener(type, fn) { if (type === "pointerdown") down = fn; } };
globalThis.Hooks = { callAll() {}, events: {}, on: (n, fn) => { hooks[n] = fn; } };
globalThis.fromUuidSync = (u) => docs[u] ?? null;
globalThis.foundry = { utils: { escapeHTML: String } };
globalThis.ui = { notifications: Object.fromEntries(["info", "warn", "error"].map((l) => [l, (t) => calls.push([l, t])])) };
globalThis.canvas = { tokens: { controlled: [] }, app: { view: VIEW } };
globalThis.game = {
  get user() { return me; },
  get users() { return Object.assign([...users], { get: (id) => users.find((u) => u.id === id) }); },
  get actors() { return Object.assign([...pcs], { get: (id) => pcs.find((p) => p.id === id) }); },
  modules: { get: (id) => (active.has(id) ? { active: true, api: id === "peddler" ? peddlerApi : undefined } : undefined) },
  itempiles: { API: { renderItemPileInterface: async (a, o) => { calls.push(["pile", a.uuid, o.userIds?.[0] ?? "me", o.inspectingTarget?.id ?? null]); } } },
  socket: { emit: (_, msg) => sent.push(msg), on: (_, fn) => { socketed = fn; } },
  scenes: { get: (id) => ({ id }) }
};
const { holdSelection, listenForShops, openForAll, shopActions, shopActorOf, shopKind, viewAs } = await import("../scripts/shops.mjs");
const { HoverCard } = await import("../scripts/ui-card.mjs");

const select = (...actors) => { canvas.tokens.controlled = actors.map((actor) => ({ actor })); };
const party = (...members) => ({ id: "party", type: "group", system: { members: members.map((actor) => ({ actor })) } });
let dot, bo, cy, gm, ann, ben, cat;
beforeEach(() => {
  calls = []; sent = []; hooks = {}; refuse = false; active = new Set(["peddler", "item-piles"]);
  users = [];
  [dot, bo, cy] = pcs = [character("dot", { ann: 3 }), character("bo", { ben: 3 }), character("cy", { cat: 3 })];
  // Ann has a character assigned; Ben and Cat only own theirs; Cat is not connected.
  users = [gm, ann, ben, cat] = [user("gm", { isGM: true }), user("ann", { pc: dot }), user("ben"), user("cat", { on: false })];
  me = gm;
  select();
  docs = Object.fromEntries([shop("ped", { peddler: true }), shop("pile", { pile: MERCHANT }), shop("both", { peddler: true, pile: MERCHANT }), shop("vault", { pile: { enabled: true, type: "vault" } }), shop("npc")].map((a) => [a.uuid, a]));
  listenForShops();
  down({ target: VIEW });
});

test("each shop is run by the module it is set up in; both means Peddler; a module that is off runs none", () => {
  const kinds = () => ["ped", "pile", "both", "vault", "npc"].map((id) => shopKind(docs[`Actor.${id}`]));
  assert.deepEqual(kinds(), ["peddler", "item-piles", "peddler", null, null]);
  active.delete("peddler");
  assert.deepEqual(kinds(), [null, "item-piles", "item-piles", null, null]);
  assert.equal(shopActorOf({ chainActor: "Actor.pile" }).uuid, "Actor.pile");
  for (const lm of [null, {}, { chainActor: "Actor.gone" }, { chainActor: "Actor.npc" }]) assert.equal(shopActorOf(lm), null);
});

test("nothing selected: every connected player, as the character assigned or owned, and the GM's window", async () => {
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(sent, [{ action: "shop", shop: "Actor.ped", buyers: { ann: "dot", ben: "bo" } }]);
  assert.deepEqual(calls.filter((c) => c[0] === "settings" || c[0] === "enter"), [["settings", "Actor.ped"]]);
});

test("a selected party or character opens it for its players only, as that character", async () => {
  select(party(bo, cy));
  await openForAll(docs["Actor.ped"]);
  select(dot);
  await openForAll(docs["Actor.ped"]);
  // Another of Ann's characters, not the one assigned to her.
  const eve = character("eve", { ann: 3 });
  pcs.push(eve);
  select(eve);
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(sent.map((m) => m.buyers), [{ ben: "bo" }, { ann: "dot" }, { ann: "eve" }]);
});

test("a selection with no connected player falls back to every connected player", async () => {
  select(cy);
  await openForAll(docs["Actor.ped"]);
  select({ type: "npc", hasPlayerOwner: false });
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(sent.map((m) => m.buyers), [{ ann: "dot", ben: "bo" }, { ann: "dot", ben: "bo" }]);
});

test("the selection Foundry lets go of on the click still counts for that store, and no later one", async () => {
  select(bo);
  down({ target: VIEW });
  select();
  holdSelection();
  down({ target: "the card's button" });
  await openForAll(docs["Actor.ped"]);
  down({ target: VIEW });
  holdSelection();
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(sent.map((m) => m.buyers), [{ ben: "bo" }, { ann: "dot", ben: "bo" }]);
});

test("nobody connected: the GM goes in as the selected character, or a player's; never as nobody", async () => {
  ann.active = ben.active = false;
  await openForAll(docs["Actor.ped"]);
  hooks["peddler.sessionEnd"]();
  assert.equal(gm.character, null);
  select(cy);
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(calls.filter((c) => c[0] === "enter"), [["enter", "Actor.ped", "dot"], ["enter", "Actor.ped", "cy"]]);
  hooks["peddler.sessionEnd"]();
});

test("characters every player owns: each player still gets one, and only its owner by name is chosen", async () => {
  pcs.unshift(character("shared", { default: 3 }));
  await openForAll(docs["Actor.ped"]);
  assert.deepEqual(sent[0].buyers, { ann: "dot", ben: "bo" });
});

test("an Item Piles shop opens on each player's screen as their character, and for the GM", async () => {
  await openForAll(docs["Actor.pile"]);
  assert.deepEqual(calls.filter((c) => c[0] === "pile"), [["pile", "Actor.pile", "ann", "dot"], ["pile", "Actor.pile", "ben", "bo"], ["pile", "Actor.pile", "me", null]]);
  assert.equal(sent.length, 0);
});

test("a player's screen: in as their character with none assigned; only a GM can send it", async () => {
  me = ben;
  const msg = { action: "shop", shop: "Actor.ped", buyers: { ann: "dot", ben: "bo" } };
  socketed(msg, "ann");
  me = cat;
  socketed(msg, "gm");
  assert.equal(calls.length, 0);
  me = ben;
  socketed(msg, "gm");
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(calls, [["enter", "Actor.ped", "bo"]]);
  // Kept after the visit (Peddler's queue may let them in later).
  hooks["peddler.sessionEnd"]();
  assert.equal(ben.character, bo);
  // One process plays every computer here: Ben's leaves nothing behind for the next test's.
  me = gm;
  hooks["peddler.sessionEnd"]();
});

test("players cannot open one, and the GM's view as a character is put back when refused or over", async () => {
  me = ann;
  await openForAll(docs["Actor.ped"]);
  await viewAs(docs["Actor.ped"], bo);
  assert.deepEqual([sent, calls], [[], []]);
  me = gm;
  gm.character = cy;
  await viewAs(docs["Actor.ped"], bo);
  assert.equal(gm.character, bo);
  hooks["peddler.sessionEnd"]();
  assert.equal(gm.character, cy);
  refuse = true;
  await viewAs(docs["Actor.ped"], bo);
  assert.equal(gm.character, cy);
});

test("the right-click menu: open, view as each character, the module's settings", () => {
  assert.deepEqual(shopActions(docs["Actor.ped"]).map((a) => a.label ?? `(${a.title})`), ["Open for all players", "(View the shop as a player)", "dot", "bo", "cy", "(Peddler)", "Shop settings", "Shop actor's sheet"]);
  select(party(bo));
  assert.deepEqual(shopActions(docs["Actor.pile"]).slice(0, 3).map((a) => a.label ?? a.title), ["Open for bo", "View the shop as a player", "bo"]);
});

test("on the map: Shift+click opens a store's shop, right-click its menu, a drag neither", async () => {
  const did = [], places = { store: { id: "store", scene: "s1" }, inn: { id: "inn", scene: "s1" } };
  const card = new HoverCard({
    landmarks: { get: (id) => places[id] }, search: {}, isEditing: () => false,
    openCard: (lm) => did.push(`card ${lm.id}`), enterScene: (lm) => did.push(`scene ${lm.id}`),
    hasShop: (lm) => me.isGM && lm.id === "store", openShop: (lm) => did.push(`shop ${lm.id}`), shopMenu: (lm, at) => did.push(`menu ${lm.id} ${at.x}`)
  });
  let over = "store";
  VIEW.getBoundingClientRect = () => ({ left: 10, top: 0 });
  document.elementFromPoint = () => VIEW;
  canvas.stage = { on() {}, off() {} };
  card.attach({ landmarkAt: () => over });
  const press = (button, { shift = false, to = 100 } = {}) => {
    const at = (x) => ({ button, shiftKey: shift, global: { x, y: 5 }, target: null, getLocalPosition: () => ({}) });
    card.onDown(at(100)); card.onUp(at(to));
  };
  for (const who of [ann, gm]) {
    me = who;
    for (over of ["store", "inn"]) { press(0); press(0, { shift: true }); press(2); press(2, { to: 160 }); }
  }
  assert.deepEqual(did, ["card store", "card store", "card inn", "card inn", "card store", "shop store", "menu store 110", "card inn", "scene inn"]);
});
