import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, inPoly, rCenter, rw, rd, type Rect } from '../geom.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { kit, type Kit, type KitName } from './service-stock.ts';

const HALF = 0.08;
export interface Side { a: XZ; dir: XZ; n: XZ; len: number; yaw: number; glass: [number, number, number, number][];   far: number;   entry: boolean }
interface Box { x: number; z: number; ux: number; uz: number; hw: number; hd: number; r: Rect }
export interface Piece { it: Item; k: Kit; box: Box; use?: Box; side?: Side; t?: number; n: XZ }
export interface Row { side: Side; t0: number; t1: number; pieces: Piece[] }
export type Score = (s: Side, t: number) => number;

const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const on = (s: Side, t: number, o = 0): XZ => [s.a[0] + s.dir[0] * t + s.n[0] * o, s.a[1] + s.dir[1] * t + s.n[1] * o];
const along = (s: Side, p: XZ) => (p[0] - s.a[0]) * s.dir[0] + (p[1] - s.a[1]) * s.dir[1];
const out = (s: Side, p: XZ) => (p[0] - s.a[0]) * s.n[0] + (p[1] - s.a[1]) * s.n[1];

function box(x: number, z: number, w: number, d: number, n: XZ): Box {
  const ux = -n[1], uz = n[0], hw = w / 2, hd = d / 2;
  const ex = Math.abs(ux) * hw + Math.abs(n[0]) * hd, ez = Math.abs(uz) * hw + Math.abs(n[1]) * hd;
  return { x, z, ux, uz, hw, hd, r: { x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez } };
}
const rectBox = (r: Rect) => box((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, rw(r), rd(r), [0, 1]);
function hit(a: Box, b: Box, slack = 0.005) {
  if (a.r.x0 >= b.r.x1 - slack || b.r.x0 >= a.r.x1 - slack || a.r.z0 >= b.r.z1 - slack || b.r.z0 >= a.r.z1 - slack) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  const ext = (q: Box, ax: number, az: number) => Math.abs(q.ux * ax + q.uz * az) * q.hw + Math.abs(-q.uz * ax + q.ux * az) * q.hd;
  for (const [ax, az] of [[a.ux, a.uz], [-a.uz, a.ux], [b.ux, b.uz], [-b.uz, b.ux]]) if (Math.abs(dx * ax + dz * az) >= ext(a, ax, az) + ext(b, ax, az) - slack) return false;
  return true;
}
const corners = (b: Box, e = 0): XZ[] => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [b.x + b.ux * (b.hw + e) * i - b.uz * (b.hd + e) * j, b.z + b.uz * (b.hw + e) * i + b.ux * (b.hd + e) * j]);

export class Fit {
  f: Floor; plan: Plan; r: PRoom; R: () => number;
  sides: Side[] = []; pieces: Piece[] = []; items: Item[] = [];
  door?: Door; entry: XZ; mid: XZ;
  short: number; long: number; area: number;
  ease = 1;
  private keep: Box[] = []; private leaves: Box[] = [];
  private square: boolean;
  private gi: number; private gj: number; private gw: number; private gh: number;
  private free: Uint8Array; private shut: Uint8Array; private seen: Uint8Array; private queue: Int32Array;
  private anchors: number[] = []; private steps: number[][] = [];
  private cellA: number; private misses = 0;

