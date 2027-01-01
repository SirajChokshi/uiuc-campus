import type { XZ } from '../../../core/data.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { clamp, inRect, inset, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { branded, familyOf, type Brand, type Branded } from './brands.ts';
import { FIX, fixSrc, type Fixture } from './brands-fixtures.ts';
import { approach } from './ease-clear.ts';

export interface Site {
  plan?: Plan; room: PRoom; o: FurnishOpts; R: () => number; W: number; D: number; annex: boolean; budget: number;
  items: Item[]; npcs: Npc[]; taken: Rect[]; keep: Rect[]; local: string[]; featured: string[]; wants: string[];
  at(u: number, v: number): XZ; back(p: XZ): XZ; yaw(f: number): number; fits(it: Item): boolean;
  solidWall(side: 0 | 1 | 2 | 3, t: number, w: number): boolean;
  hasWindow(side: 0 | 1 | 2 | 3, t: number, w: number): boolean;
  npc(u: number, v: number, f: number, role?: Npc['role']): boolean;
}

type Dir = 0 | 1 | 2 | 3;
const DV: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const turn = (f: Dir, n: number) => ((f + n) % 4) as Dir;
export interface Counter { u: number; v: number; f: Dir; w: number; d: number; gap: number; x: number; z: number; yaw: number; kind: string;   free?: boolean }
export type Dressed = Branded & { counter?: Counter };

interface Piece { kind: string; src: string; def: ItemDef; model?: string; own?: boolean }
interface Spot { k: Piece; u: number; v: number; f: Dir; w?: number; h?: number; d?: number; y?: number; t?: number }

const rectOf = (i: Item): Rect => { const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), x = (c * i.w + s * i.d) / 2, z = (s * i.w + c * i.d) / 2; return { x0: i.x - x, z0: i.z - z, x1: i.x + x, z1: i.z + z }; };

class Floor {
  a: Site; b: Brand; q: Dressed; W: number; D: number; area: number; low: boolean; door: XZ;
  memo = new Map<string, Piece>();
  reserve?: [number, number, number, number];
  constructor(a: Site, q: Dressed) {
    this.a = a; this.q = q; this.b = q.brand; this.W = a.W; this.D = a.D; this.area = a.W * a.D; this.low = (a.o.density ?? 1) < 1;
    this.door = q.door ? a.back(q.door.at) : [a.W / 2, a.D];
  }
  has(x: string) { return this.b.has.has(x); }
  count(x: string) { return (this.b.x ?? '').split(' ').filter((s) => s === x).length; }

  own(what: string): Piece {
    const key = `own:${what}`;
    let p = this.memo.get(key);
    if (!p) { const f = FIX[what]; this.memo.set(key, (p = { kind: f.k, src: fixSrc(what, this.b), own: true, def: { size: f.s, seat: f.seat, ghost: f.ghost } })); }
    return p;
  }
  here(src: string, kind: string): Piece | undefined {
    if (!this.a.local.includes(src)) return undefined;
    const m = this.a.o.modelOf?.(kind, src, this.a.room, 0);
    return m?.local ? { kind: CATALOG[kind] ? kind : 'custom', src, def: m.def, model: m.key } : undefined;
  }
  kit(id: string | undefined, fallback: string): Piece {
    if (!id) return this.own(fallback);
    const key = `kit:${id}`;
    let p = this.memo.get(key);
    if (!p) {
      const asset = id.startsWith('furn_') ? id : `furn_com_${id}`, f = FIX[fallback];
      const m = this.a.o.modelOf?.(f.k, asset, this.a.room, 0);
      p = m && m.key.startsWith(asset) ? { kind: f.k, src: asset, def: { ...m.def, seat: f.seat || undefined, y: undefined }, model: m.key } : this.own(fallback);
      this.memo.set(key, p);
    }
    return p;
  }

  item(s: Spot): Fixture {
    const { k } = s, [x, z] = this.a.at(s.u, s.v), top = this.a.room.h - 0.02;
    const w = k.own ? s.w ?? k.def.size[0] : k.def.size[0], d = k.own ? s.d ?? k.def.size[2] : k.def.size[2];
    const h = Math.min((k.own ? s.h : undefined) ?? k.def.size[1], top), y = s.y ?? 0;
    const it: Fixture = { kind: k.kind, src: k.own ? undefined : k.src, x, z, y, yaw: this.a.yaw(s.f), w, h, d, solid: !k.def.ghost && h > 0.3 && y < 1, tint: s.t ?? 0, room: this.a.room.i, seat: k.def.seat, model: k.model };
    if (k.own) it.fix = k.src;
    return it;
  }
  fits(s: Spot) { return this.a.fits(this.item(s)); }
  put(g: Spot | Spot[], all = false): Item | null {
    if (this.a.taken.length >= Math.max(this.a.budget, this.area > 600 ? 500 : 0)) return null;
    const its = ([] as Spot[]).concat(g).map((s) => this.item(s));
    if (!this.a.fits(its[0]) || (all && !its.every((i) => this.a.fits(i)))) return null;
    for (const i of its) if (this.a.fits(i)) { this.a.items.push(i); if (i.solid || i.seat) this.a.taken.push(rectOf(i)); }
    return its[0];
  }
  hang(s: Spot) { this.a.items.push(this.item(s)); }

  len(s: Dir) { return s % 2 ? this.D : this.W; }
  deep(s: Dir) { return s % 2 ? this.W : this.D; }
  uv(s: Dir, t: number, off: number): XZ { return s === 0 ? [t, off] : s === 2 ? [t, this.D - off] : s === 1 ? [off, t] : [this.W - off, t]; }
  size(k: Piece, w?: number, d?: number): [number, number] { return k.own ? [w ?? k.def.size[0], d ?? k.def.size[2]] : [k.def.size[0], k.def.size[2]]; }
  wall(k: Piece, s: Dir, t: number, off = 0, o: Partial<Spot> = {}): Spot { const [, d] = this.size(k, o.w, o.d), [u, v] = this.uv(s, t, off + d / 2 + 0.02); return { k, u, v, f: s, ...o }; }
  rel(p: Spot, k: Piece, fwd: number, side: number, n = 0, o: Partial<Spot> = {}): Spot { const [fu, fv] = DV[p.f]; return { k, u: p.u + fu * fwd + fv * side, v: p.v + fv * fwd - fu * side, f: turn(p.f, n), ...o }; }
  solid(k: Piece, s: Dir, t: number, w: number) { return k.def.size[1] < 1.2 || this.a.solidWall(s, t, w); }

