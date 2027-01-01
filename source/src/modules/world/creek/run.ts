import { clamp, lerp } from '../util.ts';
import { FOOT, RIM, SHORE, across, between, heightOn, type Fall, type Half, type Section, type Station, type Stretch } from './course.ts';
import type { Abutment } from './seams-spot.ts';
import type { Mode, Side, XZ } from './types.ts';

export type V3 = [number, number, number];
const K = (s: Side) => (s === 'right' ? 1 : 0);

function stationAt(A: Station, B: Station, t: number): Station {
  let nx = lerp(A.nx, B.nx, t), nz = lerp(A.nz, B.nz, t);
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  return { i: A.i, s: lerp(A.s, B.s, t), x: lerp(A.x, B.x, t), z: lerp(A.z, B.z, t), nx, nz, level: A.level, half: A.half, raw: A.raw, extent: A.extent, room: A.room, pond: A.pond, g: A.g };
}
function heightAt(A: Half, C: Half, t: number, o: number) {
  if (t === 0) return heightOn(A, o);
  if (t === 1) return heightOn(C, o);
  for (let k = RIM; k > 0; k--) {
    const o0 = lerp(A.o[k - 1], C.o[k - 1], t), o1 = lerp(A.o[k], C.o[k], t);
    if (o >= o0 && o1 > o0) return lerp(lerp(A.y[k - 1], C.y[k - 1], t), lerp(A.y[k], C.y[k], t), clamp((o - o0) / (o1 - o0), 0, 1));
  }
  return lerp(A.y[0], C.y[0], t);
}

export interface BankPoint {
  s: number; x: number; z: number;
  out: XZ;
  level: number;
  shore: number; rim: number; top: number;
  half: Half;
  at(d: number, y?: number): V3;
}

