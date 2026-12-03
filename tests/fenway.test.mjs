import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { landmarkFaces, landmarkFeatures, mergeLandmarks } from "../scripts/landmarks.mjs";

const seed = JSON.parse(readFileSync(new URL("../data/cities/boston.json", import.meta.url), "utf8")).landmarks;
const fenway = seed.find((l) => l.name === "Fenway Park");

test("Fenway Park: every face is sound and stands on its own block", () => {
  const faces = landmarkFaces(fenway);
  assert.ok(faces.length > 150 && faces.length < 500);
  for (const f of faces) {
    assert.ok(f.pts.length >= 3 && ["wall", "trim", "roof"].includes(f.role));
    for (const [x, y, z] of f.pts) assert.ok(x > -142 && x < 134 && y > -107 && y < 76 && z >= 0 && z <= 40, `${x} ${y} ${z}`);
  }
});

test("Fenway Park: the field is drawn first, whatever the lean", () => {
  for (const lean of [0, 0.5, 1]) {
    const drawn = landmarkFeatures([fenway], { lean }).features.filter((f) => "shade" in f.properties);
    assert.ok(drawn.every((f) => f.properties.shade >= 0 && f.properties.shade <= 1));
    const infield = drawn.findIndex((f) => f.properties.shade === 0.1), roof = drawn.findIndex((f) => f.properties.part === "roof");
    assert.ok(infield >= 0 && infield < roof);
  }
});

test("a saved Fenway Park takes the new shape and keeps the GM's own text; one reshaped by the GM is left alone", () => {
  const { model, ...old } = fenway;
  const [saved] = mergeLandmarks([{ ...old, name: "The Fens", page: "x" }], [fenway]);
  assert.equal(saved.model, "fenway-park");
  assert.equal(saved.name, "The Fens");
  assert.equal(mergeLandmarks([{ ...old, shapeEdited: true }], [fenway])[0].model, undefined);
});