  against(k: Piece, sides: Dir[], frac = 0.5, o: Partial<Spot> = {}, off = 0): Spot | null {
    const [w] = this.size(k, o.w, o.d);
    for (const s of sides) {
      const L = this.len(s);
      if (L < w + 0.2) continue;
      for (let i = 0; i < 17; i++) {
        const t = clamp(L * (frac + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.07), w / 2 + 0.1, L - w / 2 - 0.1), p = this.wall(k, s, t, off, o);
        if (this.solid(k, s, t, w) && this.put(p)) return p;
      }
    }
    return null;
  }
  row(k: Piece, s: Dir, from: number, to: number, max: number, gap = 0.05, loose = false, more?: (p: Spot) => Spot[]) {
    const [w] = this.size(k), space = to - from, n = Math.min(max, Math.floor((space + gap) / (w + gap)));
    if (n < 1) return 0;
    let got = 0;
    const start = from + (n === max ? (space - n * (w + gap) + gap) / 2 : 0);
    for (let t = Math.max(from, start) + w / 2; t + w / 2 <= to + 0.01 && got < max; t += 0.3) {
      if (!loose && !this.solid(k, s, t, w)) continue;
      const p = this.wall(k, s, t, 0, { t: got });
      if (this.put(more ? [p, ...more(p)] : p, !!more)) { got++; t += w + gap - 0.3; }
    }
    return got;
  }
  grid(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, i: number, j: number) => Spot[] | Spot | null, max = 40, all = true) {
    if (u1 - u0 < du * 0.55 || v1 - v0 < dv * 0.55) return 0;
    const thin = this.low ? 1.15 : 1;
    let nu = Math.max(1, Math.floor((u1 - u0) / (du * thin) + 0.2)), nv = Math.max(1, Math.floor((v1 - v0) / (dv * thin) + 0.2));
    if (nu * nv > max * 1.3) { const f = Math.sqrt((nu * nv) / (max * 1.3)); nu = Math.max(1, Math.floor(nu / f)); nv = Math.max(1, Math.floor(nv / f)); }
    const su = (u1 - u0) / nu, sv = (v1 - v0) / nv;
    let n = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu && n < max; i++) {
      const u = u0 + (i + 0.5) * su, v = v0 + (j + 0.5) * sv;
      for (const [a, c] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
        const g = make(u + a, v + c, i, j);
        if (!g) break;
        if (this.put(g, all)) { n++; break; }
      }
    }
    return n;
  }
  pack(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, n: number) => Spot[] | Spot, max: number) {
    let n = 0;
    for (let v = v0; v <= v1 && n < max; v += 0.4) {
      let row = false;
      for (let u = u0; u <= u1 && n < max; u += 0.4) if (this.put(make(u, v, n), true)) { n++; row = true; u += du - 0.4; }
      if (row) v += dv - 0.4;
    }
    return n;
  }
  near(make: (u: number, v: number) => Spot | Spot[], spots: XZ[], all = false): XZ | null { for (const s of spots) if (this.put(make(s[0], s[1]), all)) return s; return null; }
  byDoor(ins: number[] = [2.2, 3, 1.6, 4], outs: number[] = [2.2, -2.2, 3, -3, 4, -4, 1.5, -1.5]): XZ[] {
    const [u, v] = [clamp(this.door[0], 0.5, this.W - 0.5), clamp(this.door[1], 0, this.D)];
    return ins.flatMap((i) => outs.map((o): XZ => [u + o, v - i]));
  }
  people(n: number) {
    for (let i = 0, got = 0; i < n * 8 && got < n; i++) {
      const u = this.W * (0.15 + this.a.R() * 0.7), v = this.D * (0.2 + this.a.R() * 0.6);
      if (Math.hypot(u - this.door[0], v - this.door[1]) > 3.5 && this.a.npc(u, v, Math.floor(this.a.R() * 4))) got++;
    }
  }

  counter(what: string, want: number, o: { sides?: Dir[]; back?: Piece | null; piece?: Piece; with?: Piece; stool?: Piece; at?: number; backed?: boolean } = {}): Counter | null {
    const k = o.piece ?? this.own(what), def = k.def, flush = !!def.flush;
    const bk = o.back, bd = bk ? bk.def.size[2] : 0;
    const tries: [number, boolean][] = flush ? [[0.02, false]] : [...(bk ? [[bd + 1.05, true] as [number, boolean]] : []), [1.05, false], [0.9, false], [0.03, false]];
    const sides: Dir[] = o.sides ?? (this.W > this.D * 1.7 && this.W > 10 ? [0, 1, 3] : [0, 3, 1]);
    const extra = o.with ? o.with.def.size[0] : 0;
    const order: [Dir, number, boolean, number][] = [], list = [...new Set(sides)], full = clamp(want, 2, 99);
    for (const [gap, on] of tries.slice(0, bk ? 2 : 1)) for (const f of k.own ? [1, 0.7, 0.5] : [1]) order.push([list[0], gap, on, f]);
    for (const [gap, on] of tries) for (const s of list) if (s !== list[0] || !tries.slice(0, bk ? 2 : 1).some(([g]) => g === gap)) order.push([s, gap, on, 1]);
    for (const [s, gap, useBack, f] of o.backed ? [...order.filter((x) => x[2]), ...list.flatMap((s) => [0.7, 0.5].map((f): [Dir, number, boolean, number] => [s, tries[0][0], true, f]))] : order) {
      const L = this.len(s), dep = this.deep(s), home = o.at ?? (s % 2 && this.D > this.W * 1.6 ? 0.2 : 0.5);
      const [w0, d] = this.size(k, clamp(Math.min(full, L - 1.4 - extra) * f, Math.min(2, L - 0.3), 99));
      if (w0 + extra > L - 0.2 || d + gap + (gap > 0.5 ? 1.3 : extra || !k.own ? 0.6 : Math.min(0.6, dep * 0.3)) > dep) continue;
      const total = w0 + extra;
      for (const off of [0, -0.08, 0.08, -0.16, 0.16, -0.25, 0.25, -0.35, 0.35, -0.5, 0.5, -1, 1]) {
        const fr = clamp(home + off, 0, 1);
        const margin = L > total + 1.4 ? 0.6 : 0.08, t = clamp(L * fr, total / 2 + margin, L - total / 2 - margin);
        if (useBack && !this.a.solidWall(s, t, o.backed && bk ? (bk.own ? total * 0.75 : bk.def.size[0]) : Math.min(total, 2))) continue;
        const lead = this.wall(k, s, t, gap, { w: w0 });
        const main = extra ? this.rel(lead, k, 0, -extra / 2, 0, { w: w0 }) : lead;
        const g = [main, ...(o.with ? [this.rel(lead, o.with, 0, w0 / 2)] : [])];
        if (!this.put(g, true)) continue;
        if (gap > 0.5) { const st = this.rel(main, k, -d / 2 - 0.5, w0 * 0.15); this.a.npc(st.u, st.v, s, 'staff'); if (w0 > 4) { const s2 = this.rel(main, k, -d / 2 - 0.5, -w0 * 0.2); this.a.npc(s2.u, s2.v, s, 'staff'); } }
        if (useBack && bk) {
          if (bk.own) { for (const f of [1, 0.75, 0.5]) if (this.a.solidWall(s, t, total * f) && this.put(this.wall(bk, s, t, 0, { w: total * f }))) break; }
          else { const n = Math.max(1, Math.floor(total / bk.def.size[0])); for (let i = 0; i < n; i++) this.put(this.wall(bk, s, t + (i - (n - 1) / 2) * bk.def.size[0])); }
        }
        if (o.stool) for (let x = -w0 / 2 + 0.4; x <= w0 / 2 - 0.3; x += Math.max(0.8, o.stool.def.size[0] + 0.2)) this.put(this.rel(main, o.stool, d / 2 + 0.35, x, 2));
        const [x, z] = this.a.at(lead.u, lead.v);
        const c: Counter = { u: lead.u, v: lead.v, f: s, w: total, d, gap, x, z, yaw: this.a.yaw(s), kind: what };
        if (!this.a.annex) this.q.counter = c;
        return c;
      }
    }
    return o.with ? this.counter(what, want, { ...o, with: undefined }) : null;
  }

  across(what: string): Counter | null {
    const k = this.own(what), d = k.def.size[2];
    if (this.D < 13 || this.W < 4.5 || this.W > 10 || this.D < this.W * 1.6) return null;
    const back = this.a.room.doors.map((q) => this.a.back(q.at)).find((p) => p[1] < 0.5);
    const w = clamp(this.W - 2.3, 2.6, 6.5), u = back && back[0] <= this.W / 2 ? this.W - w / 2 - 0.1 : w / 2 + 0.1;
    const was = this.a.keep, doors = this.a.room.doors.map((q) => q.at);
    const zone = (u0: number, v0: number, u1: number, v1: number): Rect => { const [p, q] = [this.a.at(u0, v0), this.a.at(u1, v1)]; return { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) }; };
    this.a.keep = was.filter((z) => Math.max(z.x1 - z.x0, z.z1 - z.z0) > 1.2 || doors.some((q) => Math.hypot(q[0] - (z.x0 + z.x1) / 2, q[1] - (z.z0 + z.z1) / 2) < 2));
    const pass = u < this.W / 2 ? [w + 0.1, this.W] : [0, this.W - w - 0.1];
    for (const v of [3, 3.5, 2.6, 4.2]) {
      const p: Spot = { k, u, v, f: 0, w };
      if (!this.put(p)) continue;
      this.a.keep = [...was, zone(pass[0], 0, pass[1], v + 4), zone(0, v + d / 2 + 0.8, this.W, v + d / 2 + 1.8)];
      for (const o of w > 3.5 ? [-0.2, 0.2] : [0]) this.a.npc(u + o * w, v - d / 2 - 0.5, 0, 'staff');
      const [x, z] = this.a.at(u, v);
      return (this.q.counter = { u, v, f: 0, w, d, gap: v - d / 2, x, z, yaw: this.a.yaw(0), kind: what, free: true });
    }
    this.a.keep = was;
    return null;
  }
  anywhere(what: string): Counter | null {
    const plan = this.a.plan, r = this.a.room, k = this.own(what), d = k.def.size[2];
    if (!plan) return null;
    const g = plan.grid, doors = r.doors.filter((q) => q.kind !== 'window');
    const spots = [...plan.exits.filter((e) => e.door.a === r.i).map((e) => e.spot), ...plan.links.filter((l) => l.room === r.i).map((l) => l.spot), ...(this.a.o.keep ?? []).filter((p) => plan.roomAt(p[0], p[1]) === r.i)];
    const goals: number[] = [];
    for (const q of doors) {
      const sg = q.a === r.i ? 1 : -1, c = plan.nearest(q.at[0] + q.n[0] * sg * 0.45, q.at[1] + q.n[1] * sg * 0.45, 1.2, (m) => plan.cellRoom[m] === r.i && !!plan.reach[m]);
      if (c >= 0) goals.push(c);
    }
    for (const p of spots) { const c = g.idx(p[0], p[1]); if (c >= 0 && plan.cellRoom[c] === r.i && plan.reach[c]) goals.push(c); }
    const open = (c: number) => c >= 0 && plan.cellRoom[c] === r.i && !!plan.reach[c];
    const joined = (box: Rect, front: number) => {
      const b = inset(box, -0.35), start = goals[0] ?? front;
      if (!open(start) || !open(front)) return false;
      const seen = new Set([start]), list = [start];
      for (let h = 0; h < list.length; h++) for (const o of [1, -1, g.w, -g.w]) {
        const m = list[h] + o;
        if (!seen.has(m) && open(m) && !inRect(b, g.cx(m), g.cz(m))) { seen.add(m); list.push(m); }
      }
      return seen.has(front) && goals.every((c) => seen.has(c));
    };
    const was = this.a.keep;
    this.a.keep = [...doors.map((q) => approach(q, r.i, 1.1, -0.05)), ...spots.map(([x, z]): Rect => ({ x0: x - 0.7, x1: x + 0.7, z0: z - 0.7, z1: z + 0.7 }))];
    try {
      for (const gap of [0.85, 0.03]) for (const w of [2.4, 1.8, 1.4]) for (const s of [0, 1, 3, 2] as Dir[]) {
        const L = this.len(s), dep = this.deep(s);
        if (w > L - 0.2 || gap + d + (gap > 0.5 ? 1.1 : 0.8) > dep) continue;
        const ts: number[] = [];
        for (let t = w / 2 + 0.1; t <= L - w / 2 - 0.09; t += 0.25) ts.push(t);
        ts.sort((a, b) => Math.abs(a - L / 2) - Math.abs(b - L / 2));
        for (const t of ts) {
          const p = this.wall(k, s, t, gap, { w }), it = this.item(p);
          if (!this.a.fits(it)) continue;
          const front = g.idx(...this.a.at(...this.uv(s, t, gap + d + 0.6)));
          if (!joined(rectOf(it), front) || !this.put(p)) continue;
          if (gap > 0.5) this.a.npc(...this.uv(s, t, gap / 2 - 0.05), s, 'staff');
          else this.a.npc(...this.uv(s, t + w / 2 + 0.5, 0.5), s, 'staff');
          this.a.keep = [...was, rectOf(this.item(this.wall(k, s, t, gap + d, { w, d: 1 })))];
          return (this.q.counter = { u: p.u, v: p.v, f: s, w, d, gap, x: it.x, z: it.z, yaw: it.yaw, kind: what });
        }
      }
    } finally { if (!this.q.counter) this.a.keep = was; }
    return null;
  }
  squeeze<T>(f: () => T): T { const was = this.a.keep; this.a.keep = was.map((z) => inset(z, 0.3)); try { return f(); } finally { this.a.keep = was; } }

  get chair() { return this.here('chair', 'chair') ?? (this.b.kit?.[0] && !this.b.seat?.[2] ? this.kit(this.b.kit[0], 'chair') : this.own('chair')); }
  get table() { return this.here('cafe_table', 'cafe_table') ?? (this.b.kit?.[1] ? this.kit(this.b.kit[1], 'table') : this.own('table')); }
  get stool() { return this.here('bar_stool', 'stool') ?? (familyOf(this.b) === 'bar' ? this.kit('stool_bar', 'stool') : this.own('stool')); }
  get booth() { return this.here('booth_seating', 'booth') ?? ((!this.b.seat || familyOf(this.b) === 'bar') && !this.has('carved') ? this.kit('booth_restaurant', 'booth') : this.own('booth')); }

  meet(u: number, v: number) { return this.seats(this.own('meet'), this.own('chair'), u, v, 0, false); }
  seats(T: Piece, S: Piece, u: number, v: number, f: Dir, four = false, w?: number, t = 0): Spot[] {
    const [tw, td] = this.size(T, w ?? (four ? 0.95 : undefined), w ? undefined : four ? 0.95 : undefined), p: Spot = { k: T, u, v, f, t, w: tw, d: td }, out = [p];
    const off = td / 2 + 0.3, n = Math.max(1, Math.floor(tw / 0.7 + 0.3));
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * tw; out.push(this.rel(p, S, off, x, 2, { t: i + t }), this.rel(p, S, -off, x, 0, { t: i + t + 1 })); }
    if (four && n === 1) out.push(this.rel(p, S, 0, tw / 2 + 0.3, 3), this.rel(p, S, 0, -tw / 2 - 0.3, 1));
    return out;
  }
  dine(u0: number, v0: number, u1: number, v1: number, max = 30): number {
    const bar = familyOf(this.b) === 'bar' || this.q.role === 'bar', T = bar && !this.here('chair', 'chair') && !this.b.kit ? this.here('high_top_table', 'high_table') ?? this.kit('table_high', 'high') : this.table, S = T.kind === 'high_table' ? this.stool : this.chair;
    const four = this.has('four') || this.b.p === 'sit' || this.b.p === 'hotpot';
    if (bar && this.has('hightop')) {
      const L = this.own('longhigh');
      const turnL: Dir = u1 - u0 > v1 - v0 ? 0 : 1;
      return this.pack(u0 + 1.2, v0 + 1.3, u1 - 1, v1 - 1, 3.3, 3.6, (u, v) => this.seats(L, this.stool, u, v, turnL, false, 2.2), 8) || this.pack(u0 + 0.6, v0 + 0.9, u1 - 0.6, v1 - 0.6, 2.4, 2.4, (u, v) => this.seats(T, S, u, v, 0, false), 8);
    }
    const g = bar ? 2.9 : four ? 2.7 : 2.25;
    const long = this.kit(this.b.kit || this.b.p === 'coffee' ? 'table_communal' : undefined, 'long');
    const longs = this.count('long'), highs = this.count('hightop');
    let made = 0;
    for (let i = 0; i < longs + highs; i++) {
      const L = i < longs ? long : this.own('longhigh'), C = i < longs ? S : this.stool, f: Dir = u1 - u0 > v1 - v0 ? 0 : 1;
      const mid = (u0 + u1) / 2, spots: XZ[] = [];
      for (let v = v0 + 1.6; v < v1 - 1; v += 0.6) for (const o of [0, -1.5, 1.5, -2.5, 2.5]) spots.push([mid + o, v]);
      if (u1 - u0 > 3 && this.near((u, v) => this.seats(L, C, u, v, f, false, 2.6), spots, true) || (u1 - u0 > 3 && this.near((u, v) => this.seats(L, C, u, v, turn(f, 1), false, 2.6), spots, true))) made += 2;
    }
    const cap = Math.round(max * (this.low ? 0.6 : 1));
    made += this.grid(u0, v0, u1, v1, g, g * 0.95, (u, v, i, j) => this.seats(T, S, u, v, bar || four ? 0 : (((i + j) % 2) as Dir), four && (this.has('four') || (i + j) % 2 === 0), undefined, i + j * 3), cap, false);
    if (made < Math.min(cap, (u1 - u0) * (v1 - v0) / 14)) made += this.pack(u0 + 0.5, v0 + 0.9, u1 - 0.5, v1 - 0.8, 2.2, 2.3, (u, v, i) => this.seats(T, S, u, v, 0, false, undefined, i), cap - made);
    return made;
  }
  booths(sides: Dir[], from: number, max: number) {
    const p = this.booth, [w] = this.size(p);
    let n = 0;
    for (const s of sides) {
      const span = this.len(s);
      for (let t = (s % 2 ? from : 0.4) + w / 2; t < span - (s % 2 ? 1.2 : 0.4) - w / 2 && n < max; t += 0.4) {
        if (this.put(this.wall(p, s, t, 0))) { n++; t += w - 0.35; const [, d] = this.size(p); this.a.keep = [...this.a.keep, inset(rectOf(this.item(this.wall(p, s, t, 0.8))), d * 0.2)]; }
      }
    }
    return n;
  }
  banquettes(sides: Dir[], from: number, max: number) {
    let n = 0;
    for (const s of sides) if (n < max) n += this.row(this.own('settle'), s, s % 2 ? from : 0.5, this.len(s) - 1, max - n, 0.1, true, (p) => [-0.65, 0.65].map((x) => this.rel(p, this.chair, 1.05, x, 2)));
    return n;
  }
  lounge(u: number, v: number) {
    const p: Spot = { k: this.own('lowtable'), u, v, f: 0 };
    return [p, this.rel(p, this.own('sofa'), -1.0, 0), this.rel(p, this.own('lounge'), 1.05, -0.55, 2), this.rel(p, this.own('lounge'), 1.05, 0.55, 2)];
  }
  ledge(s: Dir) { return this.row(this.own('ledge'), s, 0.6, this.len(s) - 0.6, 3, 1.2, true, (p) => [-0.8, 0, 0.8].map((x) => this.rel(p, this.stool, 0.5, x, 2))); }
}

