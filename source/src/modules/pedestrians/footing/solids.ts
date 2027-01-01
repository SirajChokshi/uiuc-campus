import type { Block } from '../obstacles.ts';
import type { Floors } from '../floors.ts';
import { cellKey, dist } from '../util.ts';

const LOW = 0.82, HIGH = 1.2;

type Ground = (x: number, z: number) => number;

export function walls(...a: Parameters<typeof reading>): number[] { return whole(reading(...a)); }
function whole<T>(job: Generator<void, T>): T { for (;;) { const r = job.next(); if (r.done) return r.value; } }

export function* reading(v: ArrayLike<number>, idx: ArrayLike<number>, ground: Ground, ox = 0, oy = 0, oz = 0, floors?: Floors, skip?: (x: number, z: number) => boolean): Generator<void, number[]> {
  const out: number[] = [];
  let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < v.length; i += 3) {
    if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i];
    if (v[i + 2] < z0) z0 = v[i + 2]; if (v[i + 2] > z1) z1 = v[i + 2];
  }
  if (x0 > x1) return out;
  const side = Math.min(12, Math.max(4, Math.ceil(Math.max(x1 - x0, z1 - z0) / 20)));
  for (let i = 0; i <= side; i++) for (let j = 0; j <= side; j++) {
    const g = ground(ox + x0 + ((x1 - x0) * i) / side, oz + z0 + ((z1 - z0) * j) / side) - oy;
    if (g < lo) lo = g; if (g > hi) hi = g;
  }
  lo -= 2; hi += HIGH + 5;
  const cache = new Map<number, number>();
  const base = (x: number, z: number) => {
    const i = Math.round(x / 2), j = Math.round(z / 2), k = cellKey(i, j);
    let g = cache.get(k);
    if (g === undefined) cache.set(k, (g = ground(i * 2, j * 2)));
    return floors?.any ? Math.max(g, floors.at(x, z)) : g;
  };
  const tri = new Float64Array(9), p1 = new Float64Array(24), p2 = new Float64Array(24);
  let work = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    if ((work += 1) > 6000) { work = 0; yield; }
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ya = v[a + 1], yb = v[b + 1], yc = v[c + 1];
    if ((ya > hi && yb > hi && yc > hi) || (ya < lo && yb < lo && yc < lo)) continue;
    for (let k = 0; k < 3; k++) { const n = idx[t + k] * 3; tri[k * 3] = v[n] + ox; tri[k * 3 + 1] = v[n + 1] + oy; tri[k * 3 + 2] = v[n + 2] + oz; }
    const ux = tri[3] - tri[0], uy = tri[4] - tri[1], uz = tri[5] - tri[2], wx = tri[6] - tri[0], wy = tri[7] - tri[1], wz = tri[8] - tri[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, nz);
    if (nl < 1e-9 || Math.abs(ny) > nl) continue;
    const dx = -nz / nl, dz = nx / nl;
    let s0 = Infinity, s1 = -Infinity;
    for (let k = 0; k < 9; k += 3) { const s = (tri[k] - tri[0]) * dx + (tri[k + 2] - tri[2]) * dz; if (s < s0) s0 = s; if (s > s1) s1 = s; }
    if (s1 - s0 < 0.03) continue;
    const upright = Math.abs(ny) < nl * 0.35;
    const raised = !!floors?.any && (floors.near(tri[0], tri[2]) || floors.near(tri[3], tri[5]) || floors.near(tri[6], tri[8]));
    const pieces = Math.max(1, Math.min(80, Math.ceil((s1 - s0) / (raised ? 1 : 4)))), w = (s1 - s0) / pieces;
    const y0 = Math.min(tri[1], tri[4], tri[7]), y1 = Math.max(tri[1], tri[4], tri[7]);
    let runA = NaN, runB = NaN, off = 0;
    work += 20 + pieces * (raised ? 60 : 20);
    for (let i = 0; i < pieces; i++) {
      const m = s0 + (i + 0.5) * w, mx = tri[0] + dx * m, mz = tri[2] + dz * m;
      if (skip?.(mx, mz)) continue;
      let g = base(mx, mz);
      if (raised) {
        const l = base(mx + (nx / nl) * 0.5, mz + (nz / nl) * 0.5), r = base(mx - (nx / nl) * 0.5, mz - (nz / nl) * 0.5);
        const top = Math.max(g, l, r), bottom = Math.min(g, l, r);
        g = y1 > top + LOW ? top : bottom;
      }
      if (y1 < g + LOW || y0 > g + HIGH) continue;
      const A = g + (upright ? LOW : 0.98), B = g + (upright ? HIGH : 1.0);
      let n = clip(tri, 3, p1, 0, 1, 0, A);
      n = clip(p1, n, p2, 0, -1, 0, -B);
      if (n < 2) continue;
      let a0 = Infinity, b0 = -Infinity, d = 0;
      for (let k = 0; k < n; k++) { const ex = p2[k * 3] - tri[0], ez = p2[k * 3 + 2] - tri[2], s = ex * dx + ez * dz; if (s < a0) a0 = s; if (s > b0) b0 = s; d += (ex * nx + ez * nz) / nl; }
      if (pieces > 1) { a0 = Math.max(a0, s0 + i * w); b0 = Math.min(b0, s0 + (i + 1) * w); }
      if (b0 - a0 < 0.01) continue;
      d /= n;
      if (Math.abs(a0 - runB) < 0.05 && Math.abs(d - off) < 0.1) runB = b0;
      else { emit(out, tri, dx, dz, nx / nl, nz / nl, runA, runB, off); runA = a0; runB = b0; off = d; }
    }
    if (runB > runA) emit(out, tri, dx, dz, nx / nl, nz / nl, runA, runB, off);
  }
  return out;
}

