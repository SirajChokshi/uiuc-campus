import { addOwnPassenger, borrowed, removeOwnPassenger } from '../../../core/peaceful-borrow/borrow.ts';
import * as THREE from 'three';
import { carriedAcross, stopAcross } from '../../characters/animcarin/across.ts';
import type { Appearance, CabinHold, CabinSpace, SeatPrep } from '../../characters/api.ts';
import type { VehicleKind } from '../api.ts';
import { frontOfCoupe } from '../bugseat/twodoor.ts';
import { climbsOut } from '../entry-cast/stepoff.ts';
import { layoutFor, seatIndex, standing } from '../dooranim/layout.ts';
import type { P3 } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { withinReach } from '../../characters/animcarinb/reach.ts';
import { SPECS } from '../specs.ts';
import type { Car } from '../vehicle.ts';
import type { Cabin, CabinSeat, SeatBoarding, SeatName, SeatRole, SeatWish } from './api.ts';
import { driverSpot } from './drive-sight.ts';
import { helmOfCar } from './helm.ts';
import { builtInLayout, type Layout } from './layout.ts';
import { Away, spent } from './away.ts';
import { measure, merge, type Hints, type SeatSpot } from './measure.ts';

const PIVOT = 0.4;
const STAND = 0.55;

interface Surveyed { spaces: (CabinSpace | undefined)[];
  fine: (boolean | undefined)[]; failed: (boolean | undefined)[]; coming: ({ soon: (rank: number) => void; then: ((was?: CabinSpace) => void)[] } | undefined)[] }
interface Kept extends Surveyed { layout: Layout; spots: SeatSpot[]; seats: CabinSeat[]; walk?: { of: CabinSeat[]; seats: CabinSeat[] } }
const surveys = new Map<string, Surveyed>();

const kept = new WeakMap<Model, Kept>(), stock = new Map<VehicleKind, Layout>();

function of(m: Model): Kept {
  let k = kept.get(m);
  if (k && k.spots !== k.layout.seats) { k.spots = k.layout.seats; k.seats = describe(m, k.layout); }
  if (!k) {
    let layout = m.cabin;
    const kind = Object.hasOwn(SPECS, m.key) ? m.key as VehicleKind : null;
    if (!layout) {
      if (kind && !stock.has(kind)) stock.set(kind, builtInLayout(kind));
      layout = (kind && stock.get(kind)) || { seats: [{ at: m.surface, yaw: 0, driver: true, name: 'driver' }] };
    }
    const id = m.cabin ? `${m.key}|${JSON.stringify([layout.seats, layout.eye, m.spec.w, (m.lods[1] ?? m.lods[0]).map((q) => q.geo.index?.count)])}` : '';
    let survey = id ? surveys.get(id) : undefined;
    if (!survey) { survey = { spaces: [], fine: [], failed: [], coming: [] }; if (id) surveys.set(id, survey); }
    kept.set(m, (k = { ...survey, layout, spots: layout.seats, seats: describe(m, layout) }));
  }
  return k;
}

function describe(m: Model, l: Layout): CabinSeat[] {
  const d = l.seats[0], bus = !!l.common, out = m.spec.w / 2 + STAND, kerb = d.at[0] > 0.05 ? -1 : 1;
  return l.seats.map((s, index) => {
    const [x, y, z] = s.at, rear = !!index && (s.row !== undefined ? s.row > 0 : z - d.at[2] > 0.4 || !!s.yaw), side = s.exit ? Math.sign(s.exit[0]) : bus && index ? 1 : Math.abs(x) > 0.15 ? Math.sign(x) : kerb;
    const door = s.exit ? { x: side * Math.max(Math.abs(s.exit[0]), 0.9), z: s.exit[2] } : bus && index ? { x: out, z: -m.spec.l / 2 + 1.5 } : { x: side * out, z: Math.max(-m.spec.l / 2, Math.min(m.spec.l / 2, z)) };
    return { name: s.name ?? (index ? index - 1 : 'driver'), index, at: { x, y, z }, yaw: s.yaw, rear, side: side > 0 ? 'right' : 'left', door };
  });
}

