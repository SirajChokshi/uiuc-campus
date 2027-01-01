
import type { XZ } from '../../../core/data.ts';
import { knownKind, vocab, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rd, rectOf, rw, type Rect } from '../geom.ts';
import { HALF, type Door, type Plan, type PRoom } from '../plan.ts';
import { approach } from './ease-clear.ts';
import { foot } from './spacing.ts';
import { Palette, type Piece } from './trades-stock.ts';
import { Ways } from './trades-ways.ts';
import { WARES, kindOf, listed, ware, type Goods, type Ware, type Wared } from './wares.ts';

export type Dir = 0 | 1 | 2 | 3;
export interface Host {
  plan: Plan; room: PRoom; o: FurnishOpts; W: number; D: number; box: Rect; items: Item[]; npcs: Npc[]; taken: Rect[]; budget: number;
  tint: number; wants: string[]; local: string[]; via: Map<string, string>; door?: Door; annex: boolean; keep: Rect[]; R: () => number;
  fits(it: Wared): boolean; at(u: number, v: number): XZ; back(p: XZ): XZ; yaw(f: number): number;
  len(side: Dir): number; wallUV(side: Dir, t: number, depth: number): XZ;
  hang(k: string, sides?: Dir[], frac?: number): boolean; npc(u: number, v: number, f: number, role?: Npc['role']): boolean;
}
export const DV: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
export const turn = (f: number) => (((f % 4) + 4) % 4) as Dir;

export interface Bit { w: number; h: number; d: number; kind: string; built: boolean; seat?: boolean; make: () => Wared }
interface Spot { b: Bit; u: number; v: number; f: Dir; y?: number; t?: number }
export interface Put { b: Bit; u: number; v: number; f: Dir; it: Wared;   run?: number }
export interface Ground { ways: XZ[] }

export class Group {
  parts: { b: Bit; x: number; z: number; f: Dir; y?: number; t?: number; opt?: boolean }[] = [];
  private half?: XZ;
  add(b: Bit | null | undefined, x = 0, z = 0, f = 0, o: { y?: number; t?: number; opt?: boolean } = {}) { if (b) { this.parts.push({ b, x, z, f: turn(f), ...o }); this.half = undefined; } return this; }
  get size(): XZ {
    if (this.half) return this.half;
    let a = 0, c = 0;
    for (const p of this.parts) if (p.b.kind !== 'rug' && p.b.kind !== 'lamp' && p.y === undefined) { const [w, d] = p.f % 2 ? [p.b.d, p.b.w] : [p.b.w, p.b.d]; a = Math.max(a, Math.abs(p.x) + w / 2); c = Math.max(c, Math.abs(p.z) + d / 2); }
    return (this.half = [a, c]);
  }
}
export const one = (b: Bit | null | undefined, t?: number) => new Group().add(b, 0, 0, 0, { t });
export function trim(b: Bit, w = 1.2, d = b.d): Bit {
  if (!b.built || (b.w <= w && b.d <= d)) return b;
  const W = Math.min(w, b.w), D = Math.min(d, b.d);
  return { ...b, w: W, d: D, make: () => ({ ...b.make(), w: W, d: D }) };
}

const NUDGE = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const SLIDE = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];
const grounded = (i: Wared) => (i.solid || !!i.seat) && i.y < 0.5;
const isTrail = (q: Rect) => Math.abs(rw(q) - 1) < 1e-6 && Math.abs(rd(q) - 1) < 1e-6;
function snug({ plan, room: r, o }: Host, ways: XZ[]): Rect[] | null {
  const here = (p: XZ) => plan.roomAt(p[0], p[1]) === r.i;
  if (plan.links.some((l) => l.room === r.i) || o.keep?.some(here) || plan.exits.some((e) => e.land && here(e.land))) return null;
  const at = ([x, z]: XZ, s: number): Rect => ({ x0: x - s, z0: z - s, x1: x + s, z1: z + s });
  return [...ways.map((p) => at(p, 0.4)),
    ...plan.exits.filter((e) => e.door.a === r.i).flatMap((e) => [at(e.spot, 0.65), at([e.spot[0] + e.door.n[0], e.spot[1] + e.door.n[1]], 0.5)]),
    ...r.doors.filter((d) => d.kind !== 'window').flatMap((d) => [approach(d, r.i, d.gap + 1.1, 0.1, 2.4), ...(d.kind === 'open' && d.w > 4 ? [] : [approach(d, r.i, d.gap + 1.9, 0.2, 1.2)])])];
}

