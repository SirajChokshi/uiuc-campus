import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc, Stair } from '../furnish.ts';
import { partOf, type Part } from '../gen/apartments.ts';
import { opensUp } from '../gen/dining-reach.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { Space, foot, inwardOf, routeOf } from '../gen/spacing.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rw, segDist, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import type { Floor } from './pass.ts';

export const Q = Math.PI / 2, PI = Math.PI;
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const square = (f: XZ): XZ => (Math.abs(f[0]) > Math.abs(f[1]) ? [Math.sign(f[0]), 0] : [0, Math.sign(f[1]) || 1]);
export const turn = (f: XZ): XZ => [f[1], -f[0]];
export const flip = (f: XZ): XZ => [-f[0], -f[1]];
export const world = (p: XZ, f: XZ, x: number, z: number): XZ => [p[0] + f[1] * x + f[0] * z, p[1] - f[0] * x + f[1] * z];
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

function anchors(plan: Plan, r: PRoom, keep: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const d of r.doors) {
    const n = inwardOf(d, r.i), k = plan.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
    if (k >= 0) out.push(plan.pt(k));
  }
  for (const e of plan.exits) if (e.door.a === r.i) out.push(e.spot);
  for (const l of plan.links) if (l.room === r.i) out.push(l.spot);
  for (const p of keep) if (plan.roomAt(p[0], p[1]) === r.i) out.push(p);
  return out;
}
const stairRect = (s: Stair, pad: number): Rect => {
  const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
  return foot({ x: s.o[0] + (fx * len - fz * s.back) / 2, z: s.o[1] + (fz * len + fx * s.back) / 2, w: s.w + s.back + pad * 2, d: len + pad * 2, yaw: s.yaw });
};
class Walk {
  plan: Plan; r: PRoom; i0: number; j0: number; w: number; h: number;
  m: Uint8Array; seen: Uint8Array; q: Int32Array; ends: number[]; open: number;
  steps: number[][] = [];
  constructor(plan: Plan, r: PRoom, ways: XZ[], items: Item[]) {
    this.plan = plan; this.r = r;
    const g = plan.grid, b = inset(r.box, -0.6);
    this.i0 = Math.max(0, g.ci(b.x0)); this.j0 = Math.max(0, g.cj(b.z0));
    this.w = Math.min(g.w - 1, g.ci(b.x1)) - this.i0 + 1; this.h = Math.min(g.h - 1, g.cj(b.z1)) - this.j0 + 1;
    const n = this.w * this.h;
    this.m = new Uint8Array(n); this.seen = new Uint8Array(n); this.q = new Int32Array(n);
    for (let k = 0; k < n; k++) { const c = this.cell(k); if (plan.cellRoom[c] === r.i && plan.reach[c] && !plan.block[c]) this.m[k] = 1; }
    for (const i of items) if (i.solid) this.cover(i);
    this.ends = [...new Set(ways.map((p) => this.at(p[0], p[1])).filter((k) => k >= 0 && this.m[k] === 1))];
    this.open = this.flood();
    this.ends = this.ends.filter((k) => this.seen[k]);
    if (opensUp(plan, r)) for (const d of r.doors) {
      if (d.kind === 'window' || d === r.faces?.door || (d.kind === 'open' && d.w > 4)) continue;
      const n = inwardOf(d, r.i), cells: number[] = [];
      g.forRect(approach(d, r.i, d.gap + 1.8, 0.1, 2.4), (c) => {
        const x = g.cx(c), z = g.cz(c), k = this.at(x, z);
        if (k >= 0 && this.m[k] && (x - d.at[0]) * n[0] + (z - d.at[1]) * n[1] > d.gap * 0.5 + 0.8) cells.push(k);
      });
      if (cells.length * g.cell ** 2 >= 0.6) this.steps.push(cells);
    }
  }
  private shut() { return this.steps.some((c) => !c.some((k) => this.seen[k])); }
  private cell(k: number) { return (this.j0 + Math.floor(k / this.w)) * this.plan.grid.w + this.i0 + (k % this.w); }
  private at(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  private cover(i: Item, undo?: number[]) {
    const g = this.plan.grid, q = inset(foot(i), -0.3);
    const a = Math.max(0, g.ci(q.x0) - this.i0), b = Math.min(this.w - 1, g.ci(q.x1) - this.i0), c = Math.max(0, g.cj(q.z0) - this.j0), d = Math.min(this.h - 1, g.cj(q.z1) - this.j0);
    for (let j = c; j <= d; j++) for (let x = a; x <= b; x++) {
      const k = j * this.w + x;
      if (this.m[k] === 1 && !this.plan.lanes.has(this.cell(k))) { this.m[k] = 2; undo?.push(k); }
    }
  }
  private flood() {
    const { m, seen, q, w } = this;
    seen.fill(0);
    if (!this.ends.length || m[this.ends[0]] !== 1) return 0;
    let n = 1;
    q[0] = this.ends[0]; seen[q[0]] = 1;
    for (let h = 0; h < n; h++) {
      const k = q[h];
      for (let s = 0; s < 4; s++) {
        const c = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + w : k - w;
        if (m[c] === 1 && !seen[c]) { seen[c] = 1; q[n++] = c; }
      }
    }
    return n;
  }
  take(items: Item[]) {
    const undo: number[] = [];
    let lost = 0;
    for (const i of items) if (i.solid) this.cover(i, undo);
    if (!undo.length || !this.ends.length) return true;
    for (const k of undo) if (this.seen[k]) lost++;
    const now = this.flood(), A = this.plan.grid.cell ** 2;
    if ((this.open - lost - now) * A > 2.5 || this.ends.some((k) => !this.seen[k]) || this.shut()) {
      for (const k of undo) this.m[k] = 1;
      this.flood();
      return false;
    }
    this.open = now;
    return true;
  }
}

export interface Piece extends Item { cost: number }
type Maybe = Piece | null | undefined;

export class Shelf {
  f: Floor;
  private had = new Map<string, Piece | null>();
  constructor(f: Floor) { this.f = f; }
  get(kind: string, ...ids: string[]): Piece | null {
    for (const id of ids) {
      const key = `${kind}|${id}`;
      let p = this.had.get(key);
      if (p === undefined) {
        const m = this.f.exact(`furn_${id}`, kind) as (Partial<Choice> & NonNullable<ReturnType<Floor['exact']>>) | null;
        p = null;
        if (m && !m.def.parts) {
          const [w, h, d] = m.def.size, y = m.def.y ?? 0;
          p = { kind, src: `furn_${id}`, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1 && !m.def.hang, tint: 0, room: 0, seat: m.def.seat, model: m.key, cost: (m.e?.lods?.[0]?.triangles ?? 4000) * (m.repeat || 1) };
        }
        this.had.set(key, p);
      }
      if (p) return p;
    }
    return null;
  }
}
export const scaled = (p: Maybe, k: number): Piece | null => (p ? { ...p, w: p.w * k, h: p.h * k, d: p.d * k } : null);

export interface Bit { it: Piece; x: number; z: number; a: number; y?: number; opt?: boolean }
export interface Group { bits: Bit[]; x0: number; x1: number; z0: number; z1: number; cost: number; top: number;   parts?: Group[] }
type Bits = (Bit | null | undefined | false | Bits)[];
export const B = (it: Maybe, x = 0, z = 0, a = 0, more: Partial<Bit> = {}): Bit | null => (it ? { it, x, z, a, ...more } : null);
export const T = (it: Maybe, y: number, x = 0, z = 0, a = 0) => B(it, x, z, a, { y });
export const O = (it: Maybe, x = 0, z = 0, a = 0) => B(it, x, z, a, { opt: true });

export function G(...bits: Bits): Group | null {
  const l = (bits.flat(3) as (Bit | null)[]).filter((b): b is Bit => !!b);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, cost = 0, top = 0;
  for (const b of l) {
    cost += b.it.cost;
    if (b.y !== undefined || b.it.h < 0.1 || b.opt) continue;
    const c = Math.abs(Math.cos(b.a)), s = Math.abs(Math.sin(b.a)), hx = (c * b.it.w + s * b.it.d) / 2, hz = (s * b.it.w + c * b.it.d) / 2;
    x0 = Math.min(x0, b.x - hx); x1 = Math.max(x1, b.x + hx); z0 = Math.min(z0, b.z - hz); z1 = Math.max(z1, b.z + hz);
    top = Math.max(top, b.it.h);
  }
  for (const b of l) if (b.y !== undefined && b.y + b.it.h > 1.2 && b.z < z0 + 0.6) top = Math.max(top, b.y + b.it.h);
  return x0 < x1 ? { bits: l, x0, x1, z0, z1, cost, top } : null;
}
export function both(a: Group | null, b: Group | null): Group | null { const g = a && b && G(a.bits, b.bits); return g ? { ...g, parts: [a, b] } : null; }
export const wide = (g: Group) => g.x1 - g.x0, deep = (g: Group) => g.z1 - g.z0;
export function shift(g: Group | null, x: number, z: number, a = 0): Bit[] {
  if (!g) return [];
  const c = Math.cos(a), s = Math.sin(a);
  return g.bits.map((b) => ({ ...b, x: x + c * b.x + s * b.z, z: z - s * b.x + c * b.z, a: a + b.a }));
}

export interface Put { items: Item[]; box: Rect; p: XZ; f: XZ; c: XZ }
export interface Where {   each?: boolean;   back?: number; gap?: number; front?: number; wall?: number; near?: XZ; far?: XZ; face?: XZ; score?: (p: XZ, f: XZ) => number; free?: boolean;   within?: Rect; }
export interface Sign { text: string; x: number; z: number; y: number; f: XZ; w: number; h: number }
interface Spot { p: XZ; f: XZ; box: Rect; cost: number }

function joined(r: PRoom, list: Side[]): Side[] {
  const lines = new Map<string, { s: Side; lo: number; hi: number }[]>();
  for (const s of list) {
    const f = square(s.n), ax = f[0] ? 1 : 0, key = `${f}|${Math.round(s.at(0)[1 - ax] * 20)}`;
    const u = s.w.a[ax], v = s.w.b[ax];
    (lines.get(key) ?? lines.set(key, []).get(key)!).push({ s, lo: Math.min(u, v), hi: Math.max(u, v) });
  }
  const out: Side[] = [];
  for (const l of lines.values()) {
    l.sort((p, q) => p.lo - q.lo);
    for (let i = 0; i < l.length;) {
      let j = i + 1, hi = l[i].hi;
      while (j < l.length && l[j].lo - hi < 0.05) hi = Math.max(hi, l[j++].hi);
      const run = l.slice(i, j), s = run[0].s, lo = run[0].lo;
      i = j;
      if (run.length === 1) { out.push(s); continue; }
      const ax = square(s.n)[0] ? 1 : 0, c = s.w.a[1 - ax], d = ax ? [0, 1] : [1, 0], left = -d[1] * s.n[0] + d[0] * s.n[1] > 0;
      const cuts: Cut[] = run.flatMap((q) => q.s.w.cuts.map((k) => {
        const dir = ax ? q.s.w.dz : q.s.w.dx, m = q.s.w.a[ax] + dir * k.t0 - lo, n = q.s.w.a[ax] + dir * k.t1 - lo;
        return { ...k, t0: Math.min(m, n), t1: Math.max(m, n) };
      }));
      const other = s.w.left === r.i ? s.w.right : s.w.left;
      const w: Wall = { a: ax ? [c, lo] : [lo, c], b: ax ? [c, hi] : [hi, c], dx: d[0], dz: d[1], len: hi - lo, left: left ? r.i : other, right: left ? other : r.i, cuts };
      out.push(sideOf(r, w));
    }
  }
  return out;
}

export class Room {
  f: Floor; r: PRoom; sp: Space;
  items: Item[] = []; npcs: Npc[] = []; puts: Put[] = [];
  sides: Side[]; door: Door | undefined; entry: XZ; into: XZ;
  tight: boolean; spent = 0; cap: number;
  sign?: Sign;
  part: Part | undefined;
  private odd: boolean;
  private soft: Rect[] = [];
  private hung: Item[] = [];
  private walk: Walk;
  private tries = 0;
  private seed: number;

