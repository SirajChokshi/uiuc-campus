import { ownClimb, ownEnd } from '../../vehicles/entry-hands/mine.ts';
import { TruckClimb, endTruckClimb, stepsClimb, truckRoom } from '../../vehicles/entry-choose/truck.ts';
import { chooseWay } from '../../vehicles/carin/choose.ts';
import { climbRate, keptWay } from '../../vehicles/carin/state.ts';
import { carryOn } from '../../vehicles/entry-cover/reach.ts';
import { truckClimb } from '../../vehicles/entry-strain/takeover.ts';
import type * as THREE from 'three/webgpu';
import { Object3D } from 'three/webgpu';
import { faceIn, leadIn, walkIn } from '../nbridge1/steps.ts';
import { letGo } from '../../characters/climb/carin/handle.ts';
import { reachIn } from '../entry-seats/reach.ts';
import { retrace, stepBack } from '../../vehicles/entry-seats/backout.ts';
import { leftAt } from '../../vehicles/entry-seats/letgo.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { wayOut, type WayOut, wayIn } from '../../characters/animcarin/across.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { besideCar, leaveCar } from '../../characters/climb/carin/beside.ts';
import { tread } from '../bugenter/footing.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { wayToDoor } from '../bugenter/route.ts';
import type { Body } from '../body.ts';
import { setOff } from '../../vehicles/entry-cover/stood.ts';
import { rushingOff } from '../../vehicles/entry-cover/stepoff.ts';
import { dropSmall, followSmall, otherDoor, smallKind, smallStep } from '../../vehicles/entry-hands/small.ts';
import { roomBeside } from '../entry-hands/squeeze.ts';
import { Reversal } from '../ncarin1/reverse.ts';
import { handOver } from '../entry-turnback/stepout.ts';
import { stepUp, stepUpDone } from '../../vehicles/entry-choose/stepup.ts';
import { backAcross, cutShort, matched, seekRound, takeUp } from '../entry-turnback/smooth.ts';
import type { PlayerService } from '../api.ts';
import { HeldStride } from '../ncarin1/stride.ts';
import { cabDoor, cabHeight } from '../../characters/animcarinb/cab.ts';
import { dash } from '../bugenter/dash.ts';
import { WetExit } from '../nbridge1/wetexit.ts';
import { Carry, Climb, Glide, haste, pathLength, roundCar, rounded, type P2, type P3, type Spot } from '../interact/climb.ts';
import { doorFree } from '../bugenter/leaning.ts';
import { beginClimb, climbStep, endClimb, leadsClimb, placed, waitSpot } from '../../vehicles/entry-yieldpush/climb.ts';
import { wadeDone, wadeIn, wadeLeft, wadeLift, wadeWalk } from '../entry-awkward/wadein.ts';
import { leavingWet } from '../entry-awkward/wetfit.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';

interface Clip { duration: number; door: THREE.Vector3 }
type Mover = PlayerService & { sidestep?(p: V3): void };

const FARTHEST = 14;
const CUT = 1.2;

const standIn = new Object3D();

export class Doors {
  seq: Climb | null = null;
  private ctx: Ctx;
  private body: Body;
  private ch: Character;
  private car: Vehicle | null = null;
  private last: { id: number; at: P3 } | null = null;
  private frame = { x: 0, y: 0, z: 0, yaw: 0 };
  private rider: THREE.Object3D | null = null;
  private enter: Clip | null;
  private leave: Clip | null;
  private lift: number;
  private way: WayOut | null = null;
  private shown: Climb['anim'] | null = null;
  private glide = new Glide();
  private stride = new HeldStride();
  private wet: WetExit;
  private carry = new Carry();
  private reversal = new Reversal();
  private home: Spot = { x: 0, y: 0, z: 0, yaw: 0 };
  private carried = false;

