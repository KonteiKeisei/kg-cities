import test from "node:test";
import assert from "node:assert/strict";
import { activityEffects, batteryState, bindActivity, commOf, device, durationText, operate, percentOf, statusText, stock } from "../scripts/power.mjs";
import { keepEdit, keepOnSwap, restoreEdits } from "../scripts/power-config.mjs";

const hooks = {}, warnings = [];
globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
globalThis.foundry = { utils: { randomID: () => "x" } };
globalThis.ui = { notifications: { warn: (text) => warnings.push(text) } };
const gm = { isSelf: true };
const actor = {
  id: "a", isOwner: true, isToken: false, updates: [], testUserPermission: () => true,
  async updateEmbeddedDocuments(_type, updates) { this.updates.push(...updates); return updates; },
  async deleteEmbeddedDocuments(_type, ids) { this.deleted.push(...ids); }
};
globalThis.game = {
  system: { id: "dnd5e" }, time: { worldTime: 0 }, user: { id: "u" }, settings: { get: () => true },
  users: { activeGM: gm, get: () => ({ id: "u" }) }, actors: { get: () => actor }
};
bindActivity();

const SWITCH = [{ id: "flick", type: "utility" }];
function item(name, flags = {}, activities = SWITCH, quantity = 1) {
  const made = { id: "i", name, parent: actor, system: { quantity, activities }, getFlag: (_scope, key) => flags[key] };
  actor.items = new Map([["i", made]]);
  actor.updates = [];
  actor.deleted = [];
  warnings.length = 0;
  return made;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const perUse = { cell: "AA", count: 1, hours: 1, mode: "use", useMinutes: 15, activity: "flick" };

test("flashlights are known by name and use their own switch", () => {
  for (const name of ["Flashlight", "Fulton MX-991/U Flashlight", "Plastic Flashlight"]) {
    const profile = device(item(name));
    assert.deepEqual([profile.cell, profile.count, profile.hours, profile.activity], ["D", 2, 6, "flick"]);
    assert.ok(profile.light.dim >= profile.light.bright);
  }
  assert.equal(device(item("Flashlight", {}, [])).activity, null);
});

test("the GM's settings win over the known devices", () => {
  assert.equal(device(item("Flashlight", { powerDisabled: true })), false);
  assert.equal(device(item("Flashlight", { powerProfile: perUse })), perUse);
  assert.ok(!device(item("Torch")));
});

test("two D cells last a flashlight 6 hours", () => {
  const lit = item("Flashlight", { powerState: { cells: [1, 1], started: 0 } });
  assert.equal(batteryState(lit, 3 * 3600).charge, 0.5);
  assert.equal(batteryState(lit, 6 * 3600).on, false);
});

test("a per-use device is used normally and the battery pays afterwards", async () => {
  const camera = item("Camera", { powerProfile: perUse, powerState: { cells: [1], started: null } });
  const activity = { id: "flick", item: camera };
  assert.notEqual(hooks["dnd5e.preUseActivity"](activity), false);
  await settle();
  assert.equal(actor.updates.length, 0);
  hooks["dnd5e.postUseActivity"](activity);
  await settle();
  assert.equal(actor.updates.length, 1);
  assert.deepEqual(actor.updates[0]["flags.kg-cities.powerState"].cells, [0.75]);
});

test("no power, a stack or no GM stops the use", () => {
  const stopped = (made, text) => {
    assert.equal(hooks["dnd5e.preUseActivity"]({ id: "flick", item: made }), false);
    assert.match(warnings[0], text);
  };
  const full = { powerProfile: perUse, powerState: { cells: [1], started: null } };
  stopped(item("Camera", { powerProfile: perUse }), /No power/);
  stopped(item("Camera", full, SWITCH, 2), /Separate one/);
  game.users.activeGM = null;
  try { stopped(item("Camera", full), /active GM/); } finally { game.users.activeGM = gm; }
});

test("activities the device is not linked to are left alone", async () => {
  const camera = item("Camera", { powerProfile: perUse });
  assert.equal(hooks["dnd5e.preUseActivity"]({ id: "other", item: camera }), undefined);
  hooks["dnd5e.postUseActivity"]({ id: "other", item: camera });
  await settle();
  assert.equal(actor.updates.length, 0);
});

function pack(count, { quantity = 1, spent = 0, max = String(count), uses = true, cells } = {}) {
  const flags = { batteryProfile: { cell: "D", count, uses }, batteryStock: cells ? { cells } : undefined };
  const made = { id: "p", name: "D cells", parent: actor, system: { quantity, uses: { max, spent } }, getFlag: (_scope, key) => flags[key] };
  actor.items.set("p", made);
  return made;
}
const packUpdate = () => actor.updates.find((update) => update._id === "p");

test("installing part of a pack spends that many uses", async () => {
  item("Flashlight");
  pack(4);
  await operate(actor, "i", "install", "p");
  assert.equal(packUpdate()["system.uses.spent"], 2);
  assert.equal(packUpdate()["system.quantity"], undefined);
  assert.deepEqual(actor.deleted, []);
});

test("the last pack, once empty, is spent and removed", async () => {
  item("Flashlight");
  pack(2);
  await operate(actor, "i", "install", "p");
  assert.equal(packUpdate()["system.uses.spent"], 2);
  assert.deepEqual(actor.deleted, ["p"]);
  assert.deepEqual(actor.updates.find((update) => update._id === "i")["flags.kg-cities.powerState"].cells, [1, 1]);
});

test("a stack opens its next pack, with full uses", async () => {
  item("Flashlight");
  pack(2, { quantity: 3 });
  await operate(actor, "i", "install", "p");
  assert.equal(packUpdate()["system.quantity"], 2);
  assert.equal(packUpdate()["system.uses.spent"], 0);
  assert.deepEqual(actor.deleted, []);
});

test("uses spent by hand are cells gone, for known packs too", () => {
  item("Flashlight");
  assert.equal(stock(pack(4, { spent: 3 })).length, 1);
  assert.equal(stock(pack(4, { spent: 3, uses: false })).length, 1);
  assert.equal(stock(pack(4, { spent: 3, uses: false, max: "" })).length, 4);
  assert.deepEqual(stock(pack(4, { spent: 3, cells: [0.5, 0.5] })), [0.5]);
});

test("the Devices box shows the charge left", () => {
  assert.equal(statusText({ charge: 1, on: true }, true), "On · 100%");
  assert.equal(statusText({ charge: 0.834, on: false }, true), "Off · 83%");
  assert.equal(statusText({ charge: 0.1, on: false }, false), "Low · 10%");
  assert.equal(statusText({ charge: 0, on: false }, false), "No power");
  assert.equal(percentOf(0.0001), 1);
  assert.equal(percentOf(0.29), 29);
});

test("unsaved Power Config edits survive a redraw, for that item only", () => {
  const holder = {};
  keepEdit(holder, "lamp", { name: "color", type: "color", value: "#ff0000" });
  keepEdit(holder, "lamp", { name: "emitLight", type: "checkbox", checked: true });
  const redrawn = { color: { type: "color", value: "#ffffff" }, emitLight: { type: "checkbox", checked: false }, dim: { type: "number", value: "60" } };
  assert.equal(restoreEdits(holder, "other", (name) => redrawn[name]), false);
  assert.equal(redrawn.color.value, "#ffffff");
  assert.equal(restoreEdits(holder, "lamp", (name) => redrawn[name]), true);
  assert.deepEqual([redrawn.color.value, redrawn.emitLight.checked, redrawn.dim.value], ["#ff0000", true, "60"]);
  assert.equal(restoreEdits({}, "lamp", (name) => redrawn[name]), false);
});

test("CAT replacing an item keeps its power settings and loaded batteries", () => {
  const whole = { recursive: false }, own = { powerProfile: { cell: "D" } }, theirs = { powerProfile: { cell: "AA" } };
  const swap = (flags, incoming, options = whole, cat = { automation: { source: "s" } }) => {
    const changes = { flags: { cat, ...(incoming && { "kg-cities": incoming }) } };
    keepOnSwap({ _source: { flags } }, changes, options);
    return changes.flags["kg-cities"];
  };
  const loaded = { ...own, powerState: { cells: [50] } };
  assert.deepEqual(swap({ "kg-cities": own }), own);
  assert.deepEqual(swap({ "kg-cities": own }, theirs), theirs);
  assert.deepEqual(swap({ "kg-cities": loaded }, theirs), loaded);
  assert.equal(swap({}), undefined);
  assert.equal(swap({ "kg-cities": own }, undefined, {}), undefined);
  assert.equal(swap({ "kg-cities": own }, undefined, whole, {}), undefined);
});

test("CAT updates keep shop sections, and settings the compendium does not bring", () => {
  const swap = (source, flags, uses) => {
    const changes = { flags: { cat: { automation: { source: "s" } }, ...flags }, system: { uses } };
    keepOnSwap({ _source: source }, changes, { recursive: false });
    return changes;
  };
  const shelf = { item: { customCategory: "Pain Relief" } };
  assert.deepEqual(swap({ flags: { "item-piles": shelf } }, {}).flags["item-piles"], shelf);
  const radio = { radioShack: true, dollars: 9 }, profile = { cell: "AA" };
  assert.deepEqual(swap({ flags: { "kg-cities": { ...radio, powerProfile: profile } } }, { "kg-cities": { radioShack: true, dollars: 12 } }).flags["kg-cities"],
    { radioShack: true, dollars: 12, powerProfile: profile });
  assert.deepEqual(swap({ flags: { "kg-cities": { powerDisabled: true } } }, { "kg-cities": { powerProfile: profile } }).flags["kg-cities"], { powerProfile: profile });
  const pack = { flags: { "kg-cities": { batteryProfile: profile, batteryStock: { cells: [1, 1] } } }, system: { uses: { spent: 2 } } };
  assert.equal(swap(pack, { "kg-cities": { batteryProfile: profile } }, { max: "4", spent: 0 }).system.uses.spent, 2);
});

test("known radios are short range, pagers long range, and Power Config decides over both", () => {
  assert.equal(commOf(item("Realistic TRC-217 walkie-talkie, 40 channels")), "short");
  assert.equal(commOf(item("Realistic PRO-31 hand-held scanner")), null);
  const pager = item("NEC 21A Alphanumeric Pager", { pager: { number: "1" } });
  assert.deepEqual([device(pager).cell, device(pager).hours, commOf(pager)], ["9V", 8760, "long"]);
  assert.equal(commOf(item("Any", { powerProfile: { ...perUse, mode: "continuous", comm: "long" } })), "long");
  const walkie = "Realistic TRC-217 walkie-talkie, 40 channels", saved = { cell: "AA", count: 8, hours: 24, mode: "continuous" };
  assert.equal(commOf(item(walkie, { powerProfile: saved })), "short");
  assert.equal(commOf(item(walkie, { powerProfile: { ...saved, comm: null } })), null);
});

test("a pager lasts a year, off or on", () => {
  const YEAR = 365 * 24 * 3600;
  const pager = item("Pager", { pager: {}, powerState: { cells: [1], started: 0 } });
  assert.equal(batteryState(pager, YEAR / 2).charge, 0.5);
  assert.equal(batteryState(pager, YEAR).on, false);
  assert.deepEqual([8760 * 60, 75 * 60, 90].map(durationText), ["365 d", "3 d 3 h", "1 h 30 min"]);
});

test("a device that plugs in is only switched", async () => {
  const cb = "Realistic TRC-412 road emergency CB";
  assert.equal(batteryState(item(cb), 0).on, false);
  assert.equal(batteryState(item(cb, { powerState: { cells: [], started: 0 } }), 1e9).on, true);
  await assert.rejects(operate(actor, "i", "eject"), /takes no batteries/);
});

test("a switched device applies its linked activity's own effects", () => {
  const change = (key, value) => ({ key, value });
  const effect = { _id: "e", name: "Goggles", disabled: true, system: { changes: [change("kg-light-condition.nightVision", 120), change("ATL.light.dim", 5), change("ATL.preset", "x")] } };
  const goggles = item("Goggles", {}, [{ id: "flick", type: "utility", effects: [{ _id: "e" }] }]);
  goggles.effects = new Map([["e", { toObject: () => structuredClone(effect) }]]);
  const keys = profile => activityEffects(goggles, profile).map(made => made.system.changes.map(entry => entry.key));
  assert.deepEqual(keys({ activity: "flick" }), [["kg-light-condition.nightVision", "ATL.light.dim", "ATL.preset"]]);
  assert.deepEqual(keys({ activity: "flick", light: { dim: 5 } }), [["kg-light-condition.nightVision"]]);
  assert.deepEqual(keys({ activity: null }), []);
  assert.equal(activityEffects(goggles, { activity: "flick" })[0].disabled, false);
});
