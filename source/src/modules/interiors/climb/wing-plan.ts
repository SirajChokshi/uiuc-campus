
import type { Polygon, XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, inRect, inset, rectOf, rPoly, type Rect } from '../geom.ts';
import type { Cut, Cuts } from '../hero-parts-plan.ts';
import type { HeroLevel, HeroRoom, HeroSpec, Place } from '../hero-spec.ts';
import { offStair, type HeroStair } from '../hero-stairs.ts';
import { drumCore } from './tall-core.ts';
import { addDrum, drumWings, type DrumWings } from './wing-drum.ts';
import { ATRIUM, MAIN, fitsWings, sumCost, type Wing, type WingCost } from './wing-spec.ts';

export const STAIR_NEED = 6;
const BESIDE = 3;
const TOUCH = 1.5;
const STAY = 10;
const LEAD = 5;

export interface Owned { level: number; at: XZ | { x: number; y: number; z: number }; part?: string; room?: string; roomId?: string }
interface Shape { poly: Polygon; box: Rect }
interface Flight { k: HeroStair; a: Cut; b: Cut }

export interface WingPlan {
  spec: HeroSpec; cuts: Cuts;
  byId: Map<string, Cut>;
  rooms: Map<string, Cut>;
  shapes: Map<Cut, Map<number, Shape[]>>;
  whole: Cut[];
  sees: Map<Cut, Set<Cut>>;
  fromMain: Set<Cut>;
  groups: Map<string, Cut[]>;
  next: Map<Cut, Set<Cut>>;
  flights: Flight[];
  owners: WeakMap<object, Cut>;
  told: Map<string, Cut>;
  ready: boolean;
  wells: Map<number, { c: Cut; q: Shape }[]>;
  drum: DrumWings | null;
}

export interface WingStand {
  at?: XZ;
  along?: number;
  heading?: XZ;
  was?: Cut;
  held?: ReadonlySet<Cut>;
  stairs?: readonly HeroStair[];
  must?: readonly Cut[];
}

const levelAt = (s: HeroSpec, n: number) => s.levels.find((l) => l.level === n);
const roomAt = (l: HeroLevel, x: number, z: number) => l.rooms.find((r) => inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) ?? null;
const shape = (poly: Polygon): Shape => ({ poly, box: rectOf(poly[0]) });
const inside = (q: Shape, x: number, z: number) => inRect(q.box, x, z) && inPoly(q.poly, x, z);
const off = (q: Shape, x: number, z: number) => (inside(q, x, z) ? 0 : edgeDist(q.poly, x, z));
const isCore = (c: Cut) => !!c.wing?.core;
const ZERO: WingCost = { draws: 0, triangles: 0, textureMB: 0 };
export const costOf = (c: Cut) => c.cost ?? ZERO;

function join(m: Map<Cut, Set<Cut>>, a: Cut, b: Cut) {
  if (a === b) return;
  m.get(a)?.add(b); m.get(b)?.add(a);
}

function touches(a: Shape[], b: Shape[]) {
  const near = (p: Shape, q: Shape) => p.poly[0].some(([x, z]) => inRect(q.box, x, z, TOUCH) && off(q, x, z) <= TOUCH);
  return a.some((p) => b.some((q) => p.box.x0 - TOUCH <= q.box.x1 && q.box.x0 - TOUCH <= p.box.x1 && p.box.z0 - TOUCH <= q.box.z1 && q.box.z0 - TOUCH <= p.box.z1 && (near(p, q) || near(q, p))));
}

const roomsOf = (spec: HeroSpec) => new Map<string, HeroRoom>(spec.levels.flatMap((l) => l.rooms.map((r) => [r.room.id, r] as const)));

export function wingLevels(spec: HeroSpec, parts: readonly { levels: number[]; wing?: Wing }[]): number[][] {
  const rooms = roomsOf(spec), taken = new Set<string>();
  return parts.map((c) => {
    const levels = [...c.levels];
    for (const id of c.wing?.rooms ?? []) {
      const r = rooms.get(id);
      if (!r || taken.has(id)) continue;
      taken.add(id);
      if (!levels.includes(r.level)) levels.push(r.level);
    }
    return levels;
  });
}