  constructor(ctx: Ctx, body: Body, ch: Character) {
    this.ctx = ctx; this.body = body; this.ch = ch;
    this.wet = new WetExit(ctx, ch);
    const s = ctx.services.characters;
    const read = (a: Anim) => { const c = s?.clipInfo?.(a); return c?.door && Math.abs(c.door.x) > 0.4 ? { duration: c.duration, door: c.door } : null; };
    this.enter = read('car_enter'); this.leave = read('car_exit');
    this.lift = s?.seatOffset?.('drive')?.y ?? 0.47;
  }

  private get mover(): Mover | undefined { return this.ctx.services.player; }

  private fits(v: Vehicle) {
    const q = v.object.quaternion;
    return !!v.seat && (v.size.z < 7 || cabDoor(v)) && v.kind !== 'bike' && v.kind !== 'scooter' && 1 - 2 * (q.x * q.x + q.z * q.z) > 0.9;
  }

  private remember(v: Vehicle) {
    const r = this.riderOf(v);
    if (r && this.fits(v)) this.last = { id: v.id, at: { x: r.position.x, y: r.position.y, z: r.position.z } };
    return r;
  }
  private riderOf(v: Vehicle) {
    const d = v.cabin?.seats[0];
    return v.object.children.find((c) => c.name === 'character' && (!d || (!c.userData.actor && Math.hypot(c.position.x - v.seat!.x, c.position.z - v.seat!.z) < 0.3))) ?? null;
  }
  watch(v: Vehicle) { if (this.last?.id !== v.id) this.remember(v); }

  private seatOf(v: Vehicle): P3 {
    if (this.way?.follow && this.over) return { ...this.way.seat };
    if (this.remember(v) || this.last?.id === v.id) return { ...this.last!.at };
    const d = v.cabin?.seats[0];
    if (d) return { x: d.at.x, y: d.at.y - this.lift, z: d.at.z };
    const s = v.seat!;
    return { x: s.x, y: s.y - 0.1 - this.lift, z: s.z };
  }

  private begin(v: Vehicle, { door }: Clip) {
    this.end();
    this.forget();
    this.car = v;
    const d = v.cabin?.seats[0], x = d?.at.x ?? 0, mirror = Math.abs(x) > 0.2 && x * door.x < 0;
    if (d) v.cabin!.sit(this.ch.object, d, { keep: true, mirror });
    this.frame = { x: v.position.x, y: v.position.y, z: v.position.z, yaw: v.yaw };
    const own = mirror ? { x: -door.x, y: door.y, z: door.z } : door;
    this.way = this.over ? wayIn(v, this.ch.object, this.seatOf(v), own) ?? otherDoor(v, this.ch.object, this.seatOf(v), own) : null;
    return this.way?.door ?? own;
  }

  private toLocal(p: V3): P2 {
    const f = this.frame, [fx, fz] = yawForward(f.yaw), dx = p.x - f.x, dz = p.z - f.z;
    return { x: dz * fx - dx * fz, z: -(dx * fx + dz * fz) };
  }
  private toWorld(p: P2, y: number, out: V3 = { x: 0, y: 0, z: 0 }) {
    const f = this.frame, [fx, fz] = yawForward(f.yaw);
    out.x = f.x - fz * p.x - fx * p.z; out.y = f.y + y; out.z = f.z + fx * p.x - fz * p.z;
    return out;
  }

  private fail() { this.car = null; return false; }

  private over = false;
  boardEither(v: Vehicle, from: V3, yaw: number) {
    if (!coverMayWalk(v)) return false;
    this.over = false;
    const far = () => {
      this.over = true; this.way = null;
      if (this.board(v, from, yaw) && this.way) return true;
      this.end(); this.over = false;
      return false;
    };
    if (backAcross(v, from, far)) return true;
    if ((keptWay(v) ?? chooseWay(this.ctx, v, from))?.across) return far() || this.board(v, from, yaw);
    return this.board(v, from, yaw) || far();
  }

