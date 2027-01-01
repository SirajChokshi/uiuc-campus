


export const OCC = 9;

const BINS = 180;
const SLAB = 0.7;
const LEAST = 6;
const MOST = 96;

let grid = new Float32Array(4096), solid = new Uint8Array(4096);
interface Found { area: number; i?: number; t?: number[] }
interface Dir { nx: number; nz: number; w: number; list: number[] }

export function findWalls(T: Float32Array, n: number, out: number[], { merge = true, least = LEAST, most = MOST } = {}) {
  const found: Found[] = [];
  const keep = (i: number, area: number) => found.push({ area, i });

  const m = merge ? n : 0, nb = merge ? BINS : 0;
  const bin = new Int16Array(m).fill(-1), off = new Float32Array(m), area = new Float32Array(m);
  const weight = new Float64Array(nb), sx = new Float64Array(nb), sz = new Float64Array(nb);
  for (let i = 0; i < n; i++) {
    const o = i * 9, ax = T[o], ay = T[o + 1], az = T[o + 2];
    const ux = T[o + 3] - ax, uy = T[o + 4] - ay, uz = T[o + 5] - az, vx = T[o + 6] - ax, vy = T[o + 7] - ay, vz = T[o + 8] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l2 = nx * nx + ny * ny + nz * nz;
    if (l2 < 0.01) continue;
    const l = Math.sqrt(l2), a = l / 2;
    if (merge && ny * ny < 0.02 * l2) {
      const h = Math.sqrt(nx * nx + nz * nz), dx = nx / h, dz = nz / h;
      const b = Math.min(BINS - 1, ((Math.atan2(dz, dx) / (2 * Math.PI) + 0.5) * BINS) | 0);
      bin[i] = b; area[i] = a; weight[b] += a; sx[b] += nx; sz[b] += nz;
    } else if (a >= least && (ny > 0 || !merge)) keep(i, a);
  }

  if (merge) {
    const owner = new Int16Array(BINS).fill(-1), order: number[] = [];
    for (let b = 0; b < BINS; b++) if (weight[b] > 0) order.push(b);
    order.sort((p, q) => weight[q] - weight[p]);
    const dirs: Dir[] = [];
    for (const b of order) {
      if (owner[b] >= 0) continue;
      const l = Math.hypot(sx[b], sz[b]), d = dirs.length;
      let w = 0;
      for (const k of [b, (b + 1) % BINS, (b + BINS - 1) % BINS]) if (owner[k] < 0) { owner[k] = d; w += weight[k]; }
      dirs.push({ nx: sx[b] / l, nz: sz[b] / l, w, list: [] });
    }
    for (let i = 0; i < n; i++) {
      if (bin[i] < 0) continue;
      const D = dirs[owner[bin[i]]];
      if (D.w < least * 2) { if (area[i] >= least) keep(i, area[i]); continue; }
      const o = i * 9;
      off[i] = ((T[o] + T[o + 3] + T[o + 6]) * D.nx + (T[o + 2] + T[o + 5] + T[o + 8]) * D.nz) / 3;
      D.list.push(i);
    }
    for (const D of dirs) {
      if (!D.list.length) continue;
      const L = D.list.sort((p, q) => off[q] - off[p]);
      for (let s = 0; s < L.length;) {
        let e = s, a = 0;
        const front = off[L[s]];
        while (e < L.length && front - off[L[e]] <= SLAB) a += area[L[e++]];
        if (a >= least * 1.5) slab(T, L, s, e, off, area, D, least, found);
        s = e;
      }
    }
  }
  found.sort((p, q) => q.area - p.area);
  let k = 0;
  for (const f of found) {
    if (k >= most) break;
    if (f.t) for (let i = 0; i < f.t.length; i++) out.push(f.t[i]);
    else for (let i = 0; i < 9; i++) out.push(T[f.i! * 9 + i]);
    k++;
  }
}