  constructor(f: Floor, r: PRoom, R: () => number) {
    this.f = f; this.plan = f.plan; this.r = r; this.R = R;
    const p = f.plan, g = p.grid;
    this.area = r.area; this.short = Math.min(rw(r.inner), rd(r.inner)); this.long = Math.max(rw(r.inner), rd(r.inner));
    this.mid = rCenter(r.inner);
    this.square = r.poly.length === 1 && r.poly[0].length === 4 && r.area > rw(r.box) * rd(r.box) * 0.99;
    const doors = r.doors.filter((d) => d.kind !== 'window');
    const rank = (d: Door) => (d.kind === 'exit' ? 3 : 0) + (d.a === r.i ? 2 : 0) + Math.min(d.w, 3) * 0.1;
    this.door = doors.slice().sort((a, b) => rank(b) - rank(a))[0];
    this.entry = this.door?.at ?? r.spot;
    this.findSides();

    const snug = r.area < 16 || this.short < 3;
    for (const d of doors) {
      const wide = d.kind === 'open' && d.w > 3;
      const depth = d.gap + (snug ? 1.1 : wide ? 1.6 : r.area > 60 ? 2 : 1.6);
      this.keep.push(rectBox(approach(d, r.i, depth, snug ? 0.2 : 0.05, 2.6)));
      if (d.kind === 'door' && d.a === r.i && d.wall) {
        const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, two = d.w > 1.9, lw = Math.min((d.w - 0.12) / (two ? 2 : 1), 1.1);
        for (const s of two ? [t - d.w / 2 + 0.04, t + d.w / 2 - 0.04] : [t - d.w / 2 + 0.04]) {
          const c = HALF + lw / 2;
          this.leaves.push(box(w.a[0] + w.dx * s + d.n[0] * c, w.a[1] + w.dz * s + d.n[1] * c, 0.3, lw + 0.1, d.n));
        }
      }
    }
    const hold = (q: XZ, m: number) => this.keep.push(box(q[0], q[1], m * 2, m * 2, [0, 1]));
    const spots: XZ[] = [];
    for (const e of p.exits) {
      if (e.door.a === r.i) { spots.push(e.spot); hold(e.spot, 0.8); }
      if (e.land && p.roomAt(e.land[0], e.land[1]) === r.i) { spots.push(e.land); hold(e.land, 1.2); }
    }
    for (const l of p.links) if (l.room === r.i) { spots.push(l.spot); hold(l.spot, 0.9); hold(l.at, 1.2); }
    for (const s of f.stairs) if (s.link.room === r.i) {
      const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
      this.keep.push(box(s.o[0] + (fx * len - fz * s.back) / 2, s.o[1] + (fz * len + fx * s.back) / 2, s.w + s.back + 1.2, len + 1.2, [fx, fz]));
      spots.push(s.at); hold(s.at, 0.8);
    }
    for (const q of f.keep) if (p.roomAt(q[0], q[1]) === r.i) { spots.push(q); hold(q, 0.55); }

    this.gi = g.ci(r.box.x0) - 1; this.gj = g.cj(r.box.z0) - 1;
    this.gw = g.ci(r.box.x1) - this.gi + 2; this.gh = g.cj(r.box.z1) - this.gj + 2;
    this.cellA = g.cell * g.cell;
    const N = this.gw * this.gh;
    this.free = new Uint8Array(N); this.shut = new Uint8Array(N); this.seen = new Uint8Array(N); this.queue = new Int32Array(N);
    for (let j = 1; j < this.gh - 1; j++) for (let i = 1; i < this.gw - 1; i++) {
      const I = i + this.gi, J = j + this.gj;
      if (I < 0 || J < 0 || I >= g.w || J >= g.h) continue;
      const k = J * g.w + I;
      if (p.cellRoom[k] === r.i && p.reach[k] && !p.block[k]) this.free[j * this.gw + i] = p.lanes.has(k) ? 2 : 1;
    }
    const anchor = (x: number, z: number) => {
      const k = p.nearest(x, z, 1.2, (q) => p.cellRoom[q] === r.i && !!p.reach[q]);
      if (k < 0) return;
      const c = this.local(g.cx(k), g.cz(k));
      if (c >= 0 && this.free[c]) this.anchors.push(c);
    };
    for (const d of doors) {
      const n = into(d, r.i);
      anchor(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45);
      if (d.kind === 'open' && d.w > 4) continue;
      const cells: number[] = [], q = approach(d, r.i, d.gap + 1.8, 0.1, 2.4);
      this.each(q, (c, x, z) => { if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && this.free[c] && (x - d.at[0]) * n[0] + (z - d.at[1]) * n[1] > d.gap * 0.5 + 0.8) cells.push(c); });
      if (cells.length * this.cellA >= 0.6) this.steps.push(cells);
    }
    for (const q of spots) anchor(q[0], q[1]);
    if (!this.anchors.length) anchor(r.spot[0], r.spot[1]);
    if (this.anchors.length) { this.flood(); this.anchors = this.anchors.filter((c) => this.seen[c]); this.steps = this.steps.map((s) => s.filter((c) => this.seen[c])).filter((s) => s.length); }
  }

  private findSides() {
    const r = this.r, raw: Side[] = [];
    for (const w of r.walls) {
      const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], dir: XZ = [w.dx * sg, w.dz * sg];
      const face = w.left < 0 || w.right < 0 ? 0 : HALF, o = sg > 0 ? w.a : w.b;
      const flip = (t0: number, t1: number): [number, number] => (sg > 0 ? [t0, t1] : [w.len - t1, w.len - t0]);
      for (const [s0, s1] of this.plan.solids(w)) {
        const [t0, t1] = flip(s0, s1);
        const glass = w.cuts.filter((c) => c.y0 >= 0.1 && c.t1 > s0 && c.t0 < s1).map((c) => { const [a, b] = flip(c.t0, c.t1); return [a - t0, b - t0, c.y0, c.y1] as [number, number, number, number]; });
        raw.push({ a: [o[0] + dir[0] * t0 + n[0] * face, o[1] + dir[1] * t0 + n[1] * face], dir, n, len: t1 - t0, yaw: yawFromDir(n[0], n[1]), glass, far: 0, entry: false });
      }
    }
    for (let i = 0; i < raw.length; i++) for (let j = 0; j < raw.length; j++) {
      const a = raw[i], b = raw[j];
      if (i === j || a.len <= 0 || b.len <= 0 || a.n[0] * b.n[0] + a.n[1] * b.n[1] < 0.999) continue;
      const jog = out(a, b.a);
      if (Math.abs(along(a, b.a) - a.len) > 0.06 || Math.abs(jog) > 0.1) continue;
      if (jog > 0) a.a = on(a, 0, jog);
      const off = along(a, b.a);
      a.glass.push(...b.glass.map(([t0, t1, y0, y1]) => [t0 + off, t1 + off, y0, y1] as [number, number, number, number]));
      a.len = off + b.len; b.len = 0; j = -1;
    }
    const en = this.door ? into(this.door, r.i) : null;
    for (const s of raw) {
      if (s.len < 0.5) continue;
      const blocked = (t: number) => !inPoly(r.poly, ...on(s, t, 0.1));
      let a = 0, b = s.len;
      if (blocked(-0.05)) a += HALF + 0.01;
      if (blocked(s.len + 0.05)) b -= HALF + 0.01;
      if (b - a < 0.4) continue;
      s.a = on(s, a); s.len = b - a;
      s.glass = s.glass.map(([t0, t1, y0, y1]) => [t0 - a, t1 - a, y0, y1]);
      s.far = dist(on(s, s.len / 2), this.entry);
      s.entry = !!en && s.n[0] * en[0] + s.n[1] * en[1] > 0.9 && Math.abs(out(s, this.entry)) < 0.6;
      this.sides.push(s);
    }
    this.sides.sort((a, b) => b.len - a.len);
  }

  private local(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.gi, j = g.cj(z) - this.gj;
    return i < 0 || j < 0 || i >= this.gw || j >= this.gh ? -1 : j * this.gw + i;
  }
  private each(q: Rect, fn: (c: number, x: number, z: number) => void) {
    const g = this.plan.grid;
    const i0 = Math.max(0, g.ci(q.x0) - this.gi), i1 = Math.min(this.gw - 1, g.ci(q.x1) - this.gi), j0 = Math.max(0, g.cj(q.z0) - this.gj), j1 = Math.min(this.gh - 1, g.cj(q.z1) - this.gj);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * this.gw + i, g.x0 + (i + this.gi + 0.5) * g.cell, g.z0 + (j + this.gj + 0.5) * g.cell);
  }
  private mark(b: Box, v: number) {
    this.each({ x0: b.r.x0 - 0.3, x1: b.r.x1 + 0.3, z0: b.r.z0 - 0.3, z1: b.r.z1 + 0.3 }, (c) => { this.shut[c] += v; });
  }
  private flood() {
    const { seen, queue, free, shut, gw } = this;
    seen.fill(0);
    let n = 0;
    const a = this.anchors[0];
    if (shut[a] && free[a] !== 2) return 0;
    seen[a] = 1; queue[n++] = a;
    for (let h = 0; h < n; h++) {
      const c = queue[h];
      for (let s = 0; s < 4; s++) {
        const q = s === 0 ? c + 1 : s === 1 ? c - 1 : s === 2 ? c + gw : c - gw;
        if (free[q] && !seen[q] && (!shut[q] || free[q] === 2)) { seen[q] = 1; queue[n++] = q; }
      }
    }
    return n;
  }
  private walkable() {
    if (!this.anchors.length) return true;
    const got = this.flood();
    if (!got || this.anchors.some((c) => !this.seen[c]) || this.steps.some((s) => s.filter((c) => this.seen[c]).length < Math.min(s.length, 4))) return false;
    let lost = 0;
    for (let c = 0; c < this.free.length; c++) if (this.free[c] && !this.shut[c] && !this.seen[c]) lost++;
    return lost * this.cellA < 2;
  }

  k(name: KitName): Kit | null {
    const k = kit(this.f, this.r, name);
    return k && k.y + k.h < this.r.h - 0.05 ? k : null;
  }
  count(...names: string[]) { return this.pieces.reduce((s, p) => s + (names.includes(p.k.name) ? p.k.n : 0), 0); }
  inside(b: Box, e = 0) {
    if (this.square) { const q = this.r.box; return b.r.x0 - e >= q.x0 - 0.01 && b.r.x1 + e <= q.x1 + 0.01 && b.r.z0 - e >= q.z0 - 0.01 && b.r.z1 + e <= q.z1 + 0.01; }
    return corners(b, e).every((c) => inPoly(this.r.poly, c[0], c[1])) && inPoly(this.r.poly, b.x, b.z);
  }
  private glazed(s: Side, t0: number, t1: number, y0: number, y1: number) {
    return s.glass.some(([a, b, g0, g1]) => t1 > a - 0.05 && t0 < b + 0.05 && y1 > g0 + 0.2 && y0 < g1);
  }

  private make(k: Kit, x: number, z: number, n: XZ, y = k.y, front = k.front): Piece {
    const b = box(x, z, k.w, k.d, n), depth = front * this.ease;
    const it: Item = { kind: k.kind, src: k.src, x, z, y, yaw: yawFromDir(n[0], n[1]), w: k.w, h: k.h, d: k.d, solid: k.solid, tint: 0, room: this.r.i, seat: k.seat, model: k.model, parts: k.parts };
    const use = depth > 0.05 ? box(x + (n[0] * (k.d + depth)) / 2, z + (n[1] * (k.d + depth)) / 2, Math.max(0.2, k.w * 0.8), depth, n) : undefined;
    return { it, k, box: b, use, n };
  }
  private clear(p: Piece) {
    const b = p.box, body = p.k.side ? box(b.x, b.z, p.k.w + p.k.side * 2, p.k.d, p.n) : b;
    if (!this.inside(body, -0.02)) return false;
    if (this.keep.some((q) => hit(q, b)) || this.leaves.some((q) => hit(q, b))) return false;
    if (p.use && !this.inside(p.use, 0.02)) return false;
    for (const o of this.pieces) {
      if (o.it.y > 0.2) { if (o.it.y < p.it.h && hit(o.box, b)) return false; continue; }
      if (hit(o.box, body) || (o.k.side && hit(box(o.box.x, o.box.z, o.k.w + o.k.side * 2, o.k.d, o.n), b))) return false;
      if ((p.use && hit(o.box, p.use)) || (o.use && hit(b, o.use))) return false;
    }
    return true;
  }
  private commit(ps: Piece[]) {
    for (const p of ps) if (p.it.solid) this.mark(p.box, 1);
    if (ps.some((p) => p.it.solid) && !this.walkable()) { for (const p of ps) if (p.it.solid) this.mark(p.box, -1); return false; }
    for (const p of ps) { this.pieces.push(p); this.items.push(p.it); }
    return true;
  }
  private against(k: Kit, s: Side, t: number, y = k.y, front = k.front) {
    const [x, z] = on(s, t, k.d / 2 + 0.01), p = this.make(k, x, z, s.n, y, front);
    p.side = s; p.t = t;
    return p;
  }

  static width(ks: Kit[], gap = 0) { return ks.reduce((s, k) => s + k.w + k.side * 2, 0) + gap * Math.max(0, ks.length - 1); }

  private lay(ks: Kit[], s: Side, t0: number, gap: number, front?: number): Piece[] | null {
    const ps: Piece[] = [];
    let t = t0;
    for (const k of ks) {
      const c = t + k.side + k.w / 2;
      if (k.h > 1.2 && this.glazed(s, c - k.w / 2, c + k.w / 2, 0, k.h)) return null;
      const p = this.against(k, s, c, k.y, front ?? k.front);
      if (!this.clear(p)) return null;
      ps.push(p); t += k.w + k.side * 2 + gap;
    }
    return ps;
  }

  row(list: (Kit | null)[], score: Score, o: { gap?: number; front?: number } = {}): Row | null {
    const ks = list.filter((k): k is Kit => !!k);
    if (!ks.length) return null;
    const gap = o.gap ?? 0, W = Fit.width(ks, gap), cands: [number, Side, number][] = [];
    for (const s of this.sides) {
      const a = 0, b = s.len - W;
      if (b < a - 1e-6) continue;
      const step = Math.max(0.15, (b - a) / 40), ts = new Set<number>([a, Math.max(a, b)]);
      for (let t = a + step; t < b; t += step) ts.add(t);
      for (const p of this.pieces) if (p.side === s && p.it.y < 0.2) {
        const e = p.k.w / 2 + p.k.side;
        for (const t of [p.t! + e + gap, p.t! - e - gap - W]) if (t >= a && t <= b) ts.add(t);
      }
      for (const t of ts) { const v = score(s, t + W / 2); if (v < Infinity) cands.push([v, s, t]); }
    }
    cands.sort((p, q) => p[0] - q[0]);
    let tries = 0;
    const failed: [Side, number][] = [];
    for (const [, s, t] of cands) {
      if (failed.some(([q, u]) => q === s && Math.abs(u - t) < 0.5)) continue;
      const ps = this.lay(ks, s, t, gap, o.front);
      if (!ps) continue;
      if (this.commit(ps)) return { side: s, t0: t, t1: t + W, pieces: ps };
      failed.push([s, t]);
      if (++tries > 8) break;
    }
    return null;
  }
  one(k: Kit | null, score: Score, o: Parameters<Fit['row']>[2] = {}) { return k ? this.row([k], score, o)?.pieces[0] ?? null : null; }

  bank(k: Kit | null, most: number, score: Score, o: { gap?: number; least?: number; front?: number } = {}): Row | null {
    if (!k) return null;
    const per = k.w + k.side * 2 + (o.gap ?? 0), cap = Math.floor((Math.max(0, ...this.sides.map((s) => s.len)) + (o.gap ?? 0)) / per);
    for (let n = Math.min(most, cap); n >= (o.least ?? 1); n -= n > 8 ? 2 : 1) {
      const got = this.row(Array<Kit>(n).fill(k), score, o);
      if (got) return got;
    }
    return null;
  }

   
  near = (p: Piece | Row): Score => {
    const q: XZ = 'pieces' in p ? on(p.side, (p.t0 + p.t1) / 2) : [p.it.x, p.it.z], s0 = p.side;
    return (s, t) => dist(on(s, t), q) + (s0 && s !== s0 ? 1 : 0);
  };
  back: Score = (s, t) => -dist(on(s, t), this.entry) - Math.min(s.len, 8) * 0.25 + (s.entry ? 4 : 0);
  handy: Score = (s, t) => Math.abs(dist(on(s, t), this.entry) - 2.2) + (s.entry ? 0.8 : 0);
  tucked = (w: number, base: Score, pull = 0.6): Score => (s, t) => base(s, t) + Math.min(2, Math.min(t - w / 2, s.len - t - w / 2)) * pull;

   
  mount(k: Kit | null, s: Side, t: number, y?: number, over?: Piece): Piece | null {
    if (!k) return null;
    y ??= k.y;
    if (t - k.w / 2 < 0.02 || t + k.w / 2 > s.len - 0.02 || y + k.h > this.r.h - 0.08 || this.glazed(s, t - k.w / 2, t + k.w / 2, y, y + k.h + 0.2)) return null;
    const p = this.against(k, s, t, y, 0);
    p.it.solid = false;
    const b = box(p.box.x, p.box.z, k.w - 0.02, Math.max(k.d, 0.3), s.n);
    if (this.leaves.some((q) => hit(q, b))) return null;
    for (const o of this.pieces) {
      if (o === over) continue;
      if (o.it.y < y + k.h - 0.01 && o.it.y + o.it.h > y - 0.02 && hit(o.box, b)) return null;
    }
    this.pieces.push(p); this.items.push(p.it);
    return p;
  }
  fix(k: Kit, s: Side, t: number) {
    if (t - k.w / 2 < 0 || t + k.w / 2 > s.len || this.glazed(s, t - k.w / 2, t + k.w / 2, k.y, k.y + k.h + 0.2)) return;
    const p = this.against(k, s, t, k.y, 0);
    p.it.solid = false;
    this.items.push(p.it);
  }
  hang(k: Kit | null, score: Score, y?: number): Piece | null {
    if (!k) return null;
    const cands: [number, Side, number][] = [];
    for (const s of this.sides) for (let t = k.w / 2 + 0.15; t <= s.len - k.w / 2 - 0.15; t += 0.2) {
      const v = score(s, t);
      if (v < Infinity) cands.push([v, s, t]);
    }
    cands.sort((p, q) => p[0] - q[0]);
    for (const [, s, t] of cands) {
      const p = this.mount(k, s, t, y);
      if (p) return p;
    }
    return null;
  }
  atop(host: Piece | null | undefined, k: Kit | null, dx = 0, dz = 0): Piece | null {
    if (!host || !k || host.k.top === undefined) return null;
    const n = host.n, ux = -n[1], uz = n[0];
    const back = host.side ? -Math.max(0, (host.k.d - k.d) / 2 - 0.08) : 0, f = back + dz;
    const p = this.make(k, host.it.x + ux * dx + n[0] * f, host.it.z + uz * dx + n[1] * f, n, host.k.top, 0);
    p.it.solid = false; p.it.seat = undefined;
    if (this.pieces.some((o) => o !== host && o.it.y > 0.2 && o.it.y < p.it.y + p.it.h && o.it.y + o.it.h > p.it.y && hit(o.box, p.box))) return null;
    this.pieces.push(p); this.items.push(p.it);
    return p;
  }

   
  group(lead: Kit, x: number, z: number, n: XZ, more: [Kit, number, number, number][], margin: number, front = 0, walled = false): Piece[] | null {
    const ux = -n[1], uz = n[0], head = this.make(lead, x, z, n, 0, front);
    const ps = [head];
    for (const [k, a, f, turn] of more) {
      const m: XZ = [[n[0], n[1]], [ux, uz], [-n[0], -n[1]], [-ux, -uz]][turn % 4] as XZ;
      ps.push(this.make(k, x + ux * a + n[0] * f, z + uz * a + n[1] * f, m, 0, 0));
    }
    let a0 = 0, a1 = 0, f0 = 0, f1 = 0;
    for (const p of ps) for (const c of corners(p.box)) {
      const a = (c[0] - x) * ux + (c[1] - z) * uz, f = (c[0] - x) * n[0] + (c[1] - z) * n[1];
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); f0 = Math.min(f0, f); f1 = Math.max(f1, f);
    }
    const ca = (a0 + a1) / 2, cf = (f0 + f1) / 2, cx = x + ux * ca + n[0] * cf, cz = z + uz * ca + n[1] * cf;
    const all = box(cx, cz, a1 - a0, f1 - f0, n), ring = box(cx, cz, a1 - a0 + margin * 2, f1 - f0 + margin * 2, n);
    if (!this.inside(ring, walled ? -0.02 : 0.05) || (head.use && !this.inside(head.use)) || this.keep.some((q) => hit(q, all)) || this.leaves.some((q) => hit(q, all))) return null;
    for (const o of this.pieces) if (o.it.y < 0.2 && (hit(o.box, ring) || (o.use && hit(o.use, all)) || (head.use && hit(o.box, head.use)))) return null;
    if (!this.commit(ps)) { this.misses++; return null; }
    if (!walled) head.use = box(cx, cz, a1 - a0 + margin, f1 - f0 + margin, n);
    return ps;
  }

  slot(k: Kit, score: Score, make: (x: number, z: number, n: XZ) => Piece[] | null): Piece[] | null {
    const cands: [number, Side, number][] = [];
    for (const s of this.sides) for (let t = k.w / 2; t <= s.len - k.w / 2; t += 0.25) cands.push([score(s, t), s, t]);
    cands.sort((p, q) => p[0] - q[0]);
    this.misses = 0;
    for (const [, s, t] of cands) { const [x, z] = on(s, t, k.d / 2 + 0.06), g = make(x, z, s.n); if (g) return g; if (this.misses > 10) break; }
    return null;
  }

  spots(score: (p: XZ) => number, step = 0.4, edge = 0.8): XZ[] {
    const b = this.r.inner, st = Math.max(step, Math.sqrt((rw(b) * rd(b)) / 500)), out: [number, XZ][] = [];
    const nx = Math.max(1, Math.floor((rw(b) - edge * 2) / st)), nz = Math.max(1, Math.floor((rd(b) - edge * 2) / st));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const p: XZ = [this.mid[0] + (i - nx / 2) * st, this.mid[1] + (j - nz / 2) * st];
      const v = score(p);
      if (v < Infinity) out.push([v, p]);
    }
    return out.sort((p, q) => p[0] - q[0]).map((q) => q[1]);
  }
  place(spots: XZ[], make: (x: number, z: number) => Piece[] | null): Piece[] | null {
    this.misses = 0;
    for (const [x, z] of spots) { const g = make(x, z); if (g) return g; if (this.misses > 10) break; }
    return null;
  }
  get across(): XZ { return rw(this.r.inner) >= rd(this.r.inner) ? [0, 1] : [1, 0]; }

  dining(t: Kit | null, c: Kit | null, x: number, z: number, n: XZ, margin = 0.6, ends = false) {
    if (!t || !c) return null;
    const per = Math.max(1, Math.floor((t.w + 0.1) / 0.72)), off = t.d / 2 + c.d / 2 - 0.08, more: [Kit, number, number, number][] = [];
    for (let i = 0; i < per; i++) { const a = ((i + 0.5) / per - 0.5) * t.w; more.push([c, a, off, 2], [c, a, -off, 0]); }
    if (ends) more.push([c, t.w / 2 + c.d / 2 - 0.08, 0, 3], [c, -(t.w / 2 + c.d / 2 - 0.08), 0, 1]);
    return this.group(t, x, z, n, more, margin);
  }

  tight<T>(fn: () => T | null): T | null {
    const got = fn();
    if (got) return got;
    const was = this.ease;
    this.ease = 0.55;
    try { return fn(); } finally { this.ease = was; }
  }
  get open() { return this.anchors.length > 0; }
}

export const cap = (v: number, lo: number, hi: number) => clamp(Math.round(v), lo, hi);

export function nook(F: Fit, t: Kit | null, c: Kit | null, score: Score): Piece[] | null {
  if (!t || !c) return null;
  const off = t.w / 2 + c.d / 2 - 0.05, span = { ...t, w: (off + c.d / 2) * 2 + 0.1 };
  return F.slot(span, score, (x, z, n) => F.group(t, x, z, n, [[c, off, 0.05, 3], [c, -off, 0.05, 1]], 0, 0.5, true));
}
