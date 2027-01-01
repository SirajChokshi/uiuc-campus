import { crewMoves, crewOut, crewPace, crewRate, crewSide, crewYaw } from '../entry-yieldpush/climb.ts';
import { mayHarm, refuseBy } from '../peaceful-impact/block.ts';
import { lendLeaving } from '../entry-choose/leaving.ts';
import { afterTone } from '../entry-after/lines.ts';
import { heavyLines } from '../entry-riders/heavyLines.ts';
import { staged, standsGround } from '../entry-after/scene.ts';
import { cornered } from '../entry-seats/cornered.ts';
import { aftermath } from '../carin/after.ts';
import { jacking, keepPlan, keptPlan } from '../carin/state.ts';
import { alarmTaken } from '../entry-alarm/alarm.ts';
import { planNow } from '../entry-alarm/plan.ts';
import { Vector3 } from 'three';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { standClear, stepAside } from '../../characters/animcarin/swing.ts';
import { byBusDoor } from '../njack/busdoor.ts';
import { busPlaced, busStep, leavesBus } from '../entry-slide/bustheft.ts';
import { CRASH_REACH, squeezeOut } from '../entry-riders/crash.ts';
import { cabDrop, standOffTruck, truckCab } from '../entry-riders/trucks.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { takenSide, walksUp } from '../entry-cover/reach.ts';
import { alsoHauls } from '../carin/cover.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';
import { coverLetsBe } from '../peaceful-cover/borrowed.ts';
import { jackPace, jackPlan, jackRoom, jackUp, jackYaw } from '../../characters/climb/jack/jack.ts';
import { truckPace, truckRoom, truckSide, truckUp, truckYaw } from '../entry-strain/takeover.ts';
import { untilRobbed } from '../njack/robbed.ts';
import { seatClimber, slideAcross } from '../../characters/animcarinb/across.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { DoorSide } from '../api.ts';
import { bodyFor, driverOf, driverRole, noteWalker, occupantOf, ownerOf, personOf, seatDriver, seenPerson, walkerOf, type Person, onFoot } from '../occupant.ts';
import { atCar, backTo, struckEnd } from '../njack/damage.ts';
import type { CabinSeat } from '../cabinfit/api.ts';
import { refuge, streetAt } from '../njack/refuge.ts';
import { besideDriver } from '../bugseat/passengers.ts';
import type { Car } from '../vehicle.ts';
import { calmOwners } from '../../traffic/peaceful-chase/temper.ts';
import { Departures } from './depart.ts';
import { inHaste, leaveAlone, nearDoor } from '../entry-hands/grip.ts';
import type { Errand, Owners } from '../ncrowd/api.ts';
import type { Doors } from './doors.ts';
import type { Ground } from './ground.ts';
import { heed, keepHeed } from '../njack/heed.ts';
import { clamp, ease } from './rules.ts';
import { climbStep, hurry } from '../njack/hurry.ts';
import { frame, spot, upness } from './state.ts';
import { toneOf } from '../njack/tone.ts';
import { calmDrivers } from '../../traffic/peaceful-rage/rage.ts';

const JACKED = ['Hey! That\'s my car!', 'I just got my parking permit!', 'Seriously? Take the bus!', 'My laptop is in there!', 'I have a midterm in ten minutes!', 'Come on, I just washed it!', 'You can\'t just do that!'];
const JACKED_HEAVY = ['I\'m calling dispatch!', 'My whole route is in that thing!', 'That\'s company property!'];
const CHASE = ['Come back here!', 'Stop that car!', 'Hey! I\'m calling this in!'];
const AFTER = ['You\'re paying for the touch-up!', 'Don\'t you go anywhere!', 'I have your plate number.'];
const SHAKEN = ['My bumper!', 'Do you even look where you\'re going?', 'Unbelievable.', 'I need your insurance!', 'Who taught you to drive?'];
const OWN_FAULT = ['Oh, come on. Come on!', 'There goes my deposit.', 'This is going to be expensive.'];
const FLEE = ['That\'s not supposed to smoke!', 'Everybody back!', 'Nope, I\'m out!'];
const BACK = ['Finally. I\'m out of here.', 'Okay. Okay. Time to go.', 'It still runs. Mostly.', 'I\'m locking the doors this time.', 'Home. Right now.'];
const SHRUG = ['Fine. I needed the steps anyway.', 'Well, there goes my afternoon.', 'Guess I\'m walking now.', 'At least the radio worked.'];

const REGRET = 14;
const STAY = 30, UNSEEN = 25, GONE = 130;
const SHARED_WAIT = 0.6;

interface Beat { dur: number; until?: () => boolean }
interface Door { at: V3; side: DoorSide; lx: number; lz: number }
interface Climb { c: Character; t: number; dur: number; door: Door; clip: Anim | null; rate: number; sx: number; sy: number; sz: number; back?: { x: number; z: number } }
const driverLook = occupantOf;
interface Driver {
  of: Car; look: Person; yaw: number;
  a: Actor | null; climb: Climb | null;
  swap: number;
  script: (d: Driver) => Generator<Beat>; run: Generator<Beat> | null; beat: Beat | null; t: number;
  age: number;
  rattled: boolean;
  stolen: boolean;
  idle: boolean;
  home: 'no' | 'going' | 'never';
  calm?: boolean; errand?: Errand;
}

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = (p: V3): V3 => ({ x: p.x, y: p.y, z: p.z });
const eye = new Vector3();

export function clipOr(ctx: Ctx, name: Anim, fallback: Anim): Anim { return ctx.services.characters?.clipInfo?.(name) ? name : fallback; }

