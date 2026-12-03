// Fenway Park as it stood in the 1980s, in metres around the landmark's point: x east, y north, z up.
// After "Fenway Park" by ZEKEROBERTSON (https://www.thingiverse.com/thing:2498812, CC BY): the open
// bowl, which parts are roofed, the raised press box and the light banks, rebuilt as a few hundred flat
// faces. Positions (field, infield, bullpens, roofs, light towers, foul poles) are from OpenStreetMap.
// Left out: the seats on top of the Green Monster (2003) and the lettering. Pure: no Foundry.

/** Round the bowl from the left field corner, behind home plate, to the right field corner: the
 * seats' first row, the front of the roof, the back of the roof, the street wall. roof: covered from
 * here to the next. */
const BOWL = [
  { seat: [-57, 69], front: [-64, 70], back: [-78, 71], wall: [-78.3, 73.3] },
  { seat: [-57, 50], front: [-77, 56], back: [-89, 64], wall: [-116.8, 70.7] },
  { seat: [-57, 32], front: [-80, 43], back: [-97, 42], wall: [-140.5, 38.1], roof: true },
  { seat: [-66, 16], front: [-94, 20], back: [-105, 29], wall: [-134.1, 20.7], roof: true },
  { seat: [-70, -10], front: [-98, -10], back: [-108, 0], wall: [-124.4, -5.1], roof: true },
  { seat: [-71, -30], front: [-95, -30], back: [-109, -31], wall: [-113.7, -34], roof: true },
  { seat: [-68, -37], front: [-83, -45], back: [-100, -58], wall: [-102.8, -63.3], roof: true },
  { seat: [-62, -41], front: [-74, -54], back: [-92, -82], wall: [-86.9, -106], roof: true, press: true },
  { seat: [-50, -42], front: [-59, -59], back: [-61, -79], wall: [-50, -92.5], roof: true, press: true },
  { seat: [-21, -36], front: [-30, -63], back: [-30, -76], wall: [-30, -85.2], roof: true },
  { seat: [0, -28], front: [3, -59], back: [-4, -73], wall: [-4, -75.7], roof: true },
  { seat: [20, -25], front: [15, -54], back: [20, -66], wall: [20, -67] },
  { seat: [38, -25], front: [40, -45], back: [45, -57], wall: [45, -57.8] },
  { seat: [50, -20], front: [70, -35], back: [84, -43], wall: [84, -43.6], roof: true },
  { seat: [60, -12], front: [80, -28], back: [104, -33], wall: [119.6, -30.6], roof: true },
  { seat: [66, 4], front: [86, -6], back: [108, -10], wall: [132.4, -14.3], roof: true },
  { seat: [66, 4], front: [84, 9], back: [103.1, 16.2], wall: [117.9, 21.2] }
];
/** The open bleachers, right field to dead centre: first row, last row. */
const BLEACHERS = [[[66, 4], [101, 16]], [[59, 26], [92.5, 38]], [[51, 48], [83, 66]], [[34, 58], [58, 71]], [[17, 68], [19, 72.5]]];
/** Everything inside the stands (the warning track shows round the grass). */
const TRACK = [[-57, 70], [17, 70], [17, 68], [51, 48], [66, 4], [60, -12], [50, -20], [38, -25], [20, -25], [0, -28], [-21, -36], [-50, -42], [-62, -41], [-68, -37], [-71, -30], [-70, -10], [-66, 16], [-57, 32]];
const GRASS = [[-65, -24], [-62, 16], [-51, 29], [-51, 63], [6, 63], [33, 48], [53, -5], [50, -12], [34, -17], [12, -19], [-21, -31], [-55, -35], [-61, -33], [-65, -26]];
const DIRT = [[-54, -29], [-50, -25], [-31, -25], [-28, -27], [-23, -27], [-14, -24], [-13, -10], [-15, -2], [-20, 7], [-27, 14], [-36, 17], [-45, 18], [-55, 15], [-58, 9], [-58, 1], [-56, -19], [-60, -23], [-60, -27], [-57, -29]];
const INFIELD = [[-55, -19], [-55, -1], [-51, 3], [-31, 3], [-28, 0], [-28, -20], [-31, -24], [-50, -24]];
/** Light towers: where, the height they rise from, and the way along their bank of lamps (degrees). */
const LIGHTS = [[-41, 73.5, 11, 0], [6, 73.5, 11, 0], [-80, 51, 10, 55], [-100, -7, 16, 90], [-38, -68, 16, 0], [23, -57, 10, 18], [85, 2, 16, 70]];

const WALL_TOP = 10, ROOF_FRONT = 15, ROOF_BACK = 16.5, SEAT_TOP = 9.5, MONSTER = 11.3, LAMPS = 34;

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const at = (p, z) => [p[0], p[1], z];
const upward = (pts) => {
  let a = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });
  return a < 0 ? pts.slice().reverse() : pts;
};
/** The part of a ring with lo <= n.p <= hi. */
function band(ring, n, lo, hi) {
  const cut = (pts, sign, limit) => pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length], d = (r) => sign * (n[0] * r[0] + n[1] * r[1] - limit), a = d(p), b = d(q);
    return [...(a >= 0 ? [p] : []), ...((a >= 0) !== (b >= 0) ? [lerp(p, q, a / (a - b))] : [])];
  });
  return cut(cut(ring, 1, lo), -1, hi);
}

