
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import type { Dressed } from '../gen/brands-layout.ts';
import type { Brand, Branded } from '../gen/brands.ts';
import { inwardOf, zoneOf } from '../gen/spacing.ts';
import { curated, ware, type Wared } from '../gen/wares.ts';
import { clamp, edgeDist, inPoly, inset, overlaps, rCenter, type Rect } from '../geom.ts';
import { clearAt, wayIn, type Side } from '../looks/site.ts';
import type { Door, PRoom } from '../plan.ts';
import { B, Ground, PI, Q, Stock, dist, foot, group, square, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import type { Floor } from './pass.ts';
import { built, kept } from './stock-fill.ts';
import type { Line } from './stock-goods.ts';

type Size = [number, number, number];
type Trade = 'drug' | 'auto' | 'hardware' | 'discount';

const r2 = (v: number) => Math.round(v * 20) / 20;
const add = (p: XZ, f: XZ, k: number, s = 0): XZ => [p[0] + f[0] * k + f[1] * s, p[1] + f[1] * k - f[0] * s];
const neg = (f: XZ): XZ => [-f[0], -f[1]];
const turn = (f: XZ): XZ => [f[1], -f[0]];
const dot = (p: XZ, f: XZ) => p[0] * f[0] + p[1] * f[1];
const pos = (i: { x: number; z: number }): XZ => [i.x, i.z];
const faceOf = (i: Item) => square(yawForward(i.yaw));
const what = (i: Wared) => (i.model ? i.model.split('|')[0] : i.fix ?? i.kind);
const slab = (p: XZ, f: XZ, k: number, w: number, len: number) => { const c = add(p, f, k); return foot({ x: c[0], z: c[1], yaw: yawFromDir(f[0], f[1]), w, d: len }); };

export class Site {
  f: Floor; r: PRoom; S: Stock; G: Ground; c: number; l: Line;
  keep: Wared[]; out: Wared[] = []; holds: Rect[] = [];
  door?: Door; entry: XZ; into: XZ;
  constructor(f: Floor, r: PRoom, keep: Wared[], c: number, l: Line, door?: Door, walk = 1.1) {
    this.f = f; this.r = r; this.keep = keep; this.c = c; this.l = l;
    this.S = new Stock(f, [], 1e8);
    this.G = new Ground(f, r, this.S, keep, []);
    this.G.sp.widen(Math.min(this.G.sp.width, walk));
    this.door = door ?? wayIn(f.plan, r);
    this.entry = this.door?.at ?? this.G.entry;
    this.into = this.door ? square(inwardOf(this.door, r.i)) : [0, 1];
  }
  fx(w: string, kind: string, s: Size, text = '', t = 0, l = this.l, c = this.c): Wared {
    const it = this.S.fixture(kind, `stock:${w}:${l}:${c.toString(16)}:${text}`, [r2(s[0]), r2(s[1]), r2(s[2])]);
    return { ...it, src: kind, tint: Math.abs(t) % 12 };
  }
  brand(w: string, b: Brand, kind: string, s: Size, t = 0): Wared {
    return { ...this.S.fixture(kind, `${w}@${b.id}`, s), src: `${w}@${b.id}`, tint: t };
  }
  lib(kind: string, id: string): Wared | null { return this.S.exact(kind, id, id); }
  g(...bits: (Bit | Wared | null | false | undefined)[]): Group { return group(this.S, bits.map((b) => (b && 'kind' in b ? B(b) : b))); }
  free(q: Rect, gap: number, wall = 0) { return !this.holds.some((h) => overlaps(h, q)) && this.G.sp.room(q, gap, wall); }
  at(g: Group, p: XZ, f: XZ, gap = 0.3, wall = 0, force = false): Put | null {
    const c = add(p, f, (g.z0 + g.z1) / 2, (g.x0 + g.x1) / 2), q = foot({ x: c[0], z: c[1], yaw: yawFromDir(f[0], f[1]), w: g.x1 - g.x0, d: g.z1 - g.z0 });
    if (!force && this.holds.some((h) => overlaps(h, q))) return null;
    return this.G.at(g, p, f, { gap, wall, free: true });
  }
  seek(g: Group | null, faces: XZ[], score: (p: XZ, f: XZ) => number, gap = 1.2, wall = 1.2, step = 0.75): Put | null {
    if (!g) return null;
    const b = this.r.box, W = g.x1 - g.x0, D = g.z1 - g.z0, spots: { p: XZ; f: XZ; s: number }[] = [];
    for (let x = b.x0 + 0.5; x < b.x1; x += step) for (let z = b.z0 + 0.5; z < b.z1; z += step) for (const f of faces) {
      const s = score([x, z], f);
      if (s === Infinity) continue;
      if (this.free(foot({ x, z, yaw: yawFromDir(f[0], f[1]), w: W, d: D }), gap, wall)) spots.push({ p: [x, z], f, s });
    }
    spots.sort((m, n) => m.s - n.s);
    for (const s of spots.slice(0, 6)) { const put = this.at(g, add(s.p, s.f, -(g.z0 + g.z1) / 2, -(g.x0 + g.x1) / 2), s.f, gap, wall); if (put) return put; }
    return null;
  }
  wall(it: Wared | Group | null, w: Where = {}, ok: (p: XZ, f: XZ) => boolean = () => true): Put | null {
    if (!it) return null;
    const g = 'bits' in it ? it : this.g(it), W = g.x1 - g.x0, D = g.z1 - g.z0, front = w.front ?? 1.0, gap = w.gap ?? 0.05;
    const spots: { p: XZ; f: XZ; s: number }[] = [];
    for (const s of this.G.sides) {
      const f = square(s.n);
      for (let t = W / 2 + 0.15; t <= s.len - W / 2 - 0.15; t += 0.3) {
        if (!clearAt(s.w, t, W / 2, 0, Math.max(g.top, 1.3) + 0.3)) continue;
        const p = s.at(t, D / 2 + 0.04);
        if (!ok(p, f)) continue;
        const q = foot({ x: p[0], z: p[1], yaw: yawFromDir(f[0], f[1]), w: W, d: D });
        if (!this.free(q, gap) || !this.G.inside(slab(p, f, D / 2 + front / 2, W - 0.2, front)) || this.G.sp.groups.some((o) => overlaps(o.box, slab(p, f, D / 2 + front / 2, W - 0.3, front)))) continue;
        spots.push({ p, f, s: (w.near ? dist(p, w.near) : 0) + (w.score?.(p, f) ?? 0) });
      }
    }
    spots.sort((m, n) => m.s - n.s);
    for (const s of spots.slice(0, 5)) { const put = this.at(g, add(s.p, s.f, -(g.z0 + g.z1) / 2, -(g.x0 + g.x1) / 2), s.f, gap); if (put) return put; }
    return null;
  }
  line(make: (k: number, p: XZ) => Wared | null, W: number, D: number, most: number, front = 1.1, ok: (p: XZ, s: Side) => boolean = () => true) {
    let k = 0;
    for (const s of this.G.sides.slice().sort((m, n) => n.len - m.len)) {
      const f = square(s.n);
      for (let t = W / 2 + 0.2; t <= s.len - W / 2 - 0.2 && k < most;) {
        const p = s.at(t, D / 2 + 0.04), ahead = slab(p, f, D / 2 + front / 2, W - 0.3, front);
        if (ok(p, s) && clearAt(s.w, t, W / 2, 0, 2.2) && this.G.inside(ahead) && !this.G.sp.groups.some((o) => overlaps(o.box, ahead))) {
          const it = make(k, p);
          if (it && this.at(this.g(it), s.at(t, it.d / 2 + 0.04), f, 0.0)) { k++; t += W + 0.01; continue; }
        }
        t += 0.4;
      }
    }
    return k;
  }
  hang(p: XZ, f: XZ, y: number, w: number, text: string, c = this.c) {
    if (this.r.h - y < 0.7) return;
    const it = built('aislesign', this.l, c, 'board', [w, r2(Math.min(this.r.h, 7) - y - 0.02), 0.05], `:${text}`);
    this.out.push({ ...it, x: p[0], z: p[1], y, yaw: yawFromDir(f[0], f[1]), solid: false, room: this.r.i });
  }
  span(f: XZ) {
    const s = turn(f), P = this.r.poly[0], us = P.map((p) => dot(p, s)), vs = P.map((p) => dot(p, f));
    return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), at: (u: number, v: number): XZ => [s[0] * u + f[0] * v, s[1] * u + f[1] * v] };
  }
  get items(): Wared[] { return [...this.keep, ...(this.G.added as Wared[]).map((i) => (i.fix?.startsWith('stock:') ? { ...i, src: i.kind } : i)), ...this.out]; }
}