export class People implements Owners {
  private ctx: Ctx; private ground: Ground; private rng: () => number; private doors: Doors;
  private list: Driver[] = [];
  readonly departures: Departures;
  private said = new Set<string>();

  constructor(ctx: Ctx, ground: Ground, rng: () => number, doors: Doors, kept: (v: Car) => boolean = () => false) {
    this.ctx = ctx; this.ground = ground; this.rng = rng; this.doors = doors;
    calmDrivers(this);
    lendLeaving(ctx, (v, side, by) => {
      if (!this.ready || this.list.some((d) => d.of === v && d.age < 20 && d.home !== 'never') || v.depth || upness(v) <= 0.8 || gap(v.position, this.me.position) >= 28) return null;
      const { clip, o, exact, found, shared } = this.passage(v, side, 'car_exit', by, true);
      return o && clip && exact && found && !shared && found.lx === exact[0] && found.lz === exact[1] && Math.abs(found.lz) < v.spec.l / 2 ? found.at.y : null;
    });
    this.departures = new Departures(ctx, (v) => !this.watched(v.position, 260), kept);
  }

  get count() { return this.list.length; }
  get busy() { return this.list.length > 0 || this.departures.list.length > 0; }
  get ready() { return !!this.ctx.services.pedestrians?.spawnActor; }
  private get me() { return this.ctx.services.player; }
  private pick<T>(a: T[]) { return a[Math.floor(this.rng() * a.length) % a.length]; }
  private line(a: string[]) {
    let fresh = a.filter((q) => !this.said.has(q));
    if (!fresh.length) { const last = [...this.said].pop(); for (const q of a) this.said.delete(q); fresh = a.filter((q) => q !== last); }
    const q = this.pick(fresh);
    this.said.add(q);
    return q;
  }
  private clear(a: V3, b: V3) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    return d < 0.05 || !this.ctx.physics.raycast({ x: a.x, y: a.y + 1, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.4, GROUP.static | GROUP.prop | GROUP.vehicle);
  }

  private door(v: Car, side: number, avoid: V3 | null, only?: [number, number]): Door | null {
    const out = v.spec.w / 2 + 0.65, along = clamp(v.seat.z, -v.spec.l / 2 + 0.5, v.spec.l / 2), end = v.spec.l / 2 + 0.9;
    const tries: [number, number][] = only ? [only] : [[side * out, along], [side * out, along + 1.3], [-side * out, along + 1.2], [-side * out, along], [side * out, end - 0.4], [0, end], [0, -end]];
    for (const [lx, lz] of tries) {
      const at = spot(v, lx, 0, lz);
      at.y = this.ground.y(at.x, at.z, v.position.y);
      if (Math.abs(at.y - v.position.y) > 1.5 || (avoid && gap(at, avoid) < 1.1) || this.ctx.geo.buildingAt(at.x, at.z)) continue;
      const hw = v.spec.w / 2 + 0.1, hl = v.spec.l / 2 + 0.1, edge = { ...spot(v, clamp(lx, -hw, hw), 0, clamp(lz, -hl, hl)), y: at.y };
      if (this.clear(edge, at)) return { at, side: lx > 0.01 ? 'right' : 'left', lx, lz };
    }
    return null;
  }

  private spawn(v: Car, side: number, avoid: V3 | null, pace: number, script: (d: Driver) => Generator<Beat>, robbed = false, reach = 28) {
    if (robbed && coverTheftOff()) return;
    if (!this.ready || this.list.some((d) => d.of === v && d.age < 20 && d.home !== 'never')) return;
    const C = this.ctx.services.characters, { anim: out, clip, o: origin, exact, seat, flip, found, shared, doored } = this.passage(v, side, 'car_exit', avoid, robbed);
    const door = found ?? { at: spot(v, side * (v.spec.w / 2 + 1), 0, 0), side: side > 0 ? 'right' : 'left', lx: 99, lz: 99 };
    const d: Driver = { of: v, look: driverOf(C, v), yaw: v.yaw, a: null, climb: null, swap: 0, script, run: null, beat: null, t: 0, age: 0, rattled: false, stolen: false, idle: false, home: 'no' };
    const close = gap(v.position, this.me.position) < reach;
    if (C && origin && clip && door.lx !== 99 && Math.abs(door.lz) < v.spec.l / 2 && (!doored || door.lx === exact?.[0]) && close && upness(v) > 0.8 && !v.depth) {
      const c = this.climber(d), real = !!exact && door.lx === exact[0] && door.lz === exact[1];
      const dur = clamp(clip.duration, 0.8, 2) * pace;
      d.climb = { c, t: shared ? -SHARED_WAIT : 0, dur, door, clip: real ? out : null, rate: real ? clip.duration / dur : 1, sx: origin[0], sy: origin[1], sz: origin[2] };
      c.play('drive', 0); c.update(0.5);
      (avoid ? this.ctx.scene : v.object).add(c.object);
      if (seat) seatClimber(v.cabin, c.object, seat, origin, C.seatOffset?.('drive'), flip);
      this.pose(d, d.climb);
      if (robbed) leaveAlone(c.object); else if (pace < 1) inHaste(c.object);
      this.doors.swing(v, door.side, real ? dur : dur + 0.3, { entering: false, clip: real, skipped: d.climb.t, body: c.object });
    } else if (robbed && close && (d.climb = leavesBus(v, d.look))) {
      d.look = seenPerson(C, d.climb.c, d.look, d.look.role, true);
    } else {
      this.take(d, door.at);
      if (!d.a) return;
      if (found && close && doored) this.doors.swing(v, door.side, 0.8, { entering: false });
    }
    this.list.push(d);
    return d;
  }