export function furnishBrand(a: Site): boolean {
  const q = branded(a.room) as Dressed | undefined;
  if (!q) return false;
  if (!a.annex) q.counter = undefined;
  if (Math.min(a.W, a.D) < 1.3) return false;
  const fam = familyOf(q.brand);
  if (q.role === 'keep' || q.role === 'games') return false;
  const f = new Floor(a, q);
  a.wants = a.local;
  switch (fam) {
    case 'food': if (q.role === 'bar') pub(f); else if (q.role === 'entry') entry(f); else food(f); break;
    case 'bar': if (q.role === 'dance') dance(f); else if (q.role === 'entry') entry(f); else if (q.role === 'dine') loungeBar(f); else pub(f); break;
    case 'shop': shop(f); break;
    case 'bank': if (q.role === 'entry') entry(f); else bank(f); break;
    case 'post': post(f); break;
    case 'keep': break;
    default: { const never: never = fam; return never; }
  }
  a.featured = a.featured.filter((w) => !a.items.some((i) => i.src === w) && !/kiosk|display_case|dessert_case|bar_rail/.test(w));
  if (q.counter) a.wants = a.wants.filter((w) => !/counter|high_top|coffee_bar/.test(w) && !(q.counter!.kind === 'isle' && w === 'back_bar'));
  return true;
}

