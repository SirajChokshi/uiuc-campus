import type { XZ } from '../../../core/data.ts';
import type { Item, Stair } from '../furnish.ts';
import { HALF, type Plan } from '../plan.ts';

export const BODY = 0.3, STEP = 0.42, TALL = 1.8;
export const FAR = 0.7;

export interface Box { x: number; z: number; ux: number; uz: number; hx: number; hz: number; ex: number; ez: number }

export function boxOf(x: number, z: number, ux: number, uz: number, w: number, d: number): Box {
  const hx = Math.max(w, 0.02) / 2, hz = Math.max(d, 0.02) / 2, ax = Math.abs(ux), az = Math.abs(uz);
  return { x, z, ux, uz, hx, hz, ex: ax * hx + az * hz, ez: az * hx + ax * hz };
}
export const turned = (x: number, z: number, yaw: number, w: number, d: number) => boxOf(x, z, Math.cos(yaw), -Math.sin(yaw), w, d);

export function gapTo(b: Box, x: number, z: number) {
  const px = x - b.x, pz = z - b.z, u = Math.max(0, Math.abs(px * b.ux + pz * b.uz) - b.hx), v = Math.max(0, Math.abs(pz * b.ux - px * b.uz) - b.hz);
  return u === 0 ? v : v === 0 ? u : Math.sqrt(u * u + v * v);
}

export function meet(a: Box, b: Box, pad = 0) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (Math.abs(dx) >= a.ex + b.ex + pad || Math.abs(dz) >= a.ez + b.ez + pad) return false;
  const apart = (ux: number, uz: number) => {
    const ra = a.hx * Math.abs(a.ux * ux + a.uz * uz) + a.hz * Math.abs(a.ux * uz - a.uz * ux);
    const rb = b.hx * Math.abs(b.ux * ux + b.uz * uz) + b.hz * Math.abs(b.ux * uz - b.uz * ux);
    return Math.abs(dx * ux + dz * uz) >= ra + rb + pad;
  };
  return !(apart(a.ux, a.uz) || apart(-a.uz, a.ux) || apart(b.ux, b.uz) || apart(-b.uz, b.ux));
}

export const shift = (b: Box, dx: number, dz: number): Box => ({ ...b, x: b.x + dx, z: b.z + dz });

export function wallBoxes(P: Plan): Box[] {
  const out: Box[] = [];
  for (const w of P.walls) {
    const ext = w.left < 0 || w.right < 0;
    const sealedL = w.left >= 0 && P.rooms[w.left]?.kind === 'reserved', sealedR = w.right >= 0 && P.rooms[w.right]?.kind === 'reserved';
    let z0 = -HALF, z1 = HALF;
    if (ext) { if (w.left < 0) { z0 = 0; z1 = 0.3; } else { z0 = -0.3; z1 = 0; } }
    else if (sealedL) z1 = 0.06; else if (sealedR) z0 = -0.06;
    const put = (a: number, b: number, o: number, dep: number) => { const t = (a + b) / 2; out.push(boxOf(w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o, w.dx, w.dz, b - a, dep)); };
    const lap = ext ? 0.02 : 0;
    for (const [a, b] of P.solids(w)) put(a - lap, b + lap, (z0 + z1) / 2, z1 - z0);
    for (const c of w.cuts) if (c.kind === 'exit' && c.y0 < 0.1) put(c.t0, c.t1, w.left >= 0 ? 0.15 : -0.15, 0.3);
  }
  return out;
}

export function flightBox(s: Stair): Box {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), len = s.run + s.half;
  return boxOf(s.o[0] - (n * len) / 2 + (c * s.back) / 2, s.o[1] - (c * len) / 2 - (n * s.back) / 2, c, -n, s.w + s.back, len);
}

const stops = (y0: number, h: number) => y0 + h > STEP && y0 < TALL;

export function itemBoxes(it: Item): Box[] {
  if (!it.solid) return [];
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  const put = (x: number, z: number, w: number, d: number) => boxOf(it.x + x * c + z * s, it.z - x * s + z * c, c, -s, w, d);
  if (it.kind === 'hoop') return [put(0, it.d / 2 - 0.5, 1, 1)];
  if (it.parts) return it.parts.filter((q) => stops(it.y, q[3])).map(([x, z, w, , d]) => put(x, z, w, d));
  return stops(it.y, it.kind === 'stage' ? it.h : Math.max(it.h, 0.5)) ? [put(0, 0, it.w, it.d)] : [];
}