  private way(v: Car, side: number, base: 'car_enter' | 'car_exit') {
    const C = this.ctx.services.characters, o = this.origin(v), cab = v.cabin, home = cab?.seats[0], off = C?.seatOffset?.('drive');
    const plain = cab && off && (v.spec.l < 8 || truckCab(v) || (base === 'car_exit' && keptPlan(v) && alsoHauls(v) && walksUp(this.ctx))) ? C?.clipInfo?.(base) : null;
    if (cab && home && off && plain?.door) {
      const beside = cab.seats.find((s) => !s.rear && !s.yaw && s.at.x * side > 0.2), q = beside ?? home;
      const x = !beside && home.at.x * side < -0.2 ? -home.at.x : q.at.x, k = Math.sign(plain.door.x) === side ? 1 : -1;
      if (k > 0 || Math.abs(x) > 0.2) {
        const at = [x - off.x, q.at.y - off.y, q.at.z - off.z], e: [number, number] = [at[0] + plain.door.x * k, at[2] + plain.door.z]; standClear(v, at, e); standOffTruck(v, at, e, plain.door.x * k);
        return { anim: base as Anim, clip: plain as typeof plain | null | undefined, o: at as number[] | null, exact: e as [number, number] | undefined, seat: q as CabinSeat | undefined, flip: k < 0 };
      }
    }
    const other = `${base}_right` as Anim, mirror = side > 0 ? C?.clipInfo?.(other) : null;
    const anim: Anim = mirror?.door ? other : base, clip = mirror?.door ? mirror : C?.clipInfo?.(base);
    const exact: [number, number] | undefined = clip?.door && o && Math.sign(clip.door.x) === side && v.spec.l < 8 ? [o[0] + clip.door.x, o[2] + clip.door.z] : undefined;
    return { anim, clip, o, exact, seat: home, flip: false };
  }

  private passage(v: Car, side: number, base: 'car_enter' | 'car_exit', avoid: V3 | null, robbed = false) {
    const hinged = v.doorHinged, doored = hinged.left || hinged.right;
    const across = robbed && side * v.seat.x < 0 && besideDriver(v);
    if (across) side = -side;
    for (const s of [side, -side]) {
      if (!hinged[s > 0 ? 'right' : 'left']) continue;
      const way = this.way(v, s, base);
      let door = way.exact && this.door(v, s, robbed ? null : avoid, way.exact);
      if (!door && robbed && s === side && way.exact && base === 'car_exit') { const y = jackRoom(this.ctx, v, s) ?? truckRoom(v, s); if (y !== null) door = { at: { ...spot(v, way.exact[0], 0, way.exact[1]), y }, side: s > 0 ? 'right' : 'left', lx: way.exact[0], lz: way.exact[1] }; }
      if (door) return { ...way, found: door, shared: robbed && (across || s !== side), doored };
    }
    if (base === 'car_exit') for (const s of [side, -side]) {
      if (!hinged[s > 0 ? 'right' : 'left']) continue;
      const way = this.way(v, s, base), door = way.exact && squeezeOut(this.ctx, v, way.exact, robbed ? null : avoid, (x, z, y) => this.ground.y(x, z, y));
      if (door) return { ...way, exact: [door.lx, door.lz] as [number, number], found: door, shared: robbed && (across || s !== side), doored };
    }
    const way = this.way(v, side, base), door = way.exact && this.door(v, side, avoid, way.exact);
    const plain = { ...way, found: door || this.door(v, side, avoid), shared: false, doored };
    return base === 'car_exit' ? byBusDoor(v, plain, avoid, (s, by, at) => this.door(v, s, by, at)) : plain;
  }

  private pose(d: Driver, k: Climb) {
    if (busPlaced(k)) return;
    const v = d.of, at = clamp(k.t / k.dur, 0, 1), u = k.back ? 1 - at : at, o = k.c.object;
    o.visible = k.t >= 0;
    crewMoves(this.ctx, d, k);
    k.c.play(k.clip ?? (u < 0.4 ? 'drive' : 'idle'), 0);
    const shift = k.clip ? ease((u - 0.3) / 0.6) : ease(u / 0.8);
    const [ex, ez] = k.clip ? [k.sx, k.sz] : [k.door.lx, k.door.lz];
    const floor = k.door.at.y - v.position.y;
    o.position.set(k.sx + (ex - k.sx) * shift, k.sy + (floor - k.sy) * (k.clip && truckCab(v) ? cabDrop(1 - u) : shift), k.sz + (ez - k.sz) * shift);
    if (k.clip) stepAside(o.position, k.door, this.ctx.services.characters?.clipInfo?.(k.clip)?.door, u);
    if (k.back && k.clip) { const left = 1 - ease(at / 0.25); o.position.x += k.back.x * left; o.position.z += k.back.z * left; }
    const turn = k.clip ? 0 : -Math.sign(k.door.lx) * 1.1 * ease(u / 0.6);
    slideAcross(o, u); if (o.parent === v.object) { o.rotation.y = turn; return; }
    o.position.applyQuaternion(v.object.quaternion).add(v.position);
    o.rotation.y = v.yaw + turn;
  }

  private take(d: Driver, at: V3) {
    d.a = this.ctx.services.pedestrians?.spawnActor?.(at, d.yaw, { ...onFoot(d.look), anim: 'idle', greet: false, tone: afterTone(toneOf(FLEE, SHRUG)), onHit: (h) => { if (refuseBy(h.cause, undefined, 'roadlife')) return; if (h.byPlayer && !standsGround(d.a, h)) this.rattle(d); } }) ?? null;
    d.look = noteWalker(this.ctx.services.characters, d.a, d.look);
  }