export const openFloor = (r: PRoom) => { const b = branded(r)?.brand; return !!b && (b.p === 'island' || (familyOf(b) === 'shop' && r.kind === 'shop' && r.area > 120)); };

function free(f: Floor, c: Counter | null, clear = 1.6): [number, number, number, number] {
  const m = 0.3, end = [m, m, f.W - m, f.D - 1.0] as [number, number, number, number];
  if (!c) return [m, 0.6, f.W - m, f.D - 1.0];
  const reach = c.gap + c.d + clear;
  if (c.f % 2 && c.w < f.D * 0.55 && f.D > f.W * 1.3) end[1] = c.v + c.w / 2 + 0.8;
  else if (c.f === 0) end[1] = reach; else if (c.f === 1) end[0] = reach; else if (c.f === 3) end[2] = f.W - reach; else end[3] = f.D - reach;
  return end;
}
const away = (c: Counter | null): Dir[] => ([1, 3, 0] as Dir[]).filter((s) => s !== c?.f);

function entry(f: Floor) {
  if (!f.a.annex && f.area > 12) f.near((u, v) => ({ k: f.own('host'), u, v, f: 0 }), [[f.W * 0.75, f.D * 0.4], [f.W * 0.25, f.D * 0.4], [f.W / 2, f.D * 0.3]]);
}

function plant(f: Floor): Piece | null { const m = f.a.o.modelOf?.('plant', 'plant', f.a.room, 0); return m ? { kind: 'plant', src: 'plant', def: m.def, model: m.key } : null; }