export function wingPlan(spec: HeroSpec, cuts: Cuts): WingPlan {
  const [ox, , oz] = spec.origin;
  const W: WingPlan = {
    spec, cuts, byId: new Map(cuts.parts.map((c) => [c.id, c])), rooms: new Map(), shapes: new Map(), whole: cuts.parts.filter((c) => !c.wing),
    sees: new Map(cuts.parts.map((c) => [c, new Set<Cut>()])), fromMain: new Set(), groups: new Map(),
    next: new Map(cuts.parts.map((c) => [c, new Set<Cut>()])), flights: [], owners: new WeakMap(), told: new Map(), ready: false, wells: new Map(), drum: null,
  };
  const rooms = roomsOf(spec);
  for (const c of cuts.parts) {
    if (!c.wing) continue;
    const on = new Map<number, Shape[]>();
    const add = (n: number, q: Shape) => { const list = on.get(n); if (list) list.push(q); else on.set(n, [q]); };
    for (const id of c.wing.rooms) {
      const r = rooms.get(id);
      if (!r || W.rooms.has(id)) continue;
      W.rooms.set(id, c);
      add(r.level, { poly: r.room.polygon, box: r.box });
      if (!c.levels.includes(r.level)) c.levels = [...c.levels, r.level];
    }
    if (c.wing.outline) {
      const q = shape(c.wing.outline.map((ring) => ring.map(([x, z]): XZ => [x + ox, z + oz])));
      for (const n of c.levels) add(n, q);
    }
    W.shapes.set(c, on);
    if (c.wing.together) W.groups.set(c.wing.together, [...(W.groups.get(c.wing.together) ?? []), c]);
  }
  for (const k of spec.stairs) {
    const a = levelAt(spec, k.at.level), b = levelAt(spec, k.to.level);
    if (!a || !b) continue;
    const A = partAt(W, a, k.at.at), B = partAt(W, b, k.to.at);
    W.flights.push({ k, a: A, b: B });
    join(W.next, A, B);
  }
  for (const { k, a, b } of W.flights) {
    const q = shape(k.well ?? rPoly(inset(rectOf([k.at.at, k.to.at]), -1)));
    for (const [n, c] of [[k.at.level, a], [k.to.level, b]] as const) {
      const owner = c === cuts.main && (isCore(a) || isCore(b)) ? (isCore(a) ? a : b) : c;
      if (owner.wing) W.wells.set(n, [...(W.wells.get(n) ?? []), { c: owner, q }]);
    }
  }
  for (const k of spec.hops) {
    const a = levelAt(spec, k.at.level), b = levelAt(spec, k.to.level);
    if (!k.leave && a && b) join(W.next, partAt(W, a, k.at.at), partAt(W, b, k.to.at));
  }
  const wings = cuts.parts.filter((c) => c.wing);
  wings.forEach((a, i) => {
    for (const b of wings.slice(i + 1)) {
      if (a.levels.some((n) => touches(W.shapes.get(a)!.get(n) ?? [], W.shapes.get(b)!.get(n) ?? []))) join(W.next, a, b);
    }
  });
  W.next.set(cuts.main, new Set());
  for (const l of spec.levels) {
    const own = l.rooms.filter((q) => partAt(W, l, q.spot.at) === cuts.main).map((q): Shape => ({ poly: q.room.polygon, box: q.box }));
    if (own.length) for (const c of wings) if (touches(own, W.shapes.get(c)!.get(l.level) ?? [])) join(W.next, cuts.main, c);
  }
  for (const f of W.flights) join(W.next, f.a, f.b);
  for (const c of cuts.parts) {
    if (c.wing?.sees) {
      for (const id of c.wing.sees) {
        const o = W.byId.get(id);
        if (o) join(W.sees, c, o); else if (id === MAIN) W.fromMain.add(c);
      }
      continue;
    }
    for (const o of W.next.get(c)!) if (o !== cuts.main && !o.wing?.sees) join(W.sees, c, o);
    for (const o of W.whole) if (o.levels.some((n) => c.levels.includes(n))) join(W.sees, c, o);
    if (!c.wing) for (const o of cuts.parts) if (o.levels.some((n) => c.levels.includes(n))) join(W.sees, c, o);
  }
  for (const [c, list] of W.sees) for (const o of list) join(W.next, c, o);
  W.drum = drumWings(spec, cuts.parts, (id) => W.rooms.get(id), (l, q) => partAt(W, l, q), cuts.main);
  const all: Owned[] = [...spec.furniture, ...spec.people, ...spec.lamps, ...(spec.afterDark?.lamps ?? []), ...spec.seats, ...(spec.marks ?? []), ...(spec.audience ?? []).flatMap((g) => g.seats)];
  const declared = all.filter((q) => q.part || q.room || q.roomId);
  for (const q of declared) keeperOf(W, q);
  for (const q of all) keeperOf(W, q);
  for (const q of declared) W.told.set(placeOf(q), keeperOf(W, q));
  W.ready = true;
  return W;
}
const placeOf = (q: Owned) => { const [x, z] = Array.isArray(q.at) ? q.at : [q.at.x, q.at.z]; return `${q.level}|${Math.round(x * 20)}|${Math.round(z * 20)}`; };

