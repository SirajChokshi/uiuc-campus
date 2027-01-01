// Keeps the blend of a landmark to the depths the landmark has in each tile, as e17b2badd does for all scenery.
// The fourth value of each tile stays free for the depth repair.

const NEAR = 0.2, PAD = 1, EDGE_TILE = 12;

const grow = (b, x0, y0, z0, x1, y1, z1) => {
  if (x0 < b[0]) b[0] = x0; if (y0 < b[1]) b[1] = y0; if (z0 < b[2]) b[2] = z0;
  if (x1 > b[3]) b[3] = x1; if (y1 > b[4]) b[4] = y1; if (z1 > b[5]) b[5] = z1;
};
const volume = (x, y, z) => Math.max(x, 0.5) * Math.max(y, 0.5) * Math.max(z, 0.5);
const sizeOf = (b) => volume(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
/** Adds a box, joined to another only where that adds little empty space. */
export function addBox(list, b, most) {
  const own = sizeOf(b);
  let best = -1, cost = Infinity;
  for (let i = list.length - 1; i >= 0; i--) {
    const q = list[i];
    const c = volume(Math.max(q[3], b[3]) - Math.min(q[0], b[0]), Math.max(q[4], b[4]) - Math.min(q[1], b[1]), Math.max(q[5], b[5]) - Math.min(q[2], b[2])) - sizeOf(q) - own;
    if (c < cost) { cost = c; best = i; }
    if (c <= 0) break;
  }
  const q = list[best];
  if (q && (list.length >= most || (cost <= 0.25 * (sizeOf(q) + own) && Math.max(q[3], b[3]) - Math.min(q[0], b[0]) < EDGE_TILE * 2 && Math.max(q[5], b[5]) - Math.min(q[2], b[2]) < EDGE_TILE * 2))) grow(q, b[0], b[1], b[2], b[3], b[4], b[5]);
  else list.push(b.slice());
}
/** Returns (m, v, lo, hi, w) => marks the tiles of `grid` over the depths of the box in each. */
export function depthMark(grid, GW, GH) {
  const C = new Float64Array(24), D = new Float64Array(8);
  const span = { a: 0, b: 0, c: 0, d: 0, z0: 0, z1: 0 };
  const J = new Float64Array(9), eye = new Float64Array(3), ray = new Float64Array(3), cut = { a: 0, b: 0 };
  let rays = false, t0 = 0, t1 = 0;
  /** Solves for the eye and for the rays through the corners of tiles. */
  const solve = (m) => {
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[3], h = m[7], i = m[11];
    J[0] = e * i - f * h; J[1] = c * h - b * i; J[2] = b * f - c * e;
    J[3] = f * g - d * i; J[4] = a * i - c * g; J[5] = c * d - a * f;
    J[6] = d * h - e * g; J[7] = b * g - a * h; J[8] = a * e - b * d;
    const det = a * J[0] + b * J[3] + c * J[6];
    rays = Math.abs(det) > 1e-12;
    if (!rays) return;
    for (let k = 0; k < 9; k++) J[k] /= det;
    for (let k = 0; k < 3; k++) eye[k] = -(J[k * 3] * m[12] + J[k * 3 + 1] * m[13] + J[k * 3 + 2] * m[14]);
  };
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-12) return o >= lo && o <= hi;
    const u = (lo - o) / d, v = (hi - o) / d;
    cut.a = Math.max(cut.a, Math.min(u, v)); cut.b = Math.min(cut.b, Math.max(u, v));
    return cut.a <= cut.b;
  };
  const reach = (z) => { if (z < t0) t0 = z; if (z > t1) t1 = z; };
  /** The depths of the box inside one tile, in t0 and t1. False when the box misses it. */
  const depthIn = (x, y, v, lo, hi) => {
    const x0 = (x / GW) * 2 - 1, x1 = ((x + 1) / GW) * 2 - 1, y0 = 1 - ((y + 1) / GH) * 2, y1 = 1 - (y / GH) * 2;
    t0 = 1e9; t1 = -1e9;
    for (let k = 0; k < 8; k++) for (let e = 1; e < 8; e <<= 1) {
      if (k & e) continue;
      const i = k * 3, j = (k | e) * 3, w = C[i + 2], dw = C[j + 2] - w, dx = C[j] - C[i], dy = C[j + 1] - C[i + 1];
      cut.a = 0; cut.b = 1;
      if (!slab(w, dw, NEAR, 1e30) || !slab(C[i] - x0 * w, dx - x0 * dw, 0, 1e30) || !slab(x1 * w - C[i], x1 * dw - dx, 0, 1e30)
        || !slab(C[i + 1] - y0 * w, dy - y0 * dw, 0, 1e30) || !slab(y1 * w - C[i + 1], y1 * dw - dy, 0, 1e30)) continue;
      const dz = D[k | e] - D[k];
      reach(D[k] + dz * cut.a); reach(D[k] + dz * cut.b);
    }
    if (!rays) { if (t1 < t0) { t0 = span.z0; t1 = span.z1; } return true; }
    for (let k = 0; k < 4; k++) {
      const sx = k & 1 ? x1 : x0, sy = k & 2 ? y1 : y0;
      for (let n = 0; n < 3; n++) ray[n] = J[n * 3] * sx + J[n * 3 + 1] * sy + J[n * 3 + 2];
      cut.a = NEAR; cut.b = 1e9;
      if (!slab(eye[0], ray[0], lo[0], hi[0]) || !slab(eye[1], ray[1], lo[1], hi[1]) || !slab(eye[2], ray[2], lo[2], hi[2])) continue;
      const z = -(v[2] * eye[0] + v[6] * eye[1] + v[10] * eye[2] + v[14]), dz = -(v[2] * ray[0] + v[6] * ray[1] + v[10] * ray[2]);
      reach(z + dz * cut.a); reach(z + dz * cut.b);
    }
    return t1 >= t0;
  };
  /** The tiles a box covers, in `span`. False when it covers none. */
  const tiles = (m, v, lo, hi) => {
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1, z0 = 1e9, z1 = 0;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2];
      const d = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
      z0 = Math.min(z0, d); z1 = Math.max(z1, d);
      D[k] = d;
      C[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      C[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      C[k * 3 + 2] = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (C[k * 3 + 2] < NEAR) continue;
      const sx = C[k * 3] / C[k * 3 + 2], sy = C[k * 3 + 1] / C[k * 3 + 2];
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    if (x1 < x0) return false;
    // Edges that cross the near plane, as the ground under the eye does.
    for (let k = 0; k < 8; k++) for (let e = 1; e < 8; e <<= 1) {
      if (k & e) continue;
      const i = k * 3, j = (k | e) * 3, a = C[i + 2], b = C[j + 2];
      if ((a < NEAR) === (b < NEAR)) continue;
      const t = (NEAR - a) / (b - a), sx = (C[i] + (C[j] - C[i]) * t) / NEAR, sy = (C[i + 1] + (C[j + 1] - C[i + 1]) * t) / NEAR;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return false;
    span.a = Math.max(0, Math.floor((x0 + 1) * 0.5 * GW)); span.b = Math.min(GW - 1, Math.floor((x1 + 1) * 0.5 * GW));
    span.c = Math.max(0, Math.floor((1 - y1) * 0.5 * GH)); span.d = Math.min(GH - 1, Math.floor((1 - y0) * 0.5 * GH));
    span.z0 = z0; span.z1 = z1;
    return true;
  };
  return (m, v, lo, hi, w) => {
    if (!tiles(m, v, lo, hi)) return;
    const { a, b, c, d, z0, z1 } = span, one = a === b && c === d;
    if (!one) solve(m);
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
      if (one) { t0 = z0; t1 = z1; } else if (!depthIn(x, y, v, lo, hi)) continue;
      const o = (y * GW + x) * 4;
      grid[o] = Math.min(grid[o], Math.max(0, t0 - PAD)); grid[o + 1] = Math.max(grid[o + 1], t1 + PAD); grid[o + 2] = Math.min(grid[o + 2], w);
    }
  };
}

/** Before the depth repair wraps B. */
export function landmarkDepth(B, GW, GH) {
  const mark = B.mark, own = depthMark(B.grid, GW, GH);
  B.mark = function (m, v, lo, hi, w, open, ...rest) {
    if (!B.landmarkKeys?.size || !B.landmarkKeys.has(`${lo[0]},${lo[1]},${lo[2]},${hi[0]},${hi[1]},${hi[2]}`)) return mark.call(this, m, v, lo, hi, w, open, ...rest);
    own(m, v, lo, hi, w);
  };
}