function food(f: Floor) {
  const { b, W, D, area } = f, role = f.a.annex ? 'dine' : f.q.role, name = `${f.a.room.src.name ?? ''}`.toLowerCase();
  const hostOnly = b.p === 'sit' && (area > 90 || /private|red room/.test(name)) && !b.menu && role !== 'serve';
  let c: Counter | null = null;
  const own = f.here('coffee_bar', 'counter') ?? f.here('service_counter', 'counter');
  if (role !== 'dine' && !hostOnly) {
    const what = b.p === 'line' || f.has('makeline') ? 'line' : b.p === 'scoop' || b.id === 'insomnia-cookies' ? 'dip' : f.has('robot') ? 'robot' : 'counter';
    const want = what === 'line' ? clamp(W * 0.62, 3.6, 7.5) : role === 'serve' ? clamp(W * 0.7, 3, 8) : clamp(W * 0.5, 2.8, b.p === 'coffee' ? 5.5 : 5);
    const local = f.here('back_bar', 'back_bar') ?? f.here('kitchen_counter', 'kitchen_counter');
    const woody = ['coffee', 'tea'].includes(b.p) && !!b.kit;
    const cases = f.has('cases') && what === 'counter' ? f.here('dessert_case', 'display_case') ?? f.here('display_case', 'display_case') ?? f.kit(woody ? 'pastry_case' : undefined, 'vitrine') : undefined;
    const piece = own ?? (what === 'robot' ? { ...f.own('robot'), def: { size: FIX.robot.s, flush: true } } : b.p === 'tea' && b.kit ? f.kit('furn_local_boba_counter', 'counter') : undefined);
    const sides: Dir[] | undefined = role === 'serve' ? [0, 1, 3] : D < 5 && W > 7 ? [0] : undefined;
    if (!piece && !local && role === 'whole' && f.a.room.doors.some((q) => f.a.back(q.at)[1] < 0.5)) c = f.across(what);
    c ??= f.counter(what, want, { piece, back: what === 'robot' ? null : local ?? f.own('hood'), with: cases, sides });
    if (!c && piece) c = f.counter(what, want, { back: null });
    if (!c) c = f.squeeze(() => f.counter(what === 'robot' ? 'counter' : what, 2.4, { sides: [0, 1, 3, 2] }));
    if (!c && b.p !== 'sit') c = f.anywhere(what === 'robot' || what === 'line' ? 'counter' : what);
  }
  if (b.p === 'hotpot' && role !== 'dine') f.against(f.kit(b.id === 'yangguofu' ? 'furn_local_open_cooler' : undefined, 'salad'), away(c), 0.3) ?? f.against(f.own('salad'), [0, 1, 3, 2], 0.5, { w: 2.4 });
  if (c && role !== 'serve' && f.has('rail') && W > 6.5 && c.f === 0 && !c.free) f.put({ k: f.own('rail'), u: c.u - 0.4, v: c.v + 1.75, f: 0, w: c.w * 0.6 });
  const front = c && c.f === 0 ? c.v + c.d / 2 : 0.5, edge = away(c);

  if (!f.a.annex && (role !== 'serve' || area > 25)) {
    const kiosks = f.count('kiosk') * (area > 140 ? 2 : 1);
    const K = f.here('kiosk', 'atm') ?? f.kit(b.id === 'mcdonalds' || b.id === 'taco-bell' ? undefined : 'kiosk_order', 'kiosk');
    let placed = 0;
    for (let i = 0; i < kiosks; i++) {
      const at = c, sign = placed % 2 ? 1 : -1;
      const ok = at && at.f === 0 && W > 5 && f.near((u, v) => ({ k: K, u, v, f: 0 }), [2.2, 2.8, 3.4].flatMap((o) => [0, 0.9, 1.8, 2.7].map((s): XZ => [clamp(at.u + sign * (at.w / 2 - 0.4 - s), 0.6, W - 0.6), front + o])));
      const stood = role === 'dine' ? edge.some((s) => f.row(K, s, 0.6, f.len(s) * 0.6, 1, 0.4, true)) : f.against(K, edge, 0.6) || f.near((u, v) => ({ k: K, u, v, f: 0 }), f.byDoor());
      if (ok || stood) placed++;
    }
  }
  if (!f.a.annex && (role !== 'serve' || area > 30)) {
    const at = c?.f === 0 ? (c.v + 1.6) / D : 0.3;
    const pick: Dir[] = c?.f === 0 ? [c.u > W / 2 ? 1 : 3, ...edge] : edge;
    if (f.has('pickup') && !f.against(f.own('pickup'), pick, at)) pick.some((s) => f.row(f.own('pickup'), s, c?.f === 0 ? front : 1, f.len(s) - 1, 1, 0, true));
    if (f.has('locker')) f.against(f.own('locker'), edge, at);
    if (f.has('soda') || b.p === 'line') f.against(f.kit(b.p === 'counter' && !f.has('love') && b.id !== 'mcdonalds' && b.id !== 'burger-king' ? 'drink_dispenser' : undefined, 'soda'), edge, Math.min(0.8, at + 0.12));
    if (f.has('coffee') || f.has('condiments')) f.against(f.own('station'), edge, 0.5);
    if ((f.has('chips') && !f.has('frontchips')) || f.has('stockwall')) f.against(f.own('cap'), edge, 0.45);
    if (f.has('coolers') || b.p === 'carry') f.against(f.kit('fridge_display', 'fridge'), edge, 0.4);
    if (f.has('stove')) f.near((u, v) => ({ k: f.own('potstove'), u, v, f: 0 }), [[0.8, D - 0.8], [W - 0.8, D - 0.8], ...f.byDoor()]);
    if (f.has('tree')) { const P = plant(f); if (P) f.against(P, edge, 0.15, {}, 0.1); }
  if (f.has('love')) f.against(f.own('love'), [0], 0.3, {}, 0.15) ?? f.near((u, v) => ({ k: f.own('love'), u, v, f: 0, w: 3.2 }), [[W * 0.3, front + 1.5], [W * 0.7, front + 1.5], [W * 0.7, D * 0.4], [W / 2, D * 0.4]]) ?? f.against(f.own('love'), edge, 0.5, {}, 0.15);
    if (f.has('column') && area > 50) f.near((u, v) => ({ k: f.own('pillar'), u, v, f: 0, h: f.a.room.h - 0.02 }), [[W / 2, D * 0.55], [W / 2, D * 0.65], [W * 0.4, D * 0.5]]);
  }
  if (f.has('pubbar') && role !== 'serve' && f.q.main && area > 80 && !f.a.annex) {
    pubDesk(f, c ? edge : [1, 3, 0]);
    if (c) f.q.counter = c;
  }
  if (f.has('fireplace')) f.against(f.own('hearth'), edge, 0.5);
  if ((f.has('host') || hostOnly) && !f.a.annex && f.q.main && role !== 'serve') { const H = f.kit('furn_local_host_stand', 'host'); const p = f.near((u, v) => ({ k: H, u, v, f: 0 }), f.byDoor()); if (p) f.a.npc(p[0], p[1] - 0.8, 0, 'staff'); }

  if (role === 'serve' && (D < 7 || area < 50 || !f.q.main)) { if (area > 12) f.people(1); return; }
  if (b.p === 'carry' && !f.has('few')) { if (f.has('ledge')) f.ledge(2) || f.ledge(1); f.people(1); return; }

  const [u0, v0, u1, v1] = free(f, c, f.has('kiosk') ? 3.4 : f.has('rail') && W > 6.5 ? 2.3 : 1.5);
  if (f.has('ledge')) { const s = ([2, 1, 3] as Dir[]).find((q) => q !== c?.f && (f.a.hasWindow(q, f.len(q) * 0.25, 2) || f.a.hasWindow(q, f.len(q) * 0.75, 2))); if (s !== undefined) f.ledge(s); }
  const many = f.count('booths');
  if (many && !f.a.annex) {
    const sides = edge.filter((s) => s % 2);
    f.booths(many > 1 ? sides : sides.slice().reverse(), v0 - 0.2, many > 1 ? 16 : clamp(Math.floor(area / 18), 2, 8));
  }
  if (f.has('banquette') && !f.a.annex) f.banquettes([...edge.filter((s) => s % 2), ...(role === 'dine' ? [0 as Dir] : [])], v0, Math.max(1, Math.floor(area / 40)));
  if (f.has('lounge') && area > 40) f.near((u, v) => f.lounge(u, v), [[u0 + 1.6, v1 - 1.8], [u1 - 1.6, v1 - 1.8], [W / 2, (v0 + v1) / 2], [u0 + 1.6, v0 + 1.8]], true) ?? f.against(f.own('sofa'), edge, 0.7);
  if (f.has('benches') && !f.a.annex) {
    f.booths(edge.filter((s) => s % 2).reverse().slice(0, W > 8 ? 2 : 1), v0 + 0.8, Math.max(2, Math.floor(D / 4)));
  }
  if (f.has('plants')) { const P = plant(f); if (P) for (const u of [0.5, W - 0.5]) f.put({ k: P, u, v: D - 0.6, f: 0 }); }
  f.dine(u0, v0, u1, v1, f.has('few') ? 3 : clamp(Math.round(area / 6), 4, 36));
  f.people(area > 80 ? 2 : 1);
}

function pubDesk(f: Floor, sides?: Dir[]) {
  const S = f.stool, own = f.here('bar_counter', 'bar_counter');
  const back = f.here('back_bar', 'back_bar') ?? f.kit('back_bar', 'backbar');
  const L = Math.max(f.W, f.D);
  if (own) {
    const c = f.counter('bar', 4, { piece: own, back, sides, stool: S });
    if (c) return c;
  }
  const want = clamp((sides?.[0] ? f.deep(turn(sides[0], 1)) : L) * 0.5, 3, 9), order: Dir[] = sides ?? (f.D > f.W * 1.5 ? [1, 3, 0] : [0, 1, 3]);
  return f.counter('bar', want, { back, sides: order, stool: S, backed: true }) ?? f.counter('bar', want, { back: f.own('backbar'), sides: order, stool: S, backed: true }) ?? f.counter('bar', want, { back, sides: order, stool: S });
}

