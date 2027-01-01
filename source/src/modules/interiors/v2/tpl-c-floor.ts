import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import type { Item, Npc } from '../furnish.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { foot, inwardOf, routeOf, union } from '../gen/spacing.ts';
import { Grid, clamp, inPoly, inset, overlaps, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import type { Mark } from './tpl-c-draw.ts';

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const xz = (i: { x: number; z: number }): XZ => [i.x, i.z];
export const go = (p: XZ, f: XZ, k: number): XZ => [p[0] + f[0] * k, p[1] + f[1] * k];
export const neg = (f: XZ): XZ => [-f[0], -f[1]];
export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const box = (p: XZ, f: XZ, w: number, d: number) => foot({ x: p[0], z: p[1], yaw: yawFromDir(f[0], f[1]), w, d });

export interface Model { it: Item; w: number; h: number; d: number;   top: number; cost: number; id: string }

export interface Bit { m: Model; s: number; a: number; t: number; y?: number;   opt?: boolean;   k?: [number, number] }
export interface Group { bits: Bit[];   keep?: [number, number, number, number][] }
export const bit = (m: Model | null | undefined, s = 0, a = 0, t = 0, more: Partial<Bit> = {}): Bit | null => (m ? { m, s, a, t, ...more } : null);
export const group = (bits: (Bit | null | false | undefined)[], keep?: Group['keep']): Group => ({ bits: bits.filter((b): b is Bit => !!b), keep });
export const mirror = (g: Group): Group => ({ bits: g.bits.map((b) => ({ ...b, s: -b.s, t: -b.t })), keep: g.keep?.map(([s, a, w, d]) => [-s, a, w, d]) });

export const world = (p: XZ, f: XZ, s: number, a: number): XZ => [p[0] - f[1] * s + f[0] * a, p[1] + f[0] * s + f[1] * a];

export class Stock {
  f: Floor; left: number; private had = new Map<string, Model | null>();
  constructor(f: Floor, budget: number) { this.f = f; this.left = budget; }
  prefer = new Map<string, string>();
  get(kind: string, ...ids: string[]): Model | null {
    const own = this.prefer.get(kind);
    for (const id of own ? [own, ...ids] : ids) {
      const key = `${kind}|${id}`;
      let m = this.had.get(key);
      if (m === undefined) { m = this.load(kind, `furn_${id}`); this.had.set(key, m); }
      if (m) return m;
    }
    return null;
  }
  private load(kind: string, id: string): Model | null {
    const c = this.f.exact(id, kind) as (Choice | null);
    if (!c || c.def.parts || c.lift || (c.repeat ?? 1) > 1) return null;
    const [w, h, d] = c.def.size, x = (c.e?.extra ?? {}) as { anchors?: Record<string, { position?: number[] }>; surface_height_m?: number };
    const y = c.def.y ?? 0, base = CATALOG[kind], seat = base?.seat ?? c.def.seat, ghost = base ? !!base.ghost : !!c.def.ghost;
    const top = x.anchors?.anchor_surface?.position?.[1] ?? x.surface_height_m ?? h;
    const it: Item = { kind, src: kind === 'custom' ? id.slice(5) : kind, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !ghost && h > 0.3 && y < 0.3 && !c.def.hang, tint: 0, room: 0, seat, model: c.key };
    return { it, w, h, d, top, cost: c.e?.lods?.[0]?.triangles ?? 5000, id };
  }
}

class Walk {
  plan: Plan; i0: number; j0: number; w: number; h: number; m: Uint8Array; seen: Uint8Array; q: Int32Array; ends: number[]; open: number; slack: number;
  constructor(plan: Plan, r: PRoom, ways: XZ[], slack: number) {
    this.plan = plan; this.slack = slack;
    const g = plan.grid, b = inset(r.box, -0.6);
    this.i0 = Math.max(0, g.ci(b.x0)); this.j0 = Math.max(0, g.cj(b.z0));
    this.w = Math.min(g.w - 1, g.ci(b.x1)) - this.i0 + 1; this.h = Math.min(g.h - 1, g.cj(b.z1)) - this.j0 + 1;
    const n = this.w * this.h;
    this.m = new Uint8Array(n); this.seen = new Uint8Array(n); this.q = new Int32Array(n);
    for (let k = 0; k < n; k++) { const c = this.cell(k); if (plan.cellRoom[c] === r.i && plan.reach[c] && !plan.block[c]) this.m[k] = 1; }
    this.ends = [...new Set(ways.map((p) => this.at(p[0], p[1])).filter((k) => k >= 0 && this.m[k] === 1))];
    this.open = this.flood();
    this.ends = this.ends.filter((k) => this.seen[k]);
  }
  private cell(k: number) { return (this.j0 + Math.floor(k / this.w)) * this.plan.grid.w + this.i0 + (k % this.w); }
  at(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  private flood() {
    const { m, seen, q, w } = this;
    seen.fill(0);
    if (!this.ends.length || m[this.ends[0]] !== 1) return 0;
    let n = 1;
    q[0] = this.ends[0]; seen[q[0]] = 1;
    for (let h = 0; h < n; h++) {
      const k = q[h];
      for (let s = 0; s < 4; s++) { const c = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + w : k - w; if (m[c] === 1 && !seen[c]) { seen[c] = 1; q[n++] = c; } }
    }
    return n;
  }
  take(items: Item[]) {
    const g = this.plan.grid, undo: number[] = [];
    for (const it of items) {
      if (!it.solid) continue;
      const q = inset(foot(it), -0.3);
      const a = Math.max(0, g.ci(q.x0) - this.i0), b = Math.min(this.w - 1, g.ci(q.x1) - this.i0), c = Math.max(0, g.cj(q.z0) - this.j0), d = Math.min(this.h - 1, g.cj(q.z1) - this.j0);
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const k = j * this.w + i; if (this.m[k] === 1 && !this.plan.lanes.has(this.cell(k))) { this.m[k] = 2; undo.push(k); } }
    }
    if (!undo.length || !this.ends.length) return true;
    let lost = 0;
    for (const k of undo) if (this.seen[k]) lost++;
    const now = this.flood();
    if ((this.open - lost - now) * g.cell ** 2 > this.slack || this.ends.some((k) => !this.seen[k])) {
      for (const k of undo) this.m[k] = 1;
      this.flood();
      return false;
    }
    this.open = now;
    return true;
  }
}

export interface Put { p: XZ; f: XZ; items: Item[]; box: Rect; side?: Side; t?: number }
export interface Where {
  score?: (p: XZ, f: XZ, side?: Side, t?: number) => number;
  gap?: number;
  front?: number;
  wall?: number;
  faces?: XZ[];
  free?: boolean;
  must?: boolean;
  tries?: number;
  only?: (s: Side) => boolean;
}

export class Room {
  f: Floor; r: PRoom; S: Stock; items: Item[] = []; npcs: Npc[] = [];
  sides: Side[]; door: Door | undefined; entry: XZ; head: XZ; mid: XZ; seed: number; tight: boolean;
  taken: Rect[] = []; soft: Rect[] = []; held: Rect[] = [];
  hung: Item[] = []; rugs: Rect[] = []; marks: Mark[] = [];
  clad?: Side['w'];
  private last!: [Side, number];
  spent = 0; cap = Infinity; used = 0;
  private g: Grid; private sum: Int32Array; private walk: Walk; private n = 0; private fails = 0;

  constructor(f: Floor, r: PRoom, S: Stock, tight = false, entry?: Door) {
    this.f = f; this.r = r; this.S = S; this.tight = tight;
    const plan = f.plan, ways: XZ[] = [];
    for (const d of r.doors) {
      const n = inwardOf(d, r.i), k = plan.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
      if (k >= 0) ways.push(plan.pt(k));
    }
    for (const e of plan.exits) if (e.door.a === r.i) ways.push(e.spot);
    for (const l of plan.links) if (l.room === r.i) ways.push(l.spot);
    for (const p of f.keep) if (plan.roomAt(p[0], p[1]) === r.i) ways.push(p);
    for (const k of plan.starts()) if (k >= 0 && plan.cellRoom[k] === r.i) ways.push(plan.pt(k));
    this.walk = new Walk(plan, r, ways, r.kind === 'classroom' ? 5 : 2.4);
    this.seed = hash(`${f.b.id}:${r.src.id}`);
    this.door = entry ?? wayIn(plan, r); this.mid = rCenter(r.inner);
    this.entry = this.door?.at ?? this.mid;
    this.head = this.door ? inwardOf(this.door, r.i) : [0, 1];

    const pub = r.kind === 'lobby' || r.kind === 'classroom', deep = tight ? 1.0 : r.kind === 'apartment' ? 1.05 : pub ? (r.kind === 'lobby' ? 1.3 : 1.15) : r.area < 14 ? 1.05 : 1.25;
    for (const d of r.doors) if (d.kind !== 'window') this.held.push(approach(d, r.i, d.gap + (d.kind === 'exit' ? Math.max(deep, 1.4) : deep), tight ? 0.15 : 0, 3));
    for (const w of ways) this.held.push(around(w, tight || r.kind === 'apartment' ? 0.42 : 0.55));
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.held.push(around(e.spot, tight || r.area < 90 ? 0.9 : 1.1), around(go(e.spot, e.door.n, 1.3), tight || r.area < 90 ? 0.5 : 0.8));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.held.push(around(e.land, 1.3));
    }
    for (const s of f.stairs) {
      const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
      const q = foot({ x: s.o[0] + (fx * len - fz * s.back) / 2, z: s.o[1] + (fz * len + fx * s.back) / 2, w: s.w + s.back + 1.6, d: len + 1.6, yaw: s.yaw });
      if (overlaps(q, r.box)) this.held.push(q);
    }
    for (const l of plan.links) if (l.room === r.i) { this.held.push(around(l.spot, 1)); if (!f.stairs.some((s) => s.link.room === r.i)) this.held.push(around(l.at, 1.6)); }
    if (r.kind === 'lobby') for (const q of routeOf(plan)) {
      const hw = clamp(q.width, 1.5, 2.2) / 2, len = dist(q.a, q.b);
      if (!overlaps(inset(rectOf([q.a, q.b]), -hw), r.box)) continue;
      const n = Math.max(1, Math.ceil(len));
      for (let i = 0; i <= n; i++) this.held.push(around([q.a[0] + ((q.b[0] - q.a[0]) * i) / n, q.a[1] + ((q.b[1] - q.a[1]) * i) / n], hw));
    }

    const g = (this.g = new Grid(r.box, Math.max(0.1, Math.sqrt(rArea(r.box) / 30000)), 1)), inside = new Uint8Array(g.n);
    g.fill(r.poly, (k) => { inside[k] = 1; });
    const W = g.w + 1, sum = (this.sum = new Int32Array(W * (g.h + 1)));
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) sum[(j + 1) * W + i + 1] = (inside[j * g.w + i] ? 0 : 1) + sum[j * W + i + 1] + sum[(j + 1) * W + i] - sum[j * W + i];
    this.sides = [...new Set(r.walls)].filter((w) => w.len > 0.7).map((w) => sideOf(r, w));
  }

  rand() { return (hash(`${this.seed}:${this.n++}`) % 10000) / 10000; }
  pick<T>(l: T[]): T { return l[Math.floor(this.rand() * l.length)]; }
  get cover() { return this.used / this.r.area; }

  inside(q: Rect, e = 0.02) {
    const g = this.g, W = g.w + 1, h = g.cell * 0.5 + e;
    const i0 = g.ci(q.x0 + h), i1 = g.ci(q.x1 - h) + 1, j0 = g.cj(q.z0 + h), j1 = g.cj(q.z1 - h) + 1;
    if (i0 < 0 || j0 < 0 || i1 > g.w || j1 > g.h) return false;
    if (i1 <= i0 || j1 <= j0) return inPoly(this.r.poly, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
    const s = this.sum;
    return s[j1 * W + i1] - s[j0 * W + i1] - s[j1 * W + i0] + s[j0 * W + i0] === 0;
  }
  reach(p: XZ, f: XZ, most = 30) {
    let d = 0;
    while (d < most && this.inside(around(go(p, f, d + 0.25), 0.02), 0)) d += 0.25;
    return d;
  }

  make(m: Model, p: XZ, yaw: number, y = m.it.y, k?: [number, number]): Item {
    const it: Item = { ...m.it, x: p[0], z: p[1], y, yaw, room: this.r.i };
    if (k) { it.w *= k[0]; it.d *= k[1]; }
    return it;
  }

  private hides(it: Item) {
    const top = it.y + it.h;
    if (top < 0.9 || it.kind === 'plant' || it.kind === 'lamp') return false;
    for (const d of this.r.windows) {
      if (dist(d.at, xz(it)) > d.w / 2 + 2.5) continue;
      const t = (it.x - d.wall.a[0]) * d.wall.dx + (it.z - d.wall.a[1]) * d.wall.dz, c = d.wall.cuts.find((q) => q.kind === 'window' && q.t0 <= t && q.t1 >= t);
      if (top < (c?.y0 ?? 0.9) + (it.seat ? 0.8 : 0.4)) continue;
      const n = inwardOf(d, this.r.i), o = (it.x - d.at[0]) * n[0] + (it.z - d.at[1]) * n[1], u = -(it.x - d.at[0]) * n[1] + (it.z - d.at[1]) * n[0];
      const [fx, fz] = yawForward(it.yaw), fo = Math.abs(fx * n[0] + fz * n[1]), fu = Math.abs(-fx * n[1] + fz * n[0]);
      const ho = (fu * it.w + fo * it.d) / 2, hu = (fo * it.w + fu * it.d) / 2;
      if (o - ho < 0.6 && Math.abs(u) < d.w / 2 + hu - 0.15) return true;
    }
    const q = inset(foot(it), -0.15);
    return this.hung.some((o) => o.y < top - 0.05 && o.y + o.h > it.y && overlaps(q, foot(o)));
  }

  private fits(it: Item, w: Where) {
    const q = foot(it), skew = Math.abs(Math.sin(it.yaw * 2)) > 0.2;
    const core = skew ? inset(q, Math.min(it.w, it.d) * 0.12) : q;
    if (it.y + it.h > this.r.h - 0.1 || !this.inside(core)) return false;
    if (w.wall && !this.inside(inset(core, -w.wall))) return false;
    if (this.held.some((h) => overlaps(h, core))) return false;
    const o = inset(core, w.gap ? -w.gap : 0.02);
    if (this.taken.some((h) => overlaps(h, o))) return false;
    if (!w.free && this.soft.some((h) => overlaps(h, inset(core, 0.05)))) return false;
    return !this.hides(it);
  }

  private afford(g: Group, w: Where) {
    if (w.must) return true;
    const c = g.bits.reduce((s, b) => s + b.m.cost, 0);
    return c <= this.S.left && this.spent + c <= this.cap;
  }

  put(g: Group | null | undefined, p: XZ, f: XZ, w: Where = {}): Put | null {
    if (!g?.bits.length || !this.afford(g, w) || (this.fails > 160 && !w.must)) return null;
    const yaw = yawFromDir(f[0], f[1]), body: Item[] = [], rest: Item[] = [], costs: number[] = [];
    for (const b of g.bits) {
      const it = this.make(b.m, world(p, f, b.s, b.a), yaw + (b.t * Math.PI) / 180, b.y ?? 0, b.k);
      if (b.y !== undefined || it.kind === 'rug') { rest.push(it); costs.push(b.m.cost); continue; }
      if (this.fits(it, w)) { body.push(it); costs.push(b.m.cost); } else if (!b.opt) return null;
    }
    if (!body.length) return null;
    const keep = (g.keep ?? []).map(([s, a, kw, kd]) => box(world(p, f, s, a), f, kw, kd));
    if (keep.some((q) => !this.inside(q, 0.1) || this.taken.some((h) => overlaps(h, inset(q, 0.05))))) return null;
    if (clearApproaches(this.f.plan, body).length < body.length) return null;
    if (!this.walk.take(body)) { this.fails++; return null; }
    let all = foot(body[0]);
    for (const it of body) { const q = foot(it); this.taken.push(q); all = union(all, q); if (it.kind !== 'plant' && it.kind !== 'lamp') this.used += it.w * it.d; }
    this.soft.push(...keep);
    const c = costs.reduce((s, v) => s + v, 0);
    this.spent += c; this.S.left -= c;
    const out = [...body];
    for (const it of rest) {
      if (it.kind === 'rug') { if (!this.lay(it)) continue; } else this.items.push(it);
      out.push(it);
    }
    this.items.push(...body);
    return { p, f, items: out, box: all };
  }

  lay(it: Item) {
    for (const k of [1, 0.85, 0.72]) {
      const one = { ...it, w: it.w * k, d: it.d * k, y: 0.004 }, q = foot(one);
      if (!this.inside(q, 0.05) || this.rugs.some((o) => overlaps(o, inset(q, -0.3)))) continue;
      if (this.r.doors.some((d) => d.kind === 'exit' && overlaps(around(go(d.at, d.n, 0.8), 0.8), q))) continue;
      this.rugs.push(q); this.items.push(one);
      return true;
    }
    return false;
  }

  span(g: Group): [number, number, number, number, number] {
    let s0 = Infinity, s1 = -Infinity, a0 = Infinity, a1 = -Infinity, top = 0;
    for (const b of g.bits) {
      if (b.opt || b.y !== undefined || b.m.it.kind === 'rug') continue;
      const t = (b.t * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)), hs = (c * b.m.w + s * b.m.d) / 2, ha = (s * b.m.w + c * b.m.d) / 2;
      s0 = Math.min(s0, b.s - hs); s1 = Math.max(s1, b.s + hs); a0 = Math.min(a0, b.a - ha); a1 = Math.max(a1, b.a + ha);
      if (b.a - ha < 0.6) top = Math.max(top, b.m.h);
    }
    return [s0, s1, a0, a1, top];
  }

  solidWall(s: Side, t: number, half: number, y0 = 0, y1 = 99) {
    return t - half >= -0.01 && t + half <= s.len + 0.01 && !s.w.cuts.some((c) => c.t0 < t + half && c.t1 > t - half && (c.kind !== 'window' || (c.y0 < y1 && c.y1 > y0)));
  }

  lean(g: Group | null | undefined, w: Where & { back?: number; tall?: number } = {}): Put | null {
    if (!g?.bits.length || !this.afford(g, w)) return null;
    const [s0, s1, a0, a1, top] = this.span(g);
    if (s0 > s1) return null;
    const half = (s1 - s0) / 2, cs = (s0 + s1) / 2, back = w.back ?? a0, cands: { p: XZ; s: Side; t: number; c: number }[] = [];
    for (const s of this.sides) {
      const lo = half + 0.1, hi = s.len - half - 0.1;
      if (hi < lo || (w.only && !w.only(s))) continue;
      const right = dot([-s.n[1], s.n[0]], [s.w.dx, s.w.dz]) > 0 ? 1 : -1;
      const n = Math.ceil((hi - lo) / clamp(s.len / 40, 0.25, 0.8));
      for (let i = 0; i <= n; i++) {
        const t = n ? lo + ((hi - lo) * i) / n : (lo + hi) / 2;
        if (!this.solidWall(s, t, half + 0.1, 0, w.tall ?? (top > 1.25 ? 2 : 0.3))) continue;
        const c = s.at(t, 0), p = world(c, s.n, -cs, 0.03 - back);
        const cost = w.score ? w.score(c, s.n, s, t) : Math.min(t - lo, hi - t) * 0.4 - Math.min(dist(c, this.entry), 4) * 0.5;
        if (cost < Infinity) cands.push({ p, s, t: t - right * cs, c: cost });
      }
    }
    cands.sort((a, b) => a.c - b.c);
    const tried: XZ[] = [], front = this.tight ? Math.min(w.front ?? 0.5, 0.45) : w.front ?? 0.6;
    for (const q of cands) {
      if (tried.length >= (w.tries ?? 14)) break;
      if (tried.some((t) => dist(t, q.p) < 0.45)) continue;
      const ahead = front > 0 ? box(world(q.p, q.s.n, cs, a1 + front / 2), q.s.n, Math.max(0.3, half * 2 - 0.2), front) : null;
      if (ahead && (!this.inside(ahead, 0.08) || this.taken.some((h) => overlaps(h, ahead)))) continue;
      const first = g.bits.find((b) => !b.opt && b.y === undefined && b.m.it.kind !== 'rug')!;
      if (!this.fits(this.make(first.m, world(q.p, q.s.n, first.s, first.a), yawFromDir(q.s.n[0], q.s.n[1]) + (first.t * Math.PI) / 180), w)) continue;
      tried.push(q.p);
      const put = this.put(g, q.p, q.s.n, w);
      if (!put) continue;
      if (ahead) this.soft.push(ahead);
      put.side = q.s; put.t = q.t;
      return put;
    }
    return null;
  }
  one(m: Model | null, w: Where & { tall?: number } = {}) { return m ? this.lean(group([bit(m)]), w) : null; }

  stand(g: Group | null | undefined, w: Where = {}): Put | null {
    if (!g?.bits.length || !this.afford(g, w)) return null;
    const [s0, s1, a0, a1] = this.span(g);
    if (s0 > s1) return null;
    const o: Where = { ...w, gap: this.tight ? Math.min(w.gap ?? 0.5, 0.35) : w.gap ?? 0.8, wall: this.tight ? 0.1 : w.wall ?? 0.6 };
    const b = this.r.box, step = clamp(Math.sqrt(this.r.area) / 18, 0.3, 1.2), cs = (s0 + s1) / 2, ca = (a0 + a1) / 2;
    const faces: XZ[] = w.faces ?? (rw(this.r.inner) >= rd(this.r.inner) ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]]);
    const cands: { p: XZ; f: XZ; c: number }[] = [];
    for (let x = b.x0 + 0.5; x < b.x1 - 0.4; x += step) for (let z = b.z0 + 0.5; z < b.z1 - 0.4; z += step) faces.forEach((f, k) => {
      const m: XZ = [x, z], q = box(m, f, s1 - s0, a1 - a0);
      if (!this.inside(inset(q, -o.wall!)) || this.taken.some((h) => overlaps(h, inset(q, -o.gap!)))) return;
      const core = inset(q, 0.3);
      if (this.held.some((h) => overlaps(h, core)) || (!o.free && this.soft.some((h) => overlaps(h, core)))) return;
      const c = k * 0.8 + (w.score ? w.score(m, f) : dist(m, this.mid));
      if (c < Infinity) cands.push({ p: world(m, f, -cs, -ca), f, c });
    });
    cands.sort((a, b) => a.c - b.c);
    const tried: XZ[] = [];
    for (const q of cands) {
      if (tried.length >= (w.tries ?? 12)) break;
      if (tried.some((t) => dist(t, q.p) < 0.6)) continue;
      tried.push(q.p);
      const put = this.put(g, q.p, q.f, o);
      if (put) return put;
    }
    return null;
  }

  hangAt(m: Model | null, s: Side, t: number, y?: number, k = 1, pad = 0.2): Item | null {
    if (!m) return null;
    const w = m.w * k, h = m.h * k, base = Math.min(y ?? (m.it.y || 1.1), this.r.h - h - 0.12);
    if (base < 0.3 || !this.solidWall(s, t, w / 2 + pad, base - 0.1, base + h + 0.1)) return null;
    const p = s.at(t, m.d / 2 + 0.02), yaw = yawFromDir(s.n[0], s.n[1]);
    const near = box(s.at(t, 0.2), s.n, w + pad, 0.5);
    if (this.hung.some((o) => o.y < base + h + 0.05 && o.y + o.h > base - 0.05 && overlaps(near, foot(o)))) return null;
    const before = box(s.at(t, 0.3), s.n, w, 0.6);
    if (this.items.some((o) => o.y < 0.3 && o.y + o.h > base + 0.05 && overlaps(before, foot(o)))) return null;
    if (this.r.doors.some((d) => d.wall !== s.w && dist(d.at, p) < 1.0)) return null;
    const it: Item = { ...this.make(m, p, yaw, base), w, h, solid: false };
    this.items.push(it); this.hung.push(it); this.last = [s, t];
    this.spent += m.cost; this.S.left -= m.cost;
    return it;
  }
  over(m: Model | null, put: Put | null, y?: number, off = 0, k = 1) {
    if (!put?.side) return null;
    const s = put.side, right = dot([-s.n[1], s.n[0]], [s.w.dx, s.w.dz]) > 0 ? 1 : -1;
    return this.hangAt(m, s, put.t! + right * off, y, k);
  }
  hang(m: Model | null, w: Where & { y?: number; k?: number; clear?: number } = {}): Item | null {
    if (!m || (!w.must && this.S.left < m.cost)) return null;
    const k = w.k ?? 1, half = (m.w * k) / 2, cands: { s: Side; t: number; c: number }[] = [];
    for (const s of this.sides) {
      if (w.only && !w.only(s)) continue;
      const lo = half + 0.3, hi = s.len - half - 0.3;
      if (hi < lo) continue;
      const n = Math.ceil((hi - lo) / 0.4);
      for (let i = 0; i <= n; i++) {
        const t = n ? lo + ((hi - lo) * i) / n : (lo + hi) / 2, p = s.at(t, 0);
        const c = Math.abs(t - s.len / 2) * 0.25 + (w.score ? w.score(p, s.n, s, t) : 0);
        if (c < Infinity) cands.push({ s, t, c });
      }
    }
    cands.sort((a, b) => a.c - b.c);
    for (const q of cands) {
      const before = box(q.s.at(q.t, 0.6), q.s.n, half * 2, 1.2);
      if ((w.clear ?? 1) && this.taken.some((h) => overlaps(h, before))) continue;
      if (this.hung.some((o) => dist(xz(o), q.s.at(q.t, 0)) < (o.w / 2 + half) + (w.gap ?? 0.8))) continue;
      const it = this.hangAt(m, q.s, q.t, w.y, k);
      if (it) { if (w.front) this.soft.push(box(q.s.at(q.t, w.front / 2), q.s.n, half * 2, w.front)); return it; }
    }
    return null;
  }

  mark(m: Omit<Mark, 's' | 't' | 'off'>, at?: Put | null, w: Where = {}): Mark | null {
    if (at?.side?.w.gap) return null;
    const ghost: Model = { it: { kind: 'mark', x: 0, z: 0, y: m.y, yaw: 0, w: m.w, h: m.h, d: 0.04, solid: false, tint: 0, room: 0 }, w: m.w, h: m.h, d: 0.04, top: m.h, cost: 0, id: '' };
    const it = at ? this.over(ghost, at, m.y) : this.hang(ghost, { must: true, clear: 0, gap: 0.6, ...w, y: m.y, only: (s) => !s.w.gap && (!w.only || w.only(s)) });
    if (!it) return null;
    this.items.splice(this.items.indexOf(it), 1);
    const [side, t] = this.last;
    const out = { ...m, s: side, t, y: it.y, off: side.w === this.clad ? 0.07 : 0.012 };
    this.marks.push(out);
    return out;
  }

  onto(host: Item | undefined, m: Model | null, s = 0, a = 0, t = 0, top = host?.h ?? 0) {
    if (!host || !m) return;
    const f = yawForward(host.yaw);
    this.items.push({ ...this.make(m, world(xz(host), f, s, a), host.yaw + (t * Math.PI) / 180, host.y + top), solid: false });
    this.spent += m.cost; this.S.left -= m.cost;
  }
  open(p: XZ) { let d = 99; for (const q of this.taken) d = Math.min(d, Math.hypot(Math.max(q.x0 - p[0], p[0] - q.x1, 0), Math.max(q.z0 - p[1], p[1] - q.z1, 0))); return d; }
  light(p: XZ) { let d = 12; for (const w of this.r.windows) d = Math.min(d, dist(w.at, p)); return d; }

  sit(it: Item | undefined) {
    if (it && !this.npcs.some((n) => dist(xz(n), xz(it)) < 1.2)) this.npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: this.r.i });
  }
}
