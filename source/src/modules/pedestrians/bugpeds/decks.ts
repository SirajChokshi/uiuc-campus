
const HIGHEST = 5, STEP = 0.3, HEAD = 1.7;
const REACH = 60;

export function* carryDecks(v: ArrayLike<number>, idx: ArrayLike<number>, ox: number, oy: number, oz: number, low: Float32Array, cells: readonly number[],
  W: number, cell: number, x0: number, z0: number, rise: number, base: (i: number, j: number) => number, skip?: (x: number, z: number) => boolean): Generator<void, number[]> {
  const N = [1, -1, W, -W], H = low.length / W, added: number[] = [], seeds: number[] = [];
  let hi = -Infinity, lo = Infinity, i0 = W, i1 = 0, j0 = H, j1 = 0;
  for (const k of cells) {
    const i = k % W, j = (k - i) / W, y = low[k];
    if (y < base(i, j) + rise - 1) continue;
    for (const o of N) {
      const m = k + o;
      if (low[m] !== Infinity) continue;
      const u = m % W, w = (m - u) / W;
      if (y <= base(u, w) + rise - 0.05) continue;
      seeds.push(k); hi = Math.max(hi, y); lo = Math.min(lo, y);
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      break;
    }
  }
  if (!seeds.length) return added;
  const M = Math.round(REACH / cell), ceil = hi + 1, floor = lo - 1;
  i0 = Math.max(1, i0 - M); i1 = Math.min(W - 2, i1 + M); j0 = Math.max(1, j0 - M); j1 = Math.min(H - 2, j1 + M);
  const w = i1 - i0 + 1, h = j1 - j0 + 1;
  const A = new Float32Array(w * h).fill(Infinity), B = new Float32Array(w * h).fill(Infinity), faces: number[] = [];
  const raster = (t: number, second: boolean) => {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ay = v[a + 1] + oy, uy = v[b + 1] - v[a + 1], wy = v[c + 1] - v[a + 1];
    const ax = v[a] + ox - x0, az = v[a + 2] + oz - z0, ux = v[b] - v[a], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wz = v[c + 2] - v[a + 2];
    const p0 = Math.max(i0, Math.ceil((ax + Math.min(0, ux, wx)) / cell - 0.5)), p1 = Math.min(i1, Math.floor((ax + Math.max(0, ux, wx)) / cell - 0.5));
    const q0 = Math.max(j0, Math.ceil((az + Math.min(0, uz, wz)) / cell - 0.5)), q1 = Math.min(j1, Math.floor((az + Math.max(0, uz, wz)) / cell - 0.5));
    if (p0 > p1 || q0 > q1) return 0;
    const inv = 1 / (ux * wz - uz * wx);
    for (let j = q0; j <= q1; j++) for (let i = p0; i <= p1; i++) {
      if (low[i + j * W] !== Infinity) continue;
      const k = i - i0 + (j - j0) * w;
      if (second && A[k] === Infinity) continue;
      const px = (i + 0.5) * cell - ax, pz = (j + 0.5) * cell - az, s = (px * wz - pz * wx) * inv, r = (ux * pz - uz * px) * inv;
      if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
      const y = ay + uy * s + wy * r;
      if (second) { if (y > A[k] + 0.05 && y <= A[k] + HEAD && y < B[k]) B[k] = y; continue; }
      if (y > ceil || y < floor || y >= A[k]) continue;
      const g = base(i, j);
      if (y > g + rise - 0.5 && y <= g + HIGHEST) { A[k] = y; any = true; }
    }
    return 20 + (p1 - p0) * (q1 - q0);
  };
  let work = 0, any = false;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    if ((work += 2) > 15000) { work = 0; yield; }
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ya = v[a + 1] + oy, yb = v[b + 1] + oy, yc = v[c + 1] + oy;
    const top = Math.max(ya, yb, yc), bot = Math.min(ya, yb, yc);
    if (top < floor || bot > ceil + HEAD) continue;
    const ux = v[b] - v[a], uy = yb - ya, uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = yc - ya, wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (Math.abs(ny) < 0.02 || ny * ny < 0.5 * (nx * nx + ny * ny + nz * nz)) continue;
    faces.push(t);
    if (bot <= ceil) work += raster(t, false);
  }
  if (!any) return added;
  for (const t of faces) if ((work += 2 + raster(t, true)) > 15000) { work = 0; yield; }
  const open = seeds.slice();
  for (let n = 0; n < open.length; n++) {
    if ((work += 20) > 15000) { work = 0; yield; }
    const k = open[n], y = low[k];
    for (const o of N) {
      const m = k + o;
      if (low[m] !== Infinity) continue;
      const i = m % W, j = (m - i) / W;
      if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      const q = i - i0 + (j - j0) * w;
      let t = A[q];
      if (t === Infinity) continue;
      if (B[q] !== Infinity) { if (B[q] - t > 0.6) continue; t = B[q]; }
      if (Math.abs(t - y) > STEP) continue;
      if (skip?.(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) { A[q] = Infinity; continue; }
      low[m] = t; open.push(m); added.push(m);
    }
  }
  return added;
}