export class Buckets<T extends { b: Box }> {
  private m = new Map<number, T[]>();
  private stamp = 0;
  private seen = new Map<T, number>();
  private key(i: number, j: number) { return (i + 4096) * 8192 + j + 4096; }
  add(t: T) {
    const { b } = t;
    for (let i = Math.floor((b.x - b.ex) / 4); i <= Math.floor((b.x + b.ex) / 4); i++) for (let j = Math.floor((b.z - b.ez) / 4); j <= Math.floor((b.z + b.ez) / 4); j++) {
      const k = this.key(i, j), l = this.m.get(k);
      if (l) l.push(t); else this.m.set(k, [t]);
    }
  }
  remove(t: T) {
    const { b } = t;
    for (let i = Math.floor((b.x - b.ex) / 4); i <= Math.floor((b.x + b.ex) / 4); i++) for (let j = Math.floor((b.z - b.ez) / 4); j <= Math.floor((b.z + b.ez) / 4); j++) {
      const l = this.m.get(this.key(i, j)), q = l ? l.indexOf(t) : -1;
      if (q >= 0) l!.splice(q, 1);
    }
  }
  near(x: number, z: number, rx: number, rz = rx): T[] {
    const out: T[] = [], st = ++this.stamp;
    for (let i = Math.floor((x - rx) / 4); i <= Math.floor((x + rx) / 4); i++) for (let j = Math.floor((z - rz) / 4); j <= Math.floor((z + rz) / 4); j++) {
      const l = this.m.get(this.key(i, j));
      if (l) for (const t of l) if (Math.abs(t.b.x - x) <= t.b.ex + rx && Math.abs(t.b.z - z) <= t.b.ez + rz && this.seen.get(t) !== st) { this.seen.set(t, st); out.push(t); }
    }
    return out;
  }
  gap(x: number, z: number, max = 1) {
    let best = max;
    for (let i = Math.floor((x - max) / 4); i <= Math.floor((x + max) / 4); i++) for (let j = Math.floor((z - max) / 4); j <= Math.floor((z + max) / 4); j++) {
      const l = this.m.get(this.key(i, j));
      if (l) for (const t of l) { const d = gapTo(t.b, x, z); if (d < best) best = d; }
    }
    return best;
  }
}