  private climber(d: Driver) {
    const C = this.ctx.services.characters;
    if (d.a) d.look = walkerOf(C, d.a, d.look.role, d.look, true) ?? d.look;
    const c = bodyFor(C, d.look);
    d.look = seenPerson(C, c, d.look, d.look.role, true);
    return c;
  }

  jacked(v: Car, by: V3, taken?: DoorSide) {
    if (coverTheftOff()) return;
    taken = takenSide(this.ctx, v, by, taken);
    const line = this.line(heavyLines(v.kind)?.TAKEN ?? (v.spec.mass > 4000 ? JACKED_HEAVY : JACKED));
    const mood = this.rng(), side = taken ? (taken === 'left' ? 1 : -1) : -(Math.sign(frame(v, by.x, by.z)[0]) || 1);
    const plan = planNow(this.ctx, v, mood < 0.6, !!taken && side * (v.seat?.x || -1) > 0);
    cornered(plan, () => !!taken && this.passage(v, side, 'car_exit', by, true).shared);
    keepPlan(v, plan);
    const out = this.spawn(v, truckSide(this.ctx, v, by, taken, crewSide(this.ctx, v, by, side, taken) ?? jackPlan(this.ctx, v, by, side, taken)), by, 0.6, (d) => aftermath({
      ctx: this.ctx, v, a: d.a!, plan, line,
      go: (to, sp, max, w) => this.go(d, to, sp, max, w), flee: (f, dist, t) => this.run(d, f, dist, t), curb: (p) => this.curb(p),
      act: (n, f, look, dur) => this.act(d, n as Anim, f as Anim, look, dur), leave: () => this.off(d),
      confront: () => this.confront(d, line), resign: () => this.resign(d, line), report: () => this.report(d, v.position),
    }), true);
    if (out) { out.stolen = true; if (!crewOut(this.ctx, out)) jackUp(this.ctx, out, by, side, taken, plan.angry); truckUp(this.ctx, out, plan.angry); alarmTaken(v, out); staged(v); }
    const shown = jacking();
    if (shown?.v === v) Object.assign(plan, shown.plan);
    keepPlan(v, null);
  }

  abandon(v: Car, blamed: boolean) {
    const side = Math.sign(v.model.exit?.[0] || v.seat.x) || -1;
    const fire = v.health <= 0;
    this.spawn(v, side, this.me.vehicle ? null : this.me.position, fire ? 0.7 : 1, fire ? (d) => this.escape(d, this.line(FLEE), copy(v.position)) : (d) => untilRobbed(d, this.inspect(d, blamed), () => this.confront(d, this.line(heavyLines(v.kind)?.TAKEN ?? (v.spec.mass > 4000 ? JACKED_HEAVY : JACKED)))), false, CRASH_REACH);
  }

  alight(v: Car) {
    const side = Math.sign(v.model.exit?.[0] || v.seat.x) || -1, avoid = this.me.vehicle ? null : this.me.position;
    const { found, exact } = this.passage(v, side, 'car_exit', avoid);
    if (!found || !exact || found.lx !== exact[0]) return false;
    const d = this.spawn(v, side, null, 1.25, (q) => this.stroll(q), false, 50);
    if (d) { d.calm = true; d.home = 'never'; }
    return !!d;
  }

  fetch(v: Car, from: Parameters<Owners['fetch']>[1], errand: Errand) {
    if (coverLetsBe(v)) return false;
    const side = Math.sign(v.model.exit?.[0] || v.seat.x) || -1, way = this.passage(v, side, 'car_enter', null);
    if (!this.ready || !way.found || !way.exact || way.found.lx !== way.exact[0]) return false;
    const d: Driver = { of: v, look: occupantOf(v), yaw: v.yaw, a: null, climb: null, swap: 0, script: (q) => this.come(q, way), run: null, beat: null, t: 0, age: 0, rattled: false, stolen: false, idle: false, home: 'going', calm: true, errand };
    const who = from(way.found.at, (h) => { if (h.byPlayer) this.rattle(d); });
    if (!who) return false;
    d.a = who.actor; d.look = noteWalker(this.ctx.services.characters, who.actor, personOf(this.ctx.services.characters, who.look, driverRole(v)));
    this.list.push(d);
    return true;
  }

  blink?: (v: Car) => void;
  about(v: Car) { return this.list.some((d) => d.of === v); }
  standing(v: Car): V3 | null { const d = this.list.find((q) => q.of === v); return d?.a?.position ?? d?.climb?.door.at ?? null; }

  private *stroll(d: Driver): Generator<Beat> {
    const a = d.a!, v = d.of;
    yield { dur: 0.5 };
    const [lx, lz] = frame(v, a.position.x, a.position.z), side = Math.sign(lx) || -1;
    const walk = this.curb(a.position);
    if (walk && Math.sign(frame(v, walk.x, walk.z)[0]) !== side) {
      yield this.go(d, spot(v, side * (v.spec.w / 2 + 0.6), 0, Math.max(lz, v.spec.l / 2 + 0.8)), 1.4, 6, 0.6);
      yield this.go(d, spot(v, -side * (v.spec.w / 2 + 0.8), 0, v.spec.l / 2 + 0.8), 1.4, 6, 0.8);
    }
    if (v.alive && v.driver === 'none') {
      this.ctx.services.audio?.play('car_lock', { at: v.position, volume: 0.5 });
      this.blink?.(v);
    }
    yield* this.off(d);
  }