function slab(T: Float32Array, L: number[], s: number, e: number, off: Float32Array, area: Float32Array, D: Dir, least: number, found: Found[]) {
  if (e - s <= 4) {
    for (let j = s; j < e; j++) if (area[L[j]] >= least) found.push({ area: area[L[j]], i: L[j] });
    return;
  }
  const nx = D.nx, nz = D.nz, rx = nz, rz = -nx;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, total = 0;
  for (let j = s; j < e; j++) {
    const o = L[j] * 9; total += area[L[j]];
    for (let k = 0; k < 9; k += 3) {
      const u = T[o + k] * rx + T[o + k + 2] * rz, v = T[o + k + 1];
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
  }
  const cell = Math.max(0.5, Math.max(u1 - u0, v1 - v0) / 160), inv = 1 / cell;
  const W = Math.max(1, Math.ceil((u1 - u0) * inv)), H = Math.max(1, Math.ceil((v1 - v0) * inv));
  if (W * H > grid.length) { grid = new Float32Array(W * H * 2); solid = new Uint8Array(W * H * 2); }
  grid.fill(0, 0, W * H);
  let back = off[L[s]], acc = 0;
  for (let j = s; j < e; j++) { acc += area[L[j]]; back = off[L[j]]; if (acc >= total * 0.97) break; }

  const full = cell * cell;
  for (let j = s; j < e; j++) {
    const o = L[j] * 9;
    const ax = (T[o] * rx + T[o + 2] * rz - u0) * inv, ay = (T[o + 1] - v0) * inv;
    const bx = (T[o + 3] * rx + T[o + 5] * rz - u0) * inv, by = (T[o + 4] - v0) * inv;
    const cx = (T[o + 6] * rx + T[o + 8] * rz - u0) * inv, cy = (T[o + 7] - v0) * inv;
    const x0 = Math.max(0, Math.min(ax, bx, cx) | 0), x1 = Math.min(W - 1, Math.max(ax, bx, cx) | 0);
    const y0 = Math.max(0, Math.min(ay, by, cy) | 0), y1 = Math.min(H - 1, Math.max(ay, by, cy) | 0);
    if (x0 === x1 && y0 === y1) { grid[y0 * W + x0] += area[L[j]] / full; continue; }
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-6) continue;
    const sg = det > 0 ? 1 : -1;
    const e0x = (ay - by) * sg, e0y = (bx - ax) * sg, e1x = (by - cy) * sg, e1y = (cx - bx) * sg, e2x = (cy - ay) * sg, e2y = (ax - cx) * sg;
    const sx0 = x0 + 0.25, sy0 = y0 + 0.25;
    let r0 = e0x * (sx0 - ax) + e0y * (sy0 - ay), r1 = e1x * (sx0 - bx) + e1y * (sy0 - by), r2 = e2x * (sx0 - cx) + e2y * (sy0 - cy);
    for (let y = y0; y <= y1; y++) for (let h = 0; h < 2; h++) {
      let a = r0, b = r1, c = r2;
      for (let i = y * W + x0, end = y * W + x1; i <= end; i++) {
        if (a >= 0 && b >= 0 && c >= 0) grid[i] += 0.25;
        a += e0x * 0.5; b += e1x * 0.5; c += e2x * 0.5;
        if (a >= 0 && b >= 0 && c >= 0) grid[i] += 0.25;
        a += e0x * 0.5; b += e1x * 0.5; c += e2x * 0.5;
      }
      r0 += e0y * 0.5; r1 += e1y * 0.5; r2 += e2y * 0.5;
    }
  }
  for (let i = 0; i < W * H; i++) solid[i] = grid[i] >= 0.74 ? 1 : 0;

  const minCells = Math.ceil(least / full);
  const put = (t: number[], u: number, v: number) => { const a = u0 + u * cell; t.push(rx * a + nx * back, v0 + v * cell, rz * a + nz * back); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!solid[y * W + x]) continue;
    let w = 1; while (x + w < W && solid[y * W + x + w]) w++;
    let h = 1;
    grow: for (; y + h < H; h++) for (let i = 0; i < w; i++) if (!solid[(y + h) * W + x + i]) break grow;
    if (w * h < minCells) {
      let h2 = 1; while (y + h2 < H && solid[(y + h2) * W + x]) h2++;
      let w2 = 1;
      wide: for (; w2 < w; w2++) for (let i = 0; i < h2; i++) if (!solid[(y + i) * W + x + w2]) break wide;
      if (w2 * h2 > w * h) { w = w2; h = h2; }
    }
    for (let i = 0; i < h; i++) solid.fill(0, (y + i) * W + x, (y + i) * W + x + w);
    if (w * h >= minCells && w * cell >= 1 && h * cell >= 1) {
      const t: number[] = [];
      put(t, x, y); put(t, x + w, y); put(t, x + w, y + h);
      put(t, x, y); put(t, x + w, y + h); put(t, x, y + h);
      found.push({ area: w * h * full, t });
    }
    x += w - 1;
  }
}
