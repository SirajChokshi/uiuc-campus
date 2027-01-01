
import type { Bounds, XZ } from '../../../../core/data.ts';
import { zoneBox, zoneTri, type Zone } from '../../areas.ts';
import type { Out } from '../../build-roads.ts';
import type { Mesh } from '../../mesh.ts';
import type { Terrain } from '../../terrain.ts';
import { clipHalf, dist } from '../../util.ts';

const HAIR = 0.003;
const FLOAT = 0.03;
const NEEDLE = 1.5;

type Tri = { pts: XZ[]; idx: number[] };
type P = number[];
interface Plan { flat: Uint8Array; bend: (number[] | undefined)[] }
const plans = new WeakMap<number[], Plan>();

function crossings(t: Terrain, p: XZ, q: XZ): number[] {
  const S = t.cell, u0 = (p[0] - t.x0) / S, v0 = (p[1] - t.z0) / S, u1 = (q[0] - t.x0) / S, v1 = (q[1] - t.z0) / S;
  const out: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const m0 = axis === 0 ? u0 : axis === 1 ? v0 : u0 + v0, m1 = axis === 0 ? u1 : axis === 1 ? v1 : u1 + v1;
    for (let k = Math.floor(Math.min(m0, m1)) + 1, e = Math.max(m0, m1); k < e; k++) out.push((k - m0) / (m1 - m0));
  }
  return out;
}

function bends(t: Terrain, a: XZ, b: XZ): number[] | undefined {
  const fs = crossings(t, a, b).sort((m, n) => m - n);
  if (!fs.length) return undefined;
  const F = [0], H = [t.at(a[0], a[1])];
  for (const f of fs) if (f - F[F.length - 1] > 1e-5 && f < 1 - 1e-5) { F.push(f); H.push(t.at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)); }
  F.push(1); H.push(t.at(b[0], b[1]));
  const keep: number[] = [];
  const thin = (i: number, j: number) => {
    let worst = HAIR, at = -1;
    for (let k = i + 1; k < j; k++) {
      const e = Math.abs(H[k] - (H[i] + ((H[j] - H[i]) * (F[k] - F[i])) / (F[j] - F[i])));
      if (e > worst) { worst = e; at = k; }
    }
    if (at < 0) return;
    thin(i, at); keep.push(F[at]); thin(at, j);
  };
  thin(0, F.length - 1);
  return keep.length ? keep : undefined;
}

function spans(t: Terrain, C: XZ[], lift: number) {
  const S = t.cell, u = C.map((p) => (p[0] - t.x0) / S), v = C.map((p) => (p[1] - t.z0) / S), w = u.map((x, k) => x + v[k]);
  const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), w0 = Math.min(...w), w1 = Math.max(...w);
  if (Math.floor(u0) === Math.floor(u1) && Math.floor(v0) === Math.floor(v1) && Math.floor(w0) === Math.floor(w1)) return true;
  if (w1 - w0 > 16) return false;
  const down = Math.max(0, lift - 0.002), off = (e: number) => e > down || e < -FLOAT, h = C.map((p) => t.at(p[0], p[1]));
  for (let k = 0; k < 3; k++) {
    const p = C[k], q = C[(k + 1) % 3], h0 = h[k], h1 = h[(k + 1) % 3];
    for (const f of crossings(t, p, q)) if (off(t.at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) - (h0 + (h1 - h0) * f))) return false;
  }
  const [A, B, D] = C, bx = B[0] - A[0], bz = B[1] - A[1], cx = D[0] - A[0], cz = D[1] - A[1], den = bx * cz - bz * cx;
  if (Math.abs(den) < 1e-9) return true;
  for (let c = Math.ceil(u0); c <= u1; c++) for (let r = Math.ceil(v0); r <= v1; r++) {
    const x = t.x0 + c * S, z = t.z0 + r * S, m = ((x - A[0]) * cz - (z - A[1]) * cx) / den, n = (bx * (z - A[1]) - bz * (x - A[0])) / den;
    if (m >= 0 && n >= 0 && m + n <= 1 && off(t.at(x, z) - (h[0] + (h[1] - h[0]) * m + (h[2] - h[0]) * n))) return false;
  }
  return true;
}

const corners = ({ pts, idx }: Tri, i: number): XZ[] => [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]];

function planOf(t: Terrain, tri: Tri, lift: number, trimmed: boolean): Plan {
  const { pts, idx } = tri, known = plans.get(idx);
  if (known) return known;
  const N = pts.length, flat = new Uint8Array(idx.length / 3), bend: Plan['bend'] = new Array(idx.length);
  const first = new Map<number, number>(), other = new Int32Array(idx.length).fill(-1), split: number[] = [];
  const end = (e: number) => e - (e % 3) + ((e + 1) % 3);
  let id: ArrayLike<number> = idx;
  if (trimmed) {
    const seen = new Map<string, number>();
    id = idx.map((v) => { const k = `${Math.round(pts[v][0] * 1000)},${Math.round(pts[v][1] * 1000)}`; let w = seen.get(k); if (w === undefined) seen.set(k, (w = v)); return w; });
  }
  for (let i = 0; i < idx.length; i += 3) {
    if (spans(t, corners(tri, i), lift)) flat[i / 3] = 1; else split.push(i);
    for (let k = i; k < i + 3; k++) {
      const a = id[k], b = id[end(k)], key = a < b ? a * N + b : b * N + a, e = first.get(key);
      if (e === undefined) first.set(key, k); else { other[e] = k; other[k] = e; }
    }
  }
  if (trimmed) for (let e = 0; e < idx.length; e++) {
    const c = e - (e % 3);
    if (other[e] < 0 && flat[c / 3] && bends(t, pts[idx[e]], pts[idx[end(e)]])) { flat[c / 3] = 0; split.push(c); }
  }
  while (split.length) {
    const i = split.pop()!;
    for (let k = i; k < i + 3; k++) {
      const e = other[k], c = e - (e % 3);
      if (e < 0 || !flat[c / 3]) continue;
      const f = bends(t, pts[idx[e]], pts[idx[end(e)]]);
      if (!f) continue;
      const [A, B, D] = corners(tri, c), twice = Math.abs((B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]));
      if (twice > NEEDLE * Math.max(dist(A, B), dist(B, D), dist(D, A))) { bend[e] = f; continue; }
      flat[c / 3] = 0; bend[c] = bend[c + 1] = bend[c + 2] = undefined; split.push(c);
    }
  }
  const plan = { flat, bend };
  plans.set(idx, plan);
  return plan;
}