function pub(f: Floor) {
  const { W, D, area, b } = f;
  let c: Counter | null = null;
  if (!f.a.annex && b.p === 'island') {
    const along = W >= D, long = along ? W : D, short = along ? D : W;
    if (short >= 8.5 && long >= 11) {
      const piece = f.own('isle'), h = Math.min(f.a.room.h - 0.45, 3.6);
      const opts: XZ[] = [[0, 0], [1, 0], [-1, 0], [0, 0.8], [0, -0.8], [2, 0], [-2, 0], [3, 0], [-3, 0], [4.5, 0], [-4.5, 0], [6, 0], [-6, 0], [0, 2], [0, -2]];
      for (const [iw, id] of [[clamp(long * 0.48, 5.6, 9), clamp(short * 0.42, 4.2, 5.4)], [clamp(long * 0.42, 5.6, 7), 4.2], [5, 3.8]]) {
        const spots = opts.map(([p, q]): XZ => (along ? [W / 2 + p, D / 2 + q] : [W / 2 + q, D / 2 + p]));
        const s = (u: number, v: number): Spot => ({ k: piece, u, v, f: along ? 0 : 1, w: iw, d: id, h });
        const at = f.near(s, spots);
        if (!at) continue;
        const p = s(at[0], at[1]), [x, z] = f.a.at(at[0], at[1]);
        f.q.counter = c = { u: at[0], v: at[1], f: p.f, w: iw, d: id, gap: -1, x, z, yaw: f.a.yaw(p.f), kind: 'isle' };
        for (let t = -iw / 2 + 1; t <= iw / 2 - 0.9; t += 0.9) f.put(f.rel(p, f.stool, id / 2 + 0.45, t, 2));
        const [hx, hz] = along ? [iw / 2 + 2.6, id / 2 + 2.4] : [id / 2 + 2.4, iw / 2 + 2.6];
        f.reserve = [at[0] - hx, at[1] - hz, at[0] + hx, at[1] + hz];
        break;
      }
    }
  }
  if (b.p === 'club' && !f.a.annex && f.a.room.src.furnishings?.some((q) => q.item === 'communal_table')) { loungeBar(f); return; }
  if (!f.a.annex && /pool/i.test(f.a.room.src.name ?? '')) {
    const P = f.kit('pool_table', 'pool');
    f.near((u, v) => ({ k: P, u, v, f: W > D ? 0 : 1 }), [[W / 2, D / 2], [W / 2, D * 0.4], [W / 2, D * 0.6]]) ?? f.squeeze(() => f.near((u, v) => ({ k: f.own('pool'), u, v, f: 1 }), [[W / 2, D / 2], [W * 0.4, D / 2]]));
    f.people(2);
    return;
  }
  if (!c && !f.a.annex) {
    c = pubDesk(f, b.p === 'club' && W > 6 ? [0, 1, 3] : undefined);
    if (c && f.has('ubar')) for (const s of [-1, 1]) { const p: Spot = { k: f.own('bar'), u: c.u, v: c.v, f: c.f }; f.put(f.rel(p, p.k, 1.35, s * (c.w / 2 - 0.35), 1, { w: 2 })); }
  }
  const rail = f.here('bar_rail', 'custom');
  if (rail) f.against(rail, away(c), 0.6);
  const aisle = c?.kind === 'isle' ? null : c;
  const [u0, v0, u1, v1] = free(f, aisle, 1.9);
  if (f.has('host') && !f.a.annex) f.near((u, v) => ({ k: f.own('host'), u, v, f: 0 }), f.byDoor());
  if (f.has('slots')) f.row(f.own('slots'), away(aisle)[1] ?? 3, 2, D - 2, 4 * f.count('slots'));
  if (f.has('pool') && area > 60) { const P = f.kit('pool_table', 'pool'); f.near((u, v) => ({ k: P, u, v, f: 0 }), [[(u0 + u1) / 2, v0 + 2], [W * 0.3, D * 0.5], [W * 0.7, D * 0.45], [W / 2, D / 2]]); }
  const many = f.count('booths');
  if (many) f.booths(c?.kind === 'isle' ? [1, 3, 0] : away(aisle).filter((s) => s % 2 || many > 1), aisle?.f === 0 ? v0 - 0.5 : 0.8, many > 1 ? 14 : clamp(Math.floor(area / 25), 2, 6));
  if (f.reserve) {
    const [x0, y0, x1, y1] = f.reserve, T = f.has('led') ? f.here('high_top_table', 'high_table') : undefined;
    if (T) for (const [u, v] of [[1.2, 1.2], [W - 1.2, 1.2], [1.2, D - 1.5], [W - 1.2, D - 1.5]]) f.put([{ k: T, u, v, f: 0 }, { k: f.stool, u, v: v + 0.65, f: 2 }], true);
    if (!f.has('led')) for (const z of [[0.6, 0.6, f.W - 0.6, y0], [0.6, y1, f.W - 0.6, f.D - 1], [0.6, y0, x0, y1], [x1, y0, f.W - 0.6, y1]]) if (z[2] - z[0] > 1.8 && z[3] - z[1] > 1.8) f.dine(z[0], z[1], z[2], z[3], 5);
    f.people(5);
    return;
  }
  f.dine(u0 + (many ? 1.4 : 0.3), v0 + 0.2, u1 - (many ? 1.4 : 0.3), v1, clamp(Math.round(area / 14), 2, 16));
  f.people(clamp(Math.round(area / 30), 2, 6));
}

function loungeBar(f: Floor) {
  f.booths([0, 1, 3], 0.5, Math.ceil(f.area / 15));
  f.dine(0.5, 0.8, f.W - 0.5, f.D - 0.8, Math.ceil(f.area / 10));
  f.people(1);
}

function dance(f: Floor) {
  if (f.a.annex) { f.people(2); return; }
  const dj = f.kit('dj_booth', 'dj'), amp = f.kit('furn_util_speaker', 'dj');
  const s: Dir = f.a.solidWall(0, f.W / 2, 2) ? 0 : f.a.solidWall(1, f.D / 2, 2) ? 1 : 0;
  const c = f.counter('dj', 2, { piece: dj, sides: [s, 0, 1, 3] });
  if (c && !amp.own) for (const e of [-1, 1]) f.put(f.rel({ k: dj, u: c.u, v: c.v, f: c.f }, amp, -0.4, e * (c.w / 2 + 0.8)));
  if (f.q.brand.id === 'joes-brewery') { const keep = f.q.counter; pubDesk(f, away(c)); f.q.counter = keep ?? f.q.counter; }
  f.people(clamp(Math.round(f.area / 14), 2, 8));
}

function checkout(f: Floor) {
  const lanes = clamp(Math.floor(f.W / 4), 3, 8), v = f.D - clamp(f.D * 0.15, 4.5, 7);
  const door = clamp(f.door[0], 0, f.W), selfSide = door < f.W / 2 ? 1 : -1;
  const at = (s: number, o: number) => door + s * o;
  let n = 0;
  if (f.has('selfcheck')) for (let o = 2.4; o < 14 && n < Math.ceil(lanes / 2); o += 0.4) if (f.put({ k: f.own('selfcheck'), u: at(selfSide, o), v, f: 0, t: n })) { n++; o += 1.6; }
  let l = 0;
  for (const s of f.has('selfcheck') ? [-selfSide, selfSide] : [selfSide, -selfSide]) for (let o = 2.4; o < 30 && (l < 2 || l + n < lanes) && l < lanes; o += 0.4) {
    const u = at(s, o);
    if (f.put({ k: f.own('lane'), u, v, f: 0, t: l })) { if (l % 3 === 0) f.a.npc(u + s * 0.95, v - 0.5, s > 0 ? 3 : 1, 'staff'); l++; o += 2.1; }
  }
  return v;
}
function shelving(f: Floor, drawn: boolean): Piece { return drawn ? f.own('gondola') : f.kit('shelf_gondola_run', 'gondola'); }