export class Walk {
  P: Plan; k: number; cell: number; w: number; h: number; n: number; x0: number; z0: number;
  room: Int32Array;
  need: number;
  private q: Int32Array;
  constructor(P: Plan, k = 1) {
    const g = P.grid;
    this.P = P;
    this.k = k;
    this.cell = g.cell / this.k; this.w = g.w * this.k; this.h = g.h * this.k; this.n = this.w * this.h; this.x0 = g.x0; this.z0 = g.z0;
    this.need = Math.round((BODY - this.cell * 0.25) * 100);
    this.room = new Int32Array(this.n);
    this.q = new Int32Array(this.n);
    const shut = P.rooms.map((r) => r.kind === 'reserved');
    for (let j = 0; j < this.h; j++) {
      const row = ((j / this.k) | 0) * g.w;
      for (let i = 0; i < this.w; i++) { const r = P.cellRoom[row + ((i / this.k) | 0)]; this.room[j * this.w + i] = r >= 0 && !shut[r] ? r : -1; }
    }
    for (const w of P.walls) {
      if (!w.gap || w.left < 0 || w.right < 0 || shut[w.left] || shut[w.right]) continue;
      for (const c of w.cuts) {
        if (c.y0 >= 0.1 || c.kind === 'exit') continue;
        const t = (c.t0 + c.t1) / 2, b = boxOf(w.a[0] + w.dx * t, w.a[1] + w.dz * t, w.dx, w.dz, c.t1 - c.t0, w.gap * 2);
        this.each(b, 0, (q, d) => { if (d === 0 && this.room[q] < 0) this.room[q] = (this.cz(q) - b.z) * w.dx - (this.cx(q) - b.x) * w.dz > 0 ? w.left : w.right; });
      }
    }
  }
  cx(q: number) { return this.x0 + ((q % this.w) + 0.5) * this.cell; }
  cz(q: number) { return this.z0 + (((q / this.w) | 0) + 0.5) * this.cell; }
  pt(q: number): XZ { return [this.cx(q), this.cz(q)]; }
  idx(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  get area() { return this.cell * this.cell; }
  each(b: Box, r: number, f: (q: number, d: number) => void) {
    const c = this.cell, i0 = Math.max(0, Math.floor((b.x - b.ex - r - this.x0) / c)), i1 = Math.min(this.w - 1, Math.floor((b.x + b.ex + r - this.x0) / c));
    const j0 = Math.max(0, Math.floor((b.z - b.ez - r - this.z0) / c)), j1 = Math.min(this.h - 1, Math.floor((b.z + b.ez + r - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.w + i, gapTo(b, this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c));
  }
  blank() { return new Uint8Array(this.n).fill(FAR * 100); }
  mark(F: Uint8Array, b: Box) {
    const c = this.cell, r = FAR, W = this.w;
    const i0 = Math.max(0, Math.floor((b.x - b.ex - r - this.x0) / c)), i1 = Math.min(W - 1, Math.floor((b.x + b.ex + r - this.x0) / c));
    const j0 = Math.max(0, Math.floor((b.z - b.ez - r - this.z0) / c)), j1 = Math.min(this.h - 1, Math.floor((b.z + b.ez + r - this.z0) / c));
    for (let j = j0; j <= j1; j++) {
      const pz = this.z0 + (j + 0.5) * c - b.z;
      for (let i = i0; i <= i1; i++) {
        const q = j * W + i;
        if (F[q] === 0 || this.room[q] < 0) continue;
        const px = this.x0 + (i + 0.5) * c - b.x;
        let u = Math.abs(px * b.ux + pz * b.uz) - b.hx, v = Math.abs(pz * b.ux - px * b.uz) - b.hz;
        if (u < 0) u = 0;
        if (v < 0) v = 0;
        const d = Math.floor((u === 0 ? v : v === 0 ? u : Math.sqrt(u * u + v * v)) * 100);
        if (d < F[q]) F[q] = d;
      }
    }
  }
  fits(F: Uint8Array, q: number) { return q >= 0 && this.room[q] >= 0 && F[q] >= this.need; }
  flood(F: Uint8Array, from: number[], need = this.need, into: Uint8Array = new Uint8Array(this.n)) {
    const W = this.w, Q = this.q, R = this.room;
    let t = 0;
    for (const a of from) if (a >= 0 && R[a] >= 0 && F[a] >= need && !into[a]) { into[a] = 1; Q[t++] = a; }
    for (let h = 0; h < t; h++) {
      const a = Q[h];
      let b = a + 1; if (into[b] === 0 && F[b] >= need && R[b] >= 0) { into[b] = 1; Q[t++] = b; }
      b = a - 1; if (into[b] === 0 && F[b] >= need && R[b] >= 0) { into[b] = 1; Q[t++] = b; }
      b = a + W; if (into[b] === 0 && F[b] >= need && R[b] >= 0) { into[b] = 1; Q[t++] = b; }
      b = a - W; if (into[b] === 0 && F[b] >= need && R[b] >= 0) { into[b] = 1; Q[t++] = b; }
    }
    return into;
  }
  near(x: number, z: number, max: number, ok: (q: number) => boolean) {
    const ci = Math.floor((x - this.x0) / this.cell), cj = Math.floor((z - this.z0) / this.cell), R = Math.ceil(max / this.cell);
    let best = -1, bd = max * max;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * this.cell > Math.sqrt(bd)) break;
      for (let j = Math.max(0, cj - r); j <= Math.min(this.h - 1, cj + r); j++) {
        const edge = j === cj - r || j === cj + r;
        for (let i = ci - r; i <= ci + r; i += edge ? 1 : 2 * r || 1) {
          if (i < 0 || i >= this.w) continue;
          const q = j * this.w + i, d = (this.x0 + (i + 0.5) * this.cell - x) ** 2 + (this.z0 + (j + 0.5) * this.cell - z) ** 2;
          if (d < bd && ok(q)) { bd = d; best = q; }
        }
      }
    }
    return best;
  }
  around(F: Uint8Array, from: number[], metres: number, ok: (q: number) => boolean = () => true): Map<number, number> {
    const seen = new Map<number, number>(), Q: number[] = [], most = Math.round(metres / this.cell);
    for (const a of from) if (this.fits(F, a) && !seen.has(a) && ok(a)) { seen.set(a, 0); Q.push(a); }
    for (let h = 0; h < Q.length; h++) {
      const a = Q[h], s = seen.get(a)!;
      if (s >= most) continue;
      for (let d = 0; d < 4; d++) {
        const b = d === 0 ? a + 1 : d === 1 ? a - 1 : d === 2 ? a + this.w : a - this.w;
        if (this.fits(F, b) && !seen.has(b) && ok(b)) { seen.set(b, s + 1); Q.push(b); }
      }
    }
    return seen;
  }
}