export class Run {
  readonly S: Stretch; readonly secs: Section[]; readonly len: number; readonly index: number; readonly mode: Mode;
  readonly ends: [{ next?: string; closed: boolean; wall?: Abutment }, { next?: string; closed: boolean; wall?: Abutment }];
    drawEnd = [true, true];
  readonly falls: Fall[];
    widest: number;
    solidEnd = [true, true];
  constructor(S: Stretch, secs: Section[], mode: Mode, open: [boolean, boolean]) {
    this.S = S; this.secs = secs; this.falls = secs.flatMap((q) => (q.fall ? [q.fall] : [])); this.len = secs[secs.length - 1].s; this.index = S.index; this.mode = mode;
    this.widest = secs.reduce((m, q) => Math.max(m, q.halves[0].o[RIM], q.halves[1].o[RIM]), 0);
    this.ends = [{ next: S.prev?.key, closed: !open[0] }, { next: S.next?.key, closed: !open[1] }];
  }
  private span(s: number) {
    const q = this.secs;
    let lo = 0, hi = q.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (q[m].s <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  section(s: number): Section {
    const q = this.secs;
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = q[lo], b = q[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    if (t === 0) return a;
    if (t === 1) return b;
    return { st: stationAt(a.st, b.st, t), s, level: lerp(a.level, b.level, t), halves: [between(a.halves[0], b.halves[0], t), between(a.halves[1], b.halves[1], t)], seam: lerp(a.seam, b.seam, t) };
  }
  private off(s: number, k: number, j: number) {
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    return t === 0 ? a.halves[k].o[j] : t === 1 ? b.halves[k].o[j] : lerp(a.halves[k].o[j], b.halves[k].o[j], t);
  }
  within(x: number, z: number, j: number) {
    const l = this.locate(x, z);
    return l.s > 0 && l.s < this.len && Math.abs(l.o) < this.off(l.s, l.o < 0 ? 0 : 1, j);
  }
  beside(x: number, z: number, reach: number) {
    const l = this.locate(x, z);
    if (l.d > this.widest + reach) return false;
    if (l.s <= 0.01 || l.s >= this.len - 0.01) {
      const c = this.centre(l.s), along = (x - c.x) * c.dx + (z - c.z) * c.dz;
      if (l.s <= 0.01 && along < (this.S.prev ? 0 : -reach)) return false;
      if (l.s >= this.len - 0.01 && along > (this.S.next ? 0 : reach)) return false;
    }
    return Math.abs(l.o) < this.off(l.s, l.o < 0 ? 0 : 1, RIM) + reach;
  }
  centre(s: number) {
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1), A = a.st, B = b.st;
    if (t === 0 || t === 1) { const st = t ? B : A; return { x: st.x, z: st.z, dx: st.nz, dz: -st.nx }; }
    const nx = lerp(A.nx, B.nx, t), nz = lerp(A.nz, B.nz, t), l = Math.hypot(nx, nz) || 1;
    return { x: lerp(A.x, B.x, t), z: lerp(A.z, B.z, t), dx: nz / l, dz: -(nx / l) };
  }
  at(s: number, o = 0, y?: number): V3 {
    if (y !== undefined) { const c = this.centre(s); return [c.x + -c.dz * o, y, c.z + c.dx * o]; }
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1), k = o < 0 ? 0 : 1;
    const h = heightAt(a.halves[k], b.halves[k], t, Math.abs(o));
    if (t === 0 || t === 1) { const st = t ? b.st : a.st; return [st.x + st.nx * o, h, st.z + st.nz * o]; }
    const A = a.st, B = b.st;
    let nx = lerp(A.nx, B.nx, t), nz = lerp(A.nz, B.nz, t);
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    return [lerp(A.x, B.x, t) + nx * o, h, lerp(A.z, B.z, t) + nz * o];
  }
  water(s: number) {
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    return t === 0 ? a.level : t === 1 ? b.level : lerp(a.level, b.level, t);
  }
  weight(s: number) {
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    return t === 0 ? a.seam : t === 1 ? b.seam : lerp(a.seam, b.seam, t);
  }
  locate(x: number, z: number) {
    const A = (this.axis ??= this.flatten());
    let bi = -1, bt = 0, bd = Infinity;
    for (let i = 0, k = 0; k < A.length; i++, k += 5) {
      const ax = x - A[k], az = z - A[k + 1], ex = A[k + 2], ez = A[k + 3];
      let t = (ax * ex + az * ez) * A[k + 4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax - ex * t, pz = az - ez * t, d = px * px + pz * pz;
      if (d < bd) { bd = d; bi = i; bt = t; }
    }
    if (bi < 0) return { s: 0, o: 0, d: Infinity };
    const a = this.secs[bi], k = bi * 5;
    return { s: lerp(a.s, this.secs[bi + 1].s, bt), o: (x - A[k] - A[k + 2] * bt) * a.st.nx + (z - A[k + 1] - A[k + 3] * bt) * a.st.nz, d: Math.sqrt(bd) };
  }
  private axis?: Float64Array;
  private flatten() {
    const q = this.secs, A = new Float64Array(Math.max(0, q.length - 1) * 5);
    for (let i = 0; i + 1 < q.length; i++) { const a = q[i].st, b = q[i + 1].st, ex = b.x - a.x, ez = b.z - a.z; A.set([a.x, a.z, ex, ez, 1 / (ex * ex + ez * ez || 1)], i * 5); }
    return A;
  }
  sAt(axis: 'x' | 'z', v: number) {
    for (let i = 0; i + 1 < this.secs.length; i++) {
      const a = this.secs[i].st[axis] - v, b = this.secs[i + 1].st[axis] - v;
      if ((a <= 0) !== (b <= 0)) return lerp(this.secs[i].s, this.secs[i + 1].s, a / (a - b));
    }
    return Math.abs(this.secs[0].st[axis] - v) < Math.abs(this.secs[this.secs.length - 1].st[axis] - v) ? 0 : this.len;
  }
  bank(s: number, side: Side): BankPoint {
    s = clamp(s, 0, this.len);
    const lo = this.span(s), a = this.secs[lo], b = this.secs[lo + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1), k = K(side), end = t === 0 ? a : t === 1 ? b : undefined;
    const h = end ? end.halves[k] : between(a.halves[k], b.halves[k], t), st = end ? end.st : stationAt(a.st, b.st, t), g = k ? 1 : -1, [x, z] = across(st, k ? h.o[SHORE] : -h.o[SHORE]);
    const level = this.mode === 'grade' ? h.y[SHORE] + 0.02 : end ? end.level : lerp(a.level, b.level, t);
    return { s: end ? end.s : s, x, z, out: [st.nx * g, st.nz * g], level, shore: h.o[SHORE], rim: h.o[RIM], top: Math.max(h.y[0], h.y[1], h.y[2], h.y[3], h.y[4], h.y[5], h.y[6], h.y[7], h.y[8]), half: h,
      at: (d, y) => { const o = h.o[SHORE] + d, e = k ? o : -o; return [st.x + st.nx * e, y ?? heightOn(h, o), st.z + st.nz * e]; } };
  }
  stations(s0 = 0, s1 = this.len, step = 2) {
    s0 = clamp(s0, 0, this.len); s1 = clamp(s1, s0, this.len);
    const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6));
    return Array.from({ length: n + 1 }, (_, i) => lerp(s0, s1, i / n));
  }
  line(side: Side, o: { s0?: number; s1?: number; step?: number; d?: number; up?: number; from?: 'shore' | 'rim' | 'foot' } = {}): V3[] {
    const j = o.from === 'rim' ? RIM : o.from === 'foot' ? FOOT : SHORE;
    return this.stations(o.s0, o.s1, o.step).map((s) => { const b = this.bank(s, side), d = b.half.o[j] - b.shore + (o.d ?? 0), p = b.at(d); p[1] += o.up ?? 0; return p; });
  }
  band(side: Side, d0: number, d1: number, s0 = 0, s1 = this.len, step = 3): XZ[] {
    const ss = this.stations(s0, s1, step), f = (d: number) => ss.map((s): XZ => { const p = this.bank(s, side).at(d); return [p[0], p[2]]; });
    return [...f(d0), ...f(d1).reverse()];
  }
  shore(step = 2): { x: number; z: number; out: XZ; level: number; s: number; side: Side }[] {
    const ss = this.stations(0, this.len, step), f = (side: Side) => (s: number) => { const b = this.bank(s, side); return { x: b.x, z: b.z, out: b.out, level: b.level, s, side }; };
    return [...ss.map(f('right')), ...ss.reverse().map(f('left'))];
  }
  ownEnd(end: 0 | 1, o: { collide?: boolean } = {}) { this.drawEnd[end] = false; if (o.collide === false) this.solidEnd[end] = false; }
}