interface Stretch { t0: number; t1: number; off: number; cuts: { t0: number; t1: number; glass: boolean }[] }

export class Floor {
  a: Host; W: number; D: number; area: number; pal: Palette; body: number; goods: Goods;
  list: string[];
  door: XZ;
  most: number;
  placed = 0;
  blinds: '' | 'side' | 'all' = '';
  private owned = new Set<string>();
  private bits = new Map<string, Bit | null>();
  private walls: Stretch[][];
  private hard: Rect[];
  private ways: Ways | null = null;
  private ground: Ground;
  private solids: Rect[];
  private reach = [0, 0, 0, 0];

  constructor(a: Host, ground: Ground, body: number, goods: Goods = 'crafts') {
    this.a = a; this.ground = ground; this.W = a.W; this.D = a.D; this.area = a.W * a.D; this.body = body; this.goods = goods;
    this.pal = new Palette(a.o, a.room, a.via);
    this.list = [...new Set(listed(a.room))];
    const at = a.door ? a.back(a.door.at) : [a.W / 2, a.D];
    this.door = [clamp(at[0], 0, a.W), clamp(at[1], 0, a.D)];
    this.most = Math.max(12, a.budget - a.taken.length);
    const tight = this.area < 60 ? snug(a, ground.ways) : null;
    this.hard = tight ?? a.keep.filter((q) => !isTrail(q));
    this.solids = a.items.filter((i) => i.solid).map(foot);
    this.walls = ([0, 1, 2, 3] as Dir[]).map((s) => this.wallsBehind(s));
  }

  private wallsBehind(s: Dir): Stretch[] {
    const out: Stretch[] = [], r = this.a.room;
    for (const w of r.walls) {
      const p = this.a.back(w.a), q = this.a.back(w.b), t = (m: XZ) => (s % 2 ? m[1] : m[0]), d = (m: XZ) => this.depth({ u: m[0], v: m[1], f: s });
      if (Math.abs(d(p) - d(q)) > 0.08 || d(p) > 0.1 || d(p) < -2.6) continue;
      const sg = w.left === r.i ? 1 : -1, n = this.a.back([w.a[0] - w.dz * sg, w.a[1] + w.dx * sg]);
      if (d(n) < d(p)) continue;
      const at = (k: number) => t(p) + ((t(q) - t(p)) * k) / w.len, span = (k0: number, k1: number) => ({ t0: Math.min(at(k0), at(k1)), t1: Math.max(at(k0), at(k1)) });
      const face = (w.left < 0 || w.right < 0 ? 0 : HALF) + 0.06;
      out.push({ ...span(0, w.len), off: Math.min(0, d(p) + face), cuts: w.cuts.map((c) => ({ ...span(c.t0, c.t1), glass: c.kind === 'window' })) });
    }
    return out.filter((q) => q.t1 > 0 && q.t0 < this.a.len(s)).sort((m, k) => k.off - m.off);
  }