  private *off(d: Driver): Generator<Beat> {
    const a = d.a!;
    if (!a.dismiss) return;
    a.play('idle');
    void a.dismiss({ speed: 1.4 + this.rng() * 0.25 });
    yield { dur: 600 };
  }

  private *come(d: Driver, way: ReturnType<People['passage']>): Generator<Beat> {
    const a = d.a!, v = d.of, e = d.errand!, door = way.found!, stand = door.at, was = copy(v.position);
    const still = () => e.waits() && gap(was, v.position) < 1;
    let lit = false;
    for (let i = 0; i < 3 && still() && gap(a.position, stand) > 0.9; i++) {
      if (i === 1 && gap(a.position, stand) < 10) {
        const [lx, lz] = frame(v, a.position.x, a.position.z), end = (lz < 0 ? -1 : 1) * (v.spec.l / 2 + 1);
        if (lx * door.lx < 0) yield this.go(d, spot(v, door.lx, 0, end), 1.4, 8, 0.8);
      }
      const b = this.go(d, stand, i ? 1.2 : 1.5, i ? 6 : 40, 0.45), over = b.until!;
      b.until = () => { if (!lit && gap(a.position, stand) < 7) { lit = true; e.unlock?.(); } if (lit && way.seat) nearDoor(v, a.position, way.seat.at, Math.max(0, gap(a.position, stand) - 0.45) / 1.5); return over() || !still(); };
      yield b;
    }
    a.stop();
    if (still() && gap(a.position, stand) <= 2.2) {
      const C = this.ctx.services.characters, { anim, clip, o, exact, seat, flip } = way;
      if (C && o && clip && exact && gap(v.position, this.me.position) < 50) {
        const [px, pz] = frame(v, a.position.x, a.position.z);
        const c = this.climber(d), dur = clamp(clip.duration, 0.8, 2.4);
        a.remove(); d.a = null;
        c.play('idle', 0);
        d.climb = { c, t: 0, dur, door, clip: anim, rate: clip.duration / dur, sx: o[0], sy: o[1], sz: o[2], back: { x: px - door.lx, z: pz - door.lz } };
        this.ctx.scene.add(c.object);
        if (seat) v.cabin?.sit(c.object, seat, { keep: true, mirror: flip });
        this.pose(d, d.climb);
        c.update(1 / 60);
        this.doors.swing(v, door.side, dur, { entering: true, clip: true, body: c.object });
        yield { dur: dur + 5 };
        return;
      }
      if (this.reseat(d)) { a.remove(); return; }
    }
    d.home = 'never';
    if (!coverLetsBe(v)) yield this.act(d, 'shrug', 'idle', v.position, 1.2);
    yield* this.off(d);
  }

  adopt(v: Car, a: Actor, why: 'taken' | 'struck' | 'scared', line?: string): () => void {
    const calm = (why === 'taken' && coverTheftOff()) || coverLetsBe(v);
    const me = this.me.position, near = gap(v.position, me) < 20;
    const script = calm ? (d: Driver) => this.off(d) : why === 'taken' ? (this.rng() < 0.6 ? (d: Driver) => this.confront(d, line ?? this.line(JACKED)) : (d: Driver) => this.resign(d, line ?? this.line(JACKED)))
      : why === 'scared' ? (d: Driver) => this.fleeing(d)
      : v.health <= 0 ? (d: Driver) => this.escape(d, this.line(FLEE), copy(v.position)) : (d: Driver) => this.inspect(d, near && !!this.me.vehicle);
    const d: Driver = { of: v, look: driverLook(v), yaw: a.yaw, a, climb: null, swap: 0, script, run: null, beat: null, t: 0, age: 0, rattled: why === 'scared' && !calm, stolen: why === 'taken' && !calm, idle: false, home: calm ? 'never' : 'no' };
    a.stop(); a.play('idle');
    d.look = ownerOf(this.ctx.services.characters, v, a);
    this.list.push(d);
    return () => this.rattle(d);
  }


  private set(d: Driver, anim: Anim, look?: V3) { d.a!.play(anim); if (look) d.a!.face(look); heed(d.a!, look, look === this.me.position); }
  private act(d: Driver, name: Anim, fallback: Anim, look?: V3, dur = 1.6): Beat {
    const info = this.ctx.services.characters?.clipInfo?.(name);
    this.set(d, info ? name : fallback, look);
    return { dur: info && !info.loop ? info.duration : dur };
  }
  private hold(d: Driver, name: Anim, fallback: Anim, dur: number, look?: V3): Beat { this.set(d, clipOr(this.ctx, name, fallback), look); return { dur }; }
  private go(d: Driver, to: V3, speed: number, max = 30, within = 0.6): Beat {
    d.a!.play('idle');
    return this.moving(d.a!, d.a!.walkTo(to, { speed, within }), max);
  }
  private run(d: Driver, from: V3 | (() => V3), distance: number, time: number): Beat {
    const a = d.a!;
    if (!a.flee) {
      const f = typeof from === 'function' ? from() : from, p = a.position, n = gap(p, f) || 1;
      return this.go(d, { x: p.x + ((p.x - f.x) / n) * distance, y: p.y, z: p.z + ((p.z - f.z) / n) * distance }, 4.6, time);
    }
    a.play('idle');
    return this.moving(a, a.flee(from, { speed: 5, distance, time }), time + 0.5);
  }
  private moving(a: Actor, trip: Promise<boolean>, dur: number): Beat {
    let over = false;
    void trip.then(() => { over = true; });
    return { dur, until: () => over || a.state === 'idle' };
  }

