
import { lentOf } from '../hillclimb/mem-wgeo-lend.ts';
import type { MeshData } from '../mesh.ts';
import { L, LAYERS } from '../surfaces.ts';
import { blurField } from './ground-pack.ts';

export const Cover = { Skip: -1, Grass: 0, Loose: 1, Hard: 2 } as const;
const COVER: number[] = LAYERS.map((l) => {
  switch (l.id) {
    case 'grass': return Cover.Grass;
    case 'gravel': case 'dirt': case 'mulch': case 'sand': case 'crops': return Cover.Loose;
    case 'paint': case 'metal': case 'glow': case 'glow_always': case 'solid': return Cover.Skip;
    default: return Cover.Hard;
  }
});
export const coverOf = (layer: number) => COVER[layer] ?? Cover.Skip;
const BIN = 16;

interface Piece { d: Pick<MeshData, 'pos' | 'col' | 'idx'> & { base: number }; bins: Map<number, number[]> }
export interface Disc { x: number; z: number; r: number; k: number }

export class Field {
  readonly n: number; readonly cell: number;
  x0 = 0; z0 = 0;
  readonly data: Uint8Array;
  private pieces = new Set<Piece>();
  private top: Float32Array; private cls: Uint8Array; private a: Float32Array; private b: Float32Array; private c: Float32Array; private w: Float32Array;
  private floor: (x: number, z: number) => number;
  private discs: (x: number, z: number, r: number) => Disc[];
  dirty = true;

  constructor(n: number, cell: number, floor: (x: number, z: number) => number, discs: (x: number, z: number, r: number) => Disc[] = () => []) {
    this.n = n; this.cell = cell; this.floor = floor; this.discs = discs;
    this.data = new Uint8Array(n * n * 4);
    this.top = new Float32Array(n * n); this.cls = new Uint8Array(n * n);
    this.a = new Float32Array(n * n); this.b = new Float32Array(n * n); this.c = new Float32Array(n * n); this.w = new Float32Array(n * n);
  }
  get span() { return this.n * this.cell; }

  add(d: MeshData) {
    const lent = lentOf(d), free = lent?.hold(), p: Piece = { d: lent ?? { pos: d.pos, col: d.col, idx: d.idx, base: 0 }, bins: new Map() }, { pos, idx, col, nor } = d;
    for (let i = 0; i < idx.length; i += 3) {
      const v = idx[i], code = col[v * 4 + 3];
      if (coverOf(code >> 3) < 0 || (code === L.grass * 8) || nor[v * 3 + 1] < 60) continue;
      const j = idx[i + 1] * 3, k = idx[i + 2] * 3, u = v * 3;
      const xa = Math.floor(Math.min(pos[u], pos[j], pos[k]) / BIN), xb = Math.floor(Math.max(pos[u], pos[j], pos[k]) / BIN);
      const za = Math.floor(Math.min(pos[u + 2], pos[j + 2], pos[k + 2]) / BIN), zb = Math.floor(Math.max(pos[u + 2], pos[j + 2], pos[k + 2]) / BIN);
      for (let x = xa; x <= xb; x++) for (let z = za; z <= zb; z++) {
        const key = (x + 4096) * 8192 + z + 4096, l = p.bins.get(key);
        if (l) l.push(i); else p.bins.set(key, [i]);
      }
    }
    this.pieces.add(p); this.dirty = true;
    return () => { if (this.pieces.delete(p)) free?.(); this.dirty = true; };
  }

