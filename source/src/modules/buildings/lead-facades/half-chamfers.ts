
import type { MeshBuf } from '../mesh.ts';
import type { Detail, Wall } from '../model.ts';
import { isConvex, type Edge } from '../poly.ts';

const TOL = 0.004;

interface Half { v: number; y0: number; y1: number; b: number;   out: number }
interface Side { e: Edge;   dir: number; halves: Half[];   faces: { v: number; y0: number; y1: number; near: number; far: number }[] }
interface Corner { x: number; z: number; a: Side; b: Side }

const NONE: Corner[] = [];
const cell = (x: number, z: number) => (Math.floor(x) + 32768) * 65536 + Math.floor(z) + 32768;

export function closeHalfChamfers(m: MeshBuf, d: Detail, from: number) {
  if (!m.facade?.whole) return;
  const grid = new Map<number, Corner[]>(), all: Corner[] = [];
  const rings = new Map<number, Wall[]>();
  for (const w of d.walls) { const l = rings.get(w.ring); if (l) l.push(w); else rings.set(w.ring, [w]); }
  for (const ws of rings.values()) ws.forEach((w, i) => {
    const n = ws[(i + 1) % ws.length], a = w.e, b = n.e;
    if (w.arc || n.arc || a.len <= 1 || b.len <= 1 || !isConvex(a, b) || a.nx * b.nx + a.nz * b.nz > 0.7) return;
    const c: Corner = { x: b.a[0], z: b.a[1], a: { e: a, dir: 1, halves: [], faces: [] }, b: { e: b, dir: -1, halves: [], faces: [] } };
    all.push(c);
    for (const k of new Set([cell(c.x - 0.2, c.z - 0.2), cell(c.x + 0.2, c.z - 0.2), cell(c.x - 0.2, c.z + 0.2), cell(c.x + 0.2, c.z + 0.2)])) {
      const l = grid.get(k); if (l) l.push(c); else grid.set(k, [c]);
    }
  });
  if (!all.length) return;

  const f = m.f, I = m.idx;
  for (let t = from; t + 5 < m.ni; t += 3) {
    const v = I[t], p = v * 10;
    if (f[p + 4] !== 0) continue;
    const k0 = cell(f[p], f[p + 2]), k1 = cell(f[p + 10], f[p + 12]), near = grid.get(k0), far = k1 === k0 ? undefined : grid.get(k1);
    if ((!near && !far) || I[t + 1] !== v + 1 || I[t + 2] !== v + 2 || I[t + 3] !== v || I[t + 4] !== v + 2 || I[t + 5] !== v + 3) continue;
    const y0 = f[p + 1], y1 = f[p + 21];
    if (y1 <= y0 || f[p + 11] !== y0 || f[p + 31] !== y1 || f[p] !== f[p + 30] || f[p + 2] !== f[p + 32]) continue;
    for (const c of near ?? NONE) { note(f, v, c, c.a, c.b.e, y0, y1); note(f, v, c, c.b, c.a.e, y0, y1); }
    for (const c of far ?? NONE) if (!near?.includes(c)) { note(f, v, c, c.a, c.b.e, y0, y1); note(f, v, c, c.b, c.a.e, y0, y1); }
  }

  for (const c of all) {
    if (!open(c.a, c.b) && !open(c.b, c.a) && !cramped(c.a) && !cramped(c.b)) { trim(f, c.a); trim(f, c.b); continue; }
    for (const s of [c.a, c.b]) for (const h of s.halves) {
      const first = s.dir > 0 ? 1 : 0;
      for (let k = 0; k < 4; k++) {
        const p = (h.v + k) * 10, l = Math.hypot(f[p + 3], f[p + 5]);
        f[p + 3] = s.e.nx * l; f[p + 5] = s.e.nz * l;
        if (k === first || k === 3 - first) { f[p] = c.x; f[p + 2] = c.z; f[p + 6] += h.out * s.dir; }
      }
    }
  }
}

function note(f: Float32Array, v: number, c: Corner, s: Side, other: Edge, y0: number, y1: number) {
  const e = s.e, p = v * 10, outer = s.dir > 0 ? p + 10 : p, inner = s.dir > 0 ? p : p + 10;
  const ox = f[outer] - c.x, oz = f[outer + 2] - c.z;
  if (Math.abs(ox) > 0.1 || Math.abs(oz) > 0.1) return;
  const ix = f[inner] - c.x, iz = f[inner + 2] - c.z, back = -(ix * e.tx + iz * e.tz) * s.dir;
  if (back < TOL || Math.abs(ix * e.nx + iz * e.nz) > TOL) return;
  const along = -(ox * e.tx + oz * e.tz) * s.dir, off = ox * e.nx + oz * e.nz;
  if (Math.abs(off) < TOL && f[p + 3] * e.nx + f[p + 5] * e.nz > 0.999 * Math.hypot(f[p + 3], f[p + 5])) {
    if (along > -TOL && along < 0.15) s.faces.push({ v, y0, y1, near: along, far: back });
    return;
  }
  if (back > 0.15) return;
  const mx = (ix + other.tx * s.dir * back) / 2, mz = (iz + other.tz * s.dir * back) / 2;
  if (Math.abs(ox - mx) < TOL && Math.abs(oz - mz) < TOL) s.halves.push({ v, y0, y1, b: back, out: along });
}

const over = (h: Half, q: { y0: number; y1: number }) => Math.min(h.y1, q.y1) - Math.max(h.y0, q.y0) > 0.01;
const open = (s: Side, o: Side) => o.faces.some((q) => q.near < 0.012 && s.halves.some((h) => over(h, q)));
const intruding = (s: Side) => s.faces.flatMap((q) => { const h = s.halves.find((h) => q.near < h.b - TOL && over(h, q)); return h ? [{ q, b: h.b }] : []; });
const cramped = (s: Side) => intruding(s).some(({ q, b }) => q.far < b + 0.01);

function trim(f: Float32Array, s: Side) {
  for (const { q, b } of intruding(s)) {
    const d = (b - q.near) * -s.dir;
    for (const k of s.dir > 0 ? [1, 2] : [0, 3]) { const p = (q.v + k) * 10; f[p] += s.e.tx * d; f[p + 2] += s.e.tz * d; f[p + 6] += d; }
  }
}