  constructor(f: Floor, r: PRoom, tight = false) {
    this.f = f; this.r = r; this.tight = tight; this.seed = hash(`${f.b.id}/${r.src.id}`);
    this.cap = clamp(r.area * (r.kind === 'apartment' ? 4500 : 4000), 100000, 380000) * ((f.opts.density ?? 1) < 0.8 ? 0.6 : 1);
    const part = (this.part = partOf(r));
    this.odd = !part && Math.min(rw(r.inner), rd(r.inner)) > 3.2 && rw(r.inner) * rd(r.inner) < r.area * 0.95;
    const plan = f.plan, ways = anchors(plan, r, f.keep), sp = (this.sp = new Space(plan, r, ways));
    this.walk = new Walk(plan, r, ways, []);
    const stairs = plan.links.some((l) => l.room === r.i);
    for (let k = 0, g = sp.g; k < g.n; k++) if (sp.keep[k]) sp.keep[k] = stairs && sp.edge[k] > 1 && plan.block[plan.grid.idx(g.cx(k), g.cz(k))] === 1 ? 1 : 0;
    const hold = (q: Rect) => sp.reserve(q);
    if (r.kind === 'lobby') for (const q of routeOf(plan)) {
      const hw = clamp(q.width, 1.2, 1.8) / 2;
      sp.g.forRect({ x0: Math.min(q.a[0], q.b[0]) - hw, x1: Math.max(q.a[0], q.b[0]) + hw, z0: Math.min(q.a[1], q.b[1]) - hw, z1: Math.max(q.a[1], q.b[1]) + hw }, (k) => { if (segDist(sp.g.cx(k), sp.g.cz(k), q.a, q.b).d < hw) sp.keep[k] = 1; });
    }
    const big = r.area > 50 && !tight;
    for (const d of r.doors) if (d.kind !== 'window') hold(approach(d, r.i, d.gap + (d.kind === 'exit' ? (tight ? 1.4 : 1.9) : part ? 1.0 : tight ? 1.05 : big ? 1.35 : 1.15), tight || part ? 0.1 : 0, 2.6));
    for (const w of ways) hold(around(w, part ? 0.4 : tight ? 0.5 : 0.6));
    if (part) for (const k of plan.starts()) if (k >= 0 && plan.cellRoom[k] === r.i) hold(around(plan.pt(k), 0.6));
    for (const e of plan.exits) {
      if (e.door.a === r.i) hold(around(e.spot, tight ? 0.9 : 1.1));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) hold(around(e.land, 1.1));
    }
    for (const s of f.stairs) { const q = stairRect(s, 0.8); if (overlaps(q, r.box)) hold(q); }
    for (const l of plan.links) if (l.room === r.i) { hold(around(l.spot, 1.0)); if (!f.stairs.some((s) => s.link.room === r.i)) hold(around(l.at, 1.8)); }
    sp.width = tight || part ? 1.0 : r.area < 30 || r.kind === 'classroom' ? 1.0 : r.area < 80 ? 1.1 : 1.3;
    if (tight || part || ((r.area < 40 || r.kind === 'classroom') && sp.inner.length)) { sp.ends = sp.ends.slice(0, 1); sp.inner = []; }
    sp.refresh();
    while (sp.width > 1.0 && !sp.joined()) sp.widen(Math.max(1.0, sp.width - 0.2));
    if (!sp.joined()) { const seen = sp.reach(); sp.ends = sp.ends.filter((k) => seen[k]); sp.inner = []; sp.refresh(); }
    this.sides = joined(r, [...new Set(r.walls)].filter((w) => w.len > 0.05).map((w) => sideOf(r, w)).filter((s) => Math.max(Math.abs(s.n[0]), Math.abs(s.n[1])) > 0.995)).filter((s) => s.len > 0.9);
    this.door = part?.entry ?? wayIn(plan, r);
    this.entry = this.door?.at ?? rCenter(r.inner);
    this.into = this.door ? square(inwardOf(this.door, r.i)) : [0, 1];
  }

  rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  pick<V>(l: V[]): V { return l[Math.floor(this.rand() * l.length)]; }
  hold(q: Rect) { this.soft.push(q); }
  get mid(): XZ { return rCenter(this.r.inner); }

  frame(f: XZ) {
    const b = this.r.inner, c = rCenter(b), W = f[0] ? rd(b) : rw(b), D = f[0] ? rw(b) : rd(b), o = world(c, f, 0, -D / 2);
    return { W, D, f, at: (x: number, z: number) => world(o, f, x, z), local: (p: XZ): XZ => [(p[0] - o[0]) * f[1] - (p[1] - o[1]) * f[0], (p[0] - o[0]) * f[0] + (p[1] - o[1]) * f[1]] };
  }
  back(f: XZ, y0 = 0.8, y1 = 2.2): [number, number] | null {
    const F = this.frame(f);
    let best: [number, number] | null = null;
    for (const s of this.sides) {
      if (dist(square(s.n), f) > 0.1) continue;
      const a = F.local(s.at(0));
      if (Math.abs(a[1]) > 0.6) continue;
      const cuts = s.w.cuts.filter((c) => c.y0 < y1 && c.y1 > y0).sort((m, n) => m.t0 - n.t0);
      let t = 0;
      for (const c of [...cuts, { t0: s.len, t1: s.len }]) {
        const u = F.local(s.at(t))[0], v = F.local(s.at(c.t0))[0], lo = Math.max(-F.W / 2, Math.min(u, v)), hi = Math.min(F.W / 2, Math.max(u, v));
        if (hi > lo && (!best || hi - lo > best[1] - best[0])) best = [lo, hi];
        t = Math.max(t, c.t1);
      }
    }
    return best;
  }