export { add, dot, faceOf, neg, pos, r2, slab, turn, what };

type Aisle = [string, string, Line];
interface Dept { sign: string; aisles: Aisle[] }
const A = (range: string, sign: string, line: Line): Aisle => [range, sign, line];
const D = (sign: string, ...aisles: Aisle[]): Dept => ({ sign, aisles });

const DEPTS: Record<Trade, Dept[]> = {
  drug: [
    D('Health', A('pain', 'Pain Relief', 'remedies'), A('cold', 'Cold & Flu', 'remedies'), A('vita', 'Vitamins', 'remedies'), A('aid', 'First Aid', 'remedies')),
    D('Personal Care', A('hair', 'Hair Care', 'care'), A('oral', 'Oral Care', 'care'), A('body', 'Bath & Body', 'care')),
    D('Beauty', A('makeup', 'Cosmetics', 'beauty'), A('skin', 'Skin Care', 'beauty')),
    D('Snacks', A('snacks', 'Snacks', 'snacks'), A('candy', 'Candy', 'snacks'), A('pantry', 'Grocery', 'snacks')),
    D('Household', A('home', 'Paper Goods', 'household'), A('clean', 'Cleaning', 'household')),
    D('Cards & Gifts', A('cards', 'Greeting Cards', 'stationery'), A('office', 'Office & School', 'stationery'), A('holiday', 'Seasonal', 'stationery')),
  ],
  auto: [D('Auto Parts', A('parts', 'Filters & Parts', 'auto'), A('boxes', 'Brake Parts', 'auto')), D('Motor Oil', A('oil', 'Motor Oil', 'oil'), A('cases', 'Fluids', 'oil')), D('Tools', A('tools', 'Tools', 'tools'), A('bulbs', 'Lighting', 'bulbs'))],
  hardware: [D('Tools', A('tools', 'Power Tools', 'tools'), A('fixings', 'Fasteners', 'plumbing')), D('Paint', A('', 'Paint', 'paint')), D('Plumbing', A('fixings', 'Plumbing', 'plumbing')), D('Electrical', A('bulbs', 'Electrical', 'bulbs')), D('Garden', A('garden', 'Lawn & Garden', 'garden')), D('Household', A('clean', 'Cleaning', 'household'))],
  discount: [D('Grocery', A('pantry', 'Grocery', 'snacks'), A('snacks', 'Snacks', 'snacks'), A('candy', 'Candy', 'snacks')), D('Home', A('home', 'Paper Goods', 'household'), A('clean', 'Cleaning', 'household')), D('Health & Beauty', A('hair', 'Hair Care', 'care'), A('cold', 'Health', 'remedies')), D('Seasonal', A('holiday', 'Seasonal', 'stationery'), A('office', 'School', 'stationery'))],
};

