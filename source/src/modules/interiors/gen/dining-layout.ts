import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rArea, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { askedFor, missedEatery } from '../fix/entries-seats.ts';
import { recordedSeating, boothless, onlyTables } from '../fix/eateries-stock.ts';
import { eateryOf, isService, type Eatery } from './dining.ts';
import { Pantry, type Ware } from './dining-stock.ts';
import { approach, keepOut } from './ease-clear.ts';
import { Space, foot, inwardOf, union, type Group } from './spacing.ts';

const placedIn = (_r: PRoom): { word: string; walled: boolean; mount: string; y0: number; y1: number; rect: Rect }[] => [];

export interface Host {
  plan: Plan; room: PRoom; o: FurnishOpts; box: Rect; items: Item[]; npcs: Npc[]; taken: Rect[]; keep: Rect[]; hung: Rect[]; budget: number;
  tint: number; wants: string[]; local: string[]; featured: string[];
}

interface Bit { p: Ware; x: number; y: number; fx: number; fy: number }
interface Seating { bits: Bit[]; hw: number; hd: number; seats: number }
interface Side { o: XZ; t: XZ; n: XZ; len: number; depth: number }

const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const on = (s: Side, t: number, d: number) => add(add(s.o, s.t, t), s.n, d);
const span = (s: Side, t0: number, t1: number, d0: number, d1: number) => rectOf([on(s, t0, d0), on(s, t1, d1)]);
const along = (s: Side, p: XZ) => (p[0] - s.o[0]) * s.t[0] + (p[1] - s.o[1]) * s.t[1];
const out = (s: Side, p: XZ) => (p[0] - s.o[0]) * s.n[0] + (p[1] - s.o[1]) * s.n[1];
const square = (d: XZ): XZ => (Math.abs(d[0]) > Math.abs(d[1]) ? [Math.sign(d[0]), 0] : [0, Math.sign(d[1]) || 1]);
const box = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const right = (f: XZ): XZ => [-f[1], f[0]];
const bit = (p: Ware, x = 0, y = 0, fx = 0, fy = 1): Bit => ({ p, x, y, fx, fy });

function seating(bits: Bit[], seats = bits.filter((b) => b.p.def.seat).length): Seating {
  let hw = 0, hd = 0;
  for (const b of bits) {
    const c = Math.abs(b.fy), s = Math.abs(b.fx);
    hw = Math.max(hw, Math.abs(b.x) + (c * b.p.w + s * b.p.d) / 2); hd = Math.max(hd, Math.abs(b.y) + (s * b.p.w + c * b.p.d) / 2);
  }
  return { bits, hw, hd, seats };
}

export function furnishEatery(a: Host, ways: XZ[], parts: () => Rect[], avoid: Rect[] = []): boolean {
  const e = eateryOf(a.plan, a.room, a.o) ?? missedEatery(a.plan, a.room, a.o);
  if (!e) return false;
  a.wants = askedFor(a.room, a.wants);
  new Floor(a, e, ways, parts(), avoid).run();
  return true;
}

class Floor {
  a: Host; e: Eatery; plan: Plan; r: PRoom; k: Pantry; sp: Space; R: () => number;
  sides: Side[];
  parts: Side[][];
  door: XZ; area: number;
  hard: Rect[];
  front: Rect[] = [];
  walls: ReturnType<typeof placedIn>;
  small: boolean;
  desk?: { p: Ware; s: Side; t: number; d: number };
  tables = 0; seats = 0; most: number;
  placed = new Map<string, number>();
  setting: Ware[] = [];

