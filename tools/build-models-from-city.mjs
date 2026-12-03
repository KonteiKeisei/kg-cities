// Landmark shapes from the City of Boston's own 3D building models (public domain, PDDL:
// https://www.bostonplans.org/3d-data-maps/3d-smart-model/3d-data-download, "Building Models OBJ").
// Unzip the tiles a landmark is in, and each wanted model's own zip (<id>.obj and <id>.json), into
// one folder; then
//   node tools/build-models-from-city.mjs <folder>
// writes scripts/models/boston.mjs and puts each model and its footprints on its landmark in
// tools/landmarks/boston.json and data/cities/boston.json. The list is SPEC below.
//
// Each model is put on the map (metres around its landmark's point: x east, y north, z up from the
// ground), loses every face that never shows (underneath, or turned north: the map is always seen
// from the south), and its flat triangles are joined. The faces are kept as a BSP tree, so the map
// draws them back to front exactly, at any lean (scripts/models/mesh.mjs).

import { readFile, readdir, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const dir = process.argv[2];
const FT = 0.3048006096, M_LAT = 111320;

/**
 * name: the landmark. parts: the city's model ids (their first block). ground: feet above the
 * model's zero where the street is. gilt: [x, y, radius, from] a round part drawn bright (a gilded
 * dome): metres. cut: [nx, ny, limit]: keep what is on this side of the line nx x + ny y = limit (a
 * model that takes in the buildings next door). at: the landmark's own point moved.
 * No parts: a shape built by hand (scripts/models/boston-hand.mjs); only its footprints are put on the
 * landmark, from buildings: [{ h, ring: metres }].
 */
const SPEC = JSON.parse(await readFile(new URL("tools/landmarks/boston-models.json", root), "utf8"));

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
function newell(p) {
  const n = [0, 0, 0];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  return n;
}

/** Feet on the city's grid to longitude and latitude, fitted to the models' own centres. */
function fitGrid(rows) {
  const solve = (key) => {
    // Least squares of value = a + b x + c y, around the mean.
    const n = rows.length, mx = rows.reduce((s, r) => s + r.x, 0) / n, my = rows.reduce((s, r) => s + r.y, 0) / n, mv = rows.reduce((s, r) => s + r[key], 0) / n;
    let xx = 0, xy = 0, yy = 0, xv = 0, yv = 0;
    for (const r of rows) { const x = r.x - mx, y = r.y - my, v = r[key] - mv; xx += x * x; xy += x * y; yy += y * y; xv += x * v; yv += y * v; }
    const det = xx * yy - xy * xy, b = (xv * yy - yv * xy) / det, c = (yv * xx - xv * xy) / det;
    return (x, y) => mv + b * (x - mx) + c * (y - my);
  };
  const lon = solve("lon"), lat = solve("lat");
  return (x, y) => [lon(x, y), lat(x, y)];
}

/** Join flat neighbours while the result stays convex. Polygons as lists of vertex numbers. */
function joinFlat(polys, verts) {
  const info = polys.map((p) => { const n = unit(newell(p.map((i) => verts[i]))); return { p, n, d: dot(n, verts[p[0]]) }; });
  let again = true;
  while (again) {
    again = false;
    const edges = new Map();
    info.forEach((f, fi) => f && f.p.forEach((a, i) => edges.set(`${a},${f.p[(i + 1) % f.p.length]}`, fi)));
    for (const [key, fi] of edges) {
      const [a, b] = key.split(",").map(Number), gi = edges.get(`${b},${a}`);
      const f = info[fi], g = gi === undefined ? null : info[gi];
      if (!f || !g || fi === gi || f.done === edges || g.done === edges) continue;
      if (dot(f.n, g.n) < 0.9998 || f.p.some((i) => Math.abs(dot(g.n, verts[i]) - g.d) > 0.06)) continue;
      const i = f.p.indexOf(a), j = g.p.indexOf(b);
      const fr = [...f.p.slice(i + 1), ...f.p.slice(0, i + 1)], gr = [...g.p.slice(j + 1), ...g.p.slice(0, j + 1)];
      // fr runs b ... a, gr runs a ... b.
      const ring = [...fr, ...gr.slice(1, -1)];
      if (new Set(ring).size !== ring.length) continue;
      const pts = ring.map((k) => verts[k]);
      const convex = pts.every((p, k) => { const q = pts[(k + 1) % pts.length], r = pts[(k + 2) % pts.length]; return dot(cross(sub(q, p), sub(r, q)), f.n) > -1e-3; });
      if (!convex) continue;
      const n = unit(newell(pts));
      info[fi] = { p: ring, n, d: dot(n, pts[0]), done: edges };
      info[gi] = null;
      f.done = g.done = edges;
      again = true;
    }
  }
  return info.filter(Boolean).map((f) => f.p);
}

const EPS = 0.02;
/** A BSP tree of { pts, n, role, shade }: { n, d, on: [faces], back, front }. */
function bsp(faces) {
  if (!faces.length) return null;
  // The plane, of a few tried, that splits least and stays balanced.
  let best = null;
  const tries = Math.min(faces.length, 40);
  for (let k = 0; k < tries; k++) {
    const f = faces[Math.floor((k * faces.length) / tries)], d = dot(f.n, f.pts[0]);
    let front = 0, back = 0, split = 0;
    for (const g of faces) {
      let lo = Infinity, hi = -Infinity;
      for (const p of g.pts) { const s = dot(f.n, p) - d; if (s < lo) lo = s; if (s > hi) hi = s; }
      if (hi > EPS && lo < -EPS) split++; else if (hi > EPS) front++; else if (lo < -EPS) back++;
    }
    const score = split * 6 + Math.abs(front - back);
    if (!best || score < best.score) best = { f, d, score };
  }
  const { n } = best.f, { d } = best, on = [], front = [], back = [];
  for (const g of faces) {
    const s = g.pts.map((p) => dot(n, p) - d);
    const hi = Math.max(...s), lo = Math.min(...s);
    if (g === best.f || (hi <= EPS && lo >= -EPS)) on.push(g);
    else if (lo >= -EPS) front.push(g);
    else if (hi <= EPS) back.push(g);
    else {
      const a = [], b = [];
      g.pts.forEach((p, i) => {
        const j = (i + 1) % g.pts.length, q = g.pts[j];
        if (s[i] >= -EPS) a.push(p);
        if (s[i] <= EPS) b.push(p);
        if ((s[i] > EPS && s[j] < -EPS) || (s[i] < -EPS && s[j] > EPS)) { const t = s[i] / (s[i] - s[j]), m = p.map((v, k) => v + (q[k] - v) * t); a.push(m); b.push(m); }
      });
      if (a.length > 2) front.push({ ...g, pts: a });
      if (b.length > 2) back.push({ ...g, pts: b });
    }
  }
  return { n, d, on, back: bsp(back), front: bsp(front) };
}

/* Heights seen from above, and the outlines of what stands above a height */
const CELL = 0.5;
function heights(tris) {
  const xs = tris.flatMap((t) => t.map((p) => p[0])), ys = tris.flatMap((t) => t.map((p) => p[1]));
  const x0 = Math.min(...xs) - 2, y0 = Math.min(...ys) - 2, w = Math.ceil((Math.max(...xs) + 2 - x0) / CELL), h = Math.ceil((Math.max(...ys) + 2 - y0) / CELL);
  const z = new Float32Array(w * h).fill(-99);
  for (const t of tris) {
    const p = t.map((q) => [(q[0] - x0) / CELL - 0.5, (q[1] - y0) / CELL - 0.5]);
    const den = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(...p.map((q) => q[1])))); y <= Math.min(h - 1, Math.floor(Math.max(...p.map((q) => q[1])))); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(...p.map((q) => q[0])))); x <= Math.min(w - 1, Math.floor(Math.max(...p.map((q) => q[0])))); x++) {
        const a = ((p[1][1] - p[2][1]) * (x - p[2][0]) + (p[2][0] - p[1][0]) * (y - p[2][1])) / den;
        const b = ((p[2][1] - p[0][1]) * (x - p[2][0]) + (p[0][0] - p[2][0]) * (y - p[2][1])) / den, c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        const v = a * t[0][2] + b * t[1][2] + c * t[2][2];
        if (v > z[y * w + x]) z[y * w + x] = v;
      }
  }
  return { x0, y0, w, h, z };
}
/** Outer rings (metres) of the cells above a height, small specks left out, corners kept to 0.6 m. */
function outlines({ x0, y0, w, h, z }, above, minArea = 12) {
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && z[y * w + x] > above;
  const next = new Map();
  const add = (a, b) => { const k = a.join(); (next.get(k) ?? next.set(k, []).get(k)).push(b); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) {
    if (!on(x, y - 1)) add([x, y], [x + 1, y]);
    if (!on(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
    if (!on(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
    if (!on(x - 1, y)) add([x, y + 1], [x, y]);
  }
  const rings = [];
  for (const [start, list] of next) while (list.length) {
    const ring = [start.split(",").map(Number)];
    let at = list.pop();
    while (at.join() !== start) { ring.push(at); const l = next.get(at.join()); at = l.pop(); }
    const area = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2 * CELL * CELL;
    if (area >= minArea) rings.push(ring);
  }
  const simple = (pts) => {
    const keep = (a, b) => {
      let far = 0, k = -1;
      const [ax, ay] = pts[a], [bx, by] = pts[b], l = Math.hypot(bx - ax, by - ay) || 1;
      for (let i = a + 1; i < b; i++) { const e = Math.abs((bx - ax) * (pts[i][1] - ay) - (by - ay) * (pts[i][0] - ax)) / l; if (e > far) { far = e; k = i; } }
      return far > 0.75 / CELL ? [...keep(a, k), ...keep(k, b)] : [a];
    };
    // From the two corners farthest apart, so neither is an accident of where the walk began.
    let m = 0;
    pts.forEach((p, i) => { if (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(pts[m][0] - pts[0][0], pts[m][1] - pts[0][1])) m = i; });
    pts = [...pts.slice(m), ...pts.slice(0, m)];
    let o = 0;
    pts.forEach((p, i) => { if (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(pts[o][0] - pts[0][0], pts[o][1] - pts[0][1])) o = i; });
    pts.push(pts[0]);
    return [...keep(0, o), ...keep(o, pts.length - 1)].map((i) => [x0 + pts[i][0] * CELL, y0 + pts[i][1] * CELL]);
  };
  return rings.map(simple).filter((r) => r.length > 2);
}

/* The models */
const files = await readdir(dir);
const loaded = new Map();
for (const f of files.filter((f) => f.endsWith(".json"))) {
  const j = JSON.parse(await readFile(`${dir}/${f}`, "utf8")), info = Array.isArray(j) ? j[0] : j;
  loaded.set(f.replace(".json", ""), { x: info.Centr_X_Ft, y: info.Centr_Y_Ft, lon: info.Centr_Lon, lat: info.Centr_Lat });
}
const toLonLat = fitGrid([...loaded.values()].filter((r) => r.lon));

const packUrl = new URL("data/cities/boston.json", root), listUrl = new URL("tools/landmarks/boston.json", root);
const pack = JSON.parse(await readFile(packUrl, "utf8")), list = JSON.parse(await readFile(listUrl, "utf8"));
const out = {};
for (const s of SPEC) {
  const lm = pack.landmarks.find((l) => l.name === s.name), entry = list.landmarks.find((l) => l.name === s.name);
  if (!lm || !entry) throw new Error(`no landmark "${s.name}"`);
  if (s.at) { [lm.lat, lm.lon] = s.at; entry.at = s.at; }
  const k = Math.cos((lm.lat * Math.PI) / 180) * M_LAT;
  const toRing = (r) => { const g = r.map(([x, y]) => [+(lm.lon + x / k).toFixed(7), +(lm.lat + y / M_LAT).toFixed(7)]); return [...g, g[0]]; };
  const put = (buildings) => { for (const o of [lm, entry]) { delete o.model; delete o.buildings; delete o.pin; delete o.neighbours; Object.assign(o, { model: s.model, buildings }); } };
  if (!s.parts) {
    put(s.buildings.map((b, i) => ({ id: `${s.model}-${i}`, h: b.h, base: 0, rings: [toRing(b.ring)] })));
    console.log(`${s.name}: by hand`);
    continue;
  }
  const verts = [], seen = new Map(), polys = [], tris = [];
  for (const id of s.parts) {
    const file = files.find((f) => f.startsWith(id) && f.endsWith(".obj"));
    if (!file) throw new Error(`${s.name}: no model ${id}`);
    const local = [];
    for (const line of (await readFile(`${dir}/${file}`, "utf8")).split("\n")) {
      const w = line.trim().split(/\s+/);
      if (w[0] === "v") {
        const [x, y, z] = w.slice(1, 4).map(Number), [lon, lat] = toLonLat(x, y);
        local.push([(lon - lm.lon) * k, (lat - lm.lat) * M_LAT, Math.max(0, (z - s.ground) * FT)].map((v) => Math.round(v * 50) / 50));
      } else if (w[0] === "f") {
        const p = w.slice(1).map((t) => local[parseInt(t, 10) - 1]);
        if (s.cut) {
          // Nothing across the line, nor the neighbour's own wall standing on it.
          const past = p.map(([x, y]) => s.cut[0] * x + s.cut[1] * y - s.cut[2]);
          if (past.some((d) => d > 0.4) || past.every((d) => d > -1.2)) continue;
        }
        const idx = p.map((q) => { const key = q.join(); if (!seen.has(key)) { seen.set(key, verts.length); verts.push(q); } return seen.get(key); });
        if (new Set(idx).size < 3 || Math.hypot(...newell(p)) < 0.02) continue;
        polys.push(idx);
        tris.push(p);
      }
    }
  }
  // Seen from the south at some tilt up to 60 degrees (leanFor's most), or from above.
  const shown = polys.filter((p) => { const n = unit(newell(p.map((i) => verts[i]))); return n[2] > 1e-3 || n[2] - 1.74 * n[1] > 1e-3; });
  const joined = joinFlat(shown, verts);
  const faces = joined.map((p) => {
    const pts = p.map((i) => verts[i]), n = unit(newell(pts));
    const c = pts.reduce((a, q) => a.map((v, i) => v + q[i] / pts.length), [0, 0, 0]);
    const gilt = (s.gilt ?? []).some(([x, y, r, from]) => Math.hypot(c[0] - x, c[1] - y) < r && c[2] > from);
    // Flat roofs are bright; a slope is shaded as a wall is, so domes and gables keep their form.
    return { pts, n, role: gilt ? "trim" : n[2] > 0.96 ? "roof" : "wall" };
  });
  // Flat roofs by height, 0 (the lowest) to 10: the share of all the flat roof that lies below.
  const flat = faces.filter((f) => f.role === "roof").map((f) => ({ f, z: f.pts[0][2], a: Math.hypot(...newell(f.pts)) }));
  const all = flat.reduce((t, r) => t + r.a, 0);
  for (const r of flat) r.f.level = Math.round(10 * flat.reduce((t, o) => t + (o.z < r.z - 0.3 ? o.a : o.z > r.z + 0.3 ? 0 : o.a / 2), 0) / all);
  const tree = bsp(faces);

  // Flattened: shared points in decimetres x 10, nodes [plane point and normal are its first face's], see mesh.mjs.
  const points = [], pointAt = new Map(), nodes = [];
  const point = (p) => { const q = p.map((v) => Math.round(v * 20)), key = q.join(); if (!pointAt.has(key)) { pointAt.set(key, points.length / 3); points.push(...q); } return pointAt.get(key); };
  let count = 0;
  const walk = (node) => {
    if (!node) return -1;
    const at = nodes.length;
    nodes.push(null);
    const on = node.on.map((f) => { count++; return [f.role === "wall" ? 0 : f.role === "trim" ? 1 : 2 + f.level, ...f.pts.map(point)]; });
    nodes[at] = [node.n.map((v) => Math.round(v * 1000)), walk(node.back), walk(node.front), ...on];
    return at;
  };
  walk(tree);
  out[s.model] = { points, nodes };

  // Footprints: the whole block at its usual roof height, and what stands well above it, for the
  // shadows, the glow and clearing the map's own building.
  const grid = heights(tris);
  const zs = [...grid.z].filter((z) => z > 1.5).sort((a, b) => a - b), usual = zs[Math.floor(zs.length / 2)], top = zs.at(-1);
  const buildings = outlines(grid, 1.5, 25).map((r, i) => ({ id: `${s.model}-${i}`, h: +usual.toFixed(1), base: 0, rings: [toRing(r)] }));
  for (let z = usual + 9, i = 0; z < top; z += Math.max(12, (top - usual) / 3), i++) {
    const highest = Math.min(top, z + Math.max(12, (top - usual) / 3));
    outlines(grid, z, 4).forEach((r, j) => buildings.push({ id: `${s.model}-top-${i}-${j}`, h: +highest.toFixed(1), base: 0, rings: [toRing(r)] }));
  }
  put(buildings);
  console.log(`${s.name}: ${polys.length} triangles, ${joined.length} joined, ${count} drawn, ${points.length / 3} points; roof ${usual.toFixed(1)} m, top ${top.toFixed(1)} m; x ${Math.min(...verts.map((v) => v[0])).toFixed(0)}..${Math.max(...verts.map((v) => v[0])).toFixed(0)} y ${Math.min(...verts.map((v) => v[1])).toFixed(0)}..${Math.max(...verts.map((v) => v[1])).toFixed(0)}; ${buildings.length} footprints`);
}

const text = `// Generated by tools/build-models-from-city.mjs from the City of Boston's 3D building models\n// (public domain, PDDL). Read by mesh.mjs.\nexport const BOSTON = {\n${Object.entries(out).map(([id, m]) => `"${id}":${JSON.stringify(m)}`).join(",\n")}\n};\n`;
await writeFile(new URL("scripts/models/boston.mjs", root), text);
await writeFile(packUrl, JSON.stringify(pack, null, 1) + "\n");
await writeFile(listUrl, JSON.stringify(list, null, 2) + "\n");
console.log(`scripts/models/boston.mjs: ${(text.length / 1024).toFixed(0)} KB`);