  build(cx: number, cz: number) { for (const _ of this.steps(cx, cz)); }
  *steps(cx: number, cz: number): Generator<void, void> {
    this.dirty = false;
    const { n, cell, top, cls, a, b, c, w } = this, span = this.span;
    const x0 = Math.round((cx - span / 2) / 4) * 4, z0 = Math.round((cz - span / 2) / 4) * 4;
    top.fill(-1e9); cls.fill(Cover.Grass); c.fill(0);
    const G = span / 2 + 1, base = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) base[j * G + i] = this.floor(x0 + i * 2, z0 + j * 2);
    yield;
    const inv = 1 / cell;
    for (let bz = Math.floor(z0 / BIN); bz <= Math.floor((z0 + span - 0.01) / BIN); bz++) {
      for (let bx = Math.floor(x0 / BIN); bx <= Math.floor((x0 + span - 0.01) / BIN); bx++) {
        const rx0 = Math.max(0, (bx * BIN - x0) * inv), rx1 = Math.min(n, ((bx + 1) * BIN - x0) * inv), rz0 = Math.max(0, (bz * BIN - z0) * inv), rz1 = Math.min(n, ((bz + 1) * BIN - z0) * inv);
        for (const p of this.pieces) for (const t of p.bins.get((bx + 4096) * 8192 + bz + 4096) ?? []) {
          const { pos, idx, col } = p.d, i0 = idx[t] * 3, i1 = idx[t + 1] * 3, i2 = idx[t + 2] * 3;
          const ax = pos[i0], az = pos[i0 + 2], y = pos[i0 + 1];
          const gi = Math.min(G - 1, Math.max(0, Math.round((ax - x0) / 2))), gj = Math.min(G - 1, Math.max(0, Math.round((az - z0) / 2)));
          if (y - base[gj * G + gi] > 1.2) continue;
          const ux = pos[i1] - ax, uz = pos[i1 + 2] - az, vx = pos[i2] - ax, vz = pos[i2 + 2] - az, det = ux * vz - uz * vx;
          if (Math.abs(det) < 1e-6) continue;
          const code = col[(idx[t] - p.d.base) * 4 + 3], rank = y + (code & 7) * 0.004, k = coverOf(code >> 3), id = 1 / det;
          const c0 = Math.max(rx0, Math.floor((ax + Math.min(0, ux, vx) - x0) * inv)), c1 = Math.min(rx1 - 1, Math.floor((ax + Math.max(0, ux, vx) - x0) * inv));
          const r0 = Math.max(rz0, Math.floor((az + Math.min(0, uz, vz) - z0) * inv)), r1 = Math.min(rz1 - 1, Math.floor((az + Math.max(0, uz, vz) - z0) * inv));
          for (let r = r0; r <= r1; r++) {
            const pz = z0 + (r + 0.5) * cell - az;
            for (let q = c0; q <= c1; q++) {
              const o = r * n + q;
              if (rank < top[o]) continue;
              const px = x0 + (q + 0.5) * cell - ax, s = (px * vz - pz * vx) * id;
              if (s < -1e-4 || s > 1.0001) continue;
              const u = (ux * pz - uz * px) * id;
              if (u < -1e-4 || s + u > 1.0001) continue;
              top[o] = rank; cls[o] = k;
            }
          }
        }
      }
      yield;
    }
    for (const s of this.discs(x0 + span / 2, z0 + span / 2, span * 0.75)) {
      const c0 = Math.max(0, Math.floor((s.x - s.r - x0) * inv)), c1 = Math.min(n - 1, Math.floor((s.x + s.r - x0) * inv));
      const r0 = Math.max(0, Math.floor((s.z - s.r - z0) * inv)), r1 = Math.min(n - 1, Math.floor((s.z + s.r - z0) * inv));
      for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
        const d = Math.hypot(x0 + (q + 0.5) * cell - s.x, z0 + (r + 0.5) * cell - s.z) / s.r;
        if (d < 1) { const o = r * n + q, v = s.k * (1 - d * d); if (v > c[o]) c[o] = v; }
      }
    }
    for (let i = 0; i < n * n; i++) { a[i] = cls[i] === Cover.Hard ? 1 : 0; b[i] = cls[i] === Cover.Loose ? 1 : 0; }
    w.set(a);
    const soft = (f: Float32Array, m: number) => { const r = Math.max(1, Math.round(m * inv)); blurField(f, n, r, false); blurField(f, n, r, false); };
    soft(a, 0.75); yield; soft(b, 0.75); yield; soft(w, 2.2); yield;
    const e = 6 * inv;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      const i = r * n + q, f = Math.min(1, Math.min(r, q, n - 1 - r, n - 1 - q) / e) * 255, o = i * 4;
      this.data[o] = a[i] * f; this.data[o + 1] = b[i] * f; this.data[o + 2] = c[i] * f; this.data[o + 3] = w[i] * f;
    }
    this.x0 = x0; this.z0 = z0;
  }
}