  survey(v: Vehicle, from: V3, over: boolean): P2[] | null {
    if (!coverMayWalk(v)) return null;
    if (this.seq || !this.enter || !this.fits(v) || Math.abs(v.speed) > 3) return null;
    const { door } = this.enter, x = v.cabin?.seats[0]?.at.x ?? 0, mirror = Math.abs(x) > 0.2 && x * door.x < 0;
    const own = mirror ? { x: -door.x, y: door.y, z: door.z } : door, was = this.frame;
    this.over = false; this.way = null;
    this.frame = { x: v.position.x, y: v.position.y, z: v.position.z, yaw: v.yaw };
    const seat = this.seatOf(v);
    const w = over ? wayIn(v, standIn, seat, own) ?? otherDoor(v, standIn, seat, own) : { seat, door: own };
    const r = w && this.footingIn(v, from, w.seat, w.door);
    this.frame = was;
    return r ? r.route : null;
  }

  board(v: Vehicle, from: V3, yaw: number) {
    if (!coverMayWalk(v)) return false;
    if (!this.enter || !this.fits(v) || Math.abs(v.speed) > 3) return false;
    from = setOff(v, from, this.ctx.time);
    const d = this.begin(v, this.enter), seat = this.seatOf(v), r = this.footingIn(v, from, seat, d);
    if (!r) return this.fail();
    const { room, ground, route, clear } = r;
    const bend = rounded(route), path = route.length > 2 && clear(bend) ? bend : route;
    const back = matched(v, this.reversal.take(v.id, true, Math.sign(d.x), this.ctx.time), true, Math.sign(d.x), this.reversal);
    const s = stepsClimb(this.ctx, v, this.ch, this.way, { entering: true, seat, door: d, path, clip: this.enter.duration, ground, yaw: yaw - v.yaw, clear: room, from: back });
    if (back !== undefined) { this.resume(s, 'car_enter'); retrace(this.way, this.reversal.across); }
    this.carried = s.round && this.throttle();
    this.stride.begin(this.throttle(), this.ctx.input);
    s.limit = (k, len, time) => this.stride.pace(k, len, time);
    this.seq = s;
    wadeIn(this.ctx, s, this.ch, from, this.frame);
    s.paceFor(this.ctx);
    beginClimb(this.ctx, v, s, this.ch.object, this.way, back !== undefined, false);
    stepUp(this.ctx, v, this.ch.object, s, this.way, back !== undefined, s instanceof TruckClimb || leadsClimb(v) || !!smallKind(v));
    takeUp(this.ctx, v, this.ch.object, s, this.way, back, s instanceof TruckClimb || leadsClimb(v) || !!smallKind(v));
    ownClimb(this.ctx, v, s, this.ch.object, !!this.way?.follow, back !== undefined || s instanceof TruckClimb || leadsClimb(v) || !!smallKind(v) || this.wet.holds(s));
    return true;
  }

  private footingIn(v: Vehicle, from: V3, seat: P3, d: P3) {
    const here = this.toLocal(from), mask = GROUP.static | GROUP.vehicle | GROUP.prop;
    const door = { x: seat.x + d.x, z: seat.z + d.z };
    const room = waitSpot(v, seat, d, truckRoom(false, this.body, v, seat, d, from.y, (p, up) => this.toWorld(p, up), roomBeside(this.body, v, seat, d, from.y, (p, up) => this.toWorld(p, up))), (q) => { const w = this.toWorld(q, 0); return this.body.free(w.x, from.y, w.z); });
    door.x += room.x; door.z += room.z;
    const w = this.toWorld(door, 0), fl = this.body.floorAt(w.x, from.y + 0.6, w.z, 1.4);
    if (!fl || !doorFree(this.ctx.physics, this.body, v, w, fl)) return null;
    const ground = fl.y - v.position.y, up = (p: P2) => this.toWorld(p, ground + 1);
    const clear = (r: P2[]) => r.every((p, i) => !i || this.body.clearLine(up(r[i - 1]), up(p), mask));
    const route = wayToDoor(this.body, v, fl.y, roundCar(here, door, v.size.x / 2, v.size.z / 2), clear);
    return !route || pathLength(route) > FARTHEST ? null : { room, ground, route, clear };
  }

  private resume(s: Climb, clip: Anim) { this.ch.play(clip); if (!this.car || !seekRound(this.car, s)) this.ch.update(s.clock); this.shown = 'door'; }

