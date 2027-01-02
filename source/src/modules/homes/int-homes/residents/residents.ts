import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { HomeFloor, Residence } from '../../../indoorlife/api.ts';
import { beside } from '../../../indoorlife/grid.ts';
import { tableBefore } from '../../../indoorlife/pastimes.ts';
import { seatsOf } from '../../../indoorlife/rooms.ts';
import type { Estate, EstateSpec, EstateSpot, Storey } from '../../estate.ts';
import { toWorld2 } from '../../fit.ts';
import type { P3 } from '../../meta.ts';
import { firstPersonSpot } from '../arrive/first-person.ts';
import { planDay } from './day.ts';
import { circuitsOf } from '../switch/circuits.ts';
import { Dishes, type Dish } from './dishes.ts';
import { HeldBack, inScene } from './drawn.ts';
import { bedrooms, ownBed, readFloor, wishes } from './floor.ts';
import { bowlAt, coveredSeats, plateAt, readAll, type Top } from './tops.ts';

const START = 2;
const SETTLE = 0.5;
const QUIET = 1.5;
const PATIENCE = 3;
const SLICE = 1;

const arrivals = new WeakMap<EstateSpec, P3>();
const beds = new WeakMap<EstateSpec, number>();
interface Drawn { read(root: THREE.Object3D): Generator<void, void>; dishes(): Dish[] }
const drawnOn = new WeakMap<Residence, Drawn>();
export let sweepDishes = () => {};

export function usableSpots(e: Pick<Estate, 'spec' | 'entry' | 'spots'>, arrival: P3): EstateSpot[] {
  arrivals.set(e.spec, arrival);
  let bed = beds.get(e.spec);
  if (bed === undefined) { const own = ownBed(e.spec, wishes(e.entry.extra)); beds.set(e.spec, (bed = own ? e.spec.spots.indexOf(own) : -1)); }
  return e.spots().filter((q, i) => q.act !== 'sleep' || i === bed);
}

export function* residence(id: string, spec: EstateSpec, extra: unknown, storey: Storey, drawn?: () => THREE.Object3D | null): Generator<void, Residence | null> {
  const F = yield* readFloor(spec, extra, storey, firstPersonSpot(id, extra, spec)?.p ?? spec.spawn.p);
  if (!F.spaces.some((s) => s.use)) return null;
  const o = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 }, W = (p: XZ) => toWorld2(o, p[0], p[1]);
  const mates = bedrooms(spec, wishes(extra)).mates.map((r) => r.id);
  const on = (p: P3) => (Math.abs(p[1] - storey.y) < 0.6 ? W([p[0], p[2]]) : null);
  const y = spec.origin[1] + storey.y;
  let soft: ReadonlyMap<number, Top> = new Map(), read: unknown = null, covered: ReadonlySet<number> = new Set();
  let bowls: Map<number, (Dish | null)[]> | null = null, dishes: Dish[] = [], tables: ReadonlyMap<number, Top> = new Map();
  let served = new Map<number, { dish: Dish; off: number }>(), tabled = new Set<number>();
  const items = F.pieces.map((q) => q.item);
  const serve = (seats: HomeFloor['seats']) => {
    served = new Map(); tabled = new Set();
    seats.forEach((s, i) => {
      const top = tables.get(s.item);
      if (!top) return;
      const row = seatsOf(items[s.item], () => items);
      if (!row.length) return;
      const lift = row.reduce((m, q) => (Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < Math.hypot(m.at[0] - s.at[0], m.at[1] - s.at[1]) ? q : m)).lift;
      const t = tableBefore(s.at, s.yaw, lift, items.filter((q) => Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < 1 + Math.max(q.size[0], q.size[2]) / 2));
      if (!t) return;
      const by = beside(s.at, s.yaw, t.shift), plate = plateAt(top, by, s.yaw, lift + t.top, t.edge);
      tabled.add(i);
      if (plate) served.set(i, { off: plate.off, dish: { kind: 'plate', by, at: [plate.at[0], y + plate.at[1], plate.at[2]], yaw: s.yaw, room: F.spaces[s.room].room.id } });
    });
  };
  const plates = (i: number) => {
    if (!tabled.size) return 0;
    if (!tabled.has(i)) return Infinity;
    const q = served.get(i);
    return q ? 4 * q.off : 3;
  };
  const cooks = (r: number, i: number) => !bowls?.has(r) || !!bowls.get(r)![i];
  const R: Residence = {
    home: id, key: `${id}/${storey.level}`, y, height: storey.clear, grid: F.grid, items: F.pieces.map((p) => p.item),
    rooms: F.spaces.map((s) => ({ id: s.room.id, name: s.room.name, use: s.use, polygon: s.room.poly.map((r) => r.map(W)), area: s.area, posts: s.posts })),
    drawn, kept: (i) => F.pieces[i].mine.map((m) => m.at),
    plan(hour, floor, taken) {
      if (read !== floor.seats) { read = floor.seats; covered = coveredSeats(soft, floor.seats); serve(floor.seats); }
      const list = planDay(F, mates, on(arrivals.get(spec) ?? spec.spawn.p), hour, floor, taken, covered, cooks, plates);
      for (const i of taken) { const d = served.get(i)?.dish; if (d) dishes = dishes.filter((o) => o !== d); }
      for (const q of list) {
        const d = 'post' in q ? bowls?.get(q.room)?.[q.post] : served.get(q.seat)?.dish;
        if (!d) continue;
        if ('seat' in q && !q.eats) dishes = dishes.filter((o) => o !== d);
        else if (!dishes.includes(d)) dishes.push(d);
      }
      return list;
    },
  };
  drawnOn.set(R, {
    *read(root) {
      const all = yield* readAll(root, y, F), counters = all.counters;
      soft = all.soft; tables = all.tables; read = null; dishes = [];
      bowls = new Map([...counters].map(([r, top]) => [r, F.spaces[r].cooks!.map((c, i): Dish | null => {
        const q = F.spaces[r].posts[i], at = bowlAt(top, q, c);
        return at && { kind: c.stove ? 'pan' : 'bowl', by: q.at, at: [at[0], y + at[1], at[2]], yaw: q.yaw, room: F.spaces[r].room.id };
      })]));
      for (const [r, l] of bowls) if (!l.some(Boolean)) bowls.delete(r);
    },
    dishes: () => dishes,
  });
  return R;
}

