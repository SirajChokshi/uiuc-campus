import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { anchors, inward, type Item } from '../furnish.ts';
import { clamp, inPoly, rCenter, rd, rw, type Rect } from '../geom.ts';
import { HALF, type Door, type Plan, type PRoom } from '../plan.ts';
import { cutOf, onWall } from './doors-leaves.ts';
import type { Floor } from './pass.ts';
import { kit, type Kit, type KitName } from './tpl-home-stock.ts';

export interface Side { a: XZ; dir: XZ; n: XZ; len: number; glass: [number, number][]; entry: boolean; deep: number }
export interface Walling { side: Side; t: number }
export interface Piece { it: Item; k: Kit; q: Rect; use?: Rect; side?: Side; t?: number; n: XZ }
export type Score = (s: Side, t: number) => number;
interface Mark { pieces: Piece[]; items: Item[]; rugs: Rect[]; shut: Uint8Array }

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const on = (s: Side, t: number, o = 0): XZ => [s.a[0] + s.dir[0] * t + s.n[0] * o, s.a[1] + s.dir[1] * t + s.n[1] * o];
export const along = (s: Side, p: XZ) => (p[0] - s.a[0]) * s.dir[0] + (p[1] - s.a[1]) * s.dir[1];
export const out = (s: Side, p: XZ) => (p[0] - s.a[0]) * s.n[0] + (p[1] - s.a[1]) * s.n[1];
export const at = (p: Piece): XZ => [p.it.x, p.it.z];
export const by = (p: Piece, across: number, ahead: number): XZ => [p.it.x - p.n[1] * across + p.n[0] * ahead, p.it.z + p.n[0] * across + p.n[1] * ahead];
export const sized = (k: Kit, w = 1, h = w, d = w): Kit => ({ ...k, w: k.w * w, h: k.h * h, d: k.d * d, parts: undefined });
export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export const facing = (p: Piece, reach = 9): Score => (s, t) => {
  if (dot(s.n, p.n) > -0.9) return Infinity;
  const q = on(s, t), dx = q[0] - p.it.x, dz = q[1] - p.it.z, ahead = dx * p.n[0] + dz * p.n[1];
  return ahead > 0 && ahead < reach ? Math.abs(dz * p.n[0] - dx * p.n[1]) : Infinity;
};
export const daylit: Score = (s, t) => Math.min(6, ...s.glass.map(([a, b]) => Math.abs(t - (a + b) / 2)));
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
export const glazed = (s: Side, t: number, w: number) => s.glass.reduce((a, [g0, g1]) => a + overlap(g0, g1, t - w / 2, t + w / 2), 0);

const rect = (x: number, z: number, w: number, d: number, n: XZ): Rect => {
  const c = Math.abs(n[1]), s = Math.abs(n[0]), ex = (c * w + s * d) / 2, ez = (s * w + c * d) / 2;
  return { x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez };
};
const hit = (a: Rect, b: Rect, e = 0.005) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
const square = (n: XZ) => Math.max(Math.abs(n[0]), Math.abs(n[1])) > 0.995;

export const idOf = (i: Item) => (i.model ?? '').split('|')[0].replace(/^furn_/, '');
const said = (i: Item) => `${i.src ?? ''} ${i.model ?? ''}`;
export const isBed = (i: Item) => (i.kind === 'bed' || i.kind === 'twin_bed') && i.y < 0.3;
export const isStore = (i: Item) => i.y < 0.3 && (i.kind === 'dresser' || i.kind === 'wardrobe' || /closet|wardrobe|dresser/.test(said(i)));
export const isDesk = (i: Item) => i.y < 0.3 && (i.kind === 'desk' || i.kind === 'student_desk');
export const isSeat = (i: Item) => i.y < 0.3 && /^(chair|office_chair|stool)$/.test(i.kind);
export const isArt = (i: Item) => i.kind === 'art' || i.kind === 'poster';
export const isLamp = (i: Item) => i.kind === 'lamp' || /lamp/.test(said(i));