const SHELVING = /^(gondola|wallshelf|cap|over|lane)@|^shop:(meds|medwall|care|carewall):|com_shelf_(gondola|wall)/;

function tradeOf(b: Brand): Trade | undefined {
  if (b.p === 'pharmacy') return 'drug';
  return ({ autozone: 'auto', 'do-it-best': 'hardware', 'dollar-general': 'discount' } as Record<string, Trade>)[b.id];
}

export const open = (f: Floor, r: PRoom) => r.reached && !kept(f) && (f.opts.density ?? 1) >= 0.8 && !Array.isArray(r.src.furniture) && !r.src.space && !r.look?.set && !r.faces && !zoneOf(r) && !curated(f.plan, r);
const accent = (b: Brand) => b.c[0];

export function relayout(f: Floor, r: PRoom, q: Branded, items: Wared[]): Wared[] | undefined {
  const b = q.brand, t = tradeOf(b);
  if (b.p === 'quick') return r.kind === 'shop' && open(f, r) ? corner(f, r, q, items) : undefined;
  if (!t || !open(f, r)) return undefined;
  const name = `${r.src.kind} ${r.src.name ?? ''}`.toLowerCase();
  if (t === 'drug') {
    if (/checkout|check-out|register/.test(name)) return undefined;
    if (r.kind !== 'shop' || q.role === 'serve' || /pharmacy_counter/.test(name) || !b.has.has('coolers')) return /pharm|dispens|medic/.test(name) || !b.has.has('coolers') ? dispensary(f, r, items, q) : undefined;
  }
  const counter = items.find((i) => i.fix?.startsWith('counter@'));
  if (r.kind !== 'shop') {
    if (!counter || (t !== 'auto' && t !== 'hardware')) return undefined;
    const say = /paint/.test(name) ? 'Paint Desk' : /contractor|order/.test(name) ? 'Pro Desk' : 'Parts Counter';
    return items.map((i) => (i === counter ? { ...built('partsdesk', 'tools', accent(b), 'counter', [i.w, 1, i.d], `:${say}`), x: i.x, z: i.z, yaw: i.yaw, room: r.i } : i));
  }
  if (r.area < 60 || r.area > 3000 || items.filter((i) => i.kind === 'gondola').length < 3) return undefined;
  return store(f, r, q, t, items, counter);
}

function corner(f: Floor, r: PRoom, q: Dressed, items: Wared[]): Wared[] | undefined {
  const counter = items.find((i) => i.fix?.startsWith('counter@'));
  if (!counter) return undefined;
  const c = accent(q.brand), P = pos(counter), F = faceOf(counter);
  const desk: Wared = { ...built('quickdesk', 'snacks', c, 'counter', [counter.w, 1, counter.d]), x: counter.x, z: counter.z, yaw: counter.yaw, room: r.i };
  const drawn = (i: Wared) => !i.model && /^(cap|wallshelf|gondola)@/.test(i.fix ?? '');
  const soda = items.filter((i) => i.fix?.startsWith('soda@'));
  const L = new Site(f, r, [desk, ...items.filter((i) => i !== counter && !drawn(i) && !soda.includes(i))], c, 'snacks', q.door, 1.0);
  const back = q.counter?.gap ?? 1.05, sm = L.fx('smokewall', 'wall_shelf', [Math.min(desk.w, 4), Math.min(2.2, r.h - 0.5), 0.3]);
  const rear = add(P, F, -(desk.d / 2 + back));
  if (back >= 0.95 && !q.counter?.free && edgeDist(r.poly, rear[0], rear[1]) < 0.6) L.at(L.g(sm), add(P, F, -(desk.d / 2 + back - 0.19)), F, 0, 0, true);
  L.holds.push(slab(P, F, desk.d / 2 + 0.8, desk.w + 1, 1.6), slab(P, F, -(desk.d / 2 + 0.4), desk.w, 0.8));
  for (const s of soda) {
    const m = L.lib('cooler', 'furn_com_drink_dispenser');
    if (!m || !(L.at(L.g(m), add(pos(s), faceOf(s), (m.d - s.d) / 2 + 0.03), faceOf(s), 0) ?? L.wall(m, { near: pos(s) }))) { L.keep.push(s); L.G.sp.add([s], true); L.G.sp.refresh(); }
  }
  const coffee = L.keep.find((i) => /coffee_bar/.test(what(i)));
  L.wall(L.fx('hotcase', 'display_case', [1.4, 1.5, 0.7]), { near: coffee ? pos(coffee) : P });
  L.wall(L.lib('atm', 'furn_com_atm'), { near: L.entry });
  L.wall(L.fx('icechest', 'cooler', [1.6, 1.5, 0.8]), { near: add(L.entry, L.into, 3) });
  items.filter(drawn).forEach((i, k) => {
    const rear = add(pos(i), faceOf(i), -i.d / 2);
    const alone = !i.fix!.startsWith('gondola@') && edgeDist(r.poly, rear[0], rear[1]) > 0.8 && !items.some((o) => o !== i && o.h > 1 && overlaps(foot(o), slab(rear, faceOf(i), -0.2, 0.6, 0.8)));
    const cap = !alone && i.fix!.startsWith('cap@'), two = alone || i.fix!.startsWith('gondola@');
    const it = cap ? L.fx('endcap', 'wall_shelf', [i.w, i.h, i.d], `quick|${['2 for $4', '2 for $5', 'Deal'][k % 3]}`, k % 3) : L.fx(two ? 'run' : 'runwall', two ? 'gondola' : i.kind, [i.w, alone ? Math.min(i.h, 1.5) : i.h, alone ? Math.max(i.d, 0.8) : i.d], `${['quick', 'candy', 'pantry', 'road'][k % 4]}|8a8c90`, k % 3);
    L.at(L.g(it), pos(i), faceOf(i), 0, 0, true);
  });
  L.seek(L.g(L.fx('promo', 'display_table', [1.0, 1.1, 0.8], 'drinks', 1)), [neg(L.into)], (p) => Math.abs(dist(p, L.entry) - 4), 1.4, 1.4, 0.5);
  return L.items;
}

