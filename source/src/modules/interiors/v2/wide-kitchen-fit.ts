import { itemRect, type Item } from '../furnish.ts';
import { inset, overlaps, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { GEAR, type Gear } from './tpl-e-gear.ts';
import { cuisineOf } from './tpl-e-kitchen.ts';
import type { Spec } from './tpl-e-kit.ts';
import { dist, mv, rectAt, Room, turn, type At, type Edge, type M, type Opt } from './tpl-e-room.ts';
import { boardId, type Host, type Wording } from './wide-kitchen-boards.ts';
import { PREFIX, SIZE, type Piece } from './wide-kitchen-gear.ts';

type What = Piece | 'kegs';

function spec(what: What, w?: number, h?: number, d?: number): Spec {
  const [W, H, D] = what in SIZE ? SIZE[what as Piece] : GEAR[what as Gear][1];
  const size: [number, number, number] = [w ?? W, h ?? H, d ?? D];
  return { id: PREFIX + (what in SIZE ? what : `gear_${what}`), kind: 'custom', key: '', def: { size }, w: size[0], h: size[1], d: size[2], top: size[1] };
}


const galley = () => class Galley extends Room {
  private was = new Map<Item, Item>();
  private count = 0;

  override make(m: M, p: At, o: Opt = {}): Item | null {
    const it = super.make(m, p, o);
    if (it && typeof m === 'object' && m?.id.startsWith(PREFIX)) { it.src = m.id; delete it.model; delete it.seat; it.tint = (this.seed + this.count++ * 7) % 997; }
    return it;
  }
  take(it: Item) {
    const proxy = { ...it, model: 'furn_wk' };
    this.adopt(proxy);
    this.was.set(proxy, it);
    return proxy;
  }
  out(): Item[] { return this.items.map((i) => this.was.get(i) ?? i); }
  pose(it: Item): At { return { x: it.x, z: it.z, f: this.dir(it) }; }
  open(q: Rect, y0: number, y1: number, but?: Item) {
    return !this.items.some((o) => o !== but && o.h > 0.05 && o.y < y1 && o.y + o.h > y0 && overlaps(itemRect(o), q));
  }
  glazedAt(it: Item, top: number) {
    const b = this.behind(it);
    return !!b && !this.bare(b.e, Math.max(0, b.t - it.w / 2), Math.min(b.e.len, b.t + it.w / 2), 0.6, top);
  }
  swap(it: Item, what: What, o: { w?: number; d?: number; h?: number; s?: number } = {}): Item {
    const s = spec(what), w = Math.min(o.w ?? it.w, it.w), d = Math.min(o.d ?? it.d, it.d);
    const p = mv(this.pose(it), -(it.d - d) / 2, o.s ?? 0);
    const got: Item = { kind: 'custom', src: s.id, x: p.x, z: p.z, y: 0, yaw: it.yaw, w, h: o.h ?? s.h, d, solid: true, tint: (this.seed + this.count++ * 7) % 997, room: it.room };
    const k = this.items.indexOf(it);
    if (k >= 0 && !o.s) this.items[k] = got; else this.items.push(got);
    return got;
  }
  dress(it: Item, ids: string[], y = 0.9) {
    const o = this.pose(it);
    ids.forEach((id, i) => {
      const s = this.m(`hd_clutter_${id}`);
      if (!s || s.w > it.w / 2 || s.d > it.d / 2 + 0.02) return;
      const got = this.make(s, mv(o, (i < 2 ? 1 : -1) * it.d * 0.23, (i % 2 ? 1 : -1) * it.w * 0.24, i < 2 ? 0 : 2), { y, soft: true });
      if (got) { this.items.push(got); hold(this.f.plan, it.room, s.key); }
    });
  }
  place(what: What, p: At, y: number, w: number, h: number, d: number): Item {
    const it = this.make(spec(what, w, h, d), p, { y, soft: true })!;
    this.items.push(it);
    return it;
  }
};
type Galley = InstanceType<ReturnType<typeof galley>>;
let Made: ReturnType<typeof galley> | undefined;

const is = (it: Item, ...src: string[]) => src.includes(it.src ?? '');
const piece = (it: Item) => (it.src?.startsWith(PREFIX) ? it.src.slice(PREFIX.length) : '');

const CIVIC = /academic|research|library|office|gym|civic|government|museum|hospital|industrial|arena/;

function boardFor(r: PRoom, p: RoomPurpose, host: Host): Wording {
  const what = `${p.tenant?.subcategory ?? ''} ${p.trade ?? ''}`.toLowerCase().replace(/_/g, ' ');
  if (host === 'church') return p.building === 'worship' ? 'church' : 'meals';
  if (host === 'hall') return /dining_hall|dorm|union/.test(p.building) ? 'hall' : 'meals';
  if (host === 'grill') return /steak|brew|kombucha|wine|cocktail/.test(what) ? 'any' : 'grill';
  if (host === 'bistro') return (what.trim() ? /^(restaurant|american|new|family|fine|dining|bistro|\s)+$/.test(what) : /^(|kitchen)$/i.test(r.src.name ?? '')) ? 'bistro' : 'any';
  return host;
}

export function hostOf(f: Floor, r: PRoom, p: RoomPurpose): Host {
  const t = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase(), b = String(p.building);
  if (/dish ?wash/.test(t)) return 'dish';
  if (/kosher/.test(t)) return 'kosher';
  if (/soup kitchen|food pantry/.test(`${t} ${f.b.name ?? ''}`.toLowerCase())) return 'church';
  if (/warming/.test(t) || (b === 'hotel' && /catering/.test(t))) return 'hotel';
  if (/prep|commissary|catering/.test(t)) return 'prep';
  const c = cuisineOf({ f, r }, p);
  if (c === 'grill') return 'grill';
  if (c !== 'hall' && (p.tenant || p.trade || !CIVIC.test(b))) return 'bistro';
  if (/banquet/.test(t) || b === 'hotel' || b === 'event') return 'hotel';
  if (b === 'school') return 'school';
  if (b === 'worship' || b === 'community' || b === 'shelter') return 'church';
  if (b === 'greek' || b === 'apartments' || b === 'fire_station') return 'house';
  return 'hall';
}

interface Scheme {
  lead: What;
  side: What;
  top: string[];
  extra: (What | 'coffee')[];
}
const BAKE = ['cafe_pastry_board', 'kitchen_fruit', 'cafe_pastry_board', 'kitchen_dishes'];
const VEG = ['shop_produce', 'kitchen_prep', 'kitchen_fruit', 'shop_produce'];
const SERVE = ['kitchen_dishes', 'cafe_condiments', 'kitchen_dishes', 'cafe_counter_cups'];
const SCHEMES: Record<Host, Scheme> = {
  house: { lead: 'steam', side: 'make', top: BAKE, extra: ['buns', 'coffee', 'crates'] },
  school: { lead: 'steam', side: 'make', top: SERVE, extra: ['hold', 'trays', 'ice'] },
  church: { lead: 'steam', side: 'make', top: SERVE, extra: ['coffee', 'buns', 'crates'] },
  hotel: { lead: 'pass', side: 'steam', top: BAKE, extra: ['hold', 'buns', 'ice'] },
  hall: { lead: 'steam', side: 'make', top: VEG, extra: ['trays', 'hold', 'ice'] },
  bistro: { lead: 'pass', side: 'make', top: VEG, extra: ['trays', 'ice', 'crates'] },
  grill: { lead: 'pass', side: 'make', top: ['kitchen_prep', 'cafe_condiments', 'shop_produce', 'kitchen_pantry'], extra: ['ice', 'kegs', 'trays'] },
  prep: { lead: 'make', side: 'make', top: VEG, extra: ['hold', 'trays', 'ice'] },
  dish: { lead: 'dishes', side: 'dishes', top: ['kitchen_dishes', 'kitchen_dishes', 'kitchen_dishes', 'kitchen_dishes'], extra: ['dolly', 'wares'] },
  kosher: { lead: 'steam', side: 'make', top: BAKE, extra: ['buns', 'trays', 'crates'] },
};
const BENCH = new Set<string>(['bench', 'block', 'low', 'steam', 'pass', 'make', 'dishes']);

export function lacks(items: Item[], host: Host): string[] {
  const any = (test: (i: Item) => boolean) => items.some(test);
  const out: string[] = [];
  if (!any((i) => is(i, 'kitchen_sink') || (i.kind === 'sink' && i.src !== 'hand_sink') || piece(i) === 'washer')) out.push('sink');
  if (!any((i) => is(i, 'hand_sink') || piece(i) === 'hand')) out.push('hand sink');
  if (host !== 'dish' && !any((i) => is(i, 'reach_in_refrigerator', 'walk_in_cooler', 'freezer') || piece(i) === 'low')) out.push('cold storage');
  if (!any((i) => i.kind === 'prep_table' || i.kind === 'kitchen_counter' || BENCH.has(piece(i)))) out.push('work surface');
  return out;
}

function islands(list: Item[]): Item[][] {
  const left = new Set(list), out: Item[][] = [];
  for (const a of list) {
    if (!left.delete(a)) continue;
    const g = [a];
    for (let i = 0; i < g.length; i++) for (const b of left) if (overlaps(inset(itemRect(g[i]), -0.1), itemRect(b))) { left.delete(b); g.push(b); }
    out.push(g);
  }
  return out;
}

export function refit(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  const base = laid.items;
  if (!base.some((i) => i.kind === 'prep_table' && i.model?.includes('com_prep_table'))) return undefined;
  const host = hostOf(f, r, purposeOf(f, r)), P = SCHEMES[host];
  if (lacks(base, host).some((l) => l !== 'hand sink')) return undefined;
  const square = (it: Item) => Math.abs(Math.sin(it.yaw * 2)) < 0.05;
  if (!base.every((i) => i.kind !== 'prep_table' || square(i))) return undefined;

  const R = new (Made ??= galley())(f, r);
  if (!R.edges.length) return undefined;
  const all = base.filter((i) => !(i.kind === 'mat' && !i.src)).map((i) => R.take(i));
  for (const n of laid.npcs) R.soft.push({ x0: n.x - 0.4, x1: n.x + 0.4, z0: n.z - 0.4, z1: n.z + 0.4 });
  for (const it of all) if (it.solid && R.behind(it)) R.soft.push(rectAt(mv(R.pose(it), it.d / 2 + 0.45), it.w - 0.1, 0.9));

  const of = (...s: string[]) => all.filter((i) => is(i, ...s));
  const ranges = of('range', 'deep_fryer'), sinks = of('kitchen_sink'), hoods = of('exhaust_hood');
  const benches = all.filter((i) => i.kind === 'prep_table');
  const hot = ranges.length > 0, A = r.area;
  const near = (a: Item, l: Item[]) => Math.min(99, ...l.map((b) => dist(a, b)));
  const focus: { x: number; z: number } = ranges[0] ?? benches[0];

  for (const it of of('hand_sink')) if (square(it) && R.behind(it)) R.swap(it, 'hand', { d: 0.42, h: R.glazedAt(it, 1.9) ? 1.25 : 1.9 });
  for (const it of of('freezer')) {
    if (!square(it)) continue;
    if (R.glazedAt(it, 1.8) || it.w < 1.4 || it.d < 0.7) { R.dress(R.swap(it, 'low'), ['kitchen_pantry', 'kitchen_dishes']); continue; }
    const [a, b]: What[] = host === 'grill' || host === 'bistro' ? ['ice', 'trays'] : host === 'prep' ? ['hold', 'ice'] : host === 'school' || host === 'hotel' || host === 'hall' ? ['hold', 'trays'] : ['hold', 'buns'];
    R.items.splice(R.items.indexOf(it), 1);
    R.swap(it, a, { w: 0.72, d: 0.72, s: -0.38 });
    R.swap(it, b, { w: b === 'ice' ? 0.72 : 0.62, d: 0.72, s: 0.38 });
  }
  for (const it of of('stock_boxes')) if (square(it)) R.swap(it, host === 'dish' ? 'dolly' : 'crates', { w: host === 'dish' ? 0.52 : 0.95, h: host === 'dish' ? 1.0 : 0.45 });
  if (host === 'bistro' || host === 'grill' || host === 'dish' || host === 'prep') for (const it of of('storage_shelf')) if (square(it)) R.swap(it, host === 'dish' ? 'wares' : 'store');

  const done = new Set<Item>();
  const keep = host === 'dish' ? 0 : Math.max(1, Math.round(benches.length * 0.4));
  const spare = (n = 1) => benches.length - done.size - n >= keep;
  const become = (it: Item, what: What) => { done.add(it); return R.swap(it, what); };
  const byWall = benches.filter((i) => R.behind(i)), mid = benches.filter((i) => !R.behind(i));
  const groups = islands(mid).sort((a, b) => dist(a[0], focus) - dist(b[0], focus));
  for (const i of mid) R.soft.push(inset(itemRect(i), -0.9));

  let washed = false;
  for (const s of sinks) {
    const t = byWall.find((i) => !done.has(i) && R.dir(i) === R.dir(s) && dist(i, s) < (i.w + s.w) / 2 + 0.2);
    if (!t || !spare()) continue;
    const wet: boolean = !washed && A > 45 && !R.glazedAt(t, 1.65);
    become(t, wet ? 'washer' : 'dishes');
    washed ||= wet;
  }
  const lead = hot || host === 'prep' || host === 'dish' ? P.lead : 'steam';
  const g0 = groups[0];
  let led = false;
  if (g0 && g0.length > 1) {
    const first = g0.slice().sort((a, b) => dist(a, focus) - dist(b, focus))[0], row = g0.filter((i) => R.dir(i) === R.dir(first));
    if (spare(row.length)) { for (const i of row) become(i, lead); led = true; }
  }
  const free = byWall.filter((i) => !done.has(i)).sort((a, b) => near(b, ranges) - near(a, ranges));
  for (const what of led ? [P.side] : [lead, P.side]) {
    const t = free.find((i) => !done.has(i) && !R.glazedAt(i, spec(what).h + 0.2));
    if (t && spare()) become(t, what);
  }
  groups.forEach((g, gi) => {
    if (host === 'dish') { g.forEach((i, n) => (n % 2 ? R.dress(become(i, 'bench'), P.top) : become(i, 'dishes'))); return; }
    if (gi !== 1 || g.length < 2 || !spare(g.length)) return;
    const top = gi === 1 ? P.top : P.top === VEG ? SERVE : VEG;
    g.forEach((i, n) => R.dress(become(i, top === BAKE ? 'block' : 'bench'), [...top.slice(n % 4), ...top.slice(0, n % 4)].slice(0, 3)));
  });
  if (host === 'dish') for (const i of byWall) if (!done.has(i)) become(i, 'dishes');

  const seen = (e: Edge, t: number) => (e.o.f === turn(R.entry.f, 2) ? 1.5 : e.o.f === R.entry.f ? -1 : 0) + Math.min(e.len, 8) * 0.2 - Math.abs(t - e.len / 2) * 0.25;
  const used: Item[] = [];
  const apart = (e: Edge, t: number) => Math.min(6, ...used.map((u) => dist(u, R.at(e, t))));
  const hang = (what: Piece, ys: number[], score: (e: Edge, t: number) => number, w = SIZE[what][0], h = SIZE[what][1], gap = 1.8) => {
    const d = SIZE[what][2], c: { e: Edge; t: number; sc: number }[] = [];
    for (const e of R.edges) for (let t = w / 2 + 0.3; t <= e.len - w / 2 - 0.3; t += 0.25) {
      if (apart(e, t) < gap) continue;
      const sc = score(e, t);
      if (sc > -Infinity) c.push({ e, t, sc });
    }
    c.sort((a, b) => b.sc - a.sc);
    for (const y of ys) {
      if (y + h > r.h - 0.12) continue;
      for (const { e, t } of c) {
        if (!R.bare(e, t - w / 2 - 0.15, t + w / 2 + 0.15, y, y + h)) continue;
        if (!R.open(rectAt(R.at(e, t, 0.45), w + 0.3, 0.9), y - 0.1, y + h + 0.1)) continue;
        const it = R.place(what, R.at(e, t, d / 2 + 0.012), y, w, h, d);
        used.push(it);
        return it;
      }
    }
    return null;
  };
  const board = (v: number, score: (e: Edge, t: number) => number, gap: number) => {
    const it = hang('board', [1.15, 1.3], score, 2.0, 1.1, gap) ?? hang('board', [1.25, 1.4], score, 1.5, 0.83, gap) ?? hang('board', [1.3, 1.45], score, 1.15, 0.64, gap);
    if (it) it.tint = boardId(words, R.seed + v);
    return it;
  };
  const words = boardFor(r, purposeOf(f, r), host), main = board(0, seen, 0);
  if (main && A > 40) board(1, (e, t) => (e.o.f === R.dir(main) ? -Infinity : apart(e, t)), 4);

   
  const beside = (e: Edge, t: number, w: number) => {
    let gap = 3;
    for (const o of R.items) {
      if (!o.solid || R.aOf(e, o) > 1.2 || R.aOf(e, o) < 0) continue;
      gap = Math.min(gap, Math.max(0, Math.abs(R.tOf(e, o) - t) - (w + o.w) / 2));
    }
    return gap;
  };
  const tuck = (w: number, to?: { x: number; z: number }) => (e: Edge, t: number, q: At) => -R.edgewise(e, t, w) * 0.5 - (to ? dist(q, to) * 0.6 : 0) + Math.min(R.fromDoor(q), 4) * 0.4 - beside(e, t, w);
  if (!of('hand_sink').length) R.seek(spec('hand'), (e, t, q) => -R.fromDoor(q) - R.edgewise(e, t, 0.5), { use: 0.8, tries: 10 });
  const have = new Set(R.items.map(piece));
  const room = A < 35 ? 0 : A < 60 ? 1 : A < 110 ? 2 : 3;
  let put = 0;
  for (const x of P.extra) {
    if (put >= room) break;
    if (have.has(x)) continue;
    const s = x === 'coffee' ? R.m('com_coffee_bar') : spec(x);
    if (s && R.seek(s, tuck(s.w, x === 'dolly' ? sinks[0] : x === 'hold' || x === 'trays' ? focus : undefined), { use: 1.0, tries: 8, step: 0.3 })) put++;
  }
  if (A >= 30 && A < 60 && !of('storage_shelf').length) R.seek(spec('store'), tuck(1.22), { use: 1.0, tries: 8, step: 0.3 });

  const high = r.h >= 2.6 ? 0.95 : 0.52;
  let k = R.seed;
  for (const it of R.items.slice()) {
    if (!it.solid || it.y > 0) continue;
    const pc = piece(it), sink = is(it, 'kitchen_sink');
    if (!(sink || it.kind === 'prep_table' || (BENCH.has(pc) && pc !== 'pass'))) continue;
    const b = R.behind(it);
    if (!b) continue;
    const y = sink ? 1.4 : 1.28, w = Math.min(it.w - 0.1, 1.7);
    if (b.t - w / 2 < 0.1 || b.t + w / 2 > b.e.len - 0.1) continue;
    const wet = sink || pc === 'dishes';
    if (!wet && k++ % 4 === 3) { R.mount(spec('rail'), b.e, b.t, 1.4, w, 0.55, 0.14); continue; }
    R.mount(spec(wet ? 'dishledge' : 'ledge'), b.e, b.t, y, w, Math.min(high, r.h - y - 0.1), 0.32);
  }

  hang('safety', [0.8], (e, t) => -Math.abs(R.fromDoor(R.at(e, t)) - 2));
  if (A > 20) hang('chart', [1.2], (e, t) => -dist(R.at(e, t), sinks[0] ?? focus));
  if (A > 30 && host !== 'dish') hang('rail', [1.35], (e, t) => apart(e, t) - dist(R.at(e, t), focus) * 0.3, 1.6);
  if (A > 70 && host !== 'dish') hang('rail', [1.35], apart, 1.6, 0.55, 4);

  const mat = (p: At, w: number) => {
    const q = rectAt(p, w, 0.75);
    if (R.clear(inset(q, 0.03)) && !R.items.some((o) => o.h < 0.05 && overlaps(itemRect(o), q))) R.place('mat', p, 0, w, 0.012, 0.75);
  };
  for (const h of hoods) {
    const u = ranges.find((i) => dist(i, h) < h.w / 2 + 0.2);
    if (!u || !square(u)) continue;
    const o = R.pose(u), ax = mv(o, 0, 1);
    mat(mv(o, u.d / 2 + 0.45, (h.x - o.x) * (ax.x - o.x) + (h.z - o.z) * (ax.z - o.z)), Math.max(0.9, h.w - 0.4));
  }
  for (const s of sinks) if (square(s)) mat(mv(R.pose(s), s.d / 2 + 0.45), s.w - 0.2);

  const items = R.out();
  return lacks(items, host).length ? undefined : { items, npcs: laid.npcs };
}