const windows = new WeakMap<Part[], boolean>();
export function seeThrough(m: Model) {
  if (m.glazed) return true;
  const parts = m.lods[0];
  let g = windows.get(parts);
  if (g === undefined) windows.set(parts, (g = parts.some((q) => q.glass)));
  return g;
}

export const spotsOf = (m: Model): readonly SeatSpot[] => of(m).layout.seats;

const coarse = (m: Model) => m.lods[0] === m.lods[1];
const done = (k: Surveyed, m: Model, i: number) => !!k.spaces[i] && (!!k.fine[i] || coarse(m));

export function spaceOf(m: Model, i: number): CabinSpace {
  const k = of(m), had = k.spaces[i];
  if (had && done(k, m, i)) return had;
  const now = measure(m.lods[0], k.layout.seats[i], i, hints(m, k, i));
  k.fine[i] = !coarse(m);
  return (k.spaces[i] = had ? merge(had, now) : now);
}

function hints(m: Model, k: Kept, i: number): Hints {
  const s: SeatSpot = k.layout.seats[i], base = k.layout.seats[0].at;
  const rel = (p: readonly number[]): P3 => [p[0] - s.at[0], p[1] - s.at[1], p[2] - s.at[2]];
  const w = i ? undefined : k.layout.wheel, eye = k.layout.eye;
  return {
    half: m.spec.w / 2, heavy: m.spec.mass > 2500 || m.spec.name === SPECS.van.name, rear: k.seats[i].rear, wheel: w && { ...w, at: rel(w.at) },
    eye: eye && (!k.seats[i].rear ? rel([eye[0] - base[0] + s.at[0], eye[1] - base[1] + s.at[1], eye[2] - base[2] + s.at[2]]) : undefined),
  };
}
const fresh = (m: Model, i: number) => { const k = kept.get(m); return !!k && done(k, m, i); };

export const stats = { measured: 0, ms: 0, worst: 0 };
let busy = false;
const tally = (ms: number) => { stats.measured++; stats.ms += ms; stats.worst = Math.max(stats.worst, ms); };
export const background: { away: Away | null | undefined; spent: typeof spent } = { away: undefined, spent };
const away = () => {
  if (background.away === undefined) background.away = Away.start();
  return background.away?.lost ? null : background.away;
};

function later(A: Away, m: Model, i: number, rank: number, then?: (was?: CabinSpace) => void) {
  if (fresh(m, i)) { then?.(); return; }
  const k = of(m), c = k.coming[i];
  if (k.failed[i]) return;
  if (c) { c.soon(rank); if (then) c.then.push(then); return; }
  const parts = m.lods[0], fine = !coarse(m), job = { soon: (_: number) => {}, then: then ? [then] : [] };
  k.coming[i] = job;
  job.soon = A.order(parts, k.layout.seats[i], i, hints(m, k, i), rank, () => k.spaces[i], (s, ms) => {
    k.coming[i] = undefined;
    if (!s) { if (!A.lost) { k.failed[i] = true; console.warn(`vehicles: cannot measure seat ${i} of ${m.key}`); } return; }
    const was = k.spaces[i];
    k.spaces[i] = s; k.fine[i] = fine; tally(ms);
    for (const f of job.then) f(was);
  });
}

function budgeted(m: Model, i: number, urgent: boolean): CabinSpace | undefined {
  if (fresh(m, i)) return kept.get(m)!.spaces[i]!;
  const A = away();
  if (A) { later(A, m, i, urgent ? 0 : 1); return kept.get(m)!.spaces[i]; }
  if (busy && !urgent) return undefined;
  const t = performance.now(), s = spaceOf(m, i), dt = performance.now() - t;
  busy = true; tally(dt);
  return s;
}

export function chooseSeat(seats: readonly CabinSeat[], role: SeatRole, used: (s: CabinSeat) => boolean, near = 0): CabinSeat | null {
  const free = seats.filter((s) => s.index > 0 && !used(s));
  if (!free.length) return null;
  switch (role) {
    case 'companion': return free[0];
    case 'fare':
    case 'custody': {
      const up = role === 'fare' ? frontOfCoupe(seats, free) : null;
      if (up) return up;
      const back = free.filter((s) => s.rear);
      if (!back.length) return free[0];
      const row = back.filter((s) => Math.abs(s.at.z - back[0].at.z) < 0.4);
      const across = (s: CabinSeat) => (near && (s.side === 'right' ? 1 : -1) !== near ? 1 : 0);
      return row.reduce((a, b) => (across(b) < across(a) || (across(b) === across(a) && !!a.yaw && !b.yaw) ? b : a));
    }
    default: { const never: never = role; throw new Error(`unknown seat role ${never}`); }
  }
}