function shop(f: Floor) {
  const { b, W, D, area } = f, role = f.a.annex ? 'dine' : f.q.role, name = (f.a.room.src.name ?? '').toLowerCase();
  const cold = b.p === 'bigbox' || b.p === 'pharmacy' ? f.own('cold') : f.kit('furn_local_cooler_wall', 'cold');
  const fresh = f.kit('furn_local_open_cooler', 'cold');

  if (role === 'serve') {
    const regs = /checkout|register/.test(`${f.a.room.src.kind} ${name}`) && W > 10 && D > 4;
    if (regs && (b.p === 'grocery' || b.p === 'bigbox')) {
      f.pack(1.2, Math.max(1.5, D / 2), W - 1.2, D - 1.4, 3, 4, (u, v, i) => ({ k: f.own('lane'), u, v, f: 0, t: i }), 10);
      f.people(2);
      return;
    }
    const desk = f.counter(f.a.room.src.kind === 'servery' ? 'dip' : 'counter', clamp(W * 0.65, 2.4, 10), { sides: [0, 1, 3] });
    if (b.p === 'pharmacy') f.against(f.own('wallshelf'), [0, 1, 3], 0.9);
    if (area > 60 && W > 5 && D > 5) {
      for (const s of away(desk)) f.row(b.p === 'grocery' ? fresh : f.own('wallshelf'), s, 2.5, f.len(s) - 2, 3, 0.2, true);
      f.pack(2.2, (desk?.f === 0 ? desk.v : 1) + 3, W - 2.2, D - 2.5, 3, 3, (u, v, i) => ({ k: f.own(b.p === 'grocery' ? 'pile' : 'cap'), u, v, f: 0, t: i }), 6);
    }
    f.people(1);
    return;
  }

  const big = (b.p === 'bigbox' || b.p === 'grocery' || b.p === 'pharmacy' || b.p === 'aisles') && (f.a.annex ? area > 60 && Math.min(W, D) > 5 : area > 260);
  if (big) return hall(f, cold, fresh, name);

  let c: Counter | null = null;
  if (role !== 'dine') {
    const desk = b.p === 'quick' || b.p === 'grocery' ? clamp(W * 0.35, 2.4, 4) : clamp(W * 0.45, 2, f.has('backcounter') ? 8 : 4.5);
    const cases = f.has('cases') ? f.own('dip') : undefined;
    if (f.has('backcounter')) c = f.counter(cases ? 'dip' : 'counter', desk, { sides: [0, 1, 3] });
    else if (f.has('cases')) c = f.counter('dip', desk);
    else if (b.p === 'quick' || b.p === 'pharmacy' || b.p === 'grocery') c = f.counter('counter', desk, { sides: [f.door[0] < W / 2 ? 3 : 1, 1, 3, 0], at: 0.72 });
    else c = f.counter('counter', desk, { sides: area > 80 ? [0, 1, 3] : [1, 3, 0] });
  }
  if (f.has('queue') && c) for (const s of [-1, 1]) f.put(f.rel({ k: f.own('counter'), u: c.u, v: c.v, f: c.f }, f.own('queue'), c.d / 2 + 2.8, s * 0.9));
  if (f.has('kiosk')) f.near((u, v) => ({ k: f.own('kiosk'), u, v, f: 0 }), f.byDoor());
  const walls: Dir[] = ([0, 1, 3] as Dir[]).filter((s) => s !== c?.f);
  const from = (s: Dir) => (s % 2 && c?.f === 0 ? c.v + 1.8 : 0.8);
  const had = f.a.items.length;
  let [u0, v0, u1, v1] = free(f, c, 1.6);

  switch (b.p) {
    case 'apparel': {
      const M = f.kit('mannequin', 'plinth');
      if (!M.own) for (const s of [f.byDoor([2, 2.6], [2, -2]), f.byDoor([2, 2.6, 3.4], [-3.2, 3.2, -2, 2])]) f.near((u, v) => ({ k: M, u, v, f: 0 }), s);
      if (f.has('desks')) { f.near((u, v) => f.meet(u, v), [[W / 2, D * 0.55], [W / 2, D * 0.4], [u0 + 2, v0 + 1.5]]); f.against(f.own('pickup'), walls, 0.8); }
      const rack = f.own('rack');
      for (const s of walls) f.row(rack, s, from(s) + 0.2, f.len(s) - 1.5, 4, 1.0);
      f.grid(u0 + 1.4, v0 + 0.6, u1 - 1.4, v1 - 0.8, 3.2, 2.8, (u, v, i, j) => ((i + j) % 2 ? { k: rack, u, v, f: 0, t: i + j } : { k: f.own('pile'), u, v, f: 0, t: i + j * 2 }), f.has('desks') ? 4 : 30);
      break;
    }
    case 'tech':
      for (const s of walls) f.row(f.own('wallshelf'), s, from(s), f.len(s) * 0.6, 3, 1.2);
      f.near((u, v) => f.meet(u, v), [[(u0 + u1) / 2, v0 + 1.5], [u0 + 2, v0 + 1.8], [u1 - 2, v0 + 1.8]], true);
      f.grid(u0 + 1.2, v0 + 3.2, u1 - 1.2, v1 - 0.4, 3.6, 3.2, (u, v, i, j) => ({ k: f.own('device'), u, v, f: 0, t: i + j }), 12);
      break;
    case 'show':
      if (f.has('coolers')) f.row(f.own('cold'), walls[walls.length - 1], 2, D * 0.4, 1);
      for (const s of walls) f.row(f.own('wallshelf'), s, from(s), f.len(s) - 1.5, f.has('queue') ? 1 : 6, 0.3);
      if (f.has('boxes')) f.grid(u0 + 1.2, v0 + 0.5, u1 - 1.2, v1, 3.4, 3.4, (u, v, i, j) => ({ k: (i + j) % 2 ? f.own('boxes') : f.own('gondola'), u, v, f: 1, t: i }), 16);
      else if (f.has('isles')) f.grid(u0 + 1.2, v0 + 0.6, u1 - 1.2, v1 - 0.4, 3.2, 3, (u, v, i, j) => ((i + j) % 3 === 2 ? { k: f.own('plinth'), u, v, f: 0, t: i } : { k: f.own('gondola'), u, v, f: 1, w: 2, h: 1.35, t: i + j }), 16);
      else if (!f.has('queue')) f.grid(u0 + 1.3, v0 + 0.6, u1 - 1.3, v1 - 0.6, 3, 4.4, (u, v, i) => ({ k: f.own('gondola'), u, v, f: 1, w: 2.4, h: 1.4, t: i }), 6);
      break;
    default: {
      const G = shelving(f, b.p === 'bigbox' || b.id === 'ebisu');
      if (f.has('coffee') || b.p === 'quick') f.against(f.kit('coffee_bar', 'station'), walls, 0.3);
      if (f.has('soda')) f.against(f.own('soda'), walls, 0.45);
      if (f.has('pharmacy') && !/pharm/.test(f.a.room.src.kind) && area > 150) f.counter('counter', 3, { sides: [0, 1, 3] });
      if (f.has('coolers') || b.p === 'bigbox') for (const s of walls) if (f.row(cold, s, from(s), f.len(s) - 2, clamp(Math.floor(area / 50), 1, 5))) break;
      for (const s of walls) f.row(b.stock && b.p !== 'quick' ? f.own('wallshelf') : f.kit('shelf_wall', 'wallshelf'), s, from(s), f.len(s) - 1.8, 8);
      if (c && c.f !== 0) { u0 = 0.3; u1 = W - 0.3; v1 = D - 4; }
      const dense = f.has('dense') || b.p === 'quick', len = G.own ? Math.min(3.6, Math.max(1.8, v1 - v0 - 2)) : G.def.size[0];
      const n = f.grid(u0 + 1.2, v0 + (c?.f === 0 ? 0 : 1.2), u1 - 1.2, v1 - 0.6, dense ? 2.4 : 3, len + 1.6, (u, v, i, j) => ({ k: G, u, v, f: 1, w: len, h: dense ? 1.8 : 1.5, t: i + j }), 24);
      if (!n) f.near((u, v) => ({ k: G, u, v, f: 1 }), [[W / 2, D / 2], [W * 0.4, D / 2], [W * 0.6, D / 2]]);
    }
  }
  if (!f.has('queue') && f.a.items.length - had < Math.max(4, area / 30)) {
    const wear = b.p === 'apparel', side: Dir[] = [1, 3, 0], k = f.own(wear ? 'rack' : 'wallshelf'), isle = f.own(wear || b.p === 'show' ? 'pile' : b.p === 'tech' ? 'device' : 'cap');
    for (const s of side) f.row(k, s, 0.6, f.len(s) - 1.2, 5, 0.4, true);
    f.pack(1.6, (c?.f === 0 ? c.v + 2.4 : 2), W - 1.5, D - 2.2, 3, 2.8, (u, v, i) => ({ k: isle, u, v, f: 0, t: i }), 10);
  }
  f.people(clamp(Math.round(area / 60), 1, 4));
}

