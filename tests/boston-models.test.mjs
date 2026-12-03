import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MODELS, landmarkFaces, landmarkFeatures } from "../scripts/landmarks.mjs";
import { BOSTON } from "../scripts/models/boston.mjs";

const pack = JSON.parse(await readFile(new URL("../data/cities/boston.json", import.meta.url), "utf8"));
const spec = JSON.parse(await readFile(new URL("../tools/landmarks/boston-models.json", import.meta.url), "utf8"));
const find = (name) => pack.landmarks.find((l) => l.name === name);

test("every Boston model is on its landmark, with footprints round the same place", () => {
  for (const s of spec) {
    const lm = find(s.name);
    assert.equal(lm.model, s.model);
    assert.ok(MODELS[s.model], s.model);
    assert.ok(lm.buildings.length && !lm.pin, s.name);
    const k = Math.cos((lm.lat * Math.PI) / 180) * 111320;
    const feet = lm.buildings.flatMap((b) => b.rings[0]).map(([lon, lat]) => [(lon - lm.lon) * k, (lat - lm.lat) * 111320]);
    const ends = (list, i) => [Math.min(...list.map((p) => p[i])), Math.max(...list.map((p) => p[i]))];
    const pts = landmarkFaces(lm).flatMap((f) => f.pts);
    for (const i of [0, 1]) ends(pts, i).forEach((v, e) => assert.ok(Math.abs(v - ends(feet, i)[e]) < 4, `${s.name}: ${v} and ${ends(feet, i)[e]}`));
  }
});

test("their faces are sound at every tilt", () => {
  for (const s of spec) for (const lean of [0, 0.306, 1.73]) {
    const faces = landmarkFaces(find(s.name), lean);
    for (const f of faces) {
      assert.ok(["wall", "trim", "roof"].includes(f.role));
      assert.ok(f.pts.length >= 3 && f.pts.flat().every(Number.isFinite), s.name);
      assert.ok(f.pts.every((p) => p[2] >= -0.01), s.name);
      assert.ok(f.shade === undefined || (f.shade >= 0 && f.shade <= 1), `${s.name} ${f.shade}`);
    }
    assert.ok(landmarkFeatures([find(s.name)], { lean }).features.length > 5, s.name);
  }
});

test("a city model's faces come back to front: what is drawn later is never behind", () => {
  // Along the line of sight over a point of the drawing, depth must not fall from one face to the next.
  for (const id of Object.keys(BOSTON)) for (const lean of [0.306, 1.2]) {
    const faces = MODELS[id].build({ lean }).slice().sort((a, b) => a.layer - b.layer)
      .map((f) => ({ q: f.pts.map(([x, y, z]) => [x, y + z * lean]), near: f.pts.map(([, y, z]) => z - lean * y), n: normal(f.pts) }))
      .filter((f) => f.n[2] - lean * f.n[1] > 0.02);
    let checked = 0, wrong = 0;
    for (const f of faces) {
      const c = [0, 1].map((i) => f.q.reduce((s, p) => s + p[i], 0) / f.q.length);
      let last = -Infinity;
      for (const g of faces) {
        if (!inside(c, g.q)) continue;
        const d = depthAt(c, g);
        if (d === null) continue;
        checked++;
        if (d < last - 0.4) wrong++;
        last = Math.max(last, d);
      }
    }
    assert.ok(checked > 40, id);
    assert.ok(wrong <= checked * 0.005, `${id} at ${lean}: ${wrong} of ${checked}`);
  }
});

test("in 1986 Boston Garden stands and TD Garden does not", () => {
  const areas = pack.eras["1980s"].map.hiddenAreas, garden = find("Boston Garden");
  assert.ok(garden.from <= 1986 && garden.until > 1986);
  assert.equal(areas.find((a) => a.name.startsWith("TD Garden")).until, 1995);
  assert.ok(areas.some((a) => inside([garden.lon, garden.lat], a.ring)), "its site is cleared of today's buildings");
});

function normal(p) {
  const n = [0, 0, 0];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  const l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
}
function inside([x, y], ring) {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) on = !on;
  }
  return on;
}
/** How near the face is to the eye at a point of the drawing, from its widest corner. */
function depthAt([x, y], { q, near }) {
  let best = null;
  for (let i = 1; i + 1 < q.length; i++) {
    const [a, b, c] = [0, i, i + 1], den = (q[b][0] - q[a][0]) * (q[c][1] - q[a][1]) - (q[c][0] - q[a][0]) * (q[b][1] - q[a][1]);
    if (!best || Math.abs(den) > Math.abs(best.den)) best = { a, b, c, den };
  }
  if (!best || Math.abs(best.den) < 0.5) return null;
  const { a, b, c, den } = best;
  const s = ((x - q[a][0]) * (q[c][1] - q[a][1]) - (q[c][0] - q[a][0]) * (y - q[a][1])) / den;
  const t = ((q[b][0] - q[a][0]) * (y - q[a][1]) - (x - q[a][0]) * (q[b][1] - q[a][1])) / den;
  return near[a] + s * (near[b] - near[a]) + t * (near[c] - near[a]);
}