  asks(...w: string[]) { return this.list.some((q) => w.includes(q) || w.includes(kindOf(q))); }
  count(kind: string) { const l = this.a.room.src.furnishings; return Array.isArray(l) ? l.reduce((n, q) => n + (knownKind(vocab(String(q?.item ?? ''))) === kind ? Math.max(0, Math.round(Number(q.count) || 0)) : 0), 0) : 0; }

   
  w(what: Ware, o: { g?: Goods; c?: number; w?: number; d?: number; h?: number } = {}): Bit {
    const [kind, s] = WARES[what], w = o.w ? Math.round(o.w * 10) / 10 : s[0], d = o.d ?? s[2], h = Math.min(o.h ?? s[1], Math.round((this.a.room.h - 0.15) * 20) / 20), g = o.g ?? this.goods, c = o.c ?? this.body, seat = what === 'seats';
    return { w, h, d, kind, built: true, seat, make: () => { const it = ware(what, this.a.room.i, g, c, [w, h, d]); if (seat) it.seat = true; return it; } };
  }
  private of(p: Piece): Bit { return { w: p.w, h: p.h, d: p.d, kind: p.kind, built: false, seat: p.def.seat, make: () => this.pal.item(p) }; }
  private memo(k: string, f: () => Bit | null) { if (!this.bits.has(k)) this.bits.set(k, f()); return this.bits.get(k) ?? null; }
  m(kind: string): Bit { return this.memo(`m${kind}`, () => this.of(this.pal.get(kind)))!; }
  id(kind: string, id: string, or?: () => Bit, src = kind): Bit | null { return this.memo(`i${kind}${id}${src}`, () => { const p = this.pal.exact(kind, id, src); return p ? this.of(p) : null; }) ?? or?.() ?? null; }
  named(src: string): Bit | null { return this.memo(`n${src}`, () => { const p = this.pal.named(src, knownKind(src) ?? 'custom'); return p && stands(p.def) ? this.of(p) : null; }); }
  own(kind: string): Bit | null {
    return this.memo(`o${kind}`, () => {
      const src = this.a.via.get(kind) ?? kind, m = this.a.o.modelOf?.(kind, src, this.a.room, 0);
      return m?.local && !m.def.flush && stands(m.def) && m.def.size[0] < Math.max(this.W, this.D) - 1.5 ? this.of({ kind, src, def: m.def, w: m.def.size[0], h: m.def.size[1], d: m.def.size[2], model: m.key }) : null;
    });
  }