export function partAt(W: WingPlan, l: HeroLevel, at: XZ): Cut {
  const r = roomAt(l, at[0], at[1]), owner = r && W.rooms.get(r.room.id);
  if (owner) return owner;
  for (const [c, on] of W.shapes) {
    if (c.wing!.outline && on.get(l.level)?.some((q) => inside(q, at[0], at[1]))) return c;
  }
  const well = W.wells.get(l.level)?.find((w) => inside(w.q, at[0], at[1]));
  if (well) return well.c;
  if (!r) {
    let best: Cut | null = null, d = Infinity;
    for (const c of W.shapes.keys()) { const e = offPart(W, c, l.level, at); if (e < d) { d = e; best = c; } }
    if (best && (d < 1 || !l.rooms.some((q) => !W.rooms.has(q.room.id) && off({ poly: q.room.polygon, box: q.box }, at[0], at[1]) < d))) return best;
  }
  return W.whole.find((c) => c.levels.includes(l.level)) ?? W.cuts.main;
}

export function offPart(W: WingPlan, c: Cut, level: number, at: XZ) {
  if (!c.wing) return c.levels.includes(level) ? 0 : Infinity;
  let d = Infinity;
  for (const q of W.shapes.get(c)?.get(level) ?? []) {
    if (!inRect(q.box, at[0], at[1], d)) continue;
    d = Math.min(d, off(q, at[0], at[1]));
    if (!d) break;
  }
  return d;
}

export function keeperOf(W: WingPlan, q: Owned): Cut {
  const had = W.owners.get(q);
  if (had) return had;
  const told = q.part === MAIN ? W.cuts.main : q.part ? W.byId.get(q.part) : undefined;
  const l = levelAt(W.spec, q.level), room = q.room || q.roomId;
  const copy = q.part ? undefined : W.told.get(placeOf(q));
  const c = told ?? copy ?? (room ? W.rooms.get(room) : undefined) ?? (l ? partAt(W, l, Array.isArray(q.at) ? q.at : [q.at.x, q.at.z]) : W.cuts.main);
  W.owners.set(q, c);
  if (told && W.ready) W.told.set(placeOf(q), c);
  return c;
}