function nameOf(i: Item): string {
  const id = said(i);
  if (isBed(i)) return i.kind === 'twin_bed' ? 'twin' : /queen/.test(id) ? 'queen' : 'full';
  if (isDesk(i)) return 'desk';
  if (isSeat(i)) return 'deskChair';
  if (/closet/.test(id)) return 'closet';
  if (i.kind === 'bookshelf') return 'bookcase';
  if (isLamp(i)) return i.y > 0.3 ? 'lamp' : 'floorLamp';
  if (i.kind === 'computer' || /laptop/.test(id)) return 'laptop';
  return i.kind === 'custom' ? i.src ?? 'custom' : i.kind;
}

export class Room {
  f: Floor; r: PRoom; plan: Plan;
  sides: Side[] = []; pieces: Piece[] = []; items: Item[] = [];
  door?: Door; entry: XZ; mid: XZ; short: number; long: number; area: number;
  prefer = new Map<KitName, Kit>();
  private keep: Rect[] = []; private leaves: Rect[] = []; private resting: Rect[] = []; private rugs: Rect[] = [];
  private boxy: boolean;
  private gi: number; private gj: number; private gw: number; private gh: number;
  private free: Uint8Array; private shut: Uint8Array; private seen: Uint8Array; private queue: Int32Array;
  private ways: number[] = []; private slack = 0;

  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r; this.plan = f.plan;
    this.area = r.area; this.short = Math.min(rw(r.inner), rd(r.inner)); this.long = Math.max(rw(r.inner), rd(r.inner)); this.mid = rCenter(r.inner);
    this.boxy = r.poly.length === 1 && r.poly[0].length === 4 && r.area > rw(r.box) * rd(r.box) * 0.99;
    const doors = r.doors.filter((d) => d.kind !== 'window');
    const rank = (d: Door) => (d.kind === 'exit' ? 3 : 0) + (d.a === r.i ? 2 : 0) + Math.min(d.w, 3) * 0.1;
    this.door = doors.slice().sort((a, b) => rank(b) - rank(a))[0];
    this.entry = this.door?.at ?? r.spot;
    this.findSides();
    for (const d of doors) {
      const n = inward(d, r.i), depth = 1.1 + d.gap, hw = Math.max(0.2, Math.min(d.w, 2.4) / 2 - 0.25);
      this.keep.push(rect(d.at[0] + (n[0] * depth) / 2, d.at[1] + (n[1] * depth) / 2, hw * 2 + 0.3, depth, n));
      const l = this.leafFor(d);
      if (l) this.resting.push(l);
    }
    this.leaves = this.resting;
    const p = f.plan, g = p.grid;
    for (const q of f.keep) if (p.roomAt(q[0], q[1]) === r.i) this.keep.push(rect(q[0], q[1], 1.1, 1.1, [0, 1]));
    this.gi = g.ci(r.box.x0) - 1; this.gj = g.cj(r.box.z0) - 1;
    this.gw = g.ci(r.box.x1) - this.gi + 2; this.gh = g.cj(r.box.z1) - this.gj + 2;
    const N = this.gw * this.gh;
    this.free = new Uint8Array(N); this.shut = new Uint8Array(N); this.seen = new Uint8Array(N); this.queue = new Int32Array(N);
    for (let j = 1; j < this.gh - 1; j++) for (let i = 1; i < this.gw - 1; i++) {
      const I = i + this.gi, J = j + this.gj;
      if (I < 0 || J < 0 || I >= g.w || J >= g.h) continue;
      const k = J * g.w + I;
      if (p.cellRoom[k] === r.i && p.reach[k] && !p.block[k]) this.free[j * this.gw + i] = p.lanes.has(k) ? 2 : 1;
    }
    for (const q of anchors(p, r, f.keep)) {
      const c = (g.cj(q[1]) - this.gj) * this.gw + g.ci(q[0]) - this.gi;
      if (this.free[c]) this.ways.push(c);
    }
    this.settleWays();
  }

  get open() { return this.ways.length > 0 && this.sides.length > 1 && this.sides.every((s) => square(s.n)); }

  private findSides() {
    const r = this.r, raw: Side[] = [];
    for (const w of r.walls) {
      const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], dir: XZ = [w.dx * sg, w.dz * sg];
      const face = w.left < 0 || w.right < 0 ? 0 : HALF, o = sg > 0 ? w.a : w.b;
      const flip = (a: number, b: number): [number, number] => (sg > 0 ? [a, b] : [w.len - b, w.len - a]);
      for (const [s0, s1] of this.plan.solids(w)) {
        const [t0, t1] = flip(s0, s1);
        const glass = w.cuts.filter((c) => c.y0 >= 0.1 && c.t1 > s0 && c.t0 < s1).map((c): [number, number] => { const [a, b] = flip(c.t0, c.t1); return [a - t0, b - t0]; });
        raw.push({ a: [o[0] + dir[0] * t0 + n[0] * face, o[1] + dir[1] * t0 + n[1] * face], dir, n, len: t1 - t0, glass, entry: false, deep: 0 });
      }
    }
    for (let i = 0; i < raw.length; i++) for (let j = 0; j < raw.length; j++) {
      const a = raw[i], b = raw[j];
      if (i === j || a.len <= 0 || b.len <= 0 || dot(a.n, b.n) < 0.999) continue;
      const jog = out(a, b.a);
      if (Math.abs(along(a, b.a) - a.len) > 0.06 || Math.abs(jog) > 0.1) continue;
      if (jog > 0) a.a = on(a, 0, jog);
      const off = along(a, b.a);
      for (const [g0, g1] of b.glass) a.glass.push([g0 + off, g1 + off]);
      a.len = off + b.len; b.len = 0; j = -1;
    }
    const en = this.door && inward(this.door, r.i);
    for (const s of raw) {
      if (s.len < 0.5) continue;
      const a = inPoly(r.poly, ...on(s, -0.05, 0.1)) ? HALF + 0.01 : 0, b = s.len - (inPoly(r.poly, ...on(s, s.len + 0.05, 0.1)) ? HALF + 0.01 : 0);
      if (b - a < 0.4) continue;
      s.a = on(s, a); s.len = b - a;
      s.glass = s.glass.map(([g0, g1]) => [g0 - a, g1 - a]);
      s.entry = !!en && dot(s.n, en) > 0.9 && Math.abs(out(s, this.entry)) < 0.6;
      let d = 0.2;
      while (d < 20 && inPoly(r.poly, ...on(s, s.len / 2, d + 0.2))) d += 0.2;
      s.deep = d;
      this.sides.push(s);
    }
    this.sides.sort((a, b) => b.len - a.len);
  }

  private leafFor(d: Door): Rect | null {
    const w = d.wall, c = d.kind === 'door' && d.a === this.r.i && d.b >= 0 && w ? cutOf(d) : undefined;
    if (!c) return null;
    const cw = c.t1 - c.t0, sg = w.left === this.r.i ? 1 : -1, len = cw >= 1.65 ? clamp((cw - 0.12) / 2, 0.8, 1.1) : clamp(cw - 0.12, 0.7, 1.15);
    const pt = (t: number, o: number) => onWall(w, t, sg * (HALF + o)), inside = (t: number, o: number) => inPoly(this.r.poly, ...pt(t, o));
    const n = inward(d, this.r.i);
    for (const dir of [-1, 1]) {
      const t = (dir < 0 ? c.t0 : c.t1) - dir * 0.06;
      if (inside(t + dir * 0.7, 0.3 * len) || inside(t + dir * 0.7, 0.9 * len) || !inside(t, len)) continue;
      return rect(...pt(t, len / 2), 0.34, len + 0.2, n);
    }
    for (const dir of [-1, 1]) {
      const t0 = (dir < 0 ? c.t0 : c.t1) + dir * 0.02, t1 = t0 + dir * len, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      if (lo < 0.12 || hi > w.len - 0.12 || w.cuts.some((q) => q !== c && q.t0 < hi + 0.1 && q.t1 > lo - 0.1) || !inside(t1, 0.3)) continue;
      return rect(...pt((lo + hi) / 2, 0.15), len + 0.2, 0.4, n);
    }
    return null;
  }
  freeLeaves() { this.leaves = []; }
  holdLeaves() { this.leaves = this.resting; }

  private mark(q: Rect, v: number) {
    const g = this.plan.grid, e = 0.3;
    const i0 = Math.max(0, g.ci(q.x0 - e) - this.gi), i1 = Math.min(this.gw - 1, g.ci(q.x1 + e) - this.gi), j0 = Math.max(0, g.cj(q.z0 - e) - this.gj), j1 = Math.min(this.gh - 1, g.cj(q.z1 + e) - this.gj);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.shut[j * this.gw + i] += v;
  }
  private flood() {
    const { seen, queue, free, shut, gw } = this, a = this.ways[0];
    seen.fill(0);
    if (shut[a] && free[a] !== 2) return 0;
    let n = 0;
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
  private lost() { let n = 0; for (let c = 0; c < this.free.length; c++) if (this.free[c] && !this.shut[c] && !this.seen[c]) n++; return n; }
  private settleWays() {
    if (!this.ways.length) return;
    this.flood();
    this.ways = this.ways.filter((c) => this.seen[c]);
    this.slack = this.lost() + Math.floor(1.6 / this.plan.grid.cell ** 2);
  }
  private walkable() { return this.flood() > 0 && this.ways.every((c) => this.seen[c]) && this.lost() <= this.slack; }

  k(name: KitName): Kit | null {
    const k = this.prefer.get(name) ?? kit(this.f, this.r, name);
    return k && k.y + k.h < this.r.h - 0.05 ? k : null;
  }
  of(...names: string[]) { return this.pieces.filter((p) => names.includes(p.k.name)); }
  inside(q: Rect, e = 0) {
    const b = this.r.box;
    if (q.x0 - e < b.x0 - 0.01 || q.x1 + e > b.x1 + 0.01 || q.z0 - e < b.z0 - 0.01 || q.z1 + e > b.z1 + 0.01) return false;
    if (this.boxy) return true;
    const P = this.r.poly;
    return inPoly(P, q.x0 - e, q.z0 - e) && inPoly(P, q.x1 + e, q.z0 - e) && inPoly(P, q.x0 - e, q.z1 + e) && inPoly(P, q.x1 + e, q.z1 + e) && inPoly(P, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
  }
  private kept(q: Rect) { return this.keep.some((o) => hit(o, q)) || this.leaves.some((o) => hit(o, q)); }
  vacant(x: number, z: number, w: number, d: number, n: XZ, use?: Rect, skip?: Piece) {
    const q = rect(x, z, w, d, n);
    if (!this.inside(q, -0.02) || this.kept(q) || (use && !this.inside(use, -0.02))) return false;
    for (const o of this.pieces) {
      if (o === skip) continue;
      if (o.it.y > 0.2) { if (o.it.y < 1 && hit(o.q, q)) return false; continue; }
      if (hit(o.q, q) || (o.use && hit(o.use, q)) || (use && hit(o.q, use))) return false;
    }
    return true;
  }
  private make(k: Kit, x: number, z: number, n: XZ, y: number, solid: boolean): Piece {
    const it: Item = { kind: k.kind, src: k.src, x, z, y, yaw: yawFromDir(n[0], n[1]), w: k.w, h: k.h, d: k.d, solid, tint: 0, room: this.r.i, seat: solid || y < 0.2 ? k.seat : undefined, model: k.model, parts: k.parts };
    return { it, k, q: rect(x, z, k.w, k.d, n), n };
  }
  private add(p: Piece) { this.pieces.push(p); this.items.push(p.it); return p; }
  private before(k: Kit, x: number, z: number, n: XZ, front: number) { return front > 0.05 ? rect(x + (n[0] * (k.d + front)) / 2, z + (n[1] * (k.d + front)) / 2, Math.max(0.2, k.w * 0.8), front, n) : undefined; }

  set(k: Kit | null, x: number, z: number, n: XZ, front = 0, wall?: Walling, skip?: Piece): Piece | null {
    if (!k) return null;
    const use = this.before(k, x, z, n, front);
    if (!this.vacant(x, z, k.w, k.d, n, use, skip)) return null;
    const p = this.make(k, x, z, n, 0, k.solid);
    if (k.solid) {
      this.mark(p.q, 1);
      if (!this.walkable()) { this.mark(p.q, -1); return null; }
    }
    p.use = use;
    if (wall) { p.side = wall.side; p.t = wall.t; }
    return this.add(p);
  }
  one(k: Kit | null, score: Score, o: { front?: number; gap?: number; ok?: (x: number, z: number, n: XZ) => boolean } = {}): Piece | null {
    if (!k) return null;
    const gap = o.gap ?? 0.04, front = o.front ?? k.front, cands: [number, Side, number][] = [];
    for (const s of this.sides) {
      const a = k.w / 2 + 0.01, b = s.len - a;
      if (b < a) continue;
      const ts = [a, b], m = Math.ceil((b - a) / 0.3);
      for (let i = 1; i < m; i++) ts.push(a + ((b - a) * i) / m);
      for (const p of this.pieces) if (p.side === s && p.it.y < 0.2) for (const g of [-1, 1]) { const t = p.t! + g * (p.k.w / 2 + k.w / 2 + gap); if (t > a && t < b) ts.push(t); }
      for (const t of ts) {
        if (k.h > 1.28 && !k.seat && glazed(s, t, k.w + 0.1) > 0) continue;
        const [x, z] = on(s, t, k.d / 2 + 0.02);
        if (!this.vacant(x, z, k.w, k.d, s.n, this.before(k, x, z, s.n, front))) continue;
        const v = score(s, t);
        if (v < Infinity) cands.push([v, s, t]);
      }
    }
    cands.sort((p, q) => p[0] - q[0]);
    const failed: [Side, number][] = [];
    for (const [, s, t] of cands) {
      if (failed.some(([q, u]) => q === s && Math.abs(u - t) < 0.6)) continue;
      const [x, z] = on(s, t, k.d / 2 + 0.02);
      if (o.ok && !o.ok(x, z, s.n)) continue;
      const p = this.set(k, x, z, s.n, front, { side: s, t });
      if (p) return p;
      failed.push([s, t]);
      if (failed.length > 4) break;
    }
    return null;
  }
  near = (p: Piece, most = 99): Score => (s, t) => { const d = dist(on(s, t), at(p)); return d > most ? Infinity : d + (p.side && s !== p.side ? 1 : 0); };
  tucked = (w: number, base: Score, pull = 0.6): Score => (s, t) => base(s, t) + Math.min(1.5, Math.min(t - w / 2, s.len - t - w / 2)) * pull;

  wallOf(p: XZ, n: XZ, d: number): Walling | undefined {
    for (const s of this.sides) {
      if (dot(s.n, n) < 0.98) continue;
      const o = out(s, p) - d / 2, t = along(s, p);
      if (o > -0.1 && o < 0.3 && t > 0 && t < s.len) return { side: s, t };
    }
    return undefined;
  }
  flankOf(p: Piece): Walling | undefined {
    for (const s of this.sides) {
      if (Math.abs(dot(s.n, p.n)) > 0.1) continue;
      const o = out(s, at(p)) - p.k.w / 2, t = along(s, at(p));
      if (o > -0.1 && o < 0.3 && t > 0 && t < s.len) return { side: s, t };
    }
    return undefined;
  }
  shaded(x: number, z: number, n: XZ, w: number, d: number, reach = 0.4) {
    let sum = 0;
    for (const q of this.r.windows) {
      const m = inward(q, this.r.i), dx = x - q.at[0], dz = z - q.at[1], par = Math.abs(dot(n, m)), per = Math.abs(n[0] * m[1] - n[1] * m[0]);
      const ho = (par * d + per * w) / 2, ht = (par * w + per * d) / 2, o = dx * m[0] + dz * m[1], t = dx * m[1] - dz * m[0];
      if (o - ho <= reach && o > -0.2) sum += overlap(t - ht, t + ht, -q.w / 2, q.w / 2);
    }
    return sum;
  }

   
  plainWall(s: Side, t: number, w: number, pad = 0.45) { return glazed(s, t, w + pad * 2) <= 0; }
  fix(k: Kit | null, s: Side, t: number, y: number, pad = 0.45): Piece | null {
    if (!k || t - k.w / 2 < 0.12 || t + k.w / 2 > s.len - 0.12 || y + k.h > this.r.h - 0.1 || !this.plainWall(s, t, k.w, pad)) return null;
    const [x, z] = on(s, t, k.d / 2 + 0.01), deep = Math.max(k.d, 0.35), b = rect(...on(s, t, deep / 2), k.w + 0.1, deep, s.n);
    if (this.leaves.some((o) => hit(o, b))) return null;
    for (const o of this.pieces) if (o.it.y < y + k.h && o.it.y + o.it.h > y - 0.03 && hit(o.q, b)) return null;
    const p = this.make(k, x, z, s.n, y, false);
    p.side = s; p.t = t;
    return this.add(p);
  }
  hang(k: Kit | null, score: Score, y: number, pad = 0.45): Piece | null {
    if (!k) return null;
    const cands: [number, Side, number][] = [];
    for (const s of this.sides) for (let t = k.w / 2 + 0.15; t <= s.len - k.w / 2 - 0.15; t += 0.25) { const v = score(s, t); if (v < Infinity) cands.push([v, s, t]); }
    cands.sort((p, q) => p[0] - q[0]);
    for (const [, s, t] of cands) { const p = this.fix(k, s, t, y, pad); if (p) return p; }
    return null;
  }
  lay(k: Kit | null, x: number, z: number, n: XZ): Piece | null {
    if (!k) return null;
    const p = this.make(k, x, z, n, 0.004, false);
    if (!this.inside(p.q, 0.12) || this.rugs.some((q) => hit(q, p.q))) return null;
    this.rugs.push(p.q); this.items.push(p.it);
    return p;
  }
  leave(k: Kit | null, x: number, z: number, y: number, n: XZ, host?: Piece, turn = 0): Piece | null {
    if (!k) return null;
    const p = this.make(k, x, z, n, y, false);
    p.it.seat = undefined; p.it.yaw += turn;
    if (y < 0.2 ? !this.vacant(x, z, k.w, k.d, n) : this.pieces.some((o) => o !== host && o.it.y > 0.2 && o.it.y < y + k.h && o.it.y + o.it.h > y + 0.01 && hit(o.q, p.q, 0.02))) return null;
    return this.add(p);
  }
  top(host: Piece | null | undefined, k: Kit | null, across = 0, ahead = 0, turn = 0): Piece | null {
    if (!host || !k || host.k.top === undefined || k.w > host.k.w + 0.04 || k.d > host.k.d + 0.04) return null;
    const ax = Math.max(0, (host.k.w - k.w) / 2 - 0.03), az = Math.max(0, (host.k.d - k.d) / 2 - 0.03);
    return this.leave(k, ...by(host, clamp(across, -ax, ax), clamp(ahead, -az, az)), host.k.top, host.n, host, turn);
  }
  laden(host: Piece) {
    return this.pieces.some((o) => o !== host && o.it.y > 0.3 && o.it.y < host.it.y + host.k.h + 0.1 && o.it.x > host.q.x0 && o.it.x < host.q.x1 && o.it.z > host.q.z0 && o.it.z < host.q.z1);
  }
  nudge(p: Piece, x: number, z: number, turn: number, host: Piece) {
    const q = rect(x, z, p.k.w, p.k.d, p.n);
    if (this.pieces.some((o) => o !== p && o !== host && o.it.y < 0.2 && hit(o.q, q))) return;
    if (!this.inside(q) || this.kept(q)) return;
    p.it.x = x; p.it.z = z; p.it.yaw += turn; p.q = q;
  }

  save(): Mark { return { pieces: this.pieces.slice(), items: this.items.slice(), rugs: this.rugs.slice(), shut: this.shut.slice() }; }
  restore(m: Mark) { this.pieces = m.pieces.slice(); this.items = m.items.slice(); this.rugs = m.rugs.slice(); this.shut.set(m.shut); }
  remove(p: Piece) {
    if (p.it.solid) this.mark(p.q, -1);
    this.pieces = this.pieces.filter((o) => o !== p); this.items = this.items.filter((i) => i !== p.it);
  }
  swap(p: Piece, k: Kit | null): Piece | null {
    if (!k) return null;
    const m = this.save(), [x, z] = p.side ? by(p, 0, (k.d - p.k.d) / 2) : at(p);
    this.remove(p);
    const q = this.make(k, x, z, p.n, p.it.y, p.it.solid);
    q.it.yaw = p.it.yaw;
    const grows = k.w > p.k.w + 0.03 || k.d > p.k.d + 0.03 || k.h > p.k.h + 0.05;
    if (grows && (!this.inside(q.q, -0.02) || this.pieces.some((o) => o.it.y < q.it.y + k.h && o.it.y + o.it.h > q.it.y && hit(o.q, q.q, 0.02)))) { this.restore(m); return null; }
    if (q.it.solid) this.mark(q.q, 1);
    q.use = p.use; q.side = p.side; q.t = p.t;
    return this.add(q);
  }
  lift(x: number, z: number) {
    const under = (q: Rect) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1;
    const gone = this.items.filter((i) => i.kind === 'rug' && under(rect(i.x, i.z, i.w, i.d, yawForward(i.yaw))));
    if (!gone.length) return undefined;
    this.items = this.items.filter((i) => !gone.includes(i));
    this.rugs = this.rugs.filter((q) => !under(q));
    return gone[0];
  }
  reset() { this.pieces = []; this.items = []; this.rugs = []; this.shut.fill(0); }

  adopt(items: Item[]) {
    for (const it of items) {
      const n = yawForward(it.yaw), name = nameOf(it), q = rect(it.x, it.z, it.w, it.d, n);
      if (it.h < 0.06 && it.y < 0.1) { this.rugs.push(q); this.items.push(it); continue; }
      if (it.ownLamp || it.y > this.r.h - 0.5) { this.items.push(it); continue; }
      const flat = /^(nightstand|dresser|desk|cabinet|coffee_table|table|cafe_table)$/.test(it.kind) && it.h < 1.35;
      const k: Kit = { name, kind: it.kind, src: it.src ?? it.kind, model: it.model, w: it.w, h: it.h, d: it.d, y: it.y, solid: it.solid, seat: it.seat, parts: it.parts, top: flat ? it.y + it.h : undefined, front: 0.5, side: 0, n: 1 };
      const p: Piece = { it, k, q, n };
      if (it.y < 0.3 && /^(dresser|wardrobe|closet|bookcase|armchair|sofa)$/.test(name)) p.use = this.before(k, it.x, it.z, n, 0.5);
      if (!isSeat(it)) Object.assign(p, this.wallOf([it.x, it.z], n, it.d));
      if (it.solid) this.mark(q, 1);
      this.add(p);
    }
    this.ways = this.ways.filter((c) => !this.shut[c] || this.free[c] === 2);
    this.settleWays();
  }
}