const mix = (p: P, q: P, f: number): P => p.map((v, k) => v + (q[k] - v) * f);

export function layPaving(o: Out, z: Zone, b: Bounds, pts: XZ[], idx: number[]): boolean {
  const g: Mesh = o.g, t = g.t;
  if (o.lod !== 0 || z.water || z.laid || t.flat || g.flatOnly || !(z.hard || z.a.kind === 'pitch')) return false;
  const { flat, bend } = planOf(t, { pts, idx }, z.lift, idx !== zoneTri(z).idx), lift = z.lift;
  const box = zoneBox(z), aligned = z.a.kind === 'plaza' || z.a.kind === 'field' || z.a.kind === 'pitch';
  const on = (p: P): P => { p[4] = t.at(p[0], p[1]) + lift; return p; };
  const V = (p: XZ): P => (aligned ? [p[0], p[1], p[0] * box.ux + p[1] * box.uz, -p[0] * box.uz + p[1] * box.ux, t.at(p[0], p[1]) + lift] : [p[0], p[1], p[0], p[1], t.at(p[0], p[1]) + lift]);
  const cut = (q: P[]) => clipHalf(clipHalf(clipHalf(clipHalf(q, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
  const fan = (q: P[]) => {
    if (q.length < 3) return;
    const i0 = g.n;
    for (const p of q) g.gv(p[0], p[4], p[1], p[2], p[3]);
    for (let k = 1; k < q.length - 1; k++) g.up(i0, i0 + k, i0 + k + 1);
  };
  for (let i = 0; i < idx.length; i += 3) {
    const A = pts[idx[i]], B = pts[idx[i + 1]], C = pts[idx[i + 2]];
    const x0 = Math.min(A[0], B[0], C[0]), x1 = Math.max(A[0], B[0], C[0]), z0 = Math.min(A[1], B[1], C[1]), z1 = Math.max(A[1], B[1], C[1]);
    if (x1 <= b.minX || x0 >= b.maxX || z1 <= b.minZ || z0 >= b.maxZ) continue;
    const inside = x0 >= b.minX && x1 <= b.maxX && z0 >= b.minZ && z1 <= b.maxZ, W = [V(A), V(B), V(C)];
    const put = (q: P[]) => fan(inside ? q : cut(q));
    if (!flat[i / 3]) {
      const S = t.cell, part = inside ? W : cut(W);
      if (part.length < 3) continue;
      const i0 = Math.floor((Math.max(x0, b.minX) - t.x0) / S), i1 = Math.floor((Math.min(x1, b.maxX) - t.x0) / S);
      const j0 = Math.floor((Math.max(z0, b.minZ) - t.z0) / S), j1 = Math.floor((Math.min(z1, b.maxZ) - t.z0) / S);
      for (let c = i0; c <= i1; c++) {
        const cx = t.x0 + c * S, col = clipHalf(clipHalf(part, 1, 0, cx), -1, 0, -(cx + S));
        if (col.length < 3) continue;
        for (let r = j0; r <= j1; r++) {
          const cz = t.z0 + r * S, q = clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -(cz + S)), d = cx + cz + S;
          if (q.length < 3) continue;
          fan(clipHalf(q, -1, -1, -d).map(on)); fan(clipHalf(q, 1, 1, d).map(on));
        }
      }
      continue;
    }
    const bent = [0, 1, 2].filter((k) => bend[i + k]);
    if (!bent.length) { put(W); continue; }
    const ring: P[] = [], at: number[] = [];
    for (let k = 0; k < 3; k++) {
      at.push(ring.length); ring.push(W[k]);
      for (const f of bend[i + k] ?? []) ring.push(on(mix(W[k], W[(k + 1) % 3], f)));
    }
    const n = ring.length;
    if (bent.length === 1) {
      const s = at[(bent[0] + 2) % 3];
      if (inside) fan([...ring.slice(s), ...ring.slice(0, s)]);
      else for (let k = 1; k < n - 1; k++) put([ring[s], ring[(s + k) % n], ring[(s + k + 1) % n]]);
    } else {
      const mid = mix(mix(W[0], W[1], 0.5), W[2], 1 / 3);
      for (let k = 0; k < n; k++) put([mid, ring[k], ring[(k + 1) % n]]);
    }
  }
  return true;
}