export function alongCore(W: WingPlan, core: Cut, l: HeroLevel, at?: XZ, along?: number): number | undefined {
  const ends = W.flights.flatMap((f) => (f.a !== core && f.b !== core ? [] : f.k.at.level === l.level ? [{ from: f.k.at, to: f.k.to }] : f.k.to.level === l.level ? [{ from: f.k.to, to: f.k.at }] : []));
  if (along !== undefined && core.levels.includes(along) && along !== l.level && (!ends.length || ends.some((e) => e.to.level === along))) return along;
  if (ends.length) {
    const d = (e: { from: Place; to: Place }) => (at ? Math.hypot(e.from.at[0] - at[0], e.from.at[1] - at[1]) : 0) - (e.to.y > e.from.y ? 0.5 : 0);
    return ends.reduce((m, e) => (d(e) < d(m) ? e : m)).to.level;
  }
  const served = W.spec.levels.filter((q) => core.levels.includes(q.level)), i = served.indexOf(l);
  return (served[i + 1] ?? served[i - 1])?.level;
}

function groupOf(W: WingPlan, c: Cut): Cut[] {
  return c.wing?.together && !isCore(c) ? W.groups.get(c.wing.together)! : [c];
}

export function needOf(W: WingPlan, c: Cut, l: HeroLevel, at?: XZ, along?: number, cap = Infinity): Set<Cut> {
  const need = needBeside(W, c, l, at, along);
  withDrum(W, c, l, need, cap);
  return need;
}

function withDrum(W: WingPlan, c: Cut, l: HeroLevel, need: Set<Cut>, cap: number, lead?: number) {
  const D = W.drum;
  if (!D?.of.has(l.level)) return false;
  const sees = c === W.cuts.main || [...D.of.values()].some((q) => q.has(c)) || [...D.all].some((q) => need.has(q) || W.sees.get(c)?.has(q));
  if (sees) addDrum(W.spec, D, l.level, need, W.cuts.main, costOf, cap, lead);
  return sees;
}

export function needBeside(W: WingPlan, c: Cut, l: HeroLevel, at?: XZ, along?: number): Set<Cut> {
  const need = new Set<Cut>();
  const take = (o: Cut) => { if (o !== W.cuts.main) for (const g of groupOf(W, o)) need.add(g); };
  for (const o of W.whole) if (o.levels.includes(l.level)) take(o);
  if (c === W.cuts.main) {
    const atrium = W.groups.get(ATRIUM) ?? [];
    for (const o of atrium) {
      need.add(o);
      for (const q of W.sees.get(o)!) if (isCore(q)) need.add(q);
    }
    for (const o of W.fromMain) if (!isCore(o) || o.levels.includes(l.level)) take(o);
    if (!atrium.length && !W.fromMain.size) for (const o of W.cuts.parts) if (o.levels.includes(l.level)) take(o);
    return need;
  }
  if (isCore(c)) {
    need.add(c);
    const next = alongCore(W, c, l, at, along);
    for (const o of W.sees.get(c)!) if (o.levels.includes(l.level) || (next !== undefined && o.levels.includes(next))) take(o);
    return need;
  }
  take(c);
  for (const o of W.sees.get(c)!) take(o);
  return need;
}

const endOf = (f: Flight, n: number) => (f.k.at.level === n ? { from: f.k.at, to: f.k.to, a: f.a, b: f.b } : f.k.to.level === n ? { from: f.k.to, to: f.k.at, a: f.b, b: f.a } : null);

function spotOn(W: WingPlan, l: HeroLevel, at?: XZ): XZ {
  if (at) return at;
  const s = W.spec;
  return ([s.spawn, ...s.exits.map((x) => x.inside)].find((p) => p.level === l.level) ?? l.rooms.at(-1)?.spot)?.at ?? [s.origin[0], s.origin[2]];
}