export function houseResidents(ctx: Ctx, estates: Estate[]) {
  const life = ctx.services.indoorlife;
  if (!life?.house || !estates.length) return;
  const made = new Map<Storey, Residence | null>();
  const left = estates.flatMap((e) => [e.storey, ...e.spec.floors.filter((s) => s !== e.storey)].map((s) => ({ e, s })));
  let on: Storey | null = null, since = 0;
  let room: THREE.Object3D | null = null, shown = 0, open = false;
  const held = new HeldBack(ctx.renderer), seen = new WeakSet<Residence>();
  let reading: Generator<void, void> | null = null, last = 0;
  const dishes = new Dishes(ctx);
  const busy = () => !!ctx.services.homes?.busy;
  sweepDishes = () => { if (ctx.time - last > 1) dishes.clear(); };

  function* ahead(): Generator<Residence | void, void> {
    while (left.length) {
      const p = ctx.services.player?.position;
      const far = ({ e, s }: (typeof left)[number]) => (s === on ? -2 : e.here ? -1 : p ? Math.hypot(p.x - e.spec.origin[0], p.z - e.spec.origin[2]) : 0);
      const next = left.reduce((m, q) => (far(q) < far(m) ? q : m));
      left.splice(left.indexOf(next), 1);
      let r: Residence | null = null;
      try { r = yield* residence(next.e.entry.id, next.e.spec, next.e.entry.extra, next.s, () => next.e.interiorOf(next.s)); } catch (err) { console.warn('[homes]', err); }
      made.set(next.s, r);
      if (r) yield r; else yield;
    }
  }

  life.house({
    here() {
      const R = here(), e = R && estates.find((q) => q.here && q.active);
      const dt = Math.max(0, ctx.time - last);
      last = ctx.time;
      if (R && e) dishes.update(drawnOn.get(R)!.dishes(), e.group ?? e.interiorOf(e.here!.s)!, (r) => e.lampsOn !== false && (!e.hifiModel || circuitsOf(e.spec).litIn(r, true)), dt);
      else dishes.clear();
      return R;
    },
    ahead: ahead(),
    quiet: () => ctx.time >= START && !busy() && ctx.time - since >= QUIET,
  });

  function read(R: Residence, root: THREE.Object3D) {
    if (seen.has(R)) return true;
    reading ??= drawnOn.get(R)?.read(root) ?? null;
    const end = performance.now() + SLICE;
    try { while (reading && !reading.next().done) if (performance.now() >= end) return false; } catch (err) { console.warn('[homes]', err); }
    reading = null; seen.add(R);
    return true;
  }

  function here() {
    let e: Estate | null = null;
    for (const q of estates) if (q.here && q.active) { e = q; break; }
    const s = e ? e.here!.s : null;
    if (s !== on) { on = s; since = ctx.time; room = null; }
    const part = e && s ? e.interiorOf(s) : null, now = part && inScene(part) ? part : null;
    if (now !== room) { room = now; shown = ctx.time; open = false; reading = null; held.forget(); }
    if (!s) return null;
    if (busy()) {
      if (ctx.time - since < SETTLE) since = ctx.time;
      if (!open && ctx.time - shown < SETTLE) shown = ctx.time;
    }
    if (!now) return null;
    const R = made.get(s) ?? null;
    if (!open) {
      const t = ctx.time - shown;
      if (t < SETTLE || (t < PATIENCE && held.holds(now))) { if (R && !busy()) read(R, now); return null; }
      open = true; held.forget();
    }
    return R && read(R, now) ? R : null;
  }
}