/** All its faces. prism(ring, base, top, role) is landmarks.mjs's. layer: drawn before higher ones. */
export function fenwayFaces(prism) {
  const faces = [];
  const flat = (ring, layer, role, shade) => { if (ring.length > 2) faces.push({ role, shade, layer, pts: upward(ring).map((p) => at(p, 0)) }); };
  // A surface seen from above, and an upright wall from a to b facing the right of a -> b.
  const top = (pts, role, shade) => faces.push({ role, ...(shade === undefined ? {} : { shade }), pts: upward(pts) });
  const wall = (a, b, z0, z1, role = "wall", shade) => faces.push({ role, ...(shade === undefined ? {} : { shade }), pts: [at(a, z0), at(b, z0), at(b, z1), at(a, z1)] });

  // The ground under the stands, so nothing of the street shows between them.
  flat([...BOWL.map((s) => s.wall), [103.1, 16.2], [82.7, 71], [19.1, 73.5]], -7, "wall", 0.3);
  // The field: dark grass in mown stripes, the infield and the warning track in clay.
  flat(TRACK, -6, "wall", 0.62);
  const d = Math.SQRT1_2;
  for (let s = -80, i = 0; s < 80; s += 6, i++) flat(band(GRASS, [d, -d], s, s + 6), -5, "wall", i % 2 ? 0.16 : 0.02);
  flat(DIRT, -4, "wall", 0.75);
  flat(INFIELD, -3, "wall", 0.1);
  flat(Array.from({ length: 10 }, (_, i) => [-42 + 2.9 * Math.cos(i * Math.PI / 5), -11.5 + 2.9 * Math.sin(i * Math.PI / 5)]), -2, "wall", 0.75);

  // The stands.
  for (let i = 0; i + 1 < BOWL.length; i++) {
    const a = BOWL[i], b = BOWL[i + 1];
    wall(a.wall, b.wall, 0, WALL_TOP);
    top([at(a.wall, WALL_TOP), at(b.wall, WALL_TOP), at(b.back, WALL_TOP), at(a.back, WALL_TOP)], "wall", 0.5);
    // Seats rise from the rail to the back wall, in three banks with a walkway's change of tone.
    for (const [t0, t1, shade] of [[0, 0.3, 0.72], [0.3, 0.65, 0.55], [0.65, 1, 0.4]]) {
      const row = (s, t) => at(lerp(s.seat, s.front, t), 1 + (SEAT_TOP - 1) * t);
      top([row(a, t0), row(b, t0), row(b, t1), row(a, t1)], "wall", shade);
    }
    // The back rows: in the dark under a roof, else open to the sky.
    top([at(a.front, SEAT_TOP), at(b.front, SEAT_TOP), at(b.back, WALL_TOP), at(a.back, WALL_TOP)], "wall", a.roof ? 0.12 : 0.62);
    if (!a.roof) continue;
    const lift = a.press ? 4 : 0;
    top([at(a.front, ROOF_FRONT + lift), at(b.front, ROOF_FRONT + lift), at(b.back, ROOF_BACK + lift), at(a.back, ROOF_BACK + lift)], "roof", a.press ? 1 : 0.3);
    wall(b.front, a.front, ROOF_FRONT - 2.5, ROOF_FRONT + lift, "trim");
    wall(a.back, b.back, WALL_TOP, ROOF_BACK + lift);
  }
  for (let i = 0; i + 1 < BLEACHERS.length; i++) {
    const [a0, a1] = BLEACHERS[i], [b0, b1] = BLEACHERS[i + 1];
    wall(b0, a0, 0, 2);
    for (const [t0, t1, shade] of [[0, 0.5, 0.72], [0.5, 1, 0.52]]) top([at(lerp(a0, a1, t0), 2 + 8 * t0), at(lerp(b0, b1, t0), 2 + 8 * t0), at(lerp(b0, b1, t1), 2 + 8 * t1), at(lerp(a0, a1, t1), 2 + 8 * t1)], "wall", shade);
  }
  // The bullpens' low fence in front of them, and the message board over centre field.
  faces.push(...prism([[43.5, 37], [44.5, 37.4], [59, -3], [58, -3.4]], 0, 1.6, "trim"));
  faces.push(...prism([[62, 70], [63, 72], [84, 64.5], [83, 62.5]], 9, 19, "wall"));

  // The Green Monster: the tall plain wall in left field, its hand-run scoreboard at the foot.
  faces.push(...prism([[-57, 70], [17, 70], [17, 73.3], [-57, 73.3]], 0, MONSTER).map((f) => (f.role === "wall" ? { ...f, shade: 0.28 } : f)));
  faces.push({ role: "trim", shade: 0.35, layer: 1, pts: [[-41, 69.9, 0.8], [-8, 69.9, 0.8], [-8, 69.9, 5], [-41, 69.9, 5]] });

  // Foul poles (Fisk's and Pesky's) and the seven light towers.
  for (const [x, y, h] of [[-57, 69, 20], [36, -23, 12]]) faces.push(...prism([[x - 0.35, y - 0.35], [x + 0.35, y - 0.35], [x + 0.35, y + 0.35], [x - 0.35, y + 0.35]], 0, h, "trim"));
  for (const [x, y, base, angle] of LIGHTS) {
    const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180);
    const slab = (w, t) => [[-w, -t], [w, -t], [w, t], [-w, t]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
    faces.push(...prism(slab(0.8, 0.8), base, LAMPS - 6), ...prism(slab(6, 0.9), LAMPS - 6, LAMPS, "trim"));
  }
  return faces;
}
