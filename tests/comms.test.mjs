import test from "node:test";
import assert from "node:assert/strict";
import { badgesOf, groupRows } from "../scripts/comms.mjs";

globalThis.game = { time: { worldTime: 0 }, actors: { get: () => null } };
const WALKIE = "Realistic TRC-500 headset walkie-talkie";
const thing = (name, state, flags = {}) => ({ name, system: { quantity: 1 }, getFlag: (_scope, key) => ({ ...flags, powerState: state })[key] });
const on = { cells: [1], started: 0 }, off = { cells: [1], started: null }, empty = { cells: [], started: 0 };
const person = (id, ...items) => ({ id, name: id, type: "character", items });
const pager = state => thing("Pager", state, { pager: {} });

test("only devices that are on with power give a badge", () => {
  assert.deepEqual(badgesOf(person("a", thing(WALKIE, on))), [{ range: "short", count: 1, of: null }]);
  assert.deepEqual(badgesOf(person("a", thing(WALKIE, off), pager(empty), thing(WALKIE))), []);
  assert.equal(badgesOf(person("a", thing(WALKIE, on), pager(on))).length, 2);
});

test("a group counts its people, not its vehicles", () => {
  const members = [person("a", thing(WALKIE, on), thing(WALKIE, on)), person("b", pager(on)), person("c"), { ...person("car"), type: "vehicle" }];
  const group = { type: "group", items: [], system: { members: members.map(actor => ({ actor })) } };
  assert.deepEqual(badgesOf(group), [{ range: "short", count: 1, of: 3 }, { range: "long", count: 1, of: 3 }]);
  assert.deepEqual(groupRows(group).map(row => [row.name, row.short.length, row.long.length]), [["a", 2, 0], ["b", 0, 1], ["c", 0, 0]]);
});