  private unlessGone(d: Driver, b: Beat): Beat { return { dur: b.dur, until: () => gap(d.a!.position, this.me.position) > 6 }; }

  private *confront(d: Driver, line: string): Generator<Beat> {
    if (coverTheftOff()) return;
    const a = d.a!, me = this.me;
    a.say(line);
    yield this.act(d, 'startle', 'idle', me.position, 0.8);
    yield this.unlessGone(d, this.act(d, 'point', 'talk', me.position));
    yield this.unlessGone(d, this.hold(d, 'angry', 'talk', 5, me.position));
    if (gap(a.position, me.position) > 6 && gap(a.position, me.position) < 30) {
      a.say(this.line(heavyLines(d.of.kind)?.RUN_AFTER ?? CHASE));
      for (let i = 0; i < 5 && gap(a.position, me.position) < 30; i++) yield this.go(d, copy(me.position), 4.4, 0.7, 2.5);
      a.stop();
      yield this.act(d, 'point', 'talk', me.position);
      yield this.hold(d, 'catch_breath', 'idle', 2.2, me.position);
    }
    yield* this.report(d, d.of.position);
  }

  private *resign(d: Driver, line: string): Generator<Beat> {
    if (coverTheftOff()) return;
    const a = d.a!, me = this.me;
    a.say(line);
    yield this.act(d, 'gasp', 'talk', me.position);
    yield this.act(d, 'shake_head', 'idle', me.position);
    const curb = this.curb(a.position);
    if (curb && (gap(curb, a.position) > 2 || streetAt(this.ctx.geo, a.position.x, a.position.z))) { yield this.go(d, curb, 2.2, 10); a.stop(); }
    a.say(this.line(SHRUG));
    yield this.act(d, 'shrug', 'idle', me.position);
    yield* this.report(d, d.of.position);
  }

  private *escape(d: Driver, line: string, src: V3): Generator<Beat> {
    const a = d.a!;
    a.say(line);
    yield this.run(d, src, 30, 9);
    a.stop();
    yield this.hold(d, 'catch_breath', 'idle', 2.5, src);
    yield this.hold(d, 'phone_call', 'phone', 9, src);
  }

  private *inspect(d: Driver, blamed: boolean): Generator<Beat> {
    const a = d.a!, v = d.of, me = this.me, at = copy(v.position);
    yield this.act(d, 'stumble', 'idle', undefined, 0.8);
    const [lx] = frame(v, a.position.x, a.position.z), side = Math.sign(lx) || -1;
    const clear = (p: V3, q: V3) => this.clear(p, q), end = struckEnd(v, side, me.position, clear);
    const nose = (e: number) => spot(v, 0, 0, e * (v.spec.l / 2 + 1.2));
    yield this.go(d, spot(v, side * (v.spec.w / 2 + 0.6), 0, end * (v.spec.l / 2 - 0.2)), 1.5, 4 + v.spec.l / 2);
    at.x = nose(end).x; at.z = nose(end).z;
    a.stop();
    a.say(this.line(blamed ? SHAKEN : OWN_FAULT));
    const car = copy(v.position);
    yield this.act(d, 'gasp', 'talk', at);
    yield this.act(d, 'shake_head', 'idle', at);
    if (blamed) yield* this.accuse(d);
    const back = backTo(v, a.position, end, clear);
    if (back) { yield this.go(d, back, 1.8, 8); a.stop(); }
    if (atCar(v, a.position)) yield this.hold(d, 'kneel', 'interact', 2.5, at);
    yield this.hold(d, 'phone_call', 'phone', 10 + this.rng() * 5, car);
    d.idle = true;
    for (let i = 1; i < 5 && v.alive && gap(v.position, car) < 8; i++) {
      if (blamed && !me.vehicle && gap(a.position, me.position) < 8 && i % 2) { yield* this.accuse(d, i); continue; }
      yield this.hold(d, 'hands_on_hips', 'idle', 5 + this.rng() * 3, at);
      yield this.act(d, i % 2 ? 'shrug' : 'look_around', 'idle', at);
    }
  }

  private *accuse(d: Driver, i = 0): Generator<Beat> {
    const a = d.a!, me = this.me, far = gap(a.position, me.position);
    if (far > 25) return;
    if (!me.vehicle && far > 3.5) { yield this.go(d, copy(me.position), 2, 5, 2); a.stop(); }
    if (i) a.say(this.line(AFTER));
    yield this.act(d, 'point', 'talk', me.position);
    yield this.hold(d, 'angry', 'talk', 2.5, me.position);
  }

  private *report(d: Driver, about: V3): Generator<Beat> {
    const at = copy(about), a = d.a!, curb = this.curb(a.position);
    if (curb && (gap(curb, a.position) > 2 || streetAt(this.ctx.geo, a.position.x, a.position.z))) { yield this.go(d, curb, 1.6, 12); a.stop(); }
    if (!d.rattled) d.idle = true;
    yield this.hold(d, 'phone_call', 'phone', 7 + this.rng() * 4, at);
    yield this.act(d, 'shake_head', 'idle', at);
  }

  private *wander(d: Driver): Generator<Beat> {
    const a = d.a!;
    let dir = Math.atan2(a.position.x - this.me.position.x, a.position.z - this.me.position.z) + (this.rng() - 0.5) * 1.5;
    for (;;) {
      const p = a.position, to = this.onward(p, dir);
      if (to) {
        dir = Math.atan2(to.x - p.x, to.z - p.z);
        yield this.go(d, to, 1.4, 40, 1);
        a.stop();
      } else dir += 1.7;
      yield this.act(d, this.pick<Anim>(['look_around', 'check_watch', 'shrug']), 'idle', undefined);
      yield { dur: 1 + this.rng() * 2 };
    }
  }