function emit(o: number[], p: Float64Array, dx: number, dz: number, nx: number, nz: number, a: number, b: number, d: number) {
  if (!(b - a >= 0.03)) return;
  const x = p[0] + nx * d, z = p[2] + nz * d, c = [x + dx * a, z + dz * a, x + dx * b, z + dz * b], n = o.length;
  if (n && join(o, n - 4, c)) return;
  if (n >= 8 && join(o, n - 8, c)) return;
  o.push(c[0], c[1], c[2], c[3]);
}

function clip(src: Float64Array, n: number, dst: Float64Array, ax: number, ay: number, az: number, d: number) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 3, q = ((i + 1) % n) * 3;
    const u = src[p] * ax + src[p + 1] * ay + src[p + 2] * az - d, w = src[q] * ax + src[q + 1] * ay + src[q + 2] * az - d;
    if (u >= 0) { dst[m * 3] = src[p]; dst[m * 3 + 1] = src[p + 1]; dst[m * 3 + 2] = src[p + 2]; m++; }
    if ((u >= 0) !== (w >= 0)) {
      const f = u / (u - w);
      for (let k = 0; k < 3; k++) dst[m * 3 + k] = src[p + k] + (src[q + k] - src[p + k]) * f;
      m++;
    }
  }
  return m;
}

function join(o: number[], i: number, c: number[]) {
  const dx = o[i + 2] - o[i], dz = o[i + 3] - o[i + 1], l = dist(dx, dz), ux = dx / l, uz = dz / l;
  for (let e = 0; e < 4; e += 2) if (Math.abs((c[e + 1] - o[i + 1]) * ux - (c[e] - o[i]) * uz) > 0.04) return false;
  const s0 = (c[0] - o[i]) * ux + (c[1] - o[i + 1]) * uz, s1 = (c[2] - o[i]) * ux + (c[3] - o[i + 1]) * uz;
  const a = Math.min(s0, s1), b = Math.max(s0, s1);
  if (a > l + 0.05 || b < -0.05) return false;
  const x = o[i], z = o[i + 1], m0 = Math.min(0, a), m1 = Math.max(l, b);
  o[i] = x + ux * m0; o[i + 1] = z + uz * m0; o[i + 2] = x + ux * m1; o[i + 3] = z + uz * m1;
  return true;
}

export const meshKind = (kind: string | undefined) => (kind === 'building' || kind === 'landmark' ? 'built' : kind === 'interior' || kind === 'ground' ? 'skip' : 'loose');

function signature(v: ArrayLike<number>, idx: ArrayLike<number>) {
  let h = idx.length * 31 + v.length;
  for (let k = 0; k < 24; k++) h = (h * 33 + Math.round(v[Math.floor((v.length * k) / 24)] * 20)) % 1e9;
  return `${idx.length}:${v.length}:${h}`;
}