export function chooseWings(W: WingPlan, l: HeroLevel, cap: number, o: WingStand = {}) {
  const { cuts, spec } = W, at = spotOn(W, l, o.at);
  const here = partAt(W, l, at);
  const need = needBeside(W, here, l, at, o.along), seen = new Set<Cut>(), ahead = new Set<Cut>();
  for (const c of o.must ?? []) if (c !== cuts.main) for (const g of groupOf(W, c)) need.add(g);
  const far: { c: Cut; to: Place; d: number }[] = [], levels = new Set([l.level]), flights = new Map<Cut, number>();
  const later = (c: Cut) => !!W.drum?.all.has(c) && c !== here && !need.has(c);
  for (const f of W.flights) {
    const e = endOf(f, l.level);
    if (!e || (e.a !== here && !need.has(e.a))) continue;
    const d = offStair(spec, f.k, at[0], at[1]);
    far.push({ c: e.b, to: e.to, d });
    if (d > STAIR_NEED && !o.stairs?.includes(f.k)) continue;
    if (isCore(here) && (e.a === here || e.b === here) && e.to.level !== alongCore(W, here, l, at, o.along)) continue;
    if (e.a !== here && e.b !== here && d > BESIDE) continue;
    const to = levelAt(spec, e.to.level)!;
    if (later(e.b) && !o.must?.includes(e.b)) { if (!flights.has(e.b)) flights.set(e.b, e.to.level); continue; }
    if (isCore(e.b)) need.add(e.b);
    else if (e.b === cuts.main) for (const c of needBeside(W, e.b, to, e.to.at)) need.add(c);
    else for (const c of groupOf(W, e.b)) need.add(c);
    levels.add(e.to.level);
  }
  for (const c of W.next.get(here) ?? []) {
    if (c === cuts.main) continue;
    if (later(c)) continue;
    if (offPart(W, c, l.level, at) <= (here === cuts.main ? STAIR_NEED : BESIDE) && c.wing) for (const g of groupOf(W, c)) need.add(g);
  }

  const walked = o.stairs?.map((k) => (k.at.level === l.level ? k.to.level : k.at.level)).find((n) => [...flights.values()].includes(n));
  const drum = withDrum(W, here, l, need, cap, walked);
  if (!drum) for (const [c, n] of flights) { for (const g of groupOf(W, c)) need.add(g); levels.add(n); }
  const cost = sumCost([costOf(cuts.main), ...[...need].map(costOf)]);
  let used = cuts.main.bytes + [...need].reduce((n, c) => n + c.bytes, 0);
  const over = !fitsWings(cost) || used > cap;
  for (const c of need) if (!isCore(c)) for (const n of c.levels) levels.add(n);
  if (isCore(here)) { const n = alongCore(W, here, l, at, o.along); if (n !== undefined) levels.add(n); }
  if (drum) for (const [n, q] of W.drum!.of) if ([...q].every((c) => c === cuts.main || need.has(c))) levels.add(n);

  const i = spec.levels.indexOf(l), rank = new Map<Cut, number>();
  const near = (c: Cut) => isCore(c) || c.levels.some((n) => Math.abs(spec.levels.findIndex((q) => q.level === n) - i) <= 1);
  const offer = (c: Cut, d: number) => { if (c !== cuts.main && !need.has(c) && !(drum && W.drum!.all.has(c)) && d < (rank.get(c) ?? Infinity)) rank.set(c, d); };
  const lead = (c: Cut, n: number) => {
    if (!o.heading) return 0;
    const q = W.shapes.get(c)?.get(n)?.[0];
    if (!q) return 0;
    const x = (q.box.x0 + q.box.x1) / 2 - at[0], z = (q.box.z0 + q.box.z1) / 2 - at[1], m = Math.hypot(x, z) || 1;
    return ((x * o.heading[0] + z * o.heading[1]) / m) * LEAD;
  };
  const reach = (c: Cut) => {
    const d = offPart(W, c, l.level, at);
    if (Number.isFinite(d)) return d * 0.4 - lead(c, l.level);
    return Math.min(...c.levels.map((n) => offPart(W, c, n, at) * 0.4 + 12 * Math.abs(spec.levels.findIndex((q) => q.level === n) - spec.levels.indexOf(l))));
  };
  for (const f of far) {
    const to = levelAt(spec, f.to.level)!;
    for (const c of needOf(W, f.c, to, f.to.at, l.level)) offer(c, f.d + (c === f.c ? 0 : 4));
  }
  for (const c of W.next.get(here) ?? []) {
    if (c !== cuts.main) { if (!isCore(here) || near(c)) offer(c, reach(c)); continue; }
    const d = Math.min(...l.rooms.filter((q) => partAt(W, l, q.spot.at) === c).map((q) => off({ poly: q.room.polygon, box: q.box }, at[0], at[1])));
    for (const q of needOf(W, c, l, at)) offer(q, d > STAIR_NEED ? d + 4 : d - 4);
  }
  for (const n of need) {
    const d = reach(n);
    for (const c of W.sees.get(n)!) if (!isCore(n) || near(c)) offer(c, isCore(n) ? reach(c) + 2 : Math.max(d + 2, reach(c)));
    for (const c of W.next.get(n)!) if (!isCore(n) || near(c)) offer(c, isCore(n) ? reach(c) + 6 : d + 6);
  }
  for (const c of cuts.parts) {
    if (here.wing && c.wing?.wing === here.wing.wing && c.levels.some((n) => Math.abs(spec.levels.findIndex((q) => q.level === n) - i) === 1)) offer(c, 12);
    if (c === o.was && near(c)) offer(c, 0);
  }
  const order = [...rank].map(([c, d]) => [c, d - (o.held?.has(c) ? STAY : 0)] as const).sort((a, b) => a[1] - b[1]);
  for (const [c] of order) {
    if (ahead.has(c)) continue;
    const more = groupOf(W, c).filter((g) => !need.has(g) && !ahead.has(g));
    if (drum && more.some((g) => W.drum!.all.has(g))) continue;
    const sum = sumCost([cost, ...more.map(costOf)]), bytes = more.reduce((n, g) => n + g.bytes, used);
    if (!fitsWings(sum) || bytes > cap) continue;
    Object.assign(cost, sum); used = bytes;
    for (const g of more) ahead.add(g);
  }
  return { need, seen, ahead, used, cost, here, over, levels };
}

