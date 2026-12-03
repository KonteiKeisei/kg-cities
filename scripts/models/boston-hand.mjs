// Boston landmarks built by hand: the city's 3D models have no Bunker Hill obelisk or Citgo sign, and
// Boston Garden came down in 1998. Metres around the landmark's own point: u along the angle given in
// landmarks.mjs, v to its left, z up. Every face has its place in the drawing order (layer). Pure: no Foundry.

const at = ([u, v], z) => [u, v, z];
const square = (half) => [[-half, -half], [half, -half], [half, half], [-half, half]];
/** Walls from one ring up to another of as many corners. */
const sides = (low, z0, high, z1, role, layer) => low.map((a, i) => {
  const j = (i + 1) % low.length;
  return { role, layer, pts: [at(a, z0), at(low[j], z0), at(high[j], z1), at(high[i], z1)] };
});
const top = (ring, z, role, layer, shade) => ({ role, layer, shade, pts: ring.map((p) => at(p, z)) });

/** Bunker Hill Monument (1843): the granite obelisk, 221 feet, 30 feet square at the foot and 15 at the top. */
export function bunkerHillFaces() {
  const foot = square(4.6), neck = square(2.3), step = square(7.5);
  return [
    ...sides(step, 0, step, 1.2, "wall", 0), top(step, 1.2, "wall", 1, 0.7),
    ...sides(foot, 1.2, neck, 63.5, "trim", 2),
    ...neck.map((a, i) => ({ role: "roof", layer: 3, pts: [at(a, 63.5), at(neck[(i + 1) % 4], 63.5), [0, 0, 67.4]] }))
  ];
}

/**
 * Boston Garden (1928) over North Station, its front on Causeway Street (the -v side). The place is the
 * site's; the size (112 by 60 m, the walls 24 m, the roof's crown 33 m) is an estimate from photographs.
 */
export function bostonGardenFaces() {
  const U = 56, V = 30, EAVE = 24, CROWN = 33, STATION = 8;
  const ring = [[-U, -V], [U, -V], [U, V], [-U, V]], faces = [...sides(ring, 0, ring, EAVE, "wall", 0)];
  // The arched roof, its ridge along u, in strips; the ends are closed up to it.
  const arc = Array.from({ length: 13 }, (_, i) => { const v = -V + (2 * V * i) / 12; return [v, EAVE + (CROWN - EAVE) * (1 - (v / V) ** 2)]; });
  for (let i = 0; i < 12; i++) {
    const [v0, z0] = arc[i], [v1, z1] = arc[i + 1];
    faces.push({ role: i > 9 ? "wall" : "roof", shade: i > 9 ? 0.7 + (11 - i) * 0.15 : 1 - Math.abs(i - 4) / 6, layer: 2, pts: [[-U, v0, z0], [U, v0, z0], [U, v1, z1], [-U, v1, z1]] });
  }
  for (const s of [-1, 1]) faces.push({ role: "wall", layer: 1, pts: (s > 0 ? arc.slice().reverse() : arc).map(([v, z]) => [s * U, v, z]) });
  // On the walls: the station's pale ground floors, the arena's tall windows, the cornice.
  const front = (u0, u1, z0, z1, role, shade) => faces.push({ role, shade, layer: 3, pts: [[u0, -V, z0], [u1, -V, z0], [u1, -V, z1], [u0, -V, z1]] });
  const west = (v0, v1, z0, z1, role, shade) => faces.push({ role, shade, layer: 3, pts: [[-U, v1, z0], [-U, v0, z0], [-U, v0, z1], [-U, v1, z1]] });
  front(-U, U, STATION, STATION + 1.2, "trim"); front(-U, U, EAVE - 1.5, EAVE, "trim");
  west(-V, V, STATION, STATION + 1.2, "trim"); west(-V, V, EAVE - 1.5, EAVE, "trim");
  for (let i = 0; i < 12; i++) { const u = -U + 6 + i * 9; front(u - 2.6, u + 2.6, STATION + 3, EAVE - 3.5, "wall", 0.12); front(u - 3, u + 3, 1, STATION - 2, "wall", 0.12); }
  for (let i = 0; i < 6; i++) { const v = -V + 7.5 + i * 9; west(v - 2.6, v + 2.6, STATION + 3, EAVE - 3.5, "wall", 0); }
  // The roof's ventilators along the ridge.
  for (let i = 0; i < 5; i++) {
    const u = -36 + i * 18, r = [[u - 2, -2], [u + 2, -2], [u + 2, 2], [u - 2, 2]];
    faces.push(...sides(r, CROWN - 0.1, r, CROWN + 2.5, "wall", 4), top(r, CROWN + 2.5, "trim", 5));
  }
  return faces;
}