const A = new THREE.Matrix4(), B = new THREE.Matrix4(), C = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3();

interface Hold extends CabinHold {
  cabin: CarCabin; index: number; model: Model;
  how: 'placed' | 'loose' | 'guess'; who?: object; x: number; z: number; sliding?: boolean;
}
interface Claim { role: SeatRole; seat: CabinSeat | null; model: Model; near: number }
interface Move { seat: SeatName; leaving: boolean; seconds: number; elapsed: number; seen: number }
type Way = { side: 'left' | 'right'; outside: { x: number; z: number }; seat?: { z: number }; row?: number };
interface Doored {
  doorFor?(at: SeatName | { x: number; z: number }): Way | null;
  doors?: unknown;
}
type Swings = { use?(at: SeatName | { x: number; z: number }, o: { entering: boolean; seconds: number; clip: boolean; body?: THREE.Object3D; sound: boolean }): unknown };

let lift = 0.47;
const holds = new WeakMap<THREE.Object3D, Hold>();
const byObject = new WeakMap<THREE.Object3D, CarCabin>();
const made = new WeakMap<Car, CarCabin>();

export function cabinOf(v: Car): CarCabin | undefined {
  if (v.spec.two || v.model.anim !== 'drive') return undefined;
  let c = made.get(v);
  if (!c) { made.set(v, (c = new CarCabin(v))); byObject.set(v.object, c); }
  if (v.rear && !byObject.has(v.rear)) byObject.set(v.rear, c);
  return c;
}

function towards(s: CabinSeat, d: Way | null): CabinSeat {
  if (!d) return s;
  return { ...s, side: d.side, door: { x: d.outside.x, z: d.outside.z, own: d.row === undefined ? undefined : d.row > 0 === s.rear && (!d.seat || Math.abs(d.seat.z - s.at.z) < 0.45) } };
}

const hold = (cabin: CarCabin, index: number, how: Hold['how'], x = 0, z = 0): Hold => ({ cabin, index, how, model: cabin.car.model, x, z, space: null, toBody: new THREE.Matrix4(), steer: 0, wait: false, carrier: cabin.car });

export class CarCabin implements Cabin {
  readonly car: Car;
  private claims = new Map<object, Claim>();
  private moves: Move[] = [];
  partner: Appearance | null = null;
  constructor(car: Car) { this.car = car; }