  private throttle() { return Math.abs(this.ctx.input?.axis('back', 'forward') ?? 0) > 0.1; }

  alight(v: Vehicle, to: V3) {
    this.over = false;
    if (!this.leave || !this.fits(v) || Math.abs(v.speed) > 3) return false;
    const own = this.begin(v, this.leave), end = this.toLocal(to);
    const { seat, door: d } = (this.way = otherDoor(v, this.ch.object, this.seatOf(v), own, end) ?? wayOut(v.cabin, this.ch.object, this.seatOf(v), own, end));
    const sunk = this.wet.sunk(v, to);
    if (Math.sign(end.x) !== Math.sign(seat.x + d.x) || Math.abs(end.x - seat.x - d.x) >= 1.2 || Math.abs(end.z - seat.z - d.z) >= 2 || (Math.abs(to.y - v.position.y) > 0.6 && !sunk)) return this.fail();
    const room = truckRoom(true, this.body, v, seat, d, to.y, (p, up) => this.toWorld(p, up), roomBeside(this.body, v, seat, d, to.y, (p, up) => this.toWorld(p, up)));
    const door = { x: seat.x + d.x + room.x, z: seat.z + d.z + room.z };
    const back = leftAt(v, seat, d, matched(v, this.reversal.take(v.id, false, Math.sign(d.x), this.ctx.time), false, Math.sign(d.x), this.reversal));
    const plan = { entering: false, seat, door: d, path: [door, end], clip: this.leave.duration, ground: to.y - v.position.y, clear: room, from: back }, s = stepsClimb(this.ctx, v, this.ch, this.way, plan, this.wet.climb(plan));
    if (back !== undefined) { this.resume(s, 'car_exit'); retrace(this.way, this.reversal.across); }
    else {
      this.ch.play('drive');
      this.ch.update(CUT);
      this.ch.play('car_exit');
    }
    this.shown = 'door';
    this.seq = s;
    this.carried = !!this.way.follow;
    this.carry.start(to, this.footing(s), s.length);
    s.paceFor(this.ctx, this.carry);
    leavingWet(this.wet.holds(s) ? this.ch.object : null);
    beginClimb(this.ctx, v, s, this.ch.object, this.way, back !== undefined, this.wet.holds(s));
    takeUp(this.ctx, v, this.ch.object, s, this.way, back, s instanceof TruckClimb || leadsClimb(v) || !!smallKind(v));
    ownClimb(this.ctx, v, s, this.ch.object, !!this.way?.follow, back !== undefined || s instanceof TruckClimb || leadsClimb(v) || !!smallKind(v) || this.wet.holds(s));
    return true;
  }

  update(dt: number, hurry: boolean) {
    const s = this.seq, v = this.car;
    if (!s || !v) return false;
    if (s.entering) {
      this.frame.x = v.position.x; this.frame.y = v.position.y; this.frame.z = v.position.z; this.frame.yaw = v.yaw;
      const r = this.remember(v);
      if (r && this.last) { this.rider = r; r.visible = false; if (!this.over) Object.assign(s.seat, this.last.at); }
    } else if (this.mover?.sidestep) {
      const p = this.carry.next(dt * ((hurry && !this.carried) || s.hurry || rushingOff(s) ? s.gain() : haste(false)));
      if (p) this.mover.sidestep(this.grounded(p));
    }
    if (s.entering) hurry = this.stride.counts(hurry);
    if (!hurry) this.carried = false;
    if (hurry && !this.carried) s.hurry = true;
    leadIn(s, this.ctx);
    const rolling = s.entering && Math.abs(v.speed) > 5;
    if (rolling || !stepBack(this.way, s, smallStep(v, s, climbStep(s, dash(s, dt) * (s.entering && s.phase !== 'walk' ? truckClimb(v, s, carryOn(this.ctx, v, s.progress, climbRate(v))) : 1))))) {
      if (!s.entering) { this.handBack(s); }
      return false;
    }
    if (!this.wet.holds(s) && !(s instanceof TruckClimb)) cabHeight(v, s);
    if (!leadsClimb(v)) reachIn(v, s);
    if (!this.wet.holds(s)) followSmall(v, s, this.ch);
    const o = this.ch.object, a = s.at;
    this.way?.follow?.(a, s.seated);
    placed(s);
    this.toWorld(a, a.y, o.position);
    const was = o.rotation.y;
    o.rotation.set(0, this.frame.yaw + a.yaw, 0);
    faceIn(s, this.ch, this.frame.yaw, was, dt);
    o.visible = true;
    if (s.anim === 'walk') { if (!wadeWalk(s, this.ch, dt)) walkIn(s, this.ch); }
    else if (s.anim !== this.shown) this.ch.play(s.anim === 'door' ? (s.entering ? 'car_enter' : 'car_exit') : 'idle');
    this.shown = s.anim;
    besideCar(v, s.entering, Math.max(0, -s.progress), s.side);
    this.ch.update(s.step);
    o.position.y += tread(this.body, s, this.frame, dt);
    o.position.y += wadeLift(s, o.position, dt);
    return true;
  }