/**
 * The Citgo sign (1965) on 660 Beacon Street: 60 by 60 feet, its top 43 m up, with the building under it.
 * The real one stands upright and faces west-southwest and east-northeast, a sliver from where the map is
 * seen: here it faces the building's south side and leans back 45 degrees, so it reads. u runs along the
 * sign, from the landmark's point at the building's front (its name is clear of the sign). ring: the building's outline in u, v.
 */
export function citgoSignFaces({ ring }) {
  const ROOF = 22, TOP = 43, HALF = 9.15, RISE = 12.94, FOOT = 8;
  const faces = [...sides(ring, 0, ring, ROOF, "wall", 0), top(ring, ROOF, "wall", 1, 0.75)];
  // On the sign: s from -1 to 1 along it, t from 0 at its foot to 1 at its top.
  const on = ([s, t]) => [s * HALF, FOOT + t * RISE, TOP - RISE + t * RISE];
  const put = (pts, role, shade, layer) => faces.push({ role, shade, layer, pts: pts.map(on) });
  for (const u of [-7, -2.4, 2.4, 7]) { const r = [[u - 0.4, FOOT], [u + 0.4, FOOT], [u + 0.4, FOOT + 0.8], [u - 0.4, FOOT + 0.8]]; faces.push(...sides(r, ROOF, r, TOP - RISE, "wall", 2)); }
  // Its lower edge, a metre thick.
  faces.push({ role: "trim", shade: 0, layer: 3, pts: [[-HALF, FOOT, TOP - RISE - 1], [HALF, FOOT, TOP - RISE - 1], [HALF, FOOT, TOP - RISE], [-HALF, FOOT, TOP - RISE]] });
  put([[-1, 0], [1, 0], [1, 1], [-1, 1]], "trim", 1, 3);
  // The triangle in its three shades, and the name under it.
  put([[-0.8, 0.32], [0.8, 0.32], [0, 0.93]], "wall", 0.7, 4);
  put([[-0.8, 0.32], [0, 0.32], [0, 0.93]], "wall", 0.35, 5);
  put([[-0.4, 0.32], [0.4, 0.32], [0, 0.625]], "wall", 0, 6);
  const bar = (s0, s1, t0, t1) => put([[s0, t0], [s1, t0], [s1, t1], [s0, t1]], "wall", 0, 4);
  const LOW = 0.07, HIGH = 0.25, W = 0.07, H = 0.035;
  const letter = (s, parts) => { for (const p of parts) bar(s + p[0], s + p[1], p[2], p[3]); };
  const L = [0, W, LOW, HIGH], R = [0.24, 0.24 + W, LOW, HIGH], T = [0, 0.31, HIGH - H, HIGH], B = [0, 0.31, LOW, LOW + H], M = [0.12, 0.12 + W, LOW, HIGH];
  letter(-0.8, [L, T, B]); letter(-0.5, [M]); letter(-0.26, [M, T]); letter(0.12, [L, T, B, [0.24, 0.31, LOW, 0.16], [0.15, 0.31, 0.14, 0.14 + H]]); letter(0.5, [L, R, T, B]);
  return faces;
}