  private *fleeing(d: Driver): Generator<Beat> {
    yield this.run(d, () => this.me.position, 50, 14);
    d.a!.stop();
    yield this.hold(d, 'catch_breath', 'idle', 3);
    yield* this.report(d, this.me.position);
  }

  private rattle(d: Driver) {
    if (d.rattled || !d.a || coverLetsBe(d.of)) return;
    if (d.home === 'going') d.home = d.calm ? 'never' : 'no';
    d.idle = false;
    d.rattled = true; d.script = (q) => this.fleeing(q); d.run = null; d.beat = null; d.a.stop();
  }

  private *main(d: Driver): Generator<Beat> { yield* d.script(d); d.idle = !d.rattled; yield* this.wander(d); }
  private *shrugOff(d: Driver): Generator<Beat> { if (coverLetsBe(d.of)) { yield* this.off(d); return; } yield this.act(d, 'shrug', 'idle', d.of.position, 1.2); if (d.calm) yield* this.off(d); }

  private wants(d: Driver) {
    const v = d.of, p = d.a!.position;
    return !coverLetsBe(v) && d.home === 'no' && d.age > REGRET && gap(p, v.position) < 90 && (!d.stolen || gap(this.me.position, v.position) > 8) && this.departures.free(v);
  }

  private *recall(d: Driver): Generator<Beat> {
    if (!this.wants(d)) return;
    const a = d.a!, v = d.of;
    d.home = 'going'; d.idle = false;
    const side = Math.sign(v.model.exit?.[0] || v.seat.x) || -1;
    const { anim, clip, o, exact, seat, flip, found: door, doored } = this.passage(v, side, 'car_enter', null);
    if (door) {
      const was = copy(v.position), stand = door.at, still = () => this.departures.free(v) && gap(was, v.position) < 3;
      a.stop();
      a.say(this.line(BACK));
      yield this.act(d, gap(a.position, stand) > 10 ? 'point' : 'shake_head', 'idle', v.position, 1);
      for (let i = 0; i < 2 && still() && gap(a.position, stand) > 1.2; i++) {
        const b = this.go(d, stand, gap(a.position, stand) > 12 ? 3.6 : 1.8, 30, 0.5), over = b.until!;
        b.until = () => { if (seat) nearDoor(v, a.position, seat.at, Math.max(0, gap(a.position, stand) - 0.5) / 1.8); return over() || !still(); };
        yield b;
      }
      a.stop();
      if (still() && gap(a.position, stand) <= 2.5) {
        const C = this.ctx.services.characters;
        if (C && o && clip && gap(v.position, this.me.position) < 35 && Math.abs(door.lz) < v.spec.l / 2 && (!doored || door.lx === exact?.[0])) {
          const [px, pz] = frame(v, a.position.x, a.position.z), real = !!exact && door.lx === exact[0] && door.lz === exact[1];
          const c = this.climber(d), dur = clamp(clip.duration, 0.8, 2.4) * 0.8;
          a.remove(); d.a = null;
          c.play('idle', 0);
          d.climb = { c, t: 0, dur, door: real ? door : { ...door, lx: px, lz: pz }, clip: real ? anim : null, rate: real ? clip.duration / dur : 1, sx: o[0], sy: o[1], sz: o[2], back: { x: px - door.lx, z: pz - door.lz } };
          this.ctx.scene.add(c.object);
          if (seat) v.cabin?.sit(c.object, seat, { keep: true, mirror: flip });
          this.pose(d, d.climb);
          c.update(1 / 60);
          this.doors.swing(v, door.side, real ? dur : dur + 0.3, { entering: true, clip: real, body: c.object });
          yield { dur: dur + 5 };
          return;
        }
        if (this.reseat(d)) { a.remove(); return; }
      }
      if (v.alive && v.driver === 'player' && !coverLetsBe(v)) d.home = 'no';
    }
    if (d.home === 'going') d.home = 'never';
    if (!coverLetsBe(v)) yield this.act(d, 'shrug', 'idle', v.position, 1.2);
  }

  private reseat(d: Driver) {
    if (coverLetsBe(d.of) || !(d.errand ? d.errand.go() : this.departures.go(d.of))) return false;
    this.ctx.services.characters?.setDriver?.(d.of, d.look);
    const C = this.ctx.services.characters;
    d.look = seatDriver(C, d.of, (d.a && walkerOf(C, d.a, d.look.role, d.look, true)) || d.look);
    return true;
  }

  private origin(v: Car) {
    const off = this.ctx.services.characters?.seatOffset?.('drive'), s = v.model.surface;
    return off ? [s[0] - off.x, s[1] - off.y, s[2] - off.z] : null;
  }

