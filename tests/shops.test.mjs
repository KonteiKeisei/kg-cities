// A store's shop opens in Peddler or Item Piles, whichever its actor is set up in; Shift+click on
// the map opens it without the card. Foundry, Peddler and Item Piles are stood in for.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

let calls, active, me, docs;
const actor = (id, { peddler = false, pile = null } = {}) => ({ documentName: "Actor", uuid: `Actor.${id}`, peddler, flags: pile ? { "item-piles": { data: pile } } : {} });
const MERCHANT = { enabled: true, type: "merchant" };
const peddlerApi = { getShopConfig: (a) => (a.peddler ? {} : null), openShop: async (o) => { calls.push(["peddler", o]); return null; } };

globalThis.document = { addEventListener() {} };
globalThis.Hooks = { callAll() {}, events: {} };
globalThis.fromUuidSync = (u) => docs[u] ?? null;
globalThis.game = {
  get user() { return me; },
  modules: { get: (id) => (active.has(id) ? { active: true, api: id === "peddler" ? peddlerApi : undefined } : undefined) },
  itempiles: { API: { renderItemPileInterface: async (a, o) => { calls.push(["item-piles", a.uuid, o]); } } },
  scenes: { get: (id) => ({ id }) }
};
const { openShop, shopActorOf, shopKind } = await import("../scripts/shops.mjs");
const { HoverCard } = await import("../scripts/ui-card.mjs");

beforeEach(() => {
  calls = []; active = new Set(["peddler", "item-piles"]); me = { isGM: false };
  docs = Object.fromEntries([actor("ped", { peddler: true }), actor("pile", { pile: MERCHANT }), actor("both", { peddler: true, pile: MERCHANT }), actor("vault", { pile: { enabled: true, type: "vault" } }), actor("npc")].map((a) => [a.uuid, a]));
});

test("each shop is run by the module it is set up in; both means Peddler", () => {
  assert.deepEqual(["ped", "pile", "both", "vault", "npc"].map((id) => shopKind(docs[`Actor.${id}`])), ["peddler", "item-piles", "peddler", null, null]);
});

test("a module that is off runs no shop, and the other takes over", () => {
  active.delete("peddler");
  assert.equal(shopKind(docs["Actor.ped"]), null);
  assert.equal(shopKind(docs["Actor.both"]), "item-piles");
  active = new Set(["peddler"]);
  assert.equal(shopKind(docs["Actor.pile"]), null);
  assert.equal(shopKind(docs["Actor.ped"]), "peddler");
});

test("only a store whose actor is a shop has one", () => {
  assert.equal(shopActorOf({ chainActor: "Actor.ped" }).uuid, "Actor.ped");
  for (const lm of [null, {}, { chainActor: "Actor.gone" }, { chainActor: "Actor.npc" }]) assert.equal(shopActorOf(lm), null);
  docs["Compendium.x.Actor.y"] = { uuid: "Compendium.x.Actor.y", name: "An index entry" };
  assert.equal(shopActorOf({ chainActor: "Compendium.x.Actor.y" }), null);
});

test("the shop opens where it is run: Item Piles as the character there, Peddler by its uuid", async () => {
  const dot = { uuid: "Actor.dot" };
  await openShop(docs["Actor.ped"], dot);
  await openShop(docs["Actor.pile"], dot);
  await openShop(docs["Actor.pile"]);
  assert.deepEqual(calls, [["peddler", { shopUuid: "Actor.ped" }], ["item-piles", "Actor.pile", { inspectingTarget: dot }], ["item-piles", "Actor.pile", {}]]);
});

test("Shift+click opens the shop, a click the card; elsewhere the GM's Shift+click goes to the scene", async () => {
  const did = [], places = { store: { id: "store", scene: "s1" }, inn: { id: "inn", scene: "s1" } };
  const card = new HoverCard({
    landmarks: { get: (id) => places[id] }, search: {}, isEditing: () => false,
    openCard: (lm) => did.push(`card ${lm.id}`), enterScene: (lm) => did.push(`scene ${lm.id}`),
    hasShop: (lm) => lm.id === "store", openShop: (lm) => did.push(`shop ${lm.id}`)
  });
  for (const isGM of [false, true]) {
    me = { isGM };
    for (const id of ["store", "inn"]) for (const shift of [false, true]) await card.open(id, { shift });
  }
  assert.deepEqual(did, ["card store", "shop store", "card inn", "card inn", "card store", "shop store", "card inn", "scene inn"]);
});