  constructor(a: Host, e: Eatery, ways: XZ[], parts: Rect[], avoid: Rect[]) {
    this.a = a; this.e = e; this.plan = a.plan; this.r = a.room;
    const r = this.r, b = a.box;
    this.k = new Pantry(a.o, r, e, a.wants);
    this.R = makeRng(31, `eatery:${a.o.building ?? ''}:${this.plan.floor.level}:${r.src.id}`);
    this.area = rArea(b);
    this.most = Math.min(a.budget, Math.round(clamp(r.area * 0.9, 16, 220)));
    this.small = this.area < 40 || Math.min(rw(b), rd(b)) < 4.5;
    this.walls = placedIn(r);
    this.hard = [...avoid, ...ways.map((w) => box(w, 0.45)), ...r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, r.i, d.gap + 1.3, 0.05, 3)), ...this.plan.exits.filter((x) => x.door.a === r.i).map((x) => box(x.spot, 0.7))];

    const n: XZ = e.door ? square(inwardOf(e.door, r.i)) : rw(b) > rd(b) ? [-1, 0] : [0, -1];
    this.door = e.door?.at ?? add(rCenter(b), n, -(n[0] ? rw(b) : rd(b)) / 2);
    this.sides = this.edges(b, n);
    this.parts = parts.map((q) => this.edges(inset(q, 0.14), n));

    this.sp = new Space(this.plan, r, ways);
    this.sp.width = clamp(Math.min(rw(b), rd(b)) * 0.24, 0.9, 1.4);
    if (this.sp.inner.length) { this.sp.ends = this.sp.ends.slice(0, 1); this.sp.inner = []; }
    if (this.small || e.part === 'serve') {
      this.sp.keep.fill(0);
      for (const q of this.hard) this.sp.reserve(q);
    } else {
      for (const q of keepOut(r)) this.sp.reserve(q);
      for (const q of avoid) this.sp.reserve(q);
      for (const x of this.plan.exits) if (x.door.a === r.i) this.sp.reserve(box(x.spot, 1));
    }
  }

  edges(b: Rect, n: XZ): Side[] {
    const mk = (f: XZ): Side => {
      const t = right(f), c = rCenter(b), len = f[0] ? rd(b) : rw(b), depth = f[0] ? rw(b) : rd(b);
      return { o: add(add(c, f, -depth / 2), t, -len / 2), t, n: f, len, depth };
    };
    const f: XZ = [-n[0], -n[1]], flank = right(f), m = this.R() < 0.5 ? 1 : -1;
    return [mk(f), mk([flank[0] * m, flank[1] * m]), mk([-flank[0] * m, -flank[1] * m]), mk(n)];
  }

  run() {
    const { k, e, a } = this, built = this.walls.map((w) => w.word as string);
    const barHere = built.includes('bar'), served = built.includes('counter') || built.includes('reception');
    const asBar = !barHere && (k.has(/^(bar_counter|back_bar)$/) || /tavern|\bpub\b|gastropub|and bar|& bar/.test(e.text) && e.service === 'sit' && this.area > 80);
    const specialties: Ware[] = [];
    for (const w of a.local) {
      const v = vocab(w);
      if (k.handles(v) && !/pizza_oven|soft_serve|salad_bar/.test(v)) continue;
      const p = k.own((q) => q === v);
      if (p && p.src === 'salad_bar') p.kind = 'custom';
      if (p && !p.def.seat && !p.def.hang && !p.def.ghost && p.def.y === undefined && p.h > 0.3 && !specialties.some((q) => q.model === p.model)) specialties.push(p);
    }
    for (const w of ['pizza_oven', 'soft_serve', 'salad_bar']) if (k.wants.includes(w) && !specialties.some((q) => q.src === w)) { const p = k.named(w, 'custom'); if (p) specialties.push(p); }

    if (e.part !== 'dine' && !served) this.serve(asBar);
    if (e.part === 'dine' && asBar && k.asks('bar_counter')) this.counter(k.bar(), true);
    for (const p of specialties) if (p.w * p.d < this.area / (p.local ? 4 : 12)) this.extra(p, p.src === 'salad_bar');
    if (e.part !== 'dine' && !served && !this.desk && !a.items.some((i) => isService(i.src ?? i.kind) || i.kind === 'counter' || i.kind === 'bar_counter')) this.lastResort();

    const art = e.part === 'serve' ? null : k.own((_, c) => c === 'art');
    if (art) for (const s of [this.sides[1], this.sides[2], this.sides[0], this.sides[3]]) if (this.mountNear(art, s)) break;
    this.fixtures();
    if (e.part !== 'serve') {
      this.setting = k.settings(e.service === 'sit' && (asBar || /italian|french|steak|tapas|wine|enoteca/.test(e.text)));
      this.seating();
    }
    this.trim();
    a.featured = [];
    const shown = new Set(specialties.map((p) => p.src));
    a.wants = a.wants.filter((w) => !k.handles(w) && !shown.has(vocab(w)));
  }


  make(p: Ware, c: XZ, f: XZ, up = 0, tint = this.a.tint) { return this.k.item(p, c[0], c[1], yawFromDir(f[0], f[1]), tint, up); }
  items(g: Seating, c: XZ, f: XZ): Item[] {
    const x = right(f), turn = (b: Bit): XZ => [x[0] * b.fx + f[0] * b.fy, x[1] * b.fx + f[1] * b.fy];
    return g.bits.map((b, i) => this.make(b.p, add(add(c, x, b.x), f, b.y), turn(b), 0, this.a.tint + (b.p.model ? 0 : i % 2)));
  }
  extent(g: Seating, c: XZ, f: XZ): Rect {
    const hx = f[0] ? g.hd : g.hw, hz = f[0] ? g.hw : g.hd;
    return { x0: c[0] - hx, x1: c[0] + hx, z0: c[1] - hz, z1: c[1] + hz };
  }
  free(q: Rect, gap: number, wall = 0) { return !this.front.some((z) => overlaps(z, q)) && !this.hard.some((z) => overlaps(z, q)) && this.sp.room(q, gap, wall); }
  stand(its: Item[], q?: Rect, force = false): Group | null {
    const g = this.sp.add(its, force, q);
    if (!g) return null;
    for (const i of its) { this.a.items.push(i); if (i.solid || i.seat) this.a.taken.push(foot(i)); this.placed.set(i.kind, (this.placed.get(i.kind) ?? 0) + 1); }
    return g;
  }
  used(kind: string) { return this.placed.get(kind) ?? 0; }
  person(c: XZ, f: XZ, role: Npc['role']) {
    const cell = this.plan.grid.idx(c[0], c[1]);
    if (cell < 0 || this.plan.cellRoom[cell] !== this.r.i || this.a.taken.some((t) => overlaps(t, box(c, 0.25)))) return false;
    if (role !== 'staff' && !this.plan.free(cell)) return false;
    this.a.npcs.push({ x: c[0], z: c[1], yaw: yawFromDir(f[0], f[1]), role, room: this.r.i });
    return true;
  }
  walled(s: Side, t0: number, t1: number) {
    for (const m of [0.05, 0.5, 0.95]) {
      const p = on(s, t0 + (t1 - t0) * m, 0);
      if (!this.r.walls.some((w) => { const q = segDist(p[0], p[1], w.a, w.b); if (q.d > 0.6) return false; const at = q.t * w.len; return !w.cuts.some((c) => at > c.t0 - 0.2 && at < c.t1 + 0.2); })) return false;
    }
    return true;
  }
  glazed(s: Side, t0: number, t1: number) {
    return this.r.windows.some((w) => out(s, w.at) > -0.8 && out(s, w.at) < 0.8 && along(s, w.at) + w.w / 2 > t0 && along(s, w.at) - w.w / 2 < t1);
  }
  closed(s: Side, t: number) { const p = on(s, t, -0.7); return this.plan.roomAt(p[0], p[1]) !== this.r.i; }


  serve(bar: boolean) {
    const { k, e } = this;
    if (e.service === 'sit' && e.part === 'whole') {
      const own = k.own((w) => isService(w) && w !== 'host_stand' && knownKind(w) !== 'reception', 'counter') ?? k.trade();
      const till = !own && k.wants.some((w) => w !== 'host_stand' && knownKind(w) !== 'reception' && isService(w));
      const host = this.area >= 24 && this.host();
      if (own || (till && !(bar && k.asks('bar_counter')))) this.counter(k.counters(), false);
      else if (bar) this.counter(k.bar(), true);
      if (!host && !this.desk) this.counter(k.counters(), false);
      return;
    }
    if (bar && k.asks('bar_counter') && !k.wants.some((w) => isService(w) && w !== 'coffee_bar') && this.area > 60) { if (this.counter(k.bar(), true, true)) return; }
    this.counter(k.counters(), false);
  }

  host() {
    const p = this.k.host(), s = this.sides[3], d0 = clamp(out(s, this.door), 0, s.depth), t0 = clamp(along(s, this.door), 0, s.len);
    const half = Math.min(this.e.door?.w ?? 1.5, 3) / 2, lean = t0 < s.len / 2 ? 1 : -1;
    for (const d of [2.3, 2.9, 1.8, 3.6, 4.4]) for (const o of [0.9, 1.4, -0.9, -1.4, 2.2, -2.2, 3]) {
      const t = t0 + lean * Math.sign(o) * (half + Math.abs(o)), c = on(s, t, d0 + d), it = this.make(p, c, this.sides[0].n), q = foot(it);
      const room = span(s, t - p.w / 2 - 0.1, t + p.w / 2 + 0.1, d0 + d - p.d / 2, d0 + d + p.d / 2 + 0.8);
      if (!this.free(room, 0.4, 0.1)) continue;
      if (!this.spares(it)) continue;
      this.stand([it], q, true);
      this.front.push(span(s, t - 0.7, t + 0.7, Math.max(0, d0 + d - 1.2), d0 + d + p.d / 2 + 1));
      this.person(on(s, t, d0 + d + p.d / 2 + 0.45), this.sides[0].n, 'staff');
      return true;
    }
    return false;
  }

  counter(list: Ware[], bar: boolean, coffee = false): boolean {
    const { k, e, small } = this;
    const galley = k.galley(bar && !coffee), station = !bar || coffee ? k.drinks() : null, guests = !!station && k.helpsSelf(station), drinks = guests ? null : station;
    const rest = galley.filter((g) => !g.model || g.model !== station?.model), back = [drinks, ...rest].filter((p): p is Ware => !!p);
    if (rest[0]?.local && drinks && !drinks.local) [back[0], back[1]] = [back[1], back[0]];
    const deep = back.length ? Math.max(...back.slice(0, 3).map((p) => p.d)) : 0;
    const sole = e.part === 'serve', kitchen = this.r.doors.filter((d) => /kitchen|storage/.test(this.plan.rooms[d.a === this.r.i ? d.b : d.a]?.kind ?? ''));
    const wantCase = !bar && (e.service === 'cafe' || e.service === 'sweets' || !!k.asks('display_case'));
    const showcase = wantCase && !list[0].local && !/boba|poke|sushi/.test(list[0].src) ? k.pastry() : null;

    interface Try { p: Ware; extra?: Ware; s: Side; t: number; back: number; gap: number; front: number; score: number }
    const tries: Try[] = [];
    const bias = this.sides.map((s, i) => {
      let b = i === 0 ? 3 : i === 3 ? -4 : 0.5;
      if (kitchen.some((d) => out(s, d.at) < 1.2)) b += 2;
      if (this.r.doors.some((d) => d.kind !== 'window' && out(s, d.at) < 0.6 && out(s, d.at) > -1)) b -= 1;
      if (this.glazed(s, s.len * 0.3, s.len * 0.7)) b -= 1.5;
      if (s.depth < 5.5 && s.len > s.depth * 1.6) b -= 1;
      if (i === 0 && s.depth > 22) b -= 2;
      return b;
    });
    list.forEach((p, rank) => {
      const seatsAt = bar || /sushi/.test(p.src);
      const queue = sole ? 1.0 : seatsAt ? 1.9 : small ? 1.1 : clamp(this.area / 50, 1.5, 2.4);
      const forms: [number, number, number][] = p.def.flush ? [[0, 0.01, 0]] : [...(deep ? [[deep, small ? 0.9 : 1.05, 3] as [number, number, number]] : []), [0, small ? 0.85 : 1.0, 1], [0, 0.01, -6]];
      const withCase = showcase && !showcase.def.flush && !p.def.flush && p.w + showcase.w < 7;
      for (const [bd, gap, worth] of forms) for (const extra of withCase ? [showcase!, undefined] : [undefined]) this.sides.forEach((s, i) => {
        const W = p.w + (extra ? extra.w + 0.02 : 0), need = bd + gap + p.d + queue;
        if (W > s.len - 0.05 || need > s.depth) return;
        const pushes = sole ? [0, Math.max(0, Math.min(2.5, s.depth - need - 0.6))] : [0];
        const step = Math.max(0.3, s.len / 24), end = s.len - W;
        const spots = new Set([end / 2, 0.05, end - 0.05, 1, end - 1].filter((v) => v >= 0 && v <= end));
        for (let v = 0.05; v < end; v += step) spots.add(v);
        for (const push of pushes) for (const v of spots) {
          let score = bias[i] + worth - rank * 2.5 + (extra ? 0.8 : 0) - (push ? 0 : sole ? 0.3 : 0);
          const mid = Math.abs(v - end / 2) / Math.max(1, end);
          const tucked = !sole && !small && s.len > 8 && gap > 0.5;
          score -= tucked ? (v < 0.2 || v > end - 0.2 ? 0 : 0.6 + (0.5 - mid)) : mid * 2;
          if (end > 0.8 && gap > 0.5 && ((v > 0.2 && v < 0.8) || (end - v > 0.2 && end - v < 0.8))) score -= 1.5;
          if (this.glazed(s, v, v + W)) score -= bd ? 3 : 1;
          if (!this.closed(s, v + W / 2)) score -= 3;
          if (this.walls.length && this.walls.some((w) => w.walled && w.mount === 'hung' && w.y0 < 1.6 && overlaps(inset(w.rect, -0.5), span(s, v, v + W, 0, 0.3)))) score -= 4;
          const c = on(s, v + W / 2, bd + gap + push);
          for (const d of kitchen) score += Math.max(0, 1.5 - far(c, d.at) / 5);
          if (!sole) score += Math.min(1.5, far(c, this.door) / 8);
          tries.push({ p, extra, s, t: v + W / 2, back: bd, gap: gap + push, front: queue, score: score - (end - v) * 0.001 });
        }
      });
    });
    tries.sort((m, n) => n.score - m.score);

    const zone = (c: Try) => {
      const W = c.p.w + (c.extra ? c.extra.w + 0.02 : 0);
      return { W, body: span(c.s, c.t - W / 2, c.t + W / 2, 0.02, c.back + c.gap + c.p.d), face: span(c.s, c.t - W / 2, c.t + W / 2, c.back + c.gap + c.p.d, c.back + c.gap + c.p.d + c.front) };
    };
    let pick: Try | undefined;
    for (const [strict, spare] of [[true, true], [false, true], [false, false]]) {
      let checks = 0;
      for (const c of tries) {
        if (strict && sole) break;
        const { W, body, face } = zone(c);
        const top = span(c.s, c.t - W / 2, c.t + W / 2, c.back + c.gap, c.back + c.gap + c.p.d);
        if (this.hard.some((z) => overlaps(z, body)) || this.sp.groups.some((g) => !g.gone && overlaps(inset(g.box, -0.1), union(body, face)))) continue;
        if (strict && (!this.free(body, 0.05) || this.a.keep.some((z) => overlaps(z, top)))) continue;
        if (!strict && this.front.some((z) => overlaps(z, body))) continue;
        if (checks++ > 25) break;
        const probe = { ...this.make(c.p, rCenter(body), [0, -1]), w: rw(body), d: rd(body), solid: true };
        if (spare && !this.spares(probe)) continue;
        pick = c; break;
      }
      if (pick) break;
    }
    if (!pick) return false;

    const c = pick, { W, body, face } = zone(c), s = c.s, d = c.back + c.gap + c.p.d / 2;
    const flip = c.t > s.len / 2 ? -1 : 1, lead = c.extra ? (flip * (c.extra.w + 0.02)) / 2 : 0, t = c.t + lead;
    const it = this.make(c.p, on(s, t, d), s.n), row = [it];
    if (c.extra) row.push(this.make(c.extra, on(s, c.t - (flip * (c.p.w + 0.02)) / 2, c.back + c.gap + c.p.d - c.extra.d / 2), s.n));
    this.stand(row, undefined, true);
    const first = !this.desk;
    if (first) this.desk = { p: c.p, s, t, d };
    this.front.push(body, face);
    if (c.gap > 0.5) {
      const lo = c.t - W / 2, hi = s.len - (c.t + W / 2), reach = c.back + c.gap + c.p.d;
      if (Math.max(lo, hi) >= 0.8) this.front.push(lo > hi ? span(s, lo - 1, lo, 0, reach) : span(s, s.len - hi, s.len - hi + 1, 0, reach));
    }

    if (c.gap > 0.5) {
      const at = on(s, t + c.p.till * 0.8, d - c.p.d / 2 - 0.45);
      this.person(at, s.n, 'staff');
      if (W > 3.4) this.person(on(s, c.t - flip * W * 0.28, d - c.p.d / 2 - 0.45), s.n, 'staff');
    } else if (first) this.person(on(s, c.t + W / 2 + 0.45, d), s.n, 'staff') || this.person(on(s, c.t - W / 2 - 0.45, d), s.n, 'staff');

    const behind: { p: Ware; it: Item }[] = [];
    if (c.gap > 0.5 && c.back + c.gap - 0.8 > 0.5) {
      const taken: [number, number][] = [], limit = c.back ? c.back + 0.01 : c.gap - 0.85;
      const pair = back.length > 1 && back[1].w + back[0].w < W + 1.6 ? back[0].w + back[1].w + 0.08 : 0, lead0 = clamp(c.t, pair / 2 + 0.03, Math.max(pair / 2 + 0.03, s.len - pair / 2 - 0.03));
      for (const [n, p] of back.entries()) {
        if (behind.length >= (this.area > 60 ? 3 : 2) + (sole ? 2 : 0) || p.d > limit || p.w > s.len) continue;
        let spot: number | undefined;
        const aim = pair && n < 2 ? lead0 + (n ? 1 : -1) * flip * (pair / 2 - p.w / 2) : c.t, reachOut = n && !p.local && p.kind !== 'stove' && p.kind !== 'fridge' && !k.asks(p.kind) ? (W + p.w) / 4 : (W + p.w) / 2;
        for (let o = 0; o <= (sole ? s.len : reachOut) + 0.05 && spot === undefined; o += 0.1) for (const m of o ? [aim + o, aim - o] : [aim]) {
          if (m - p.w / 2 < 0.02 || m + p.w / 2 > s.len - 0.02 || taken.some(([l, h]) => m + p.w / 2 > l - 0.04 && m - p.w / 2 < h + 0.04)) continue;
          const q = foot(this.make(p, on(s, m, p.d / 2 + 0.01), s.n)), apron = span(s, m - p.w / 2, m + p.w / 2, p.d, p.d + 0.6);
          if (this.hard.some((z) => overlaps(z, q)) || this.sp.groups.some((g) => !g.gone && overlaps(g.box, union(q, apron))) || (p.h > 1.5 && !p.local && !this.walled(s, m - p.w / 2, m + p.w / 2) && this.glazed(s, m - p.w / 2, m + p.w / 2))) continue;
          spot = m; break;
        }
        if (spot === undefined) continue;
        const b = this.make(p, on(s, spot, p.d / 2 + 0.01), s.n);
        if (!p.local && Math.abs(spot - c.t) > W / 2 && !this.spares(b)) continue;
        this.stand([b], undefined, true);
        taken.push([spot - p.w / 2, spot + p.w / 2]); behind.push({ p, it: b });
        this.front.push(span(s, spot - p.w / 2, spot + p.w / 2, 0, p.d + 0.8));
      }
    }

    const seated = bar || /sushi/.test(c.p.src), plain = !bar || coffee, mach = plain && (e.service === 'cafe' || e.service === 'sweets' || k.has(/espresso/)) ? k.machine() : null;
    const top = mach ?? (plain && !seated ? k.topping() : null);
    if (top && c.p.top && c.p.w > 1.5 && !/boba|poke|sushi/.test(c.p.src)) {
      const off = -Math.sign(c.p.till || 1) * c.p.w * 0.22, face2: XZ = mach ? [-s.n[0], -s.n[1]] : s.n;
      this.a.items.push({ ...this.make(top, on(s, t + off, d - 0.04), face2, c.p.top), solid: false });
    } else if (mach) {
      const b = behind.find((q) => q.p.top && q.p.w > 1 && q.p.h < 1.3);
      if (b) this.a.items.push({ ...this.make(mach, [b.it.x, b.it.z], s.n, b.p.top), solid: false });
    }

    if (seated && !sole) {
      const st = k.stool(), n = Math.max(1, Math.min(k.count('stool') ?? 99, Math.floor(c.p.w / 0.75)));
      for (let i = 0; i < n; i++) {
        const seat = this.make(st, on(s, t + ((i + 0.5) / n - 0.5) * (c.p.w - 0.2), d + c.p.d / 2 + 0.3), [-s.n[0], -s.n[1]]), q = foot(seat);
        if (!this.hard.some((z) => overlaps(z, q)) && this.sp.room(q, 0)) { this.stand([seat], undefined, true); this.seats++; }
      }
    } else if (first && !sole && this.area > 50 && this.R() < 0.7) this.person(on(s, t + (c.p.till || 0.3), d + c.p.d / 2 + 0.85), [-s.n[0], -s.n[1]], 'guest');

    if (plain && !behind.some((b) => b.p.local && b.p.h > 2.3)) {
      const menu = k.usual('menu'), n = !k.low && s.len > 7 && W > 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const m = clamp(c.t + (n === 2 ? (i - 0.5) * (menu.w + 0.2) : 0), menu.w / 2 + 0.1, Math.max(menu.w / 2 + 0.1, s.len - menu.w / 2 - 0.1));
        const under = Math.max(0, ...behind.filter((b) => Math.abs(along(s, [b.it.x, b.it.z]) - m) < (b.p.w + menu.w) / 2).map((b) => b.it.h));
        const y = Math.max(menu.def.y ?? 1.9, under + 0.12);
        if (y + menu.h < this.r.h - 0.05) this.mount(menu, s, m, y) || this.mount(menu, s, clamp(m + (i ? 1 : -1) * 1.5, menu.w / 2 + 0.1, s.len - menu.w / 2 - 0.1), y);
      }
      if (!this.placed.has(menu.kind)) for (const o of this.sides.slice(0, 3)) if (this.mountNear(menu, o)) break;
    }

    this.mend();
    if (first && this.sp.ends.length && !sole) {
      const cell = this.standAt(on(s, c.t, d + c.p.d / 2 + Math.max(0.8, Math.min(c.front, 1.6) - 0.1)));
      if (cell >= 0 && !this.sp.ends.includes(cell)) this.sp.ends.push(cell);
    }
    if (station && !behind.some((b) => b.p === station)) this.extra(station, false, on(s, c.t, guests ? d + c.p.d / 2 + 2 : 0), guests ? 0.9 : 0.7, guests);
    return true;
  }

  mend() {
    const sp = this.sp;
    if (sp.ends.length < 2) return;
    const was = sp.ends.slice();
    if (was.every((m) => sp.clear[m] >= sp.width / 2)) { const seen = sp.reach(); if (was.every((m) => seen[m])) return; }
    const now = [...new Set(was.map((m) => (sp.clear[m] >= sp.width / 2 ? m : this.standAt([sp.g.cx(m), sp.g.cz(m)], true))))].filter((m) => m >= 0);
    sp.ends = now;
    const seen = sp.reach();
    sp.ends = now.filter((m) => seen[m]);
  }

  spares(it: Item) {
    const sp = this.sp;
    if (sp.ends.length < 2) return true;
    const g = sp.add([it], true)!, seen = sp.reach(), id = sp.groups.length;
    g.gone = true; sp.refresh();
    sp.g.forRect(g.box, (m) => { if (sp.m[m] === id) sp.m[m] = 0; });
    return sp.ends.every((m) => seen[m]);
  }

  standAt(p: XZ, anywhere = false) {
    const { g, clear, width } = this.sp, seen = this.sp.reach();
    let best = -1, bd = Infinity;
    g.forRect(box(p, 1.6), (m) => { if (!(anywhere || seen[m]) || clear[m] < width / 2 + 0.1) return; const v = Math.hypot(g.cx(m) - p[0], g.cz(m) - p[1]); if (v < bd) { bd = v; best = m; } });
    return best;
  }

  lastResort() {
    const l = this.e.service === 'sit' ? [this.k.host()] : this.k.counters(), p = l[l.length - 1];
    for (const s of this.sides) for (let t = p.w / 2 + 0.05; t < s.len - p.w / 2; t += 0.25) for (let d = p.d / 2 + 0.02; d < s.depth - p.d / 2 - 0.5; d += 0.3) {
      const c = on(s, t, d), it = this.make(p, c, s.n), q = foot(it);
      if (this.hard.some((z) => overlaps(z, q)) || this.sp.groups.some((g) => !g.gone && overlaps(g.box, q))) continue;
      this.stand([it], undefined, true);
      this.mend();
      this.front.push(span(s, t - p.w / 2, t + p.w / 2, d - p.d / 2, d + p.d / 2 + 0.9));
      return;
    }
  }

  mount(p: Ware, s: Side, t: number, y = p.def.y ?? 1.2) {
    if (t - p.w / 2 < 0.05 || t + p.w / 2 > s.len - 0.05 || !this.walled(s, t - p.w / 2, t + p.w / 2)) return false;
    const it = this.make(p, on(s, t, p.d / 2 - 0.06), s.n, Math.min(y, Math.max(0, this.r.h - p.h - 0.05))), q = inset(foot(it), -0.15);
    it.solid = false;
    if (this.a.hung.some((h) => overlaps(h, q)) || this.walls.some((w) => w.mount !== 'flat' && w.y1 > it.y && w.y0 < it.y + it.h && overlaps(inset(w.rect, -0.15), q))) return false;
    if (this.a.items.some((i) => i.y < 0.3 && i.h > it.y + 0.05 && overlaps(foot(i), inset(q, -0.1)))) return false;
    this.a.items.push(it); this.a.hung.push(q); this.placed.set(it.kind, 1);
    return true;
  }
  mountNear(p: Ware, s: Side, frac = 0.5, y?: number) {
    for (const f of [0, 0.12, -0.12, 0.25, -0.25, 0.36, -0.36]) if (this.mount(p, s, s.len * (frac + f), y)) return true;
    return false;
  }

  extra(p: Ware, island = false, near?: XZ, use = 0.9, customer = false): Item | null {
    if (island) for (let i = 0; i < 40; i++) {
      const c = on(this.sides[0], this.sides[0].len * (0.2 + 0.6 * this.R()), this.sides[0].depth * (0.25 + 0.5 * this.R())), it = this.make(p, c, this.sides[0].n), q = foot(it);
      if (this.free(q, 1.1, 1) && this.stand([it])) return it;
    }
    const spots: { s: Side; t: number; v: number }[] = [], goal = near ?? (this.desk ? on(this.desk.s, this.desk.t, this.desk.d) : rCenter(this.a.box));
    for (const [i, s] of this.sides.entries()) for (let t = p.w / 2 + 0.08; t <= s.len - p.w / 2 - 0.08; t += Math.max(0.3, s.len / 30)) {
      const c = on(s, t, p.d / 2);
      spots.push({ s, t, v: far(c, goal) + (i === 3 ? 4 : 0) + (p.h > 1.2 && this.glazed(s, t - p.w / 2, t + p.w / 2) ? 12 : 0) });
    }
    spots.sort((m, n) => m.v - n.v);
    let checks = 0;
    for (const { s, t } of spots) {
      const it = this.make(p, on(s, t, p.d / 2 + 0.02), s.n), q = foot(it), apron = span(s, t - p.w / 2, t + p.w / 2, 0, p.d + use);
      if (customer && this.desk && out(this.desk.s, [it.x, it.z]) < this.desk.d + this.desk.p.d / 2 + 0.4) continue;
      if (!this.free(q, 0.1) || this.sp.groups.some((g) => !g.gone && overlaps(g.box, apron)) || !this.closed(s, t)) continue;
      if (checks++ > 6) break;
      if (!this.stand([it])) continue;
      this.front.push(apron);
      return it;
    }
    return null;
  }

  fixtures() {
    const { k, desk } = this;
    const fill = (kind: string, make: () => Ware | null, customer = false) => {
      const n = k.count(kind) ?? (k.asks(kind) ? 1 : 0);
      if (this.used(kind) >= n) return;
      const p = make();
      for (let i = this.used(kind); p && i < n; i++) if (!this.extra(p, false, undefined, 0.9, customer)) break;
    };
    const wet = () => this.a.items.filter((i) => i.src === 'beverage_station').length;
    if (k.has(/beverage/) && !wet()) { const p = k.drinks(); this.extra(p, false, desk ? undefined : on(this.sides[0], this.sides[0].len / 2, 0), 0.9, k.helpsSelf(p)); }
    const cased = k.counted.get('cooler');
    if (cased?.src === 'beverage_station' && this.used('cooler')) fill('cooler', () => k.drinks(), k.helpsSelf(k.drinks()));
    else if (k.wants.some((w) => knownKind(w) === 'cooler' && w !== 'beverage_station')) {
      const p = k.best('cooler', ['furn_com_fridge_display']), n = cased?.n ?? 1;
      for (let i = 0; i < n; i++) if (!this.extra(p)) break;
    }
    fill('display_case', () => k.pastry());
    if (k.asks('tv')) { const tv = k.screen(); for (let i = 0; tv && i < (k.count('tv') ?? 1); i++) for (const s of this.sides.slice((i + 1) % 3, 3)) if (this.mountNear(tv, s, 0.5, 1.6)) break; }
    for (const p of k.selfServe()) this.extra(p, false, desk ? on(desk.s, desk.t, desk.d + 2.5) : undefined, 0.9, this.e.part === 'whole');
    for (const kind of ['stove', 'prep_table', 'fridge', 'back_bar']) fill(kind, () => k.galley(false).find((p) => p.kind === kind) ?? k.usual(kind));
    if (k.has(/^kiosk$/)) {
      const p = k.named('kiosk', 'atm') ?? (k.counted.has('atm') ? k.usual('atm') : null);
      const near = add(this.door, this.sides[3].n, 2.5);
      for (let i = 0; p && i < (k.count('atm') ?? 1); i++) if (!this.extra(p, false, near)) break;
    }
    if (k.asks('vending')) this.extra(k.usual('vending'));
    fill('bench', () => k.usual('bench'));
    if (k.asks('menu') && !this.placed.has('menu') && !desk) for (const s of this.sides) if (this.mountNear(k.usual('menu'), s)) break;
    for (const [kind, c] of k.counted) {
      if (k.handles(c.src) || this.used(kind)) continue;
      const p = k.usual(kind, c.src);
      if (p.def.hang || p.def.seat || p.h < 0.3 || p.def.y !== undefined || p.w * p.d > 6 || ['stacks', 'gondola', 'display_table', 'pool_table'].includes(kind)) continue;
      for (let i = 0; i < Math.min(c.n, 4); i++) if (!this.extra(p)) break;
    }
  }


  table(t: Ware, c: Ware, mode: 'pair' | 'cross' | 'wall' = 'pair'): Seating {
    const off = 0.2, bits = [bit(t)];
    const alongX = (n: number, sgn: number) => { for (let i = 0; i < n; i++) bits.push(bit(c, ((i + 0.5) / n - 0.5) * t.w, sgn * (t.d / 2 + off), 0, -sgn)); };
    const per = Math.max(1, Math.round(t.w / 0.75));
    if (t.kind === 'round_table') {
      const n = t.w > 1.7 ? 8 : 6, rad = t.w / 2 + 0.2;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); bits.push(bit(c, x * rad, y * rad, -x, -y)); }
    } else if (mode === 'cross' && Math.abs(t.w - t.d) < 0.15) {
      bits.push(bit(c, 0, t.d / 2 + off, 0, -1), bit(c, 0, -t.d / 2 - off, 0, 1), bit(c, t.w / 2 + off, 0, -1, 0), bit(c, -t.w / 2 - off, 0, 1, 0));
    } else if (mode === 'wall' || (mode === 'pair' && t.d < 0.68 && t.w < 1)) {
      bits.push(bit(c, t.w / 2 + off, 0, -1, 0), bit(c, -t.w / 2 - off, 0, 1, 0));
    } else { alongX(Math.max(per, mode === 'cross' ? 2 : 1), 1); alongX(Math.max(per, mode === 'cross' ? 2 : 1), -1); }
    return seating(bits);
  }
  booth(b: Ware): Seating {
    return seating([b.d > b.w && !b.def.flush ? bit(b, 0, 0, 1, 0) : bit(b)], 4);
  }

  put(g: Seating, c: XZ, f: XZ, gap: number, wall = 0) {
    const q = this.extent(g, c, f);
    if (!this.free(q, gap, wall)) return false;
    const its = this.items(g, c, f);
    if (!this.stand(its, q)) return false;
    this.tables++; this.seats += g.seats;
    const t = g.bits[0];
    if (this.setting.length && t.p.top && this.R() < 0.4 && t.p.kind !== 'round_table') {
      const top = this.setting[Math.floor(this.R() * this.setting.length)];
      this.a.items.push({ ...this.make(top, c, f, t.p.top), solid: false });
    }
    return true;
  }

  seating() {
    const { k, e } = this, space = this.r.src.space, sit = e.service === 'sit', dense = (this.a.o.density ?? 1) > 1.2 || space?.density === 'dense';
    const chair = k.chair(), pot = k.pot(), two = pot ?? k.two(), four = k.four(), long = pot ?? k.long();
    const listed = Array.isArray(this.r.src.furnishings) && this.r.src.furnishings.length > 0;
    const asked = (kind: string) => !!k.asks(kind);
    const perChair = k.count('chair') && k.count('table') ? k.count('chair')! / k.count('table')! : 4;

    const pair = this.table(two, chair), quad = this.table(four, chair, four.w < 1.2 && perChair >= 3 ? 'cross' : 'pair');
    const edge = this.table(two, chair, 'wall');
    const mix: Seating[] = [];
    const only = (kind: string) => asked(kind) && !['table', 'cafe_table', 'high_table', 'round_table'].some((o) => o !== kind && asked(o));
    const many = (g: Seating, n: number) => { for (let i = 0; i < n; i++) mix.push(g); };
    const fancy = sit && /chinese|cantonese|sichuan|dim sum/.test(e.text);
    if (asked('round_table') || (fancy && !asked('table') && this.area > 150 && !pot)) mix.push(this.table(k.round(), chair));
    if (asked('high_table')) mix.push(this.table(k.high(), k.stool(), 'cross'));
    const roundOnly = (only('round_table') || only('high_table')) && mix.length > 0;
    if (!roundOnly) {
      const only1 = onlyTables(this.r), counted = k.count('table') ? 'table' : k.count('cafe_table') ? 'cafe' : only1 === 'table' ? 'table' : only1 ? 'cafe' : '';
      if (counted === 'table' || pot || (listed && only('table') && sit)) many(quad, 4);
      else if (counted === 'cafe' || (listed && only('cafe_table'))) many(pair, 4);
      else { mix.push(pair, quad, pair); if (sit) mix.push(quad, quad); else if (e.service === 'quick') mix.push(pair, quad); else mix.push(pair); }
    }
    const isPrivate = /private|party room|executive/i.test(this.r.src.name ?? '');
    const most = k.count('table') ?? k.count('cafe_table') ?? (roundOnly ? k.count(mix[0].bits[0].p.kind) : undefined) ?? Infinity;
    const seatMost = space?.seats ?? Infinity;
    const room = () => this.seats < seatMost && this.a.taken.length < this.most * 1.6;

    if (!isPrivate) recordedSeating(this, two, chair);
    const wantBooths = !pot && !isPrivate && !boothless(this.r) && (asked('booth') || (!listed && (sit || e.service === 'quick') && this.area > 45 && this.k.R() < 0.75) || listed && sit && this.area > 80 && !roundOnly);
    if (wantBooths || k.count('booth')) {
      const g = this.booth(k.booth()), limit = k.count('booth') ?? clamp(Math.round(this.area / 28), 2, 8);
      const rows = [this.sides[1], this.sides[2], this.sides[0], ...this.parts.map((p) => p[1])].filter((s) => s.depth > g.hd * 2 + 2 && s.len > g.hw * 4);
      for (const [n, s] of rows.entries()) {
        if (this.used('booth') >= limit || (n > 0 && !k.count('booth') && this.used('booth') >= 2 && this.area < 200)) break;
        const pitch = g.hw * 2 + 0.12, slots = Math.floor(s.len / pitch), cap = n === 0 && !k.count('booth') && this.area >= 200 ? Math.ceil(limit / 2) : limit;
        for (let i = 0; i < slots && this.used('booth') < cap && room(); i++) {
          const t = (s.len - slots * pitch) / 2 + (i + 0.5) * pitch;
          if (this.closed(s, t)) this.put(g, on(s, t, g.hd + 0.03), s.n, 0.05);
        }
      }
    }

    const soft = asked('sofa') || asked('armchair') || asked('coffee_table') || (!listed && e.service === 'cafe' && this.area > 90);
    if (soft && this.area > 40) {
      const sofa = k.usual('sofa'), low = k.usual('coffee_table'), arm = k.usual('armchair');
      const full = seating([bit(low, 0, -0.05), bit(sofa, 0, -0.05 - low.d / 2 - 0.4 - sofa.d / 2), bit(arm, -arm.w / 2 - 0.1, low.d / 2 + 0.35 + arm.d / 2, 0, -1), bit(arm, arm.w / 2 + 0.1, low.d / 2 + 0.35 + arm.d / 2, 0, -1)], 4);
      const lean = seating([bit(low, 0, 0.4 + sofa.d / 2), bit(sofa, 0, -low.d / 2)], 3);
      const n = Math.min(3, Math.max(k.count('sofa') ?? 1, k.count('coffee_table') ?? 1));
      let done = 0;
      outer: for (const g of [n > 1 ? lean : full, lean]) for (const s of [this.sides[1], this.sides[2], this.sides[0]]) for (let t = s.len - g.hw - 0.2; t > g.hw; t -= 0.5) {
        if (!this.put(g, on(s, t, g.hd + 0.05), s.n, 0.6)) continue;
        if (++done >= n) break outer;
        t -= g.hw * 2;
      }
    }

    const shared = (k.has(/communal/) || isPrivate) && !pot && !roundOnly && long.w > 1.5;
    let tables = 0;
    const cap = Math.min(most, Math.round(clamp(this.r.area / (dense ? 5 : 6.5), 1, 60)));
    const lead = this.sides[0], lengthwise: XZ = lead.depth >= lead.len ? lead.n : lead.t;
    if (shared && this.area > 14) {
      const g = this.table(long, chair, 'pair'), f = right(lengthwise), n = isPrivate ? (this.area > 60 ? 2 : 1) : 1 + +(this.area > 180);
      for (let i = 0; i < n; i++) {
        const c0 = on(lead, lead.len / 2, lead.depth / 2);
        search: for (const [du, dv] of [[0, 0], [0, -1.5], [0, 1.5], [-3, 0], [3, 0], [-3, 2.5], [3, -2.5], [0, -3], [0, 3]]) for (const ff of [f, lengthwise]) {
          if (tables < cap && this.put(g, add(add(c0, lead.t, du), lead.n, dv), ff, 0.6, 0.25)) { tables++; break search; }
        }
      }
      if (isPrivate && tables && !k.count('table') && this.area < 60) return;
    }

    const aisle = dense || most !== Infinity ? 0.55 : this.small ? 0.45 : 0.75;
    const all = [this.sides, ...this.parts];
    let m = Math.floor(this.R() * mix.length);
    const choose = () => mix[m++ % mix.length];
    const more = () => tables < cap && room();

    const rim = (s: Side, g: Seating, gap: number) => {
      if (s.depth < g.hd * 2 + 1.1) return;
      for (let t = g.hw + 0.15; t <= s.len - g.hw - 0.1 && more(); t += 0.25) {
        if (!this.closed(s, t)) continue;
        if (this.put(g, on(s, t, g.hd + 0.08), s.n, gap)) { tables++; t += g.hw * 2 + gap; }
      }
    };
    const fours = mix.includes(quad) && !mix.includes(pair), rimSet = !fours ? edge : perChair > 2.5 && k.count('chair') ? quad : this.table(four, chair, 'wall');
    if (!roundOnly && (this.small || mix.includes(pair) || most !== Infinity)) for (const ss of all) for (const s of [ss[3], ss[2]]) rim(s, rimSet, this.small ? 0.4 : 0.8);

    const big = mix.reduce((a, b) => (a.hw * a.hd > b.hw * b.hd ? a : b)), main = roundOnly ? mix[0] : mix.includes(quad) ? quad : pair;
    const fillGrid = (ss: Side[], gap: number, wall: number) => {
      const s = ss[0], unit = big.hw * big.hd > main.hw * main.hd * 1.5 ? big : main, f = (unit.hw > unit.hd) === (s.len > s.depth) ? s.n : s.t;
      const flat = dot(f, s.n) !== 0, hx = flat ? unit.hw : unit.hd, hy = flat ? unit.hd : unit.hw;
      const px = hx * 2 + gap + 0.04, py = hy * 2 + gap + (dense ? 0.1 : 0.3);
      const cells = (ox: number, oy: number) => {
        const l: XZ[] = [];
        for (let y = wall + hy + oy; y <= s.depth - hy; y += py) for (let x = wall + hx + ox; x <= s.len - hx; x += px) l.push([x, y]);
        return l;
      };
      let best: XZ[] = [], score = -1;
      for (const ox of [0, 0.25, 0.5, 0.75]) for (const oy of [0, 0.25, 0.5, 0.75]) {
        const l = cells(ox * px, oy * py).filter(([x, y]) => this.free(this.extent(main, on(s, x, y), f), gap, wall));
        if (l.length > score) { score = l.length; best = l; }
      }
      for (const [x, y] of best) {
        if (!more()) break;
        const g = choose(), other = g === quad && mix.includes(pair) ? pair : main;
        if (this.put(g, on(s, x, y), f, gap, wall) || (other !== g && this.put(other, on(s, x, y), f, gap, wall))) tables++;
      }
    };
    const fillLoose = (ss: Side[], gap: number, g: Seating, goal: number) => {
      const s = ss[0];
      for (let y = g.hd + 0.3; y < s.depth && tables < goal && more(); y += 0.5) for (let x = g.hw + 0.3; x < s.len && tables < goal && more(); x += 0.5) {
        if (this.put(g, on(s, x, y), s.n, gap, 0.05) || this.put(g, on(s, x, y), s.t, gap, 0.05)) tables++;
      }
    };
    for (const ss of all) fillGrid(ss, aisle, 0.2);
    const wanted = most !== Infinity ? cap : Math.min(cap, Math.max(2, Math.round(this.r.area / 18)));
    if (tables < wanted && !roundOnly) for (const ss of all) for (const s of ss) if (tables < wanted) rim(s, rimSet, 0.45);
    if (tables < wanted * (most === Infinity ? 1 : 0.75)) for (const ss of all) fillLoose(ss, 0.6, mix.includes(pair) ? pair : mix[0], wanted);
    if (!this.tables && !(most !== Infinity && k.count('booth'))) {
      for (const s of this.sides) for (let t = edge.hw + 0.05; t < s.len - edge.hw && tables < 1; t += 0.3) if (this.squeeze(edge, on(s, t, edge.hd + 0.05), s.n)) tables++;
    }
    if (seatMost !== Infinity && this.seats < seatMost * 0.85 && most === Infinity && !roundOnly) for (const ss of all) fillGrid(ss, 0.45, 0.1);
  }

  squeeze(g: Seating, c: XZ, f: XZ) {
    const its = this.items(g, c, f), q = foot(its[0]), all = this.extent(g, c, f);
    if (this.hard.some((z) => overlaps(z, inset(q, -0.2))) || this.front.some((z) => overlaps(z, q)) || this.sp.groups.some((o) => !o.gone && overlaps(o.box, inset(all, -0.3)))) return false;
    if (![[all.x0, all.z0], [all.x1, all.z1], [all.x0, all.z1], [all.x1, all.z0]].every(([x, z]) => inRect(this.a.box, x, z, 0.05))) return false;
    if (!this.stand(its, all, false)) return false;
    this.tables++; this.seats += g.seats;
    return true;
  }


  trim() {
    const { k, e } = this;
    if (e.part === 'serve') return;
    const plants = k.count('plant') ?? (this.area > 30 ? (this.area > 120 ? 3 : 2) : 1), p = k.usual('plant');
    let n = 0;
    const s0 = this.sides[0];
    for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]]) {
      if (n >= plants) break;
      const c = on(s0, u ? s0.len - 0.45 : 0.45, v ? s0.depth - 0.45 : 0.45), it = this.make(p, c, s0.n);
      if (this.r.walls.some((w) => segDist(c[0], c[1], w.a, w.b).d < 1) && !this.r.doors.some((d) => far(d.at, c) < Math.min(d.w, 6) / 2 + 0.8) && this.free(foot(it), 0.1) && this.stand([it])) n++;
    }
    while (k.count('plant') && n < plants && this.extra(p, false, this.door, 0)) n++;
    const arts = this.placed.has('art') ? [] : k.art(), nArt = this.placed.has('art') ? 0 : this.k.low ? 1 : clamp(Math.round(this.area / 45), 1, 4);
    for (let i = 0; i < nArt; i++) {
      const art = arts.length ? arts[(i + this.a.tint) % arts.length] : k.usual('art');
      if (art.local && i) break;
      for (const s of [this.sides[(i + 1) % 3], this.sides[(i + 2) % 3]]) if (this.mountNear(art, s, 0.3 + 0.4 * this.R())) break;
    }
    if (e.service !== 'sit' && this.area > 20) {
      const bin = k.bin();
      for (const s of [this.sides[3], this.sides[1], this.sides[2]]) for (let t = 0.4; t < s.len - 0.3; t += 0.4) {
        const it = this.make(bin, on(s, t, bin.d / 2 + 0.05), s.n);
        if (far([it.x, it.z], this.door) < 6 && this.free(foot(it), 0.15) && this.closed(s, t)) { this.stand([it], undefined, true); return; }
      }
    }
  }
}
