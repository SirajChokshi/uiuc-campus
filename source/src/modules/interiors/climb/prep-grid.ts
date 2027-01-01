import type { Polygon, XZ } from '../../../core/data.ts';
import type { Grid } from '../geom.ts';

const LO = 1 - 1e-9, HI = 1 + 1e-9;

export function alongSeg(px: number, pz: number, ax: number, az: number, dx: number, dz: number) {
  const l2 = dx * dx + dz * dz;
  return l2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
}

export function farther(px: number, pz: number, a: XZ, b: XZ, r: number) {
  const ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az, t = alongSeg(px, pz, ax, az, dx, dz);
  const u = px - ax - dx * t, v = pz - az - dz * t, s = u * u + v * v, q = r * r;
  if (r > 0) { if (s > q * HI) return true; if (s < q * LO) return false; }
  return Math.hypot(u, v) > r;
}

export function leastDist(p: Polygon, x: number, z: number) {
  let m = Infinity, lim = Infinity;
  for (let r = 0; r < p.length; r++) {
    const ring = p[r];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i], ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az, t = alongSeg(x, z, ax, az, dx, dz);
      const u = x - ax - dx * t, v = z - az - dz * t;
      if (u * u + v * v > lim) continue;
      const d = Math.hypot(u, v);
      if (d < m) { m = d; lim = d * d * HI; }
    }
  }
  return m;
}

export function markNear(g: Grid, out: Uint8Array, a: XZ, b: XZ, r: number, v: number) {
  const ax = a[0], az = a[1], bx = b[0], bz = b[1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, lo = r * r * LO, hi = r * r * HI;
  const i0 = Math.max(0, g.ci(Math.min(ax, bx) - r)), i1 = Math.min(g.w - 1, g.ci(Math.max(ax, bx) + r));
  const j0 = Math.max(0, g.cj(Math.min(az, bz) - r)), j1 = Math.min(g.h - 1, g.cj(Math.max(az, bz) + r));
  const { x0, z0, cell, w } = g;
  for (let j = j0; j <= j1; j++) {
    const pz = z0 + (j + 0.5) * cell, row = j * w;
    for (let i = i0; i <= i1; i++) {
      if (out[row + i]) continue;
      const px = x0 + (i + 0.5) * cell, t = l2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
      const u = px - ax - dx * t, s = pz - az - dz * t, q = u * u + s * s;
      if (q > hi) continue;
      if (q < lo || Math.hypot(u, s) < r) out[row + i] = v;
    }
  }
}

let edges = new Float64Array(256), first = new Int32Array(64), last = new Int32Array(64), live = new Int32Array(64), xs = new Float64Array(64), runs = new Int32Array(512);

export function scan(g: Grid, p: Polygon, j0: number, j1: number, f: ((k: number) => void) | null, into?: Uint8Array, v = 1) {
  let n = 0;
  for (const r of p) n += r.length;
  if (n > first.length) { const c = n * 2; edges = new Float64Array(c * 4); first = new Int32Array(c); last = new Int32Array(c); live = new Int32Array(c); xs = new Float64Array(c); }
  const { x0, z0, cell, w } = g, E = edges;
  let m = 0;
  for (const r of p) for (let i = 0, q = r.length - 1; i < r.length; q = i++) {
    const a = r[q], c = r[i], ax = a[0], az = a[1], cx = c[0], cz = c[1];
    if (!Number.isFinite(ax + az + cx + cz)) return false;
    if (az === cz) continue;
    const lo = az < cz ? az : cz, hi = az < cz ? cz : az;
    let s = Math.max(j0, Math.floor((lo - z0) / cell) - 1), e = Math.min(j1, Math.floor((hi - z0) / cell) + 1);
    while (s <= e && z0 + (s + 0.5) * cell < lo) s++;
    while (e >= s && z0 + (e + 0.5) * cell >= hi) e--;
    if (s > e) continue;
    E[m * 4] = ax; E[m * 4 + 1] = az; E[m * 4 + 2] = cx - ax; E[m * 4 + 3] = cz - az;
    first[m] = s; last[m] = e; m++;
  }
  if (!m) return true;
  let found = 0;
  const order = m > 24 ? Array.from({ length: m }, (_, i) => i).sort((u, v) => first[u] - first[v]) : null;
  if (!order) for (let i = 0; i < m; i++) live[i] = i;
  let next = 0, count = order ? 0 : m;
  for (let j = j0; j <= j1; j++) {
    if (order) while (next < m && first[order[next]] <= j) live[count++] = order[next++];
    const z = z0 + (j + 0.5) * cell;
    let k = 0;
    for (let c = 0; c < count; c++) {
      const e = live[c];
      if (last[e] < j) { if (order) { live[c--] = live[--count]; } continue; }
      if (first[e] > j) continue;
      const o = e * 4, x = E[o] + ((z - E[o + 1]) * E[o + 2]) / E[o + 3];
      let at = k++;
      while (at > 0 && xs[at - 1] > x) { xs[at] = xs[at - 1]; at--; }
      xs[at] = x;
    }
    for (let c = 0; c + 1 < k; c += 2) {
      const i0 = Math.max(0, Math.ceil((xs[c] - x0) / cell - 0.5)), i1 = Math.min(w - 1, Math.floor((xs[c + 1] - x0) / cell - 0.5));
      if (i0 > i1) continue;
      if (into) { into.fill(v, j * w + i0, j * w + i1 + 1); continue; }
      if (found * 2 === runs.length) { const more = new Int32Array(runs.length * 2); more.set(runs); runs = more; }
      runs[found * 2] = j * w + i0; runs[found * 2 + 1] = j * w + i1; found++;
    }
  }
  if (f && found) { const mine = runs.slice(0, found * 2); for (let c = 0; c < mine.length; c += 2) for (let k = mine[c]; k <= mine[c + 1]; k++) f(k); }
  return true;
}

export function spread(seen: Uint8Array, q: Int32Array, n: number, W: number, room: Int32Array, block: Uint8Array) {
  while (n > 0) {
    const k = q[--n];
    let a = k, b = k;
    while (seen[a - 1] === 0 && block[a - 1] === 0 && room[a - 1] >= 0) seen[--a] = 1;
    while (seen[b + 1] === 0 && block[b + 1] === 0 && room[b + 1] >= 0) seen[++b] = 1;
    for (let o = -W; o <= W; o += 2 * W) {
      let open = false;
      for (let c = a + o, e = b + o; c <= e; c++) {
        if (seen[c] === 0 && block[c] === 0 && room[c] >= 0) {
          if (!open) { seen[c] = 1; q[n++] = c; open = true; }
        } else open = false;
      }
    }
  }
}
