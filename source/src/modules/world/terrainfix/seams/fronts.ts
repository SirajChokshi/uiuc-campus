
import type { Bounds } from '../../../../core/data.ts';
import type { Mesh } from '../../mesh.ts';
import type { Terrain } from '../../terrain.ts';
import { clipHalf } from '../../util.ts';

const HAIR = 0.003, FLOAT = 0.03;
type P = number[];
interface Piece { p: P[]; x0: number; x1: number; z0: number; z1: number }
const sheets = new WeakMap<object, Piece[]>();

function crossings(t: Terrain, p: P, q: P): number[] {
  const S = t.cell, u0 = (p[0] - t.x0) / S, v0 = (p[1] - t.z0) / S, u1 = (q[0] - t.x0) / S, v1 = (q[1] - t.z0) / S, out: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const m0 = axis === 0 ? u0 : axis === 1 ? v0 : u0 + v0, m1 = axis === 0 ? u1 : axis === 1 ? v1 : u1 + v1;
    for (let k = Math.floor(Math.min(m0, m1)) + 1, e = Math.max(m0, m1); k < e; k++) out.push((k - m0) / (m1 - m0));
  }
  return out;
}
const mix = (p: P, q: P, f: number): P => p.map((v, k) => v + (q[k] - v) * f);
const stray = (t: Terrain, p: P, q: P, f: number) => t.at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) - (p[4] + (q[4] - p[4]) * f);

function spans(t: Terrain, C: P[]) {
  const S = t.cell, u = C.map((p) => (p[0] - t.x0) / S), v = C.map((p) => (p[1] - t.z0) / S), w = u.map((x, k) => x + v[k]);
  const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), w0 = Math.min(...w), w1 = Math.max(...w);
  if (Math.floor(u0) === Math.floor(u1) && Math.floor(v0) === Math.floor(v1) && Math.floor(w0) === Math.floor(w1)) return true;
  if (w1 - w0 > 16) return false;
  const down = Math.max(0, Math.min(C[0][4], C[1][4], C[2][4]) - 0.002), off = (e: number) => e > down || e < -FLOAT;
  const H = C.map((p) => [p[0], p[1], 0, 0, t.at(p[0], p[1])]);
  for (let k = 0; k < 3; k++) { const p = H[k], q = H[(k + 1) % 3]; for (const f of crossings(t, p, q)) if (off(stray(t, p, q, f))) return false; }
  const [A, B, D] = H, bx = B[0] - A[0], bz = B[1] - A[1], cx = D[0] - A[0], cz = D[1] - A[1], den = bx * cz - bz * cx;
  if (Math.abs(den) < 1e-9) return true;
  for (let c = Math.ceil(u0); c <= u1; c++) for (let r = Math.ceil(v0); r <= v1; r++) {
    const x = t.x0 + c * S, z = t.z0 + r * S, m = ((x - A[0]) * cz - (z - A[1]) * cx) / den, n = (bx * (z - A[1]) - bz * (x - A[0])) / den;
    if (m >= 0 && n >= 0 && m + n <= 1 && off(t.at(x, z) - (A[4] + (B[4] - A[4]) * m + (D[4] - A[4]) * n))) return false;
  }
  return true;
}

function sheet(t: Terrain, tris: P[][]): Piece[] {
  const out: Piece[] = [];
  const add = (p: P[]) => {
    if (p.length < 3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    out.push({ p, x0, x1, z0, z1 });
  };
  const on = (p: P): P => [p[0], p[1], p[2], p[3], t.at(p[0], p[1]) + p[4]];
  const ids = new Map<string, number>(), id = (p: P) => { const k = `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)}`; let i = ids.get(k); if (i === undefined) ids.set(k, (i = ids.size)); return i; };
  const V = tris.map((c) => c.map(id)), N = ids.size, flat = tris.map((c) => spans(t, c));
  const key = (i: number, k: number) => { const a = V[i][k], b = V[i][(k + 1) % 3]; return a < b ? a * N + b : b * N + a; };
  const folded = new Set<number>();
  tris.forEach((_, i) => { if (!flat[i]) for (let k = 0; k < 3; k++) folded.add(key(i, k)); });
  tris.forEach((C, i) => {
    if (!flat[i]) {
      const S = t.cell, xs = C.map((p) => p[0]), zs = C.map((p) => p[1]);
      const i1 = Math.floor((Math.max(...xs) - t.x0) / S), j0 = Math.floor((Math.min(...zs) - t.z0) / S), j1 = Math.floor((Math.max(...zs) - t.z0) / S);
      for (let c = Math.floor((Math.min(...xs) - t.x0) / S); c <= i1; c++) {
        const cx = t.x0 + c * S, col = clipHalf(clipHalf(C, 1, 0, cx), -1, 0, -(cx + S));
        if (col.length < 3) continue;
        for (let r = j0; r <= j1; r++) {
          const cz = t.z0 + r * S, q = clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -(cz + S)), d = cx + cz + S;
          if (q.length < 3) continue;
          add(clipHalf(q, -1, -1, -d).map(on)); add(clipHalf(q, 1, 1, d).map(on));
        }
      }
      return;
    }
    const W = C.map(on), ring: P[] = [], at: number[] = [], bent: number[] = [];
    for (let k = 0; k < 3; k++) {
      at.push(ring.length); ring.push(W[k]);
      if (!folded.has(key(i, k))) continue;
      const p = C[k], q = C[(k + 1) % 3], fs = crossings(t, p, q).sort((a, b) => a - b);
      const a = [p[0], p[1], 0, 0, t.at(p[0], p[1])], b = [q[0], q[1], 0, 0, t.at(q[0], q[1])];
      if (!fs.some((f) => Math.abs(stray(t, a, b, f)) > HAIR)) continue;
      bent.push(k);
      let last = 0;
      for (const f of fs) if (f - last > 1e-4 && f < 1 - 1e-4) { ring.push(on(mix(p, q, f))); last = f; }
    }
    const n = ring.length;
    if (!bent.length) add(W);
    else if (bent.length === 1) { const s = at[(bent[0] + 2) % 3]; for (let k = 1; k < n - 1; k++) add([ring[s], ring[(s + k) % n], ring[(s + k + 1) % n]]); }
    else { const mid = mix(mix(W[0], W[1], 0.5), W[2], 1 / 3); for (let k = 0; k < n; k++) add([mid, ring[k], ring[(k + 1) % n]]); }
  });
  return out;
}

export function frontSheet(g: Mesh, lod: number, key: object) {
  if (lod !== 0 || g.t.flat || g.flatOnly) return null;
  const known = sheets.get(key), tris: P[][] = [];
  return {
    known: !!known,
    add: (c: P[]) => { tris.push(c); },
    draw(b: Bounds) {
      let s = known;
      if (!s) sheets.set(key, (s = sheet(g.t, tris)));
      for (const q of s) {
        if (q.x1 <= b.minX || q.x0 >= b.maxX || q.z1 <= b.minZ || q.z0 >= b.maxZ) continue;
        const p = q.x0 < b.minX || q.x1 > b.maxX || q.z0 < b.minZ || q.z1 > b.maxZ ? clipHalf(clipHalf(clipHalf(clipHalf(q.p, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ) : q.p;
        if (p.length < 3) continue;
        const i0 = g.n;
        for (const v of p) g.gv(v[0], v[4], v[1], v[2], v[3]);
        for (let k = 1; k < p.length - 1; k++) g.up(i0, i0 + k, i0 + k + 1);
      }
    },
  };
}
