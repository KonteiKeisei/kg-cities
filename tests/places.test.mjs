import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPlaces, compileCorrections, coverCleared, coverPlaces } from "../scripts/places.mjs";

const osm = [
  { id: "9001", name: "Hunt's Photo & Video", kind: "photo", lat: 42.3487, lon: -71.0957 },
  { id: "9002", name: "9/11 Memorial", kind: "memorial", lat: 42.36, lon: -71.05 },
  { id: "9003", name: "9/11 Memorial", kind: "memorial", lat: 42.37, lon: -71.02 },
  { id: "9004", name: "Union Oyster House", kind: "restaurant", lat: 42.3613, lon: -71.0569 }
];
const none = compileCorrections({});

test("an edit made on other map data finds its place again by name", () => {
  // Saved on other map data: ids from that data, the original name in base.
  const gm = { edits: {
    "poi:17603026266013": { name: "Rathskeller", kind: "nightclub", hidden: false, note: "", base: "Hunt's Photo & Video" },
    "poi:35185197727848": { hidden: true, base: { name: "9/11 Memorial", kind: "monument" } }
  } };
  const out = buildPlaces(osm, none, gm, { businesses: "show" });
  const rat = out.find((p) => p.id === "9001");
  assert.equal(rat.name, "Rathskeller");
  assert.equal(rat.editKey, "poi:17603026266013");
  assert.ok(out.filter((p) => p.base.name === "9/11 Memorial").every((p) => p.hidden), "every place of that name takes the edit");
  assert.equal(out.find((p) => p.id === "9004").edited, false);
});

test("an edit keyed by the place's own id wins and has no editKey", () => {
  const gm = { edits: { "9004": { name: "Ye Olde Union Oyster House", base: { name: "Union Oyster House" } } } };
  const p = buildPlaces(osm, none, gm).find((x) => x.id === "9004");
  assert.equal(p.name, "Ye Olde Union Oyster House");
  assert.equal(p.editKey, undefined);
});

test("Future uses source names and visibility with GM edits applied", () => {
  const corrections = compileCorrections({ rules: [
    { match: "^9/11 Memorial$", hide: true },
    { match: "^Hunt's Photo & Video$", name: "Historic Photo Shop" }
  ] });
  const gm = { edits: { "9003": { hidden: true }, "9004": { name: "GM Oyster House" } } };
  const period = buildPlaces(osm, corrections);
  assert.equal(period[0].name, "Historic Photo Shop");
  assert.equal(period[1].hidden, true);
  const places = buildPlaces(osm, corrections, gm, { businesses: "all" });
  assert.deepEqual(places.map(({ name, hidden }) => [name, hidden]), [
    ["Hunt's Photo & Video", false],
    ["9/11 Memorial", false],
    ["9/11 Memorial", true],
    ["GM Oyster House", false]
  ]);
});

test("a landmark's name shows once: the map's own labels for it are left out", () => {
  const at = (id, name, kind, metres = 5, more = {}) => ({ id, name, kind, lat: 42.35 + metres / 111320, lon: -71.09, ...more });
  const covered = (landmark, list) => {
    const links = coverPlaces(list, [{ id: "lm", name: landmark, lat: 42.35, lon: -71.09 }]);
    return [list.filter((p) => p.covered).map((p) => p.id), links.get("lm")];
  };
  assert.deepEqual(covered("Citgo Sign", [at("1", "Boston Citgo sign", "attraction", 16), at("2", "Kenmore Square", "square")]), [["1"], "1"]);
  // Every one of the same name, and the link goes to that rather than one only like it.
  assert.deepEqual(covered("Boston Garden", [at("0", "Boston Garden Tickets", "attraction"), at("1", "Boston Garden", "stadium", 60), at("2", "Boston Garden", "attraction", 110)]), [["0", "1", "2"], "1"]);
  assert.deepEqual(covered("The Museum of Fine Arts", [at("1", "Museum of Fine Arts, Boston", "museum", 0)]), [["1"], "1"]);
  // Places of their own, farther ones and the GM's labels stay.
  assert.deepEqual(covered("King's Chapel", [at("1", "King's Chapel Burying Ground", "grave_yard", 19), at("2", "King's Chapel Gift Shop", "gift", 80), at("3", "King's Chapel crypt", "attraction", 5, { edited: true })]), [[], undefined]);
  assert.deepEqual(covered("Flatiron Building", [at("1", "Flatiron District", "attraction", 2), at("2", "Building", "building", 2)]), [[], undefined]);
});

test("today's places on a cleared site go with its buildings; the era's, the GM's and stations stay", () => {
  const ring = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
  const list = [["1", {}], ["2", { kind: "station" }], ["3", { edited: true }], ["4", { custom: true }], ["5", { why: "1986 list" }], ["6", { lon: 2 }]]
    .map(([id, more]) => ({ id, name: "x", kind: "cafe", lat: 0.5, lon: 0.5, ...more }));
  coverCleared(list, [ring]);
  assert.deepEqual(list.filter((p) => p.covered).map((p) => p.id), ["1"]);
});