  inside(q: Rect) {
    const P = this.r.poly, e = 0.06;
    return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e);
  }
  private boxOf(g: Group, p: XZ, f: XZ): Rect {
    const c = world(p, f, (g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2);
    return foot({ x: c[0], z: c[1], yaw: yawFromDir(f[0], f[1]), w: wide(g), d: deep(g) });
  }
  private open(box: Rect, gap: number, wall: number, w: Where) {
    if (w.within) { const [x, z] = rCenter(box), q = w.within; if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) return false; }
    if (!w.free && this.soft.some((q) => overlaps(q, box))) return false;
    return this.sp.room(box, gap, wall);
  }
  private covers(i: Item) {
    if (i.y + i.h < 1.0) return false;
    const q = inset(foot(i), -0.1);
    return this.hung.some((o) => o.y < i.y + i.h - 0.1 && o.y + o.h > i.y && overlaps(q, foot(o)));
  }
  private make(b: Bit, p: XZ, f: XZ): Item {
    const [x, z] = world(p, f, b.x, b.z), { cost: _c, ...it } = b.it;
    const o: Item = { ...it, x, z, yaw: yawFromDir(f[0], f[1]) + b.a, room: this.r.i };
    if (b.y !== undefined) { o.y = b.y; o.solid = false; }
    return o;
  }
  private afford(g: Group | null): g is Group { return !!g && (this.spent === 0 || this.spent + g.cost <= this.cap); }
  private stand(g: Group, s: Spot, front: number): Put | null {
    if (this.tries > 400) return null;
    let ahead: Rect | undefined;
    if (front > 0) {
      const c = world(s.p, s.f, (g.x0 + g.x1) / 2, g.z1 + front / 2);
      ahead = foot({ x: c[0], z: c[1], yaw: yawFromDir(s.f[0], s.f[1]), w: Math.max(0.4, wide(g) - 0.3), d: front });
      if (!this.inside(ahead) || this.sp.groups.some((q) => overlaps(q.box, ahead!))) return null;
    }
    const body: Item[] = [], rest: Item[] = [];
    for (const b of g.bits) {
      const i = this.make(b, s.p, s.f);
      if (i.y + i.h > this.r.h - 0.05) { if (b.opt || b.y !== undefined) continue; return null; }
      if (b.y !== undefined) { rest.push(i); continue; }
      if (i.h < 0.1) {
        const lay = [[0, 1], [0.3, 1], [0.6, 1], [0.4, 0.8], [0, 0.8], [0.6, 0.7], [0, 0.65]].map(([o, k]) => ({ ...this.make({ ...b, z: b.z + o * Math.cos(b.a), x: b.x + o * Math.sin(b.a) }, s.p, s.f), w: i.w * k, d: i.d * k })).find((q) => this.inside(foot(q)));
        if (lay) rest.push(lay);
        continue;
      }
      if (b.opt) { const q = foot(i); if (this.inside(q) && this.sp.room(q, 0.05) && !this.covers(i)) rest.push(i); continue; }
      if (this.covers(i)) return null;
      body.push(i);
    }
    if (clearApproaches(this.f.plan, body).length < body.length) return null;
    this.tries++;
    if (!this.sp.add(body, false, s.box)) return null;
    if (!this.walk.take(body)) { this.sp.groups.pop(); this.sp.refresh(); return null; }
    for (const i of [...rest]) if (i.y < 0.1 && i.h > 0.1) { if ((i.solid && !this.walk.take([i])) || clearApproaches(this.f.plan, [i]).length === 0) { rest.splice(rest.indexOf(i), 1); continue; } this.sp.add([i], true); }
    if (ahead) this.soft.push(ahead);
    this.spent += g.cost;
    const items = [...body, ...rest];
    this.items.push(...items);
    const put = { items, box: s.box, p: s.p, f: s.f, c: rCenter(s.box) };
    this.puts.push(put);
    return put;
  }
  private first(g: Group, spots: Spot[], front = 0): Put | null {
    spots.sort((a, b) => a.cost - b.cost);
    const tried: XZ[] = [];
    for (const s of spots) {
      if (tried.length >= 8) break;
      if (tried.some((t) => dist(t, s.p) < 0.5)) continue;
      tried.push(s.p);
      const p = this.stand(g, s, front);
      if (p) return p;
    }
    return null;
  }
  private lean(p: XZ, f: XZ, w: Where) { return (w.near ? dist(p, w.near) : 0) - (w.far ? Math.min(dist(p, w.far), 10) : 0) + (w.score?.(p, f) ?? 0); }

  wall(g: Group | null, w: Where = {}): Put | null {
    if (!this.afford(g)) return null;
    const half = w.back ? w.back / 2 : wide(g) / 2, cx = w.back ? 0 : (g.x0 + g.x1) / 2, gap = w.gap ?? 0.2, front = this.tight ? Math.min(w.front ?? 0.5, 0.5) : w.front ?? 0.7, spots: Spot[] = [];
    const top = g.top > 1.15 ? 2.2 : Math.min(g.top, 0.7);
    for (const s of this.sides) {
      const f = square(s.n);
      if (w.face && dist(f, w.face) > 0.1) continue;
      const lo = half + 0.1, hi = s.len - half - 0.1;
      if (hi < lo) continue;
      const n = Math.ceil((hi - lo) / clamp(s.len / 30, 0.25, 0.8));
      for (let i = 0; i <= n; i++) {
        const t = n ? lo + ((hi - lo) * i) / n : (lo + hi) / 2;
        if (w.each) {
          const dir = (s.w.dx * f[1] - s.w.dz * f[0]) > 0 ? 1 : -1;
          if (!g.bits.every((b) => b.opt || b.it.h < 0.1 || clearAt(s.w, t + dir * (b.x - cx), b.it.w / 2, 0, b.y !== undefined ? 2.2 : b.it.h > 1.4 ? 2.2 : 0.75))) continue;
        } else if (!clearAt(s.w, t, half, 0, top)) continue;
        const c = s.at(t, 0.03 - g.z0), p = world(c, f, -cx, 0), box = this.boxOf(g, p, f);
        if (!(g.parts ? g.parts.every((q) => this.open(this.boxOf(q, p, f), gap, 0, w)) : this.open(box, gap, 0, w))) continue;
        if (this.odd && !inPoly(this.r.poly, c[0] + f[0] * 2.8, c[1] + f[1] * 2.8)) continue;
        const door = this.r.doors.reduce((m, d) => Math.min(m, dist(d.at, c)), 9);
        spots.push({ p, f, box, cost: this.lean(c, f, w) + Math.min(Math.min(t - lo, hi - t), 1.5) * 0.4 - Math.min(door, 3) * 0.5 });
      }
    }
    return this.first(g, spots, front);
  }
  floor(g: Group | null, w: Where = {}): Put | null {
    if (!this.afford(g)) return null;
    const b = this.r.box, c = this.mid, step = clamp(Math.sqrt(this.r.area) / 18, 0.25, 1.0);
    const gap = this.tight ? Math.min(w.gap ?? 0.6, 0.6) : w.gap ?? 0.8, wall = this.tight ? Math.min(w.wall ?? 0.4, 0.4) : w.wall ?? 0.6;
    const turns: XZ[] = w.face ? [w.face] : rw(this.r.inner) >= rd(this.r.inner) ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]], spots: Spot[] = [];
    for (let x = b.x0 + 0.5; x < b.x1 - 0.4; x += step) for (let z = b.z0 + 0.5; z < b.z1 - 0.4; z += step) for (let k = 0; k < turns.length; k++) {
      const m: XZ = [x, z], p = world(m, turns[k], -(g.x0 + g.x1) / 2, -(g.z0 + g.z1) / 2), box = this.boxOf(g, p, turns[k]);
      if (this.open(box, gap, wall, w)) spots.push({ p, f: turns[k], box, cost: k * 0.8 + (w.near || w.far || w.score ? this.lean(m, turns[k], w) : dist(m, c)) });
    }
    return this.first(g, spots);
  }
  at(g: Group | null, p: XZ, f: XZ, w: Where = {}): Put | null {
    if (!this.afford(g)) return null;
    const box = this.boxOf(g, p, f);
    return (g.parts ?? [g]).every((q) => this.open(this.boxOf(q, p, f), w.gap ?? 0.3, w.wall ?? 0, w)) ? this.stand(g, { p, f, box, cost: 0 }, w.front ?? 0) : null;
  }
  centre(g: Group | null, c: XZ, f: XZ, w: Where = {}) { return g ? this.at(g, world(c, f, -(g.x0 + g.x1) / 2, -(g.z0 + g.z1) / 2), f, w) : null; }
  fits(g: Group, c: XZ, f: XZ, w: Where = {}) { return this.open(this.boxOf(g, world(c, f, -(g.x0 + g.x1) / 2, -(g.z0 + g.z1) / 2), f), w.gap ?? 0.3, w.wall ?? 0, w); }

  hang(it: Maybe, w: Where & { y?: number; over?: boolean; pad?: number } = {}): Item | null {
    if (!it) return null;
    const y = Math.min(w.y !== undefined ? w.y - it.h / 2 : it.y, this.r.h - it.h - 0.12), pad = w.pad ?? 0.15;
    if (y < 0.2) return null;
    let best: { i: Item; cost: number } | undefined;
    for (const s of this.sides) {
      const f = square(s.n);
      if (w.face && dist(f, w.face) > 0.1) continue;
      const lo = it.w / 2 + 0.25, hi = s.len - lo;
      if (hi < lo) continue;
      const n = Math.ceil((hi - lo) / 0.3);
      for (let k = 0; k <= n; k++) {
        const t = n ? lo + ((hi - lo) * k) / n : (lo + hi) / 2;
        if (!clearAt(s.w, t, it.w / 2 + 0.1, y - 0.05, y + it.h + 0.05)) continue;
        const p = s.at(t, it.d / 2 + 0.02), cost = this.lean(p, f, w) + Math.abs(t - s.len / 2) * 0.2;
        if (best && cost >= best.cost) continue;
        const yaw = yawFromDir(f[0], f[1]), q = foot({ x: p[0], z: p[1], yaw, w: it.w + pad * 2, d: 0.6 });
        if (this.hung.some((o) => o.y < y + it.h + 0.1 && o.y + o.h > y - 0.1 && overlaps(q, foot(o)))) continue;
        const near = foot({ x: p[0], z: p[1], yaw, w: it.w, d: w.over ? 0.8 : 1.4 });
        if (this.items.some((o) => o.y < 0.3 && o.h > y - 0.05 && overlaps(near, foot(o)))) continue;
        const { cost: _c, ...base } = it;
        best = { i: { ...base, x: p[0], z: p[1], y, yaw, room: this.r.i, solid: false }, cost };
      }
    }
    if (!best) return null;
    this.items.push(best.i); this.hung.push(best.i); this.spent += it.cost;
    return best.i;
  }
  screen(p: Put, g: Group) {
    const [x, z] = world(p.p, p.f, (g.x0 + g.x1) / 2, g.z0 + 0.1);
    this.hung.push({ kind: 'custom', src: '', x, z, y: 0, yaw: yawFromDir(p.f[0], p.f[1]), w: wide(g), h: 2.4, d: 0.2, solid: false, tint: 0, room: this.r.i });
  }
  dangle(it: Maybe, p: XZ, f: XZ) {
    if (!it || this.r.h - it.h < 2.1) return;
    const { cost: _c, ...base } = it;
    this.items.push({ ...base, x: p[0], z: p[1], y: this.r.h - it.h, yaw: yawFromDir(f[0], f[1]), room: this.r.i, solid: false });
  }
  get filled() { return this.items.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0) / this.r.area; }
  swap(i: Item, p: Maybe) {
    if (!p) { this.items.splice(this.items.indexOf(i), 1); return; }
    const { cost: _c, ...it } = p;
    Object.assign(i, { ...it, x: i.x, z: i.z, y: i.y, yaw: i.yaw, room: i.room, solid: false });
  }
  sit(list: Item[], share = 1, most = 99) {
    let n = 0;
    for (const i of list) if (n < most && i.seat && /chair|stool/.test(i.kind) && i.kind !== 'armchair' && this.rand() < share) { this.npcs.push({ x: i.x, z: i.z, yaw: i.yaw, role: 'sit', room: this.r.i }); n++; }
  }
  settle(list: Item[], most: number) {
    let n = 0;
    for (const i of list) {
      if (n >= most) break;
      const p: XZ = [i.x, i.z];
      if (!i.seat || this.r.doors.some((d) => dist(d.at, p) < 1.8) || this.npcs.some((q) => dist([q.x, q.z], p) < 2.2)) continue;
      this.npcs.push({ x: i.x, z: i.z, yaw: i.yaw, role: 'sit', room: this.r.i }); n++;
    }
  }
}
