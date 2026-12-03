// Landmark shapes stored as a BSP tree (tools/build-models-from-city.mjs): { points, nodes }.
// points: x, y, z in twentieths of a metre, one after another. nodes: [normal x 1000, the node behind
// its plane, the node in front of it (-1 for none), ...faces], a face being [role, ...points]:
// role 0 a wall or slope, 1 trim, 2 to 12 a flat roof, from the lowest to the highest.
// Pure: no Foundry.

/** A low flat roof is a fully lit wall's gold, a high one the palest: the levels read from above. */
const look = (role) => (role === 0 ? { role: "wall" } : role === 1 ? { role: "trim" }
  : role < 6 ? { role: "wall", shade: 0.8 + (role - 2) * 0.05 } : { role: "roof", shade: (role - 6) / 6 });

/** Its faces from the farthest to the nearest, seen at this lean, with their drawing order in layer. */
export function meshFaces({ points, nodes }, lean) {
  const faces = [];
  const pt = (i) => [points[i * 3] / 20, points[i * 3 + 1] / 20, points[i * 3 + 2] / 20];
  // The eye is toward (0, -lean, 1): the side of a plane away from it is drawn first.
  const walk = (at) => {
    if (at < 0) return;
    const [n, back, front, ...on] = nodes[at];
    const facing = n[2] - lean * n[1] >= 0;
    walk(facing ? back : front);
    for (const [role, ...idx] of on) faces.push({ ...look(role), layer: faces.length, pts: idx.map(pt) });
    walk(facing ? front : back);
  };
  walk(nodes.length ? 0 : -1);
  return faces;
}
