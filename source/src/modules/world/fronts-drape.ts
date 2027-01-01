import type { Bounds } from '../../core/data.ts';
import type { Mesh } from './mesh.ts';
import type { Terrain } from './terrain.ts';
import { clipHalf } from './util.ts';

type V = number[];
interface Tri { v: V[]; k: string[]; e: string[]; flat: boolean; inside: boolean; shown: boolean }

const key = (p: V) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;
const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const mix = (a: V, b: V, f: number) => a.map((v, k) => v + (b[k] - v) * f);

function creases(t: Terrain, p: V, q: V): number[] {
  const u0 = (p[0] - t.x0) / t.cell, v0 = (p[1] - t.z0) / t.cell, u1 = (q[0] - t.x0) / t.cell, v1 = (q[1] - t.z0) / t.cell, out: number[] = [];
  for (const [m0, m1] of [[u0, u1], [v0, v1], [u0 + v0, u1 + v1]]) for (let k = Math.floor(Math.min(m0, m1)) + 1, e = Math.max(m0, m1); k < e; k++) {
    const f = (k - m0) / (m1 - m0);
    if (f > 1e-6 && f < 1 - 1e-6) out.push(f);
  }
  return out.sort((a, b) => a - b).filter((f, i, all) => !i || f - all[i - 1] > 1e-6);
}

const clip = (p: V[], b: Bounds) => clipHalf(clipHalf(clipHalf(clipHalf(p, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);

function along(p: V, a: V, b: V) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, f = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2;
  return f > 1e-4 && f < 1 - 1e-4 && Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) < 1e-3 * Math.sqrt(l2);
}

export function drapeJoined(g: Mesh, tris: V[][], b: Bounds) {
  const t = g.t, reach = 24;
  const near: Tri[] = [], folded = new Set<string>();
  const uses = new Map<string, number>();
  for (const v of tris) {
    const x0 = Math.min(v[0][0], v[1][0], v[2][0]), x1 = Math.max(v[0][0], v[1][0], v[2][0]), z0 = Math.min(v[0][1], v[1][1], v[2][1]), z1 = Math.max(v[0][1], v[1][1], v[2][1]);
    if (x1 <= b.minX - reach || x0 >= b.maxX + reach || z1 <= b.minZ - reach || z0 >= b.maxZ + reach) continue;
    if (Math.abs((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0])) < 1e-7) continue;
    const k = v.map(key), e = [edgeKey(k[0], k[1]), edgeKey(k[1], k[2]), edgeKey(k[2], k[0])];
    near.push({ v, k, e, flat: g.planar(v), inside: x0 >= b.minX && x1 <= b.maxX && z0 >= b.minZ && z1 <= b.maxZ, shown: !(x1 <= b.minX || x0 >= b.maxX || z1 <= b.minZ || z0 >= b.maxZ) });
  }
  for (const q of near) for (const e of q.e) uses.set(e, (uses.get(e) ?? 0) + 1);
  const rim: { q: Tri; i: number }[] = [], corners = new Map<string, { p: V; own: Tri[] }>();
  for (const q of near) for (let i = 0; i < 3; i++) if (uses.get(q.e[i]) === 1) {
    rim.push({ q, i });
    for (const j of [i, (i + 1) % 3]) {
      const c = corners.get(q.k[j]);
      if (c) c.own.push(q); else corners.set(q.k[j], { p: q.v[j], own: [q] });
    }
  }
  for (const { q, i } of rim) {
    const a = q.v[i], c = q.v[(i + 1) % 3], x0 = Math.min(a[0], c[0]) - 0.01, x1 = Math.max(a[0], c[0]) + 0.01, z0 = Math.min(a[1], c[1]) - 0.01, z1 = Math.max(a[1], c[1]) + 0.01;
    for (const { p, own } of corners.values()) if (p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1 && along(p, a, c)) {
      q.flat = false;
      for (const o of own) o.flat = false;
    }
  }
  for (const q of near) if (!q.flat) for (const e of q.e) folded.add(e);
  const Y = (p: V) => t.at(p[0], p[1]) + p[4];
  for (const { v, e, flat, inside, shown } of near) {
    if (!shown) continue;
    const folds = flat ? e.map((q, i) => (folded.has(q) ? creases(t, v[i], v[(i + 1) % 3]) : [])) : [];
    const bent = folds.filter((f) => f.length).length;
    if (!bent) {
      const q = inside ? v : clip(v, b);
      if (q.length >= 3) g.drape(q, flat);
      continue;
    }
    const H = (p: V, y = Y(p)): V => [p[0], p[1], p[2], p[3], y];
    const c = v.map((p) => H(p)), ring: V[] = [], at: number[] = [];
    for (let i = 0; i < 3; i++) {
      at.push(ring.length); ring.push(c[i]);
      for (const f of folds[i]) ring.push(H(mix(v[i], v[(i + 1) % 3], f)));
    }
    const emit = (tri: V[]) => {
      const q = inside ? tri : clip(tri, b);
      if (q.length < 3) return;
      const i0 = g.n;
      for (const p of q) g.gv(p[0], p[4], p[1], p[2], p[3]);
      for (let i = 1; i < q.length - 1; i++) g.up(i0, i0 + i, i0 + i + 1);
    };
    if (bent === 1) {
      const i = folds.findIndex((f) => f.length), apex = c[(i + 2) % 3];
      for (let k = at[i]; k <= at[i] + folds[i].length; k++) emit([apex, ring[k], ring[(k + 1) % ring.length]]);
    } else {
      const mid = c[0].map((_, k) => (c[0][k] + c[1][k] + c[2][k]) / 3);
      for (let k = 0; k < ring.length; k++) emit([mid, ring[k], ring[(k + 1) % ring.length]]);
    }
  }
}