function store(f: Floor, r: PRoom, q: Dressed, t: Trade, items: Wared[], counter?: Wared): Wared[] | undefined {
  const b = q.brand, c = accent(b), big = r.area > 500;
  const lanes = items.filter((i) => i.fix?.startsWith('lane@'));
  const keep = items.filter((i) => !SHELVING.test(what(i)) && i !== counter && !(t === 'drug' && i.kind === 'chair'));
  const L = new Site(f, r, keep, c, DEPTS[t][0].aisles[0][2], q.door, 1.15);
  const cheap = r.area > 450 ? '|e6e6e2!' : '|e6e6e2';
  const frame = t === 'auto' ? '|5a5c60' : cheap;

  let desk: Wared | undefined;
  if (counter) {
    const top = r2(clamp(r.h - 0.25, 2.6, 4.2));
    const make = t === 'drug' ? built('rxdesk', 'rx', c, 'counter', [counter.w, 1.05, counter.d], `:${top}`) : built('partsdesk', 'auto', c, 'counter', [counter.w, 1, counter.d], t === 'auto' ? ':Parts Counter' : ':Service Desk');
    desk = { ...make, x: counter.x, z: counter.z, yaw: counter.yaw, room: r.i };
    L.keep.push(desk); L.G.sp.add([desk], true); L.G.sp.refresh();
    const F = faceOf(desk), P = pos(desk);
    L.holds.push(slab(P, F, -(desk.d / 2 + 0.45), desk.w, 0.9));
    L.holds.push(slab(P, F, desk.d / 2 + (t === 'drug' ? 1.7 : 0.9), desk.w + 2, t === 'drug' ? 3.4 : 1.8));
    if (t === 'drug') {
      const bins = L.fx('rxwall', 'wall_shelf', [1.8, 2.0, 0.45]);
      for (const e of [-1, 1]) L.wall(bins, { near: add(P, F, -1.5, e * (desk.w / 2 + 1.2)) }, (p) => dist(p, P) < counter.w / 2 + 5);
    }
  }
  const home = desk ? pos(desk) : add(L.entry, L.into, 30);

  const tills: XZ[] = [];
  if (t === 'drug' || t === 'hardware' || t === 'discount' || (t === 'auto' && !desk)) {
    const n = t === 'drug' ? clamp(Math.round(r.area / 450), 1, 4) : t === 'hardware' ? clamp(Math.round(r.area / 350), 2, 4) : clamp(Math.round(r.area / 300), 1, 3);
    const was: XZ = lanes.length ? [lanes.reduce((s, i) => s + i.x, 0) / lanes.length, lanes.reduce((s, i) => s + i.z, 0) / lanes.length] : add(L.entry, L.into, 4.5, 4);
    const off = dot(was, turn(L.into)) - dot(L.entry, turn(L.into)), goal = add(L.entry, L.into, 4.5, (off < 0 ? -1 : 1) * clamp(Math.abs(off), 5, 8));
    const pitch = 2.5;
    const bank = (m: number) => L.g(...Array.from({ length: m }, (_, i) => {
      const it = t === 'drug' ? L.fx('register', 'counter', [2.4, 0.9, 1.0], String(i + 1), i) : { ...L.brand('lane', b, 'counter', [0.9, 1.0, 2.6]), fix: `lane@${b.id}@${i + 1}` };
      return B(it, (i - (m - 1) / 2) * pitch, 0, t === 'drug' ? Q : 0);
    }));
    for (let m = n; m >= 1; m--) {
      const put = L.seek(bank(m), [neg(L.into)], (p) => dist(p, goal), 1.6, 1.4, 0.5);
      if (!put) continue;
      for (const i of put.items) tills.push(pos(i));
      L.holds.push(inset(put.box, -1.7));
      break;
    }
    if (t === 'drug' && r.area > 400 && tills.length) {
      const self = L.lib('counter', 'furn_com_self_checkout') ?? L.brand('selfcheck', b, 'counter', [1.1, 1.5, 0.7]);
      const g = L.g(B(self, -self.w / 2 - 0.1), B(self, self.w / 2 + 0.1));
      const put = L.seek(g, [L.into, turn(L.into), neg(turn(L.into))], (p) => dist(p, tills[0]) + dist(p, L.entry) * 0.5, 1.4, 1.0);
      if (put) L.holds.push(inset(put.box, -1.2));
    }
  }
  L.holds.push(slab(L.entry, L.into, big ? 2.5 : 1.6, big ? 4 : 2.6, big ? 5 : 3.2));

  const near = (p: XZ) => ({ near: p });
  const tool = () => L.lib('cabinet', 'furn_util_tool_cabinet') ?? L.lib('custom', 'furn_util_tool_cabinet');
  const tall = Math.min(2.1, r.h - 0.6);
  if (t === 'auto') {
    const chest = tool();
    L.wall(L.fx('wheels', 'wall_shelf', [2.4, 1.8, 0.4]), near(add(L.entry, L.into, 6)));
    L.wall(L.fx('batteries', 'wall_shelf', [2.0, 1.4, 0.5]), near(home));
    for (let i = 0; i < 2; i++) L.wall(L.fx('wipers', 'wall_shelf', [2.4, tall, 0.45], '', i), near(rCenter(r.inner)));
    L.wall(L.fx('tyres', 'wall_shelf', [2.4, 1.75, 0.75]), near(add(L.entry, L.into, 12)));
    if (chest) L.wall(L.g(B(chest, -0.55), B(chest, 0.55)), near(rCenter(r.inner)));
    L.wall(L.fx('wheels', 'wall_shelf', [2.4, 1.8, 0.4], '', 1), near(home));
  } else if (t === 'hardware') {
    const chest = tool(), far = add(L.entry, L.into, 40);
    for (let i = 0; i < 3; i++) L.wall(L.fx('paintbar', 'wall_shelf', [2.4, 2.0, 0.5], '', i, 'paint'), near(add(L.entry, L.into, 12, -15)));
    for (let i = 0; i < 3; i++) L.wall(L.fx('pegwall', 'wall_shelf', [2.4, 2.1, 0.45], '', i, 'tools'), near(add(L.entry, L.into, 12, 15)));
    for (let i = 0; i < 4; i++) L.wall(L.fx('lumber', 'rack', [3.0, 2.6, 1.0], '', i), { ...near(far), front: 1.8 });
    for (let i = 0; i < 2; i++) L.wall(L.fx('handles', 'wall_shelf', [2.2, 2.6, 0.7], '', 1), near(add(far, L.into, 0, 12)));
    if (chest) L.wall(L.g(B(chest, -1.1), B(chest), B(chest, 1.1)), near(add(L.entry, L.into, 10, 15)));

  }

  const depts = DEPTS[t], reach = Math.max(...r.poly[0].map((p) => dist(p, home)));
  const deptAt = (p: XZ) => depts[clamp(Math.floor(((dist(p, home) - 3) / Math.max(1, reach - 6)) * depts.length), 0, depts.length - 1)];
  const pick = (d: Dept, k: number) => d.aisles[k % d.aisles.length];

  if (t === 'hardware') L.line((k, p) => { const [rg, , l] = pick(deptAt(p), k); return L.fx('racking', 'rack', [3.0, Math.min(3.4, r.h - 0.8), 1.0], rg, k % 3, l); }, 3.0, 1.0, 24, 1.8);
  else L.line((k, p) => { const [rg, , l] = pick(deptAt(p), k); return L.fx('runwall', 'wall_shelf', [2.4, Math.min(2.0, r.h - 0.6), 0.55], rg + frame, k % 4, l); }, 2.4, 0.55, 40, 1.2);

  const front = big ? 7 : 5;
  const deepIn = (p: XZ) => dot(p, L.into) - dot(L.entry, L.into);
  const across = turn(L.into);
  const pair = (m: Wared, n: Wared) => L.g(B(m, -m.w / 2 - 0.05), B(n, n.w / 2 + 0.05));
  const season = (i: number) => L.fx('season', 'display_table', [1.8, 1.0, 1.1], '', i);
  const promo = (rg: string, i: number) => L.fx('promo', 'display_table', [1.1, 1.2, 0.9], rg, i);
  const bulk = (i: number) => L.fx('bulk', 'display_table', [1.1, 1.1, 0.9], '', i);
  const show = (list: Group[], gap = 1.5) => {
    list.forEach((g, i) => {
      const goal = add(L.entry, L.into, big ? 5 : 3.8, (i % 2 ? 1 : -1) * (4.5 + Math.floor(i / 2) * 5));
      L.seek(g, [neg(L.into)], (p) => (deepIn(p) > front + 0.5 ? Infinity : dist(p, goal)), gap, 1.3, 0.6);
    });
  };
  if (t === 'drug' || t === 'discount') {
    const n = clamp(Math.round(r.area / 350), 2, 5);
    show(Array.from({ length: n }, (_, i) => (i % 3 === 2 ? pair(promo('paper', i), promo('drinks', i + 1)) : i % 3 ? L.g(season(i)) : pair(season(i), season(i + 1)))), 1.8);
  } else if (t === 'auto') show([L.g(L.fx('batteries', 'display_table', [2.0, 1.4, 1.0])), L.g(promo('cases', 1))], 1.4);
  else if (t === 'hardware') show([0, 1, 2, 3].map((i) => pair(bulk(1 + (i % 2)), bulk(1 + (i % 2)))), 2.0);

  const spec = { drug: [1.6, 0.9, big ? 1.6 : 1.5, 2.2, 9], discount: [1.6, 0.9, 1.6, 2.2, 9], auto: [1.6, 0.9, 1.6, 2.0, 6], hardware: [Math.min(3.2, r.h - 1), 1.4, 2.3, 2.8, 9] }[t];
  const [H, dep, aisle, cross, most] = spec, cap = t === 'hardware' ? 0.5 : 0.45, pitch = dep + aisle;
  const ext = L.span(L.into);
  const barred = slab(L.entry, L.into, (front - 20) / 2, 400, front + 20);
  L.holds.push(barred);
  const wallGap = t === 'hardware' ? 2.4 : 1.7;
  type Run = { u: number; v: number; n: number; len: number; row: number; a?: Aisle; d?: Dept };
  const lay = (along: XZ) => {
    const S = L.span(along);
    const ok = (u: number, v: number, len: number) => { const p = S.at(u, v); return L.free(foot({ x: p[0], z: p[1], yaw: yawFromDir(along[0], along[1]), w: dep, d: len }), aisle - 0.15, wallGap); };
    const rowsFor = (o: number) => { const us: number[] = []; for (let u = S.u0 + wallGap + dep / 2 + o; u < S.u1 - wallGap; u += pitch) us.push(u); return us; };
    let best = 0, score = -1;
    for (let o = 0; o < pitch - 0.01; o += pitch / 5) {
      let s = 0;
      for (const u of rowsFor(o)) for (let v = S.v0 + 1; v < S.v1 - 1; v += 1.5) if (ok(u, v, 1.5)) s++;
      if (s > score) { score = s; best = o; }
    }
    const rows = rowsFor(best);
    const runs = rows.map((u) => {
      const out: [number, number][] = [];
      let from = NaN;
      for (let v = S.v0; v <= S.v1 + 0.3; v += 0.3) {
        const good = ok(u, v, 0.3);
        if (good && isNaN(from)) from = v - 0.15;
        if (!good && !isNaN(from)) { if (v - from > 2.6) out.push([from, v - 0.15]); from = NaN; }
      }
      return out;
    });
    const all = runs.flat(), plan: Run[] = [];
    if (!all.length) return { along, S, plan, total: 0 };
    const starts = all.map((a) => a[0]).sort((m, n) => m - n), ends = all.map((a) => a[1]).sort((m, n) => m - n);
    const lo = starts[Math.floor(starts.length * 0.3)], hi = ends[Math.floor(ends.length * 0.7)];
    const nb = Math.max(1, Math.round((hi - lo + cross) / (most + cap * 2 + cross))), len = (hi - lo - (nb - 1) * cross) / nb;
    const cuts: [number, number][] = Array.from({ length: nb }, (_, i) => [i ? lo + i * (len + cross) : -1e9, i < nb - 1 ? lo + i * (len + cross) + len : 1e9]);
    let total = 0;
    runs.forEach((list, row) => cuts.forEach(([c0, c1]) => {
      for (const [a0, a1] of list) {
        const s0 = Math.max(a0, c0), s1 = Math.min(a1, c1), span = s1 - s0;
        if (span < 1.8 + cap * 2) continue;
        const parts = Math.max(1, Math.ceil((span + cross) / (most + 1.5 + cap * 2 + cross))), each = (span - (parts - 1) * cross) / parts;
        for (let j = 0; j < parts; j++) {
          const room = Math.min(each - cap * 2, most + 1.2), n = Math.max(1, Math.round(room / 3)), one = Math.floor((room / n) * 5) / 5;
          if (one < 1.6) continue;
          plan.push({ u: rows[row], v: s0 + j * (each + cross) + each / 2, n, len: one, row });
          total += one * n;
        }
      }
    }));
    return { along, S, plan, total };
  };
  const first = lay(L.into), other = ext.v1 - ext.v0 < 12 ? lay(across) : undefined;
  const { along, S, plan } = other && other.total > first.total * 1.15 ? other : first;
  if (plan.length < 2) return undefined;
  const order = plan.slice().sort((m, n) => dist(S.at(m.u, m.v), home) - dist(S.at(n.u, n.v), home));
  const seen = new Map<string, Aisle>(), count = new Map<Dept, number>();
  order.forEach((R, i) => {
    R.d = depts[Math.min(depts.length - 1, Math.floor((i / order.length) * depts.length))];
    const key = `${R.row}|${R.d.sign}`;
    if (!seen.has(key)) { const k = count.get(R.d) ?? 0; count.set(R.d, k + 1); seen.set(key, pick(R.d, k)); }
    R.a = seen.get(key)!;
  });

  const deals = t === 'auto' ? ['Hot Deals', 'Save 20%', 'Special Buy'] : ['Weekly Deals', 'Save $3', '2 for $6', 'Buy 1 Get 1'];
  const placed: Run[] = [];
  plan.forEach((R, k) => {
    const [rg, , l] = R.a!, bits: Bit[] = [], h = t === 'drug' && dist(S.at(R.u, R.v), home) < 12 ? 1.4 : H;
    for (let i = 0; i < R.n; i++) {
      const z = (i - (R.n - 1) / 2) * R.len, v = (k + i) % 4;
      let it: Wared;
      if (t === 'hardware') it = L.fx('racking', 'gondola', [R.len, H, dep], rg, v, l);
      else if (t === 'auto' && k % 3 === 1 && i === 0) it = k % 2 ? L.fx('tyres', 'gondola', [R.len, 1.75, dep], '', v) : L.fx('batteries', 'gondola', [R.len, 1.4, dep], '', v);
      else it = L.fx('run', 'gondola', [R.len, h, dep], rg + frame, v, l);
      bits.push(B(it, 0, z, Q));
    }
    if (cap) for (const e of [-1, 1]) {
      const other = t === 'hardware' ? pick(R.d!, 0) : pick(R.d!, k + e + 1), say = deals[(k + (e > 0 ? 1 : 0)) % deals.length];
      bits.push(B(L.fx('endcap', 'wall_shelf', [dep + 0.1, Math.min(h, 2.0), cap], `${other[0] || 'tools'}|${t === 'hardware' ? 'Special Buy' : say}`, (k + e + 1) % 2, other[2]), 0, e * ((R.n * R.len) / 2 + cap / 2), e > 0 ? 0 : PI));
    }
    if (L.at(L.g(...bits), S.at(R.u, R.v), along, aisle - 0.25, wallGap - 0.1)) placed.push(R);
  });
  if (placed.length < 2) return undefined;

  const y = t === 'hardware' ? Math.min(r.h - 0.8, H + 0.4) : Math.min(2.3, r.h - 0.75);
  const hung: XZ[] = [];
  for (const d of depts) {
    const mine = placed.filter((R) => R.d === d);
    if (!mine.length) continue;
    const mid: XZ = [mine.reduce((s, R) => s + S.at(R.u, R.v)[0], 0) / mine.length, mine.reduce((s, R) => s + S.at(R.u, R.v)[1], 0) / mine.length];
    const R = mine.slice().sort((m, n) => dist(S.at(m.u, m.v), mid) - dist(S.at(n.u, n.v), mid)).find((o) => hung.every((h) => dist(h, S.at(o.u, o.v)) > 7));
    if (!R) continue;
    const p = S.at(R.u, R.v);
    hung.push(p);
    L.hang(p, neg(L.into), y + 0.1, 2.4, `|${d.sign}`);
  }
  const byRow = [...new Set(placed.map((R) => R.row))].sort((m, n) => m - n), every = byRow.length > 8 ? 2 : 1;
  byRow.forEach((row, i) => {
    if (i % every) return;
    for (const R of placed.filter((o) => o.row === row).sort((m, n) => m.v - n.v)) {
      const p = S.at(R.u + pitch / 2, R.v - (R.n * R.len) / 2);
      if (!inPoly(r.poly, p[0], p[1]) || hung.some((h) => dist(h, p) < 4)) continue;
      hung.push(p);
      L.hang(p, neg(along), y, 1.5, `${i + 1}|${R.a![1]}`);
      break;
    }
  });

  L.holds.splice(L.holds.indexOf(barred), 1);
  const roomy = (p: XZ) => -Math.min(8, ...L.G.sp.groups.map((o) => Math.hypot(Math.max(o.box.x0 - p[0], p[0] - o.box.x1, 0), Math.max(o.box.z0 - p[1], p[1] - o.box.z1, 0))));
  const fill: Group[] = t === 'hardware' ? [pair(bulk(0), bulk(1)), pair(bulk(1), bulk(1)), pair(bulk(2), bulk(2))]
    : t === 'auto' ? [L.g(promo('cases', 2)), L.g(L.fx('tyres', 'display_table', [1.8, 1.75, 0.8], '', 1))]
    : [pair(promo('paper', 1), promo('drinks', 3)), L.g(season(2)), L.g(promo('drinks', 4))];
  const extra = clamp(Math.round(r.area / 300), 2, 5), gap = t === 'hardware' ? 2.8 : 2.6;
  for (let i = 0, miss = 0; i < extra + 2 && miss < 3; i++) {
    if (!L.seek(fill[i % fill.length], [neg(L.into), across], (p) => (dist(p, rCenter(r.inner)) < 4 ? Infinity : roomy(p)), gap, gap - 0.2, big ? 1.2 : 0.6)) miss++;
  }
  return L.items;
}