  item({ b, u, v, f, y, t }: Spot): Wared {
    const it = b.make(), [x, z] = this.a.at(u, v);
    it.x = x; it.z = z; it.yaw = this.a.yaw(f); it.tint = b.built ? (t ?? this.placed) % 4 : this.a.tint + (t ?? 0);
    if (y !== undefined) { it.y = y; it.solid = false; }
    return it;
  }
  private inBox(r: Rect) { const b = this.a.box; return r.x0 >= b.x0 - 0.03 && r.x1 <= b.x1 + 0.03 && r.z0 >= b.z0 - 0.03 && r.z1 <= b.z1 + 0.03; }
  private free(r: Rect) { return !this.a.taken.some((t) => overlaps(t, r)) && !this.hard.some((t) => overlaps(t, r)) && !this.a.npcs.some((n) => inRect(r, n.x, n.z, 0.4)); }
  private contains(r: Rect) { const P = this.a.room.poly, mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2; return inPoly(P, r.x0, r.z0) && inPoly(P, r.x1, r.z0) && inPoly(P, r.x0, r.z1) && inPoly(P, r.x1, r.z1) && inPoly(P, mx, r.z0) && inPoly(P, mx, r.z1) && inPoly(P, r.x0, mz) && inPoly(P, r.x1, mz); }
  private fits(it: Wared, out = false) {
    if (!it.solid && !it.seat) return this.a.fits(it);
    const r = foot(it);
    return (this.inBox(r) || (out && this.contains(r))) && this.free(r);
  }
  private allows(list: Rect[]) {
    if (!list.length) return true;
    if (!this.ways) { this.ways = new Ways(this.a.plan, this.a.room, this.ground.ways, this.area < 60 ? 0.32 : 0.42); this.ways.stand(this.solids); }
    return this.ways.allows(list);
  }
  private keep(its: Wared[]) {
    const now: Rect[] = [];
    for (const it of its) {
      this.a.items.push(it);
      if (!it.solid && !it.seat) continue;
      const r = foot(it);
      this.a.taken.push(r); this.placed++;
      if (it.solid) { this.solids.push(r); now.push(r); }
    }
    if (now.length) this.ways?.stand(now);
  }
  private land(its: Wared[], out = false) {
    if (!its.every((i) => this.fits(i, out)) || !this.allows(its.filter((i) => i.solid).map(foot))) return false;
    this.keep(its);
    return true;
  }
  put(s: Spot, out = false): Put | null {
    if (this.placed >= this.most) return null;
    const it = this.item(s);
    return this.land([it], out) ? { ...s, it } : null;
  }
  rect(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.a.at(u0, v0), this.a.at(u1, v1)]); }
  strip(b: Bit, u: number, v: number, f: Dir, from: number, to: number, grow = 0) {
    const [fu, fv] = DV[f], at = (k: number, s: number): XZ => [u + fu * k + fv * s, v + fv * k - fu * s], hw = b.w / 2 + grow;
    return rectOf([this.a.at(...at(from, -hw)), this.a.at(...at(to, hw))]);
  }
  private clearOf(r: Rect, out = false) { return (this.inBox(r) || (out && this.contains(r))) && !this.a.taken.some((t) => overlaps(t, r)); }

  set(g: Group, u: number, v: number, f: Dir = 0, air = 0.9, rim = 0): boolean {
    if (!g.parts.length || this.placed + g.parts.length > this.most + 6) return false;
    const [hu, hv] = f % 2 ? [g.size[1], g.size[0]] : g.size;
    if (u - hu < rim || u + hu > this.W - rim || v - hv < rim || v + hv > this.D - rim) return false;
    const edge = inset(this.rect(u - hu, v - hv, u + hu, v + hv), -air);
    if (this.a.taken.some((t) => overlaps(t, edge))) return false;
    const [fu, fv] = DV[f], live: Wared[] = [];
    for (const p of g.parts) {
      const it = this.item({ b: p.b, u: u + fu * p.z + fv * p.x, v: v + fv * p.z - fu * p.x, f: turn(f + p.f), y: p.y, t: p.t ?? 0 });
      if (this.fits(it)) live.push(it); else if (!p.opt) return false;
    }
    if (!live.some(grounded) || !this.allows(live.filter((i) => i.solid).map(foot))) return false;
    this.keep(live);
    return true;
  }
  near(g: Group, u: number, v: number, f: Dir = 0, reach = 1.2, air = 0.9, rim = 0): boolean {
    for (let r = 0; r <= reach + 0.01; r += 0.4) for (const [x, y] of r ? NUDGE : [[0, 0]]) if (this.set(g, u + x * r, v + y * r, f, air, rim)) return true;
    return false;
  }
  anywhere(g: Group, f: Dir = 0, aim: XZ = [this.W / 2, this.D / 2], air = 0.9): boolean {
    if (!g.parts.length) return false;
    const step = this.area > 200 ? 1 : 0.5, spots: XZ[] = [];
    for (let u = 0.5; u < this.W - 0.4; u += step) for (let v = 0.5; v < this.D - 0.4; v += step) spots.push([u, v]);
    spots.sort((p, q) => Math.hypot(p[0] - aim[0], p[1] - aim[1]) - Math.hypot(q[0] - aim[0], q[1] - aim[1]));
    return spots.some(([u, v]) => this.set(g, u, v, f, air, 0.5) || this.set(g, u, v, turn(f + 1), air, 0.5));
  }

  rows(cell: (n: number, k: number) => Group[], o: { aisle?: number; max?: number; front?: number; back?: number; rim?: number } = {}): number {
    const k = clamp(this.a.o.density ?? 1, 0.6, 1.5), max = Math.max(1, Math.round((o.max ?? 60) * k));
    let aisle = o.aisle ?? 1.2;
    const rim = o.rim ?? Math.min(0.9, aisle), along = this.D >= this.W * 0.8, f: Dir = along ? 1 : 0;
    const sample = [0, 1, 2, 3, 4, 5].map((i) => cell(i, i / 5)[0]).filter((g) => g?.parts.length);
    if (!sample.length) return 0;
    const avg = (i: 0 | 1) => sample.reduce((s, g) => s + g.size[i], 0) / sample.length;
    const half = avg(1), len = avg(0), cross = along ? this.W : this.D, run = along ? this.D : this.W;
    const edge = this.reach[along ? 1 : 0] + this.reach[along ? 3 : 2];
    const space = cross - edge;
    let count = Math.floor((space - aisle) / (2 * half + aisle));
    if (count < 1) { aisle = Math.min(aisle, 1.0); count = 1; }
    count = Math.min(count, 12);
    const all = count * Math.max(1, Math.floor(run / (2 * len + aisle))), spread = all > max * 1.6 ? Math.min(1.6, Math.sqrt(all / (max * 1.3))) : 1;
    if (spread > 1.25 && count > 2) count = Math.max(2, Math.round(count / spread));
    const span = Math.max(0, space - 2 * (aisle + half) * 0.9);
    const start = this.reach[along ? 1 : 0] + (cross - edge - (count > 1 ? span : 0)) / 2, gap = aisle * spread, air = this.area < 60 ? Math.min(aisle, 1) * 0.8 : aisle * 0.85;
    const r0 = along ? o.back ?? rim : rim, r1 = run - (along ? o.front ?? rim : rim), faces: Dir[] = count === 1 ? [f, turn(f + 1)] : [f];
    const lanes = Array.from({ length: count }, (_, i) => ({ c: start + (count > 1 ? (i * span) / (count - 1) : 0), t: r0 }));
    let n = 0;
    while (n < max) {
      const s = lanes.reduce((p, q) => (q.t < p.t ? q : p));
      if (s.t > r1 - 0.6) break;
      let moved = false;
      outer: for (const g of cell(n, along ? (s.t + len) / run : s.c / cross)) {
        if (!g.parts.length) continue;
        for (const ff of faces) {
          const [hl, hc] = ff === f ? g.size : [g.size[1], g.size[0]], t = s.t + hl;
          if (t + hl > r1 || hc * 2 > cross) continue;
          for (const dc of count === 1 ? SLIDE : [0, 0.5, -0.5]) {
            const c = s.c + dc;
            if (this.set(g, along ? c : t, along ? t : c, ff, air, this.area < 60 ? 0.45 : 0.7)) { s.t = t + hl + gap; n++; moved = true; break outer; }
          }
        }
      }
      if (!moved) s.t += this.area > 300 ? 0.8 : 0.5;
    }
    return n;
  }

   
  wall(b: Bit, s: Dir, t: number, off = 0.02, tint?: number): Spot { const [u, v] = this.a.wallUV(s, t, b.d / 2 + off); return { b, u, v, f: s, t: tint }; }
  private wallAt(s: Dir, t: number, w: number, h: number): number | null {
    let off: number | null = null;
    for (const k of [-0.45, 0, 0.45]) {
      const m = t + k * w, hit = this.walls[s].find((q) => q.t0 <= m && q.t1 >= m);
      if (!hit || (off !== null && Math.abs(hit.off - off) > 0.1)) return null;
      off = hit.off;
    }
    for (const q of this.walls[s]) {
      if (Math.abs(q.off - off!) > 0.1) continue;
      for (const c of q.cuts) if (c.t0 < t + w / 2 + 0.1 && c.t1 > t - w / 2 - 0.1 && (!c.glass || (h >= 1.3 && !(this.blinds === 'all' || (this.blinds && s !== 2))))) return null;
    }
    return off;
  }
  spare(b: Bit, s: Dir) {
    let n = 0;
    for (let t = b.w / 2 + 0.15; t < this.a.len(s) - b.w / 2; t += b.w) {
      const off = this.wallAt(s, t, b.w, b.h);
      if (off !== null && this.fits(this.item(this.wall(b, s, t, off + 0.02)), true)) n++;
    }
    return n * b.w;
  }
  sides(): Dir[] { const far: Dir = this.door[0] < this.W / 2 ? 3 : 1; return [far, turn(far + 2)]; }

  lean(b: Bit | null, sides: Dir[], at = 0.5, o: Lean = {}): Put | null {
    if (!b) return null;
    for (const s of sides) {
      const L = this.a.len(s), lo = b.w / 2 + 0.05, hi = L - lo;
      if (hi < lo) continue;
      const aim = clamp(L * at, lo, hi), step = L > 30 ? 1 : 0.4;
      for (let k = 0; k <= L; k += step) for (const t of k ? [aim + k, aim - k] : [aim]) {
        if (t < lo || t > hi) continue;
        const p = this.tries(b, s, t, o);
        if (p) return p;
      }
    }
    return null;
  }
  private tries(b: Bit, s: Dir, t: number, o: Lean): Put | null {
    const off = o.any ? 0 : this.wallAt(s, t, b.w, b.h);
    if (off === null) return null;
    const out = off < -0.05, sp = this.wall(b, s, t, (out ? off : 0) + 0.02);
    if (o.gap && this.a.taken.some((r) => overlaps(r, this.strip(b, sp.u, sp.v, s, -b.d / 2, b.d / 2, o.gap)))) return null;
    if (!this.clearOf(this.strip(b, sp.u, sp.v, s, b.d / 2, b.d / 2 + (o.use ?? (this.area < 60 ? 0.6 : 0.75)), -0.1), out)) return null;
    const p = this.put(sp, out);
    if (p) this.reach[s] = Math.max(this.reach[s], b.d + off);
    return p;
  }
  line(s: Dir, pick: (i: number) => Bit | null, max: number, o: { from?: number; to?: number; gap?: number; use?: number } = {}) {
    let n = 0, b = pick(0);
    const to = o.to ?? this.a.len(s) - 0.15;
    for (let t = o.from ?? 0.15; b && n < max && t + b.w <= to;) {
      if (this.tries(b, s, t + b.w / 2, { use: o.use })) { n++; t += b.w + (o.gap ?? 0.1); b = pick(n); } else t += this.area < 60 ? 0.2 : 0.5;
    }
    return n;
  }
  ring(pick: (i: number) => Bit | null, max: number, gap = 0.15, sides: Dir[] = [0, ...this.sides().reverse(), 2]) {
    let n = 0;
    for (let pass = 0; pass < 2; pass++) for (const s of sides) {
      if (!pass && s === 2 && sides.length > 3) continue;
      const share = pass ? max - n : Math.ceil(max / Math.min(sides.length, 3)), base = n;
      if (share > 0 && n < max) n += this.line(s, (k) => pick(base + k), Math.min(share, max - n), { gap, to: s % 2 && !this.a.annex ? this.D - (this.D > 6 ? 1 : 0.3) : this.a.len(s) - 0.15 });
    }
    return n;
  }

  counter(make: (w: number) => Bit, o: { sides?: Dir[]; at?: number; w?: number; gap?: number; wings?: number; wing?: Bit; strict?: boolean; chair?: Bit } = {}): Put | null {
    const sides = o.sides ?? [0, 1, 3], full = o.w ?? 2.2, gap = o.gap ?? 1.1;
    const shallow = this.area < 36;
    const lens = o.strict ? [full] : [...new Set([full, Math.min(full, 1.8), 1.3])];
    const fits = o.strict ? [[gap, this.area < 60 ? 0.8 : 1.2]] : [[gap, 1], [Math.min(gap, 0.95), 0.8], [0.9, 0.6]];
    const order = [...lens.slice(0, 2).map((len) => [...fits[0], len]), ...fits.slice(1).flatMap((q) => lens.map((len) => [...q, len]))];
    for (const [g, fore, len] of order) {
      const b = make(len);
      for (const s of sides) {
        const L = this.a.len(s), deep = s % 2 ? this.W : this.D;
        if (deep < g + b.d + (shallow ? 0.4 : fore)) continue;
        const wing = o.wing ?? b, most = Math.max(0, Math.min(o.wings ?? 0, Math.floor((L * 0.7 - b.w) / wing.w)));
        for (let k = most; k >= 0; k -= k > 2 ? 2 : 1) {
          const run: Bit = { ...b, w: b.w + k * (wing.w + 0.01) }, l0 = run.w / 2 + 0.1, l1 = L - l0;
          if (l1 < l0) continue;
          const aim = clamp(L * (o.at ?? 0.5), l0, l1);
          for (let q = 0; q <= Math.min(L, 16); q += 0.4) for (const t of q ? [aim + q, aim - q] : [aim]) {
            if (t < l0 || t > l1) continue;
            const mid = this.wall(run, s, t, g + 0.02);
            const span = this.strip(run, mid.u, mid.v, s, -b.d / 2 - g, b.d / 2 + fore);
            if (shallow ? this.a.taken.some((q) => overlaps(q, span)) : !this.clearOf(span)) continue;
            const c0 = t - (run.w - b.w) / 2, parts = [this.wall(b, s, c0, g + 0.02)];
            for (let i = 0; i < k; i++) parts.push(this.wall(wing, s, c0 + b.w / 2 + wing.w / 2 + 0.01 + i * (wing.w + 0.01), g + 0.02, i + 1));
            const its = parts.map((p) => this.item(p));
            if (!this.land(its)) continue;
            const main: Put = { ...parts[0], it: its[0], run: run.w };
            const staff = o.chair && b.w < 2.5 ? -Math.min(0.5, b.w / 2 - 0.3) : 0;
            if (o.chair) for (const x of b.w >= 2.5 ? [-0.75, 0.8] : [0.45]) this.force(this.wall(o.chair, s, c0 + x, g + 0.02 - o.chair.d - 0.1));
            this.a.npc(...this.a.wallUV(s, c0 + staff, g + 0.02 - Math.min(0.5, g / 2)), s, 'staff');
            this.a.taken.push(this.strip(run, mid.u, mid.v, s, -b.d / 2 - Math.min(g, 0.75), b.d / 2, this.area < 60 ? 0.3 : 0.7), this.strip(run, mid.u, mid.v, s, b.d / 2, b.d / 2 + fore + 0.1));
            return main;
          }
        }
      }
    }
    if (o.strict) return null;
    const b = trim(make(1.2), 1, 0.6);
    return this.lean(make(1.2), sides, o.at ?? 0.5, { use: 0.4 }) ?? this.lean(b, sides, 0.2, { use: 0.3 }) ?? this.lean(b, sides, o.at ?? 0.5, { use: 0.3, any: true });
  }
  private force(s: Spot) { const it = this.item(s); if (this.fits(it)) this.keep([it]); }
  behind(c: Put, b: Bit, max = 3) {
    const t = c.f % 2 ? c.v : c.u, room = this.depth(c) - c.b.d / 2;
    if (room < b.d + 0.75) return 0;
    const run = c.run ?? c.b.w, n = Math.max(1, Math.min(max, Math.round(run / b.w))), step = b.w + 0.04, mid = t - c.b.w / 2 + run / 2;
    let got = 0;
    const done = new Set<number>();
    for (const shift of [0, 0.5, -0.5, 1, -1]) for (let i = 0; i < n; i++) {
      const at = mid + (i - (n - 1) / 2) * step + shift;
      if (done.has(i) || at < b.w / 2 + 0.05 || at > this.a.len(c.f) - b.w / 2 - 0.05) continue;
      const p = this.tries(b, c.f, at, { use: 0 });
      if (p) { done.add(i); got++; }
    }
    return got;
  }
  depth(c: { u: number; v: number; f: Dir }) { return [c.v, c.u, this.D - c.v, this.W - c.u][c.f]; }
  off(c: { u: number; v: number; f: Dir }, k: number, s = 0): XZ { const [fu, fv] = DV[c.f]; return [c.u + fu * k + fv * s, c.v + fv * k - fu * s]; }
  guests(n: number) { for (let i = 0, k = 0; i < n * 8 && k < n; i++) if (this.a.npc(this.W * (0.15 + this.a.R() * 0.7), this.D * (0.2 + this.a.R() * 0.6), Math.floor(this.a.R() * 4))) k++; }
  hang(kind: string, n = 1, sides: Dir[] = [1, 3, 0]) {
    for (let i = 0; i < n; i++) if (!this.a.hang(kind, [...sides.slice(i % sides.length), ...sides.slice(0, i % sides.length)], 0.25 + ((i * 0.37) % 0.5))) break;
  }
  owns(...kinds: string[]) { for (const k of kinds) for (const q of k.split(' ')) this.owned.add(q); }
  done() {
    const a = this.a, mine = (w: string) => this.owned.has(vocab(w)) || this.owned.has(kindOf(w));
    a.wants = a.wants.filter((w) => a.local.includes(w) || !mine(w));
  }
}

interface Lean { use?: number; any?: boolean; gap?: number }
const stands = (def: ItemDef) => !def.hang && def.y === undefined && !def.ghost && def.size[1] > 0.3;