export function drumSpot(W: WingPlan, c: Cut, l: HeroLevel): XZ | undefined {
  const rooms = l.rooms.filter((r) => partAt(W, l, r.spot.at) === c), core = drumCore(W.spec);
  return (rooms.find((r) => !!core && inPoly(core.outline, ...r.spot.at)) ?? rooms[0])?.spot.at;
}

export function wingSets(W: WingPlan, cap = Infinity) {
  const out: { part: string; level: number; along?: number; parts: string[]; cost: WingCost; fits: boolean; drum?: boolean }[] = [];
  const add = (c: Cut, l: HeroLevel, along?: number) => {
    const need = needBeside(W, c, l, undefined, along), drum = withDrum(W, c, l, need, cap);
    const spot = drum ? drumSpot(W, c, l) : undefined;
    const set = spot ? chooseWings(W, l, cap, { at: spot, along }).need : need, cost = sumCost([costOf(W.cuts.main), ...[...set].map(costOf)]);
    out.push({ part: c.id || MAIN, level: l.level, ...(along !== undefined && { along }), parts: [...set].map((q) => q.id), cost, fits: fitsWings(cost), ...(drum && { drum }) });
  };
  for (const l of W.spec.levels) {
    if (l.rooms.some((r) => partAt(W, l, r.spot.at) === W.cuts.main)) add(W.cuts.main, l);
    for (const c of W.cuts.parts) {
      if (!c.levels.includes(l.level)) continue;
      if (!isCore(c)) { add(c, l); continue; }
      const ends = new Set(W.flights.flatMap((f) => (f.a === c || f.b === c ? endOf(f, l.level)?.to.level ?? [] : [])));
      if (!ends.size) add(c, l);
      for (const n of ends) add(c, l, n);
    }
  }
  return out;
}
