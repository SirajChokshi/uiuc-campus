// Which parts of a dapple map can shade anything the eye sees. A tile matters only along its beam, from the crown
// down to the ground. Ground and crown heights come from the tree records the composer reads.

const REC = 20, CELL = 32;
const key = (i, j) => (i + 4096) * 8192 + (j + 4096);

/** Heights of ground and crowns over the map, bucketed. `recs` is trees.bin, `models` stamps.models. */
export function heights(recs, models) {
  const dv = new DataView(recs.buffer, recs.byteOffset, recs.byteLength), cells = new Map();
  for (let o = 0; o + REC <= recs.byteLength; o += REC) {
    const m = models[dv.getUint16(o + 12, true)]; if (!m) continue;
    const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true), sv = dv.getUint16(o + 18, true) / 4096;
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL)), top = y + (m[0] + m[2]) * sv;
    const c = cells.get(k);
    if (!c) cells.set(k, [y, y, top]); else { if (y < c[0]) c[0] = y; if (y > c[1]) c[1] = y; if (top > c[2]) c[2] = top; }
  }
  return {
    /** [lowest ground, highest ground, highest crown] within r of (x, z), or null without trees. */
    near(x, z, r) {
      let lo = Infinity, hi = -Infinity, top = -Infinity;
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
        const c = cells.get(key(i, j)); if (!c) continue;
        if (c[0] < lo) lo = c[0]; if (c[1] > hi) hi = c[1]; if (c[2] > top) top = c[2];
      }
      return lo <= hi ? [lo, hi, top] : null;
    },
  };
}

/**
 * The region the eye can see dapple in. Dapple ends at view depth `reach`, so corners of the view lie further off
 * than that. `view` is { f: forward, k: distance over depth at a corner, c: cosine of the half diagonal } or null.
 * `turn`: degrees the view may turn before the region is judged again.
 */
export function sight(eye, reach, view, slack, core = 1, turn = 0) {
  const k = view ? view.k : 1.45, c = view ? Math.cos(Math.min(Math.PI, Math.acos(view.c) + (turn * Math.PI) / 180)) : -1;
  const R = { eye: [...eye], reach, far: reach * k + slack, near: reach + slack, slack, view, core };
  /** Whether a point at offset (x, y, z) from the eye, padded by `pad`, can be seen. */
  R.sees = (x, y, z, pad) => {
    const d = Math.sqrt(x * x + y * y + z * z);
    if (d - pad > R.far) return false;
    if (!view || d - pad <= reach * core + slack) return true;
    const along = x * view.f[0] + y * view.f[1] + z * view.f[2];
    if (along - pad > reach + slack) return false;
    return along + pad * 1.5 >= d * c;
  };
  return R;
}

/** View cone from a frame's view and projection matrices. */
export function viewOf(f) {
  if (!f?.view || !f.proj || !(f.proj[0] > 0) || !(f.proj[5] > 0)) return null;
  const tx = 1 / f.proj[0], ty = 1 / f.proj[5], k = Math.sqrt(1 + tx * tx + ty * ty);
  return { f: [-f.view[2], -f.view[6], -f.view[10]], k: Math.min(k, 2), c: 1 / k };
}

/**
 * Least distance from the eye to the stretch of beam through light-space point (u, v) between depths d0 and d1,
 * or Infinity when none of it can be seen. `pad` widens the beam.
 */
export function along(B, u, v, d0, d1, R, pad) {
  const { X, Y, Z } = B, e = R.eye;
  const ox = X[0] * u + Y[0] * v - e[0], oy = X[1] * u + Y[1] * v - e[1], oz = X[2] * u + Y[2] * v - e[2];
  // Offset at depth d is o - Z d.
  const mid = ox * Z[0] + oy * Z[1] + oz * Z[2];
  const t = Math.min(d1, Math.max(d0, mid));
  const px = ox - Z[0] * t, py = oy - Z[1] * t, pz = oz - Z[2] * t, best = Math.sqrt(px * px + py * py + pz * pz);
  if (best - pad > R.far) return Infinity;
  if (R.sees(px, py, pz, pad)) return best;
  if (!R.view) return Infinity;
  // The nearest point may lie behind the eye while a later one is in view.
  const half = Math.sqrt(Math.max(0, (R.far + pad) ** 2 - (ox * ox + oy * oy + oz * oz - mid * mid)));
  const a = Math.max(d0, mid - half), b = Math.min(d1, mid + half);
  for (let i = 0; i <= 4; i++) {
    const s = a + ((b - a) * i) / 4, x = ox - Z[0] * s, y = oy - Z[1] * s, z = oz - Z[2] * s;
    if (R.sees(x, y, z, pad + (b - a) / 8)) return Math.sqrt(x * x + y * y + z * z);
  }
  return Infinity;
}

/** Depth along the beam at which the beam through (u, v) is at height y. */
export const depthAt = (B, u, v, y) => (B.X[1] * u + B.Y[1] * v - y) / Math.max(B.Z[1], 0.05);