function hall(f: Floor, cold: Piece, fresh: Piece, name: string) {
  const { b, W, D } = f, annex = f.a.annex, G = shelving(f, false), mine = f.own('gondola');
  const store = b.p === 'bigbox';
  let front = D - 2;
  if (!annex && f.q.main) {
    if (b.p === 'aisles' && f.has('backcounter')) f.counter('counter', 10, { sides: [0] });
    front = checkout(f) - 2.6;
    if (f.has('carts')) for (let i = 0; i < 4; i++) f.near((u, v) => ({ k: f.own('carts'), u, v, f: 2 }), f.byDoor([1.4, 1.6], [3.2 + i * 0.8, -3.2 - i * 0.8, 7 + i, -7 - i]));
  }
  let back = 2.6;
  if (f.has('pharmacy') && !annex && f.q.main) { const c = f.counter('counter', 8, { sides: [0, 1, 3] }); if (c?.f === 0) back = c.v + 3; if (c && f.has('wait')) for (let i = 0; i < 4; i++) f.put(f.rel({ k: cold, u: c.u, v: c.v, f: c.f }, f.own('chair'), 0, c.w / 2 + 1 + i * 0.6)); }
  if (f.has('coolers') || store) {
    f.row(cold, 0, 1.5, W - 1.5, 14, 0);
    if (/dairy|frozen|meat|beer/.test(name) || b.p === 'grocery' || store) f.row(fresh, 1, 3, D * 0.6, store ? 5 : 10, 0);
    else f.row(cold, 3, 3, D * 0.5, 4, 0);
  }
  f.row(store || b.p === 'pharmacy' ? f.own('wallshelf') : f.kit('shelf_wall', 'wallshelf'), 3, 3, front - 1, 16, 0);
  f.row(store || b.p === 'pharmacy' ? f.own('wallshelf') : f.kit('shelf_wall', 'wallshelf'), 1, 3, front - 1, 16, 0);
  if (!f.has('coolers')) f.row(f.own('wallshelf'), 0, 1.5, W - 1.5, 16, 0);
  const edge = annex ? 0.8 : 2.2, u0 = edge, u1 = W - edge;
  if (annex) { back = 1; front = D - 1; }
  const pitch = f.has('dense') ? 2.5 : 2.8;
  const split = !annex && (store || (f.has('produce') && f.q.main) || /produce/.test(name));
  const mid = annex || u1 - u0 < 9 ? -99 : clamp(f.door[0], u0 + 4, u1 - 4);
  const near = !split ? front : /produce/.test(name) ? back : front - clamp((front - back) * 0.25, 4.5, 10);
  let made = 0, real = 0;
  const hung = new Set<string>();
  const len = G.own ? 3 : G.def.size[0];
  for (const side of mid < 0 ? [[u0 + 0.5, 1]] : [[mid + 2, 1], [mid - 2, -1]]) for (let u = side[0], col = 0; u > u0 - 0.01 && u < u1 + 0.01; u += side[1] * pitch, col++) {
    let v = back + 0.8, run = 0;
    while (v + len <= near + 0.3) {
      const kit = !(store && made % 3 === 2) && real < 110;
      if (!f.put({ k: kit ? G : mine, u, v: v + len / 2 + 0.005, f: 1, w: len - 0.01, d: 0.95, h: 1.6, t: made % 6 })) { v += 0.5; run = 0; continue; }
      if (kit) real++;
      made++; v += len; run++;
      const last = run >= (D > 30 ? 4 : 2) || v + len > near + 0.3;
      if (!last) continue;
      run = 0;
      if (f.has('endcaps') || store) f.put({ k: f.own('cap'), u, v: v + 0.32, f: 0, w: 1.1, t: made % 6 });
      if (b.signs && col % 3 === 0 && f.a.room.h > 3.6 && !hung.has(`${u}`)) { hung.add(`${u}`); const n = b.signs.length; const own = b.signs.map((s, i) => i).filter((i) => b.signs![i] !== 'Checkout' || n === 1), t = own[hung.size % own.length]; f.hang({ k: f.own('over'), u, v, f: 0, y: 2.6, h: f.a.room.h - 2.62, w: 2, t }); }
      v += 2.8;
    }
  }
  if (split) {
    const prod = f.kit('produce_stand', 'produce');
    f.pack(u0 + 0.8, near + 1.4, store ? mid - 2 : u1 - 0.8, front, 2.9, 2.7, (u, v, i) => ({ k: prod, u, v, f: 0, t: i }), 20);
    if (store) f.pack(mid + 2.2, near + 1.2, Math.max(u1 - 0.6, mid + 2.2), front, 2.8, 2.5, (u, v, i) => ({ k: [f.own('bull'), f.kit('display_table', 'pile'), f.kit('clothing_rack', 'rack'), f.own('pile')][i % 4], u, v, f: 0, t: i % 6 }), 24);
  }
  if (b.signs && f.a.room.h > 3.6 && !annex) if (f.q.main) f.hang({ k: f.own('over'), u: clamp(f.door[0] + 5, 3, W - 3), v: front + 2, f: 0, y: 2.6, h: f.a.room.h - 2.62, w: 2.4, t: store ? 3 : 0 });
  f.people(6);
}

function bank(f: Floor) {
  const { W, D } = f;
  if (!f.a.annex) {
    const n = clamp(Math.floor(W / 3), 1, f.has('video') ? 1 : 4);
    if (f.has('video')) { const M = f.kit('atm', 'kiosk'); if (!f.row(M, 0, 0.8, W - 0.8, 3, 1.2, true)) f.row(M, 1, 1, D - 2, 2, 1.5, true); }
    else if (f.has('lounge') || f.b.id === 'pnc-bank') {
      let got = 0;
      for (let i = 0, pods = Math.min(n, Math.max(1, Math.floor((W - 1.5) / 2.4))); i < pods; i++) if (f.put({ k: f.own('teller'), u: W / 2 + (i - (pods - 1) / 2) * 2.4, v: Math.min(3, D * 0.3), f: 0 })) { got++; if (i === 0) f.a.npc(W / 2 + (0.5 - pods / 2) * 2.4, Math.min(3, D * 0.3) - 0.95, 0, 'staff'); }
      if (!got) f.counter('counter', 4, { sides: [0, 1, 3] });
    } else { f.counter('counter', clamp(W * 0.5, 3, 8), { sides: [0, 1, 3] }) ?? f.squeeze(() => f.counter('counter', 3, { sides: [0, 1, 3, 2] })); f.against(f.kit('atm', 'kiosk'), [1, 3, 2], 0.8); }
  }
  const zone = f.a.annex ? 0.8 : Math.min(D * 0.5, 6);
  if (f.area > 30 && f.grid(1, zone, W - 1, D - 1.8, 4.6, 4.4, (u, v, i, j) => (f.has('lounge') || (i + j) % 3 === 2 ? f.lounge(u, v) : f.meet(u, v)), 8) < 2) {
    const wait = f.kit('waiting_chairs', 'sofa');
    if (!f.pack(2, zone + 1, W - 2, D - 3, 4, 4, (u, v, i) => (i % 2 ? f.meet(u, v) : f.lounge(u, v)), 5) && !f.pack(1.2, zone, W - 1.2, D - 2.5, 3.2, 3.2, (u, v) => f.meet(u, v), 4)) f.row(wait, 1, zone, D - 2, 2, 1.5, true);
  }
  f.people(2);
}

function post(f: Floor) {
  if (!f.a.annex) {
    const c = f.counter('counter', clamp(f.W * 0.55, 3, 10), { sides: [0, 1, 3] });
    f.against(f.own('kiosk'), away(c), 0.3);
    f.against(f.own('drop'), away(c), 0.45);
    for (const s of away(c)) f.row(f.own('postbox'), s, c?.f === 0 && s % 2 ? c.v + 1.5 : 0.5, f.len(s) - 1, 6, 0);
    if (c?.f === 0) for (const s of [-1, 1]) f.put({ k: f.own('queue'), u: f.W / 2 + s * 1.2, v: c.v + 3.5, f: 0 });
  }
  f.grid(1.5, 5, f.W - 1.5, f.D - 2, 5, 5, (u, v) => ({ k: f.own('longhigh'), u, v, f: 0, w: 1.8, d: 0.8 }), 4);
  f.people(2);
}