export class Read<C extends { handle: number; isValid(): boolean }> {
  private now = new Map<number, { c: C; key: string }>();
  private ever = new Map<string, { live: C; sigs: Set<string> }[]>();
  knows(c: C, key: string) { const k = this.now.get(c.handle); return !!k && k.key === key && k.c.isValid(); }
  mark(c: C, key: string) { this.now.set(c.handle, { c, key }); }
  fresh(c: C, key: string, v: ArrayLike<number>, idx: ArrayLike<number>) {
    const sig = signature(v, idx), l = this.ever.get(key);
    if (!l) { this.ever.set(key, [{ live: c, sigs: new Set([sig]) }]); return true; }
    const same = l.find((o) => o.sigs.has(sig));
    if (same) { same.live = c; return false; }
    const gone = l.find((o) => !o.live.isValid());
    if (gone) { gone.live = c; gone.sigs.add(sig); return false; }
    l.push({ live: c, sigs: new Set([sig]) });
    return true;
  }
  done() { for (const [h, k] of this.now) if (!k.c.isValid()) this.now.delete(h); }
}

export function looseWalls(...a: Parameters<typeof loosening>): Block[] { return whole(loosening(...a)); }
export function* loosening(segs: number[], owner: string, keep: (x: number, z: number) => boolean): Generator<void, Block[]> {
  const out: Block[] = [];
  const s = yield* simplify(segs);
  for (let i = 0; i < s.length; i += 4) {
    if (keep((s[i] + s[i + 2]) / 2, (s[i + 1] + s[i + 3]) / 2)) out.push({ ax: s[i], az: s[i + 1], bx: s[i + 2], bz: s[i + 3], r: 0.08, wall: false, owner });
  }
  return out;
}

const TOL = 0.12, SEAM = 0.3;
function* simplify(s: number[]): Generator<void, number[]> {
  const n = s.length / 4, order: number[] = [], len = new Float32Array(n);
  for (let i = 0; i < n; i++) { len[i] = dist(s[i * 4 + 2] - s[i * 4], s[i * 4 + 3] - s[i * 4 + 1]); order.push(i); }
  order.sort((a, b) => len[b] - len[a]);
  const runs: { x: number; z: number; dx: number; dz: number; a: number; b: number; r: number }[] = [], grid = new Map<number, number[]>();
  const file = (k: number, a = runs[k].a, b = runs[k].b) => {
    const R = runs[k], m = Math.ceil((b - a) / 1.5) || 1;
    for (let i = 0; i <= m; i++) {
      const t = a + ((b - a) * i) / m, cx = Math.floor((R.x + R.dx * t) / 3), cz = Math.floor((R.z + R.dz * t) / 3);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const c = cellKey(cx + u, cz + v), l = grid.get(c); if (!l) grid.set(c, [k]); else if (!l.includes(k)) l.push(k); }
    }
  };
  const done = new Uint8Array(n);
  let work = 0;
  for (let pass = 0; pass < 3; pass++) for (const i of order) {
    if (done[i]) continue;
    if (++work > 300) { work = 0; yield; }
    const ax = s[i * 4], az = s[i * 4 + 1], bx = s[i * 4 + 2], bz = s[i * 4 + 3];
    const l = grid.get(cellKey(Math.floor(ax / 3), Math.floor(az / 3)));
    if (l) for (const k of l) {
      const R = runs[k], tol = R.r;
      if (Math.abs((ax - R.x) * -R.dz + (az - R.z) * R.dx) > tol || Math.abs((bx - R.x) * -R.dz + (bz - R.z) * R.dx) > tol) continue;
      const p = (ax - R.x) * R.dx + (az - R.z) * R.dz, q = (bx - R.x) * R.dx + (bz - R.z) * R.dz, lo = Math.min(p, q), hi = Math.max(p, q);
      if (lo > R.b + SEAM || hi < R.a - SEAM) continue;
      if (lo < R.a - 0.02 || hi > R.b + 0.02) { R.a = Math.min(R.a, lo); R.b = Math.max(R.b, hi); file(k, lo, hi); }
      done[i] = 1; break;
    }
    if (done[i] || (pass < 2 && len[i] < (pass ? 0.3 : 0.6))) continue;
    done[i] = 1;
    const L = len[i] || 1;
    if (L < 0.3) runs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, dx: (bx - ax) / L, dz: (bz - az) / L, a: -0.1, b: 0.1, r: 0.3 });
    else runs.push({ x: ax, z: az, dx: (bx - ax) / L, dz: (bz - az) / L, a: 0, b: L, r: TOL });
    file(runs.length - 1);
  }
  return runs.flatMap((R) => [R.x + R.dx * R.a, R.z + R.dz * R.a, R.x + R.dx * R.b, R.z + R.dz * R.b]);
}