  private walk: { of: CabinSeat[]; seats: CabinSeat[] } | null = null;
  get seats() {
    const m = this.car.model, k = of(m), all = k.seats, car = this.car as Car & Doored;
    if (typeof car.doorFor !== 'function') return all;
    if (car.leaves === undefined) {
      if (this.walk?.of !== all) this.walk = { of: all, seats: all.map((s) => towards(s, car.doorFor!(this.aim(s)))) };
      return this.walk.seats;
    }
    if (k.walk?.of !== all) {
      const L = layoutFor(m, car.kind);
      k.walk = { of: all, seats: all.map((s) => {
        const d = L.doors[seatIndex(L, m, this.aim(s))];
        if (!d) return s;
        const [x, z] = standing(d);
        return towards(s, { side: d.side < 0 ? 'left' : 'right', outside: { x, z }, seat: { z: d.seat[2] }, row: d.row });
      }) };
    }
    return k.walk.seats;
  }
  private aim(s: CabinSeat) { const q = of(this.car.model).layout.seats[s.index]; return q && (q.row !== undefined || q.exit) ? s.name : s.at; }
  private toward(w?: SeatWish) {
    if (!w?.from) return 0;
    const o = this.car.position, yaw = this.car.yaw, x = (w.from.x - o.x) * Math.cos(yaw) - (w.from.z - o.z) * Math.sin(yaw);
    return Math.abs(x) > 0.4 ? Math.sign(x) : 0;
  }
  private free(role: SeatRole, near: number) {
    return chooseSeat(this.seats, role, (s) => { for (const c of this.claims.values()) if (c.seat?.index === s.index) return true; return false; }, near);
  }
  private sync() {
    for (const c of this.claims.values()) if (c.model !== this.car.model) c.seat = null;
    for (const c of this.claims.values()) if (c.model !== this.car.model) { c.model = this.car.model; c.seat = this.free(c.role, c.near); }
  }
  pick(role: SeatRole = 'companion', wish?: SeatWish) { this.sync(); return this.free(role, this.toward(wish)); }
  get claimed() { return this.claims.values(); }
  claim(who: object, role: SeatRole = 'companion', wish?: SeatWish) {
    this.sync();
    let c = this.claims.get(who);
    if (!c) {
      if (this.car.driver === 'player' && borrowed(this.car)) addOwnPassenger(this.car, who);
      const near = this.toward(wish); this.claims.set(who, (c = { role, near, model: this.car.model, seat: this.free(role, near) }));
      if (c.seat && prep) anticipate(this.car, c.seat.index, 1, true, true);
    }
    return c.seat;
  }
  release(who: object) { this.claims.delete(who); removeOwnPassenger(this.car, who); }
  shift(who: object, seat: CabinSeat) {
    this.sync();
    const c = this.claims.get(who), s = this.seats[seat.index];
    if (!c || !s?.index) return false;
    for (const o of this.claims.values()) if (o !== c && o.seat?.index === s.index) return false;
    c.seat = s; c.near = s.side === 'right' ? 1 : -1;
    if (prep) anticipate(this.car, s.index, 0, true, true);
    return true;
  }
  driver() {
    const m = this.car.model;
    return driverSpot(this.car, of(m).layout, budgeted(m, 0, true), helmOfCar(this.car).turned);
  }
  find(name: SeatName) { return this.seats.find((s) => s.name === name) ?? null; }
  doorAt(seat: CabinSeat, out = 0) {
    const o = this.car.position, c = Math.cos(this.car.yaw), s = Math.sin(this.car.yaw), x = seat.door.x + Math.sign(seat.door.x) * out, z = seat.door.z;
    return { x: o.x + x * c + z * s, y: o.y, z: o.z - x * s + z * c };
  }
  sit(body: THREE.Object3D, seat: CabinSeat, o: { who?: object; keep?: boolean; mirror?: boolean; sliding?: boolean } = {}) {
    const v = this.car, h = hold(this, seat.index, o.keep ? 'loose' : 'placed');
    body.userData.borrowWho = o.who; body.userData.borrowDriver = seat.index === 0;
    h.who = o.who; h.mirror = o.mirror; h.sliding = o.sliding; holds.set(body, h); stopAcross(body);
    if (o.keep) return;
    const back = !!v.rear && !!v.trailer && seat.at.z > v.trailer.joint.z, to = back ? v.rear! : v.object;
    if (body.parent !== to) to.add(body);
    body.rotation.set(0, seat.yaw, 0);
    body.position.set(seat.at.x, seat.at.y - lift, seat.at.z);
  }
  get boarding(): readonly SeatBoarding[] {
    if (this.moves.length) { const now = performance.now(); this.moves = this.moves.filter((q) => now - q.seen < q.seconds * 1000 + 1000); }
    return this.moves;
  }
  board(seat: CabinSeat, leaving: boolean, seconds: number, clip?: { body: THREE.Object3D }) {
    const q: Move = { seat: seat.name, leaving, seconds, elapsed: 0, seen: performance.now() };
    this.moves = [...this.boarding.filter((o) => o.seat !== q.seat) as Move[], q];
    if (leaving && clip?.body) climbsOut(clip.body);
    const swings = (this.car as Car & Doored).doors as Swings | undefined;
    if (typeof swings?.use === 'function') swings.use(this.aim(seat), { entering: !leaving, seconds, clip: !!clip, body: clip?.body, sound: false });
    return (t: number) => { q.elapsed = t; q.seen = performance.now(); if (t >= seconds) this.moves = this.moves.filter((o) => o !== q); };
  }
}