  private handBack(s: Climb) {
    const P = this.mover;
    if (!P) return;
    const end = this.carry.finish();
    if (end && s.phase === 'done' && Math.hypot(end.x - P.position.x, end.z - P.position.z) < 0.1) P.sidestep?.(end);
    const w = this.toWorld(s.body, 0);
    if (s.phase === 'done' && Math.hypot(w.x - P.position.x, w.z - P.position.z) < 0.05) return;
    this.glide.from({ x: w.x, y: 0, z: w.z, yaw: this.frame.yaw }, { x: P.position.x, y: 0, z: P.position.z, yaw: P.yaw });
  }

  heading(over: boolean, walking: boolean, yaw: number, gait: Parameters<typeof handOver>[5]) { return this.wet.holds(this.seq) ? yaw : handOver(this.ch.object, over, walking, this.frame.yaw, yaw, gait); }
  release(_to?: V3) {
    const s = this.seq;
    if (s && !s.entering) this.handBack(s);
  }
  get landing() { return this.carry.end; }

  catchUp(dt: number) {
    this.wet.follow(dt);
    if (!this.glide.on) return;
    const o = this.ch.object, h = this.home;
    h.x = o.position.x; h.y = o.position.y; h.z = o.position.z; h.yaw = o.rotation.y;
    this.ch.steer?.(null);
    this.glide.apply(h, dt, h);
    o.position.x = h.x; o.position.z = h.z; o.rotation.y = h.yaw;
  }
  forget() { this.glide.stop(); this.wet.forget(); }
  wadeOut(v: Vehicle, to: V3) { return this.wet.slipOut(v, to); }
  holds() { return this.wet.holds(this.seq); }

  private footing(s: Climb): V3 | null {
    const w = this.toWorld(s.outside, 0), f = this.body.floorAt(w.x, w.y + 0.4, w.z, 0.8);
    return f && Math.abs(f.y - w.y) < 0.3 && this.body.free(w.x, f.y, w.z) ? { x: w.x, y: f.y, z: w.z } : null;
  }
  private grounded(p: V3): V3 {
    p.y = this.body.floorAt(p.x, p.y + 0.3, p.z, 0.6)?.y ?? p.y;
    return p;
  }

  end() {
    const s = this.seq;
    if (s) {
      cutShort(this.ch.object, s); stepUpDone();
      endClimb(s);
      wadeDone(s); leavingWet(null);
      if (this.wet.holds(s)) wadeLeft(this.ctx, s, this.ch);
      if (this.car) this.reversal.left(this.car.id, s, this.ctx.time, this.way ?? undefined);
      if (s.entering) { this.ch.object.visible = false; if (this.rider) this.rider.visible = true; }
      else if (s.phase !== 'done') { this.ch.play('idle'); this.ch.update(CUT); }
    }
    this.carry.stop(); this.carried = false; letGo(); endTruckClimb(); leaveCar(); dropSmall(); ownEnd();
    this.seq = null; this.car = null; this.rider = null; this.shown = null;
  }
}