  private curb(p: V3): V3 | null { return refuge(this.ctx.geo, p, (x, z) => this.ground.inside(x, z, 2) && !this.ground.wet?.(x, z, p.y)); }
  private onward(p: V3, dir: number): V3 | null {
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) {
      const a = dir + turn + (this.rng() - 0.5) * 0.6, x = p.x + Math.sin(a) * 35, z = p.z + Math.cos(a) * 35;
      if (!this.ground.inside(x, z, 5)) continue;
      const h = this.curb({ x, y: p.y, z });
      if (h && gap(h, p) > 10) return h;
    }
    const x = p.x + Math.sin(dir) * 20, z = p.z + Math.cos(dir) * 20;
    return this.ground.inside(x, z, 5) && !this.ctx.geo.buildingAt(x, z) ? { x, y: p.y, z } : null;
  }


  private watched(p: V3, range = 110) {
    const cam = this.ctx.camera;
    if (gap(p, cam.position) > range) return false;
    const e = cam.matrixWorld.elements;
    if ((p.x - e[12]) * -e[8] + (p.z - e[14]) * -e[10] < -1) return false;
    eye.set(p.x, p.y + 1, p.z).project(cam);
    return Math.abs(eye.x) < 1.15 && Math.abs(eye.y) < 1.3;
  }

  private drop(i: number) {
    const [d] = this.list.splice(i, 1);
    d.a?.remove();
    this.unclimb(d);
  }
  private unclimb(d: Driver) { if (d.climb) { d.climb.c.object.removeFromParent(); d.climb.c.dispose(); d.climb = null; } }

  update(dt: number) {
    if (this.departures.list.length) this.departures.update(dt);
    const cap = this.ctx.config.quality === 'low' ? 3 : 6;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.age += dt;
      if (d.climb) { this.climbing(d, d.climb, dt, i); continue; }
      const a = d.a!, p = a.position, far = gap(p, this.me.position);
      const surplus = this.list.length > cap && i < this.list.length - cap;
      if (d.home === 'no' && coverLetsBe(d.of)) { d.home = 'never'; d.calm = d.idle = false; d.script = (q) => this.off(q); d.run = null; d.beat = null; a.stop(); }
      if (a.state === 'removed' || far > GONE || (d.age > STAY && d.home !== 'going' || surplus) && far > (surplus ? 8 : UNSEEN) && !this.watched(p)) { this.drop(i); continue; }
      if (a.ped) beHeard(a.ped.position);
      if (a.state === 'hurt' || a.state === 'down') continue;
      if (!d.rattled && d.age > 3 && this.threatens(p)) this.rattle(d);
      if (d.idle && d.home === 'no' && Math.floor(d.age) !== Math.floor(d.age - dt) && this.wants(d)) { d.script = (q) => this.recall(q); d.run = null; d.beat = null; }
      d.run ??= this.main(d);
      if (d.beat) {
        d.t += dt; keepHeed(a, this.me.position);
        if (d.t < d.beat.dur && !d.beat.until?.()) continue;
      }
      d.t = 0;
      d.beat = d.run.next().value || { dur: 5 };
    }
  }

  private threatens(p: V3) {
    const v = this.me.vehicle, sp = v ? Math.abs(v.speed) : 0;
    if (!v || sp < 4 || !mayHarm()) return false;
    const [lx, lz] = frame(v, p.x, p.z), ahead = -lz * Math.sign(v.speed) - v.size.z / 2;
    return Math.abs(lx) < v.size.x / 2 + 0.8 && ahead > 0 && ahead < 3 + sp * 0.8;
  }

  private climbing(d: Driver, k: Climb, dt: number, i: number) {
    const v = d.of;
    if (k.back) {
      k.t += dt;
      const lost = !v.alive || v.driver !== 'none' || Math.abs(v.speed) > 2;
      if (!lost && k.t < k.dur) { this.pose(d, k); k.c.update(dt * k.rate); return; }
      if (!lost && this.reseat(d)) { this.drop(i); return; }
      this.unclimb(d);
      d.home = lost && !d.calm ? 'no' : 'never';
      this.take(d, { ...spot(v, k.door.lx, 0, k.door.lz), y: k.door.at.y });
      if (!d.a) { this.drop(i); return; }
      d.script = (q) => this.shrugOff(q); d.run = null; d.beat = null;
      return;
    }
    if (!d.a && busStep(k, dt)) return;
    if (!d.a) {
      const jv = jacking(), rate = crewRate(d, jv?.v === v && k.t > 0 ? jv.rate : 1);
      const sp = crewPace(d, truckPace(d, jackPace(d, v.speed)));
      if (!Number.isNaN(sp)) k.t = v.alive ? climbStep(k.t, k.dur, sp, dt * rate) : k.dur;
      this.pose(d, k);
      if (k.t >= 0 && !Number.isNaN(sp)) k.c.update(dt * rate * k.rate * hurry(sp));
      if (k.t < k.dur) return;
      const at = { ...spot(v, k.door.lx, 0, k.door.lz), y: k.door.at.y };
      d.yaw = k.c.object.rotation.y + (k.c.object.parent === v.object ? v.yaw : 0);
      this.ctx.scene.add(k.c.object);
      k.c.object.rotation.y = d.yaw = crewYaw(d, truckYaw(d, jackYaw(d, d.yaw)));
      k.c.play('idle', 0); k.c.update(1.2);
      this.take(d, at);
      if (!d.a) { this.drop(i); return; }
    } else d.swap += dt;
    const p = d.a.position;
    k.c.object.position.set(p.x, p.y, p.z);
    k.c.update(dt);
  }

  late() {
    for (const d of this.list) {
      if (d.climb && !d.a && d.climb.c.object.parent !== d.of.object) { this.pose(d, d.climb); continue; }
      if (!d.climb || !d.a) continue;
      const p = d.a.position, own = d.climb.c.object;
      if (d.swap > 0.5 || d.a.state === 'hurt' || this.ctx.scene.children.some((o) => o !== own && o.name === 'character' && Math.abs(o.position.x - p.x) < 0.02 && Math.abs(o.position.z - p.z) < 0.02)) this.unclimb(d);
    }
  }
}

calmOwners(People.prototype);