function nearestSeat(c: CarCabin, x: number, y: number, z: number, driver: boolean) {
  const list = c.seats;
  let best = -1, gap = Infinity;
  for (const s of list) {
    const d = Math.hypot(s.at.x - x, (s.at.z - z) * 0.8) + Math.max(0, Math.abs(s.at.y - y) - 0.3);
    if (d < gap) { gap = d; best = s.index; }
  }
  if (best === 0 && driver) return 0;
  return gap < 0.65 ? best : -1;
}

function guess(c: CarCabin, body: THREE.Object3D): Hold {
  if (body === c.car.rider?.object) return hold(c, 0, 'placed');
  const { x, y, z } = body.position;
  return hold(c, nearestSeat(c, x, y + lift, z, true), 'guess', x, z);
}

function loose(c: CarCabin, e: ArrayLike<number>, reach: number, only = -1, climbing = false) {
  const v = c.car;
  if (!v.alive || Math.abs(v.position.x - e[12]) > v.spec.l + 1 || Math.abs(v.position.z - e[14]) > v.spec.l + 1) return null;
  v.object.updateWorldMatrix(true, false);
  p.set(e[12], e[13], e[14]).applyMatrix4(A.copy(v.object.matrixWorld).invert());
  let best = -1, gap = reach;
  for (const s of c.seats) {
    if (only >= 0 && s.index !== only) continue;
    const d = Math.hypot(s.at.x - p.x, s.at.z - p.z);
    if (d < gap && withinReach(s.at.y, p.y, lift, climbing)) { gap = d; best = s.index; }
  }
  return best < 0 ? null : { index: best, gap };
}

function drawn(v: Car, z: number, out: THREE.Matrix4) {
  out.makeRotationFromEuler(E.set(v.pitch, 0, v.roll, 'YXZ'));
  out.elements[13] = v.heave + PIVOT * (1 - out.elements[5]);
  return v.trailer && z > v.trailer.joint.z ? out.premultiply(v.trailer.matrix(C, 1)) : out;
}

export function seatFinder(cars: () => readonly Car[], seatLift: number) {
  lift = seatLift;
  return (body: THREE.Object3D, known: CabinHold | null): CabinHold | null => {
    const parent = body.parent;
    if (!parent) return null;
    let under = byObject.get(parent);
    if (!under && (parent.name.startsWith('vehicle_') || parent.name === 'body_rear')) {
      const v = cars().find((q) => q.object === parent || q.rear === parent);
      if (v) under = cabinOf(v);
    }
    const e = body.matrixWorld.elements;
    let h = holds.get(body);
    if (h && (!h.cabin.car.alive || (under && under !== h.cabin) || (!under && (h.how === 'placed' || !loose(h.cabin, e, h.how === 'loose' || known === h ? 3 : 1.5, h.index, h.how === 'loose'))))) h = undefined;
    else if (h && under && h.how === 'guess' && Math.abs(h.x - body.position.x) + Math.abs(h.z - body.position.z) > (h.index ? 0.4 : 2.5)) h = undefined;
    if (!h) {
      if (under) h = guess(under, body);
      else {
        let gap = 0.45;
        for (const v of cars()) {
          if (v.spec.two || Math.abs(v.position.x - e[12]) > v.spec.l + 1 || Math.abs(v.position.z - e[14]) > v.spec.l + 1) continue;
          const c = cabinOf(v), hit = c && loose(c, e, gap);
          if (hit) { gap = hit.gap; h = hold(c!, hit.index, 'guess', p.x, p.z); }
        }
      }
      if (!h) { holds.delete(body); return null; }
      holds.set(body, h);
    }
    const c = h.cabin, v = c.car, m = v.model;
    if (h.model !== m) {
      if (h.index) {
        if (h.who) h.index = c.claim(h.who)?.index ?? -1;
        else if (h.how === 'guess') h.index = nearestSeat(c, h.x, m.surface[1], h.z, false);
        else if (h.index >= c.seats.length) h.index = -1;
      }
      h.model = m;
    }
    const s = c.seats[h.index];
    h.wait = false; h.space = null;
    if (!s) return h;
    const space = budgeted(m, h.index, v.driver === 'player' || v === mine || h.how === 'loose');
    if (!space) { if (kept.get(m)?.failed[h.index]) return null; h.wait = true; return h; }
    h.space = space; h.steer = h.index ? 0 : v.steer;
    h.helm = h.index || kept.get(m)?.layout.rim !== true ? undefined : helmOfCar(v);
    A.makeRotationY(s.yaw).setPosition(h.sliding ? body.position.x : s.at.x + carriedAcross(body), s.at.y, s.at.z);
    drawn(v, s.at.z, B).multiply(A);
    v.object.updateWorldMatrix(true, false);
    h.toBody.copy(body.matrixWorld).invert().multiply(v.object.matrixWorld).multiply(B);
    return h;
  };
}