export function dispensary(f: Floor, r: PRoom, items: Wared[], q?: Dressed): Wared[] | undefined {
  if (!open(f, r) || r.area < 12 || r.area > 600) return undefined;
  const old = items.find((i) => i.kind === 'counter');
  const c = q ? accent(q.brand) : 0x2a6a8a;
  const loose = /^(shelving|aisle|seats|cart|window)~|^(gondola|wallshelf|cap|over|counter)@|^shop:|com_shelf_|^(cold|fridge)@|lab_bench|home_fridge|home_plant|com_chair/;
  const keep = items.filter((i) => i !== old && !loose.test(what(i)));
  const L = new Site(f, r, keep, c, 'rx', q?.door, 0.9);
  const H = r2(clamp(r.h - 0.02, 2.4, 2.75)), top = Math.min(2.0, r.h - 0.3);
  const seats = (): Wared => L.lib('bench', 'furn_com_waiting_chairs') ?? { ...ware('seats', r.i, 'remedies', 0x3a6a84), seat: true };
  const cart = (): Wared => L.lib('cabinet', 'furn_hd_clinic_cart') ?? ware('cart', r.i, 'remedies', 0x8a9aa8);

  const beyond = (d: Door) => f.plan.rooms[d.a === r.i ? d.b : d.a]?.kind ?? '';
  let split: { f: XZ; v: number } | undefined;
  const tryAt = (f: XZ) => {
    const S = L.span(f), v0 = dot(L.entry, f), depth = S.v1 - v0;
    if (depth < 6.5) return false;
    const mid = dot(rCenter(r.inner), f) - v0, want = clamp(mid + 1.2, 3.0, Math.max(3.0, depth - 4.6));
    for (const k of [want, want - 0.8, want + 0.8, clamp(depth * 0.4, 3.0, 4.2)]) {
      const v = v0 + k;
      if (k < 2.4 || S.v1 - v < 3.2) continue;
      if (r.doors.some((d) => d !== L.door && dot(d.at, f) > v && /^(shop|lobby|corridor)$/.test(beyond(d)))) continue;
      const u0 = clamp(dot(L.entry, turn(f)), S.u0 + 0.5, S.u1 - 0.5), inside = (u: number) => { const p = S.at(u, v); return inPoly(r.poly, p[0], p[1]); };
      if (!inside(u0)) continue;
      let a = u0, b = u0;
      while (a > S.u0 && inside(a - 0.1)) a -= 0.1;
      while (b < S.u1 && inside(b + 0.1)) b += 0.1;
      const W = b - a;
      if (W < 3.6) continue;
      const hw = r2(clamp(W - 1.6, 2.0, 6.6) - 0.02), rest = W - hw - 1.4;
      const flip = u0 - a < b - u0, dir = flip ? 1 : -1, start = flip ? a : b;
      const left = clamp(Math.abs(dot(rCenter(r.inner), turn(f)) - start) - hw / 2, 0, rest), right = rest - left;
      const bits: Bit[] = [], mid = start + dir * (0.05 + left + hw / 2);
      bits.push(B(L.fx('hatch', 'counter', [hw, 2.3, 0.8], String(H))));
      for (const [len, sgn] of [[left, -1], [right, 1]] as [number, number][]) {
        if (len < 0.3) continue;
        const n = Math.ceil(len / 4), each = r2(len / n - 0.02);
        for (let i = 0; i < n; i++) bits.push(B(L.fx('screen', 'partition', [each, 2.3, 0.14], String(H)), -sgn * dir * (hw / 2 + (i + 0.5) * (len / n)), -0.2));
      }
      if (L.at(L.g(...bits), S.at(mid, v), neg(f), 0.05)) {
        split = { f, v };
        L.holds.push(slab(S.at(mid, v), f, 0.4 + 0.6, hw, 1.2));
        L.holds.push(slab(S.at(start + dir * (W - 0.7), v), f, 0, 1.3, 3.2));
        return true;
      }
    }
    return false;
  };
  if (!tryAt(L.into)) for (const f of [turn(L.into), neg(turn(L.into))]) {
    const S = L.span(f);
    if (dot(L.entry, f) - S.v0 < 2.5 && tryAt(f)) break;
  }
  const sp = split as { f: XZ; v: number } | undefined;
  let staff: (p: XZ) => boolean, pub: (p: XZ) => boolean;
  if (sp) { staff = (p) => dot(p, sp.f) > sp.v + 0.5; pub = (p) => dot(p, sp.f) < sp.v - 0.5; }
  else {
    if (!old) return undefined;
    const desk: Wared = { ...(q ? built('rxdesk', 'rx', c, 'counter', [old.w, 1.05, old.d], `:${r2(clamp(r.h - 0.3, 2.6, 3.2))}`) : built('hatch', 'rx', c, 'counter', [Math.min(old.w, 5), 2.3, 0.8], `:${H}`)), x: old.x, z: old.z, yaw: old.yaw, room: r.i };
    L.keep.push(desk); L.G.sp.add([desk], true); L.G.sp.refresh();
    const F = faceOf(desk);
    L.holds.push(slab(pos(desk), F, 1.0, desk.w, 1.2), slab(pos(desk), F, -0.85, desk.w, 0.9));
    const half = dist(pos(desk), L.entry);
    const ahead = (p: XZ) => dot(p, F) - dot(pos(desk), F);
    staff = (p) => (half > 6 ? dist(p, L.entry) > 3.5 || ahead(p) < 3 : ahead(p) < 1.2 && dist(p, L.entry) > 1.5); pub = (p) => !staff(p) || (half > 6 && ahead(p) > 4);
  }
  const far = add(L.entry, sp?.f ?? L.into, 30);
  L.wall(L.fx('rxfridge', 'fridge', [0.9, Math.min(1.9, top), 0.7]), { near: far, front: 0.8 }, staff);
  L.wall(L.fx('rxwall', 'wall_shelf', [1.5, top, 0.45]), { near: L.entry, front: 0.8 }, staff);
  const rack = (k: number, w = 1.8) => L.fx('rxrack', 'wall_shelf', [w, top, 0.5], '', k % 4);
  let n = L.line((k) => (k % 4 === 3 ? L.fx('rxbench', 'cabinet', [1.8, 0.92, 0.6], '', k) : rack(k)), 1.8, 0.6, sp ? 14 : 8, 0.9, staff);
  n += L.line((k) => rack(k + 1, 1.2), 1.2, 0.45, 4, 0.7, staff);
  if (!sp && n < 3) n += L.line((k) => rack(k + 2, 1.2), 1.2, 0.45, 3 - n, 0.6, (p) => dist(p, L.entry) > 2);
  if (sp) {
    const f = sp.f, S = L.span(f);
    const bench = L.g(L.fx('rxbench', 'table', [2.6, 0.92, 1.2]));
    const isle = (k: number) => L.g(L.fx('rxisle', 'shelf', [2.4, Math.min(1.8, top), 0.8], '', k % 4));
    let got = 0;
    for (let v = sp.v + 2.6; v < S.v1 - 1.5 && got < 8; v += 2.3) {
      for (let u = S.u0 + 2.6; u < S.u1 - 2.4 && got < 8; u += 3.7) {
        const g = (v < sp.v + 3) !== (got % 2 === 1) ? bench : isle(got);
        for (const o of [0, 0.6, -0.6, 1.2]) if (L.at(g, S.at(u + o, v), f, 1.0, 1.0)) { got++; break; }
      }
    }
    if (!got) L.seek(L.g(L.fx('rxbench', 'table', [1.6, 0.92, 0.7])), [f, turn(f)], (p) => (staff(p) ? dot(p, f) - sp.v : Infinity), 0.9, 0.9, 0.4);
  } else if (old && r.area > 80) {
    for (let i = 0; i < 3; i++) L.seek(L.g(i ? L.fx('rxisle', 'shelf', [2.4, 1.8, 0.8], '', i) : L.fx('rxbench', 'table', [2.6, 0.92, 1.2])), [faceOf(old)], (p) => (staff(p) ? dist(p, pos(old)) : Infinity), 1.2, 1.1, 0.5);
  }
  L.wall(cart(), { near: L.entry, front: 0.6 }, staff);
  if (r.area > 30 && (sp || r.area > 50)) {
    const s = seats();
    for (let i = 0; i < (r.area > 100 ? 3 : 1); i++) L.wall(s, { near: L.entry, front: 0.8, gap: 0.2 }, pub);
    if (sp && sp.v - dot(L.entry, sp.f) > 7.5) for (const e of [-1, 1]) L.seek(L.g(s), [sp.f], (p) => dist(p, add(rCenter(r.inner), sp.f, -2.2, e * 2.6)), 1.3, 1.3, 0.4);
    const plant = items.find((i) => i.kind === 'plant');
    if (plant) L.wall(L.S.copy(plant), { near: L.entry, front: 0.4 }, pub);
  }
  if (!sp && old && r.area > 40) for (let k = 0; k < 4 && n < 8; k++) { if (L.wall(rack(k, 1.5), { near: pos(old), front: 0.7 }, (p) => dist(p, L.entry) > 2.5 && !L.G.added.some((o) => o.seat && dist(pos(o), p) < 3.5))) n++; else break; }
  if (!n && !L.G.added.some((i) => /rx/.test((i as Wared).fix ?? ''))) return undefined;
  return L.items;
}