let mine: Car | null = null;
export function beginFrame(car: Car | null, cars?: readonly Car[], ctx?: Scene) {
  busy = false; mine = car;
  if (!cars || !ctx?.services.characters?.prepareSeat) return;
  const t = performance.now(), was = spent.ms;
  look(cars, car, ctx);
  spent.ms = was + performance.now() - t;
}

interface Scene { camera: { position: { x: number; z: number } }; services: { characters?: { prepareSeat?: SeatPrep }; player?: { position: { x: number; z: number } } } }
let prep: SeatPrep | undefined, frames = 0, count = 0, last: Car | null = null, focus: Car | null = null, focusOn: Model | null = null, focusFine = false;
const ready = new WeakMap<Car, { m: Model; fine: boolean; level: number }>();

function anticipate(v: Car, i: number, rank: number, hero: boolean, close: boolean) {
  const A = away(), m = v.model;
  if (!A) return;
  later(A, m, i, rank, (was) => { const k = kept.get(m)!, space = k.spaces[i]; if (space && prep) prep({ space, holder: v.object, hero, close, rough: !k.fine[i], was }); });
}

function look(cars: readonly Car[], car: Car | null, ctx: Scene) {
  prep = ctx.services.characters!.prepareSeat;
  background.away?.frame();
  const moved = focus && (focus.model !== focusOn || coarse(focus.model) === focusFine);
  if (++frames % 10 && cars.length === count && car === last && !moved) return;
  count = cars.length; last = car;
  if (!away()) return;
  const eye = ctx.camera.position, foot = ctx.services.player?.position ?? eye;
  const off = (v: Car) => Math.min(Math.hypot(v.position.x - foot.x, v.position.z - foot.z), Math.hypot(v.position.x - eye.x, v.position.z - eye.z));
  const cabins: [Car, number][] = [];
  let near = car, gap = 18;
  for (const v of cars) {
    if (v.spec.two || v.waiting || v.model.anim !== 'drive' || v === car) continue;
    const d = off(v);
    if (!car && d < gap) { gap = d; near = v; }
    if (d < 80) cabins.push([v, d]);
  }
  focus = near; focusOn = near?.model ?? null; focusFine = !!focusOn && !coarse(focusOn);
  if (near) plan(near, 3, car ? 1 : 10);
  for (const [v, d] of cabins) {
    if (v === near) continue;
    if (v.driver !== 'none' && !v.unoccupied) plan(v, 1, 40 + d);
    else if (!car && d < 18) plan(v, 2, 20 + d);
  }
}

function plan(v: Car, level: number, rank: number) {
  const m = v.model, was = ready.get(v), fine = !coarse(m);
  if (m.anim !== 'drive' || v.spec.two || (was && was.m === m && (was.fine || !fine) && was.level >= level)) return;
  if (m.stream?.state === 'loading' && level < 3) return;
  ready.set(v, { m, fine, level });
  if (!seeThrough(m) && (level < 3 || fine || !m.stream || m.stream.state === 'failed')) return;
  anticipate(v, 0, rank, (level > 1 && v.driver === 'none') || v.driver === 'player', level === 3);
  if (level < 3) return;
  const seats = of(m).seats, fares = [-1, 1].map((side) => chooseSeat(seats, 'fare', () => false, side)?.index), pick = new Set(seats.slice(1, 4).map((s) => s.index));
  for (const i of fares) if (i) pick.add(i);
  let n = 0;
  for (const i of pick) anticipate(v, i, rank + 1 + n++, fares.includes(i), true);
}
