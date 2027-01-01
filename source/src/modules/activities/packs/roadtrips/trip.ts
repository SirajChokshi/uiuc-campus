import { tripTokens } from '../../keys-story/words.ts';
import { watchTrips } from '../../companions/trips.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { nameFor, pickModel, type Anim, type Appearance, type Gender } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { boardNow, stepOut } from '../../entry-cast/trip.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { PlanScript, Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { tripBoard, tripPerson, tripWalk } from '../../play-real/jobs/trips.ts';
import { sweepArea } from '../../play-world/parking/sweep.ts';
import { keepWalking } from '../../../pedestrians/people-pop/onward.ts';
import { roleAmong } from '../../persona.ts';
import { castLook, fits, seedFor, sure, wear, type Look } from '../jobs/people.ts';
import { Banter } from './banter.ts';
import { Paint, prop, type PropName } from './props.ts';
import { local, xz, type Rng } from './routes.ts';
import type { Box } from './rules.ts';
import { Panel } from './ui.ts';
import { hostOf, renamed, TRIP_CAST } from './voices.ts';

export const isCar = (k: VehicleKind) => !['bike', 'scooter', 'bus', 'truck', 'firetruck', 'ambulance', 'police'].includes(k);
export const isCompact = (k: VehicleKind) => k === 'hatchback' || k === 'sedan' || k === 'sports';
export const boxOf = (v: Vehicle): Box => ({ w: v.size.x, l: v.size.z });

export function dressed(ctx: Ctx, look: Appearance, given?: Gender, part?: RegExp): Look {
  const known = hostOf(look.seed), host = known && (look.gender ?? given ?? known.gender) === known.gender && (look.role ?? known.role) === known.role ? known : undefined;
  const who = wear(look, { gender: look.gender ?? host?.gender ?? given, role: roleAmong(look.role, host?.role, look.occupation) ?? 'rider' }, ctx.services.characters);
  const plain = model(ctx, who, part);
  return host ? castLook(ctx.services.characters, host, plain, TRIP_CAST) : plain;
}

function model(ctx: Ctx, who: Look, part?: RegExp): Look {
  const cast = (ctx.services.characters?.models?.() ?? []).filter((m) => m.outfit !== 'player' && m.outfit !== 'police' && !m.onCall && !/winter/i.test(m.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const plain = cast.filter((m) => (m.outfit === 'casual' || m.outfit === 'student') && /^(student|grad_student|casual|visitor|fan)?$/.test(m.occupation ?? '') && !m.backpack);
  const fit = part ? cast.filter((m) => part.test(`${m.id} ${m.occupation ?? ''}`)) : [];
  const m = pickModel(fit, who.gender, who.seed ?? 0) ?? pickModel(plain, who.gender, who.seed ?? 0, (k) => k.outfit === who.outfit);
  if (!m) return who;
  const { shirt, identity: _i, ...rest } = who;
  return { ...rest, outfit: m.outfit, backpack: false, model: m.id, ...(m.tintable && shirt ? { shirt } : {}) };
}

export class Person {
  readonly a: Actor;
  seated: Vehicle | null = null;
  gone = false;
  boarding = -1;
  constructor(a: Actor) { this.a = a; }
  get p(): XZ { return [this.a.position.x, this.a.position.z]; }
  play(a: Anim, seconds?: number) { if (!this.gone) this.a.play(a, seconds); }
  gesture(a: Anim) { this.play(a, 1.6); }
  face(q: XZ) { if (!this.gone && !this.seated) this.a.face(q); }
  walk(to: XZ, then?: () => void, speed = 1.5) { then = tripWalk(this, to, then, speed); void this.a.walkTo(to, { speed }).then((ok) => { if (ok && !this.gone) then?.(); }); }
  sit(v: Vehicle) { tripBoard(this); this.boarding = -1; this.seated = v; void this.a.enter?.(v, { seat: 'passenger', role: 'companion', instant: true }); }
  board(v: Vehicle, hurry = false) {
    tripBoard(this); this.boarding = 0; this.a.play('idle');
    if (!this.a.enter) { this.sit(v); return; }
    void this.a.enter(v, { seat: 'passenger', role: 'companion', run: hurry || dist(this.p, xz(v)) > 5 }).then((ok) => { if (!ok && this.boarding >= 0 && !this.gone) this.boarding = 99; });
  }
  settled(v: Vehicle, dt: number) {
    if (this.seated === v) return true;
    this.boarding += dt;
    if (this.a.vehicle === v && this.a.state !== 'board') { this.seated = v; this.boarding = -1; return true; }
    if (this.boarding > 6) { this.sit(v); return true; }
    return false;
  }
  async alight() { const v = this.seated; this.seated = null; if (v) await this.a.exit?.(); }
  remove() { if (this.gone) return; this.gone = true; this.seated = null; this.a.remove(); }
}

const after = new Set<{ tick(dt: number): boolean; end(): void }>();
export function linger(tick: (dt: number, age: number) => boolean, end: () => void) {
  let age = 0;
  after.add({ tick: (dt) => tick(dt, (age += dt)), end });
}
export function tickAfter(dt: number) { for (const a of after) if (!a.tick(dt)) { after.delete(a); a.end(); } }
export function clearAfter() { for (const a of after) a.end(); after.clear(); }
export const afterCount = () => after.size;
const meanwhile = (tick: (dt: number) => boolean) => linger(tick, () => {});

const v3 = new THREE.Vector3();
function inView(ctx: Ctx, f: Person, margin = 0) {
  const c = ctx.camera, q = f.a.position, d = Math.hypot(c.position.x - q.x, c.position.z - q.z);
  if (d > 80) return false;
  if (d < 8 + margin) return true;
  v3.set(q.x, q.y + 1, q.z).project(c);
  return v3.z < 1 && Math.abs(v3.x) < 1.15 && Math.abs(v3.y) < 1.3;
}

export function variants() {
  let last = '', pickN = 0;
  return (n: number, rng: Rng) => { const key = String(rng()); if (key !== last) { last = key; pickN = Math.max(0, n); } return pickN; };
}

const LEAVE = 30;

export abstract class Trip {
  readonly s: Session;
  car: Vehicle;
  readonly ui: Panel;
  readonly root = new THREE.Group();
  target: XZ | null = null;
  people: Person[] = [];
  readonly won = { yes: false };
  accel = 0; sway = 0; load = 0;
  offroad = false;
  readonly talk: Banter;
  lull = false;
  private vary = 0;
  private out = 0; private held = 0; private pops: { p: XZ; c: string }[] = [];
  private hudT = 0; private probeT = 0; private calm = 1.5; private sp = 0; private yaw = 0;
  private paints: Paint[] = [];
  moving = false;
  private early = 0; private pressedAt = -1;
  advance = false;
  readonly low: boolean;

  constructor(s: Session, car: Vehicle, title: string, gauges: string[], who: string, gap?: [number, number]) {
    this.s = s; this.car = car; this.box = boxOf(car); this.low = s.ctx.config.quality === 'low';
    this.talk = new Banter(who, { say: (w, t) => { const l = renamed(t, this.renamed); s.say(this.renamed.get(w) ?? w, s.ctx.input.controls ? tripTokens(l) : this.ui.keys(l)); }, hush: () => s.hush() }, s.ctx.rng(`roadtrips.${s.activity.id}`), gap);
    this.ui = new Panel(s, title, gauges);
    this.root.name = 'roadtrips';
    s.ctx.scene.add(this.root);
    s.data.trip = this;
    s.cleanup(() => this.dispose());
    s.on('vehicle:crash', (e) => {
      if (this.s.elapsed < 1 || s.car !== this.car || this.moving) return;
      if (e.vehicle === this.car) this.crashed(e.force, e.other, true); else if (e.other === this.car) this.crashed(e.force, e.vehicle, false);
    });
  }
  get S() { return this.s.ctx.services; }
  onNearMiss(fn: () => void) {
    this.s.on('traffic:react', (e) => { if ((e.kind === 'nearMiss' || e.kind === 'dodge') && this.driving && e.vehicle !== this.car && dist(xz(e.vehicle), this.here) < 25) fn(); });
  }
  get here(): XZ { return xz(this.car); }
  get driving() { return this.s.car === this.car; }
  readonly box: Box;

  abstract start(): void;
  abstract tick(dt: number): void;
  abstract show(): void;
  begin?(_i: number): void;
  paint(fx: Markers) { if (this.target) fx.beacon(this.target[0], this.target[1], 4, this.s.color, this.s.icon); }
  crashed(_force: number, _other?: Vehicle, _mine = true) {}
  close(_won: boolean) {}
  idlePress?(): void;
  returned?(): void;

  refuse(why: string) { this.sound('error', 0.35); this.ui.shout('', why, '#fff', 1.5); this.s.ctx.input.rumble?.(0.15, 80); }
  feelGood(big: string, small = '', color = '#6fdc9a', sound = 'checkpoint', weight = 1) {
    this.ui.shout(big, small, color, 1.2 + weight * 0.6);
    this.vary = (this.vary + 0.618) % 1;
    this.sound(sound, 0.5 + weight * 0.3, undefined, 0.96 + this.vary * 0.08);
    this.s.ctx.input.rumble?.(0.2 + 0.2 * weight, 80 + 60 * weight);
    if (weight >= 0.6) this.S.player.cameraAccent?.({ fov: 2.5 * Math.min(1.4, weight), seconds: 0.6 });
  }

  ground = (x: number, z: number, y?: number) => {
    const g = this.S.world?.groundY(x, z, y);
    return g !== undefined && Number.isFinite(g) ? g : this.s.ctx.geo.height(x, z);
  };
  sound(n: string, volume = 1, at?: { x: number; y: number; z: number }, pitch?: number) { this.S.audio?.play(n, { volume, at, pitch }); }
  fx(kind: 'dust' | 'confetti' | 'sparks', p: XZ, y: number, count: number, scale = 1, color?: string) { this.S.fx?.burst(kind, { x: p[0], y: this.ground(p[0], p[1], this.car.position.y) + y, z: p[1] }, { count: Math.round(this.low ? count / 2 : count), scale, color }); }
  pop(p: XZ, c = this.s.color) { this.pops.push({ p, c }); }
  parked(p: XZ, r: number, dt: number, speed = 3, need = 0.4) {
    this.held = dist(this.here, p) < r && Math.abs(this.car.speed) < speed ? this.held + dt : 0;
    if (this.held < need) return false;
    this.held = 0; return true;
  }
  action(label: () => string, enabled: () => boolean, run: () => void, priority = 6) { this.s.prompt({ label, at: null, priority, enabled: () => this.driving && !this.moving && enabled(), run: () => { this.early = 0; this.pressedAt = this.s.ctx.time; run(); this.refresh(); } }); }
  buffered(ready: boolean) { if (ready && this.early > 0 && this.driving && !this.moving) { this.early = 0; return true; } return false; }
  hold() { this.early = 0.8; }

  put(k: PropName, p: XZ, yaw = 0) { const m = prop(k, !this.low); m.position.set(p[0], this.ground(p[0], p[1]), p[1]); m.rotation.y = yaw; this.root.add(m); return m; }
  mount(v: Vehicle, k: PropName, x: number, y: number, z: number) { const m = prop(k, !this.low); m.position.set(x, y, z); v.object.add(m); this.s.cleanup(() => m.removeFromParent()); return m; }
  roof(v: Vehicle, z = 0) {
    const ph = this.s.ctx.physics, top = v.size.y + 1, p = local(xz(v), v.yaw, -z);
    const hit = v.body ? ph.raycast({ x: p[0], y: v.position.y + top, z: p[1] }, { x: 0, y: -1, z: 0 }, top) : null;
    return hit && hit.collider.parent()?.handle === v.body?.handle ? Math.min(v.size.y, Math.max(v.size.y * 0.8, top - hit.dist)) : v.size.y * 0.97;
  }
  decal() { const d = new Paint((x, z) => this.ground(x, z, this.car.position.y)); this.paints.push(d); this.root.add(d.mesh); return d; }
  private renamed = new Map<string, string>();
  person(look: Appearance, p: XZ, yaw: number, anim: Anim = 'idle', name?: string): Person | null {
    const who = sure(look.seed === undefined && !look.identity && !look.model ? { ...look, seed: seedFor(`${p[0]}:${p[1]}`) } : look, look.occupation ?? 'rider', name, this.S.characters);
    if (name && !fits(name, who.gender)) { const to = nameFor(who.gender, who.seed ?? 0, name); this.renamed.set(name, to); name = to; }
    try {
      const a = this.S.pedestrians?.spawnActor?.(p, yaw, { appearance: who, gender: who.gender, role: who.role, ...(name ? { name } : {}), anim, indoor: false, greet: false, invulnerable: true, crime: false });
      if (!a) return null;
      const f = new Person(a); this.people.push(f); tripPerson(this, f, who); return f;
    } catch (e) { console.warn('[roadtrips] person', e); return null; }
  }
  takeAboard(f: Person) { if (!boardNow(this.s.ctx, f, this.car, meanwhile)) f.sit(this.car); }
  door(v = this.car): XZ { return local(xz(v), v.yaw, 0, v.size.x / 2 + 0.6); }
  seeOff(f: Person | null, won: boolean, away?: XZ) {
    if (!f || f.gone) return;
    this.people = this.people.filter((q) => q !== f);
    const ctx = this.s.ctx, P = () => xz(ctx.services.player);
    if (ctx.state.health <= 0 || (!f.seated && !inView(ctx, f))) { f.remove(); return; }
    const sites = this.s.sites;
    let ready = false, t = 0;
    const leave = f.seated ? (this.sound('car_door', 0.7), stepOut(ctx, f, (v) => this.s.hold(v), meanwhile) ?? f.alight()) : Promise.resolve();
    void leave.catch(() => {}).then(() => { if (f.gone) return; ready = true; f.a.stop(); f.face(P()); f.play(won ? 'wave' : 'idle'); if (!won) f.gesture('shrug'); });
    let left = false;
    linger((dt, age) => {
      if (f.a.state === 'removed' || (!ready && age > 5)) return false;
      if (!ready) return true;
      t += dt;
      if (!left && t > (won ? 2 : 1.2)) { left = true; f.play('idle'); f.walk(away ?? sites.nearby(f.p, 25, 45, kit.yawTo(P(), f.p)), undefined, 1.5); }
      else if (left && !away) keepWalking(f.a, dt, P(), 1.5, sites);
      return age < 90 && (t < 4 || inView(ctx, f, 4));
    }, () => f.remove());
  }

  place(p: XZ, yaw: number, v = this.car) {
    v.place(p[0], this.ground(p[0], p[1]) + 0.15, p[1], yaw, 0);
    this.calm = 1.5; this.accel = this.sway = 0;
  }
  relocate(p: XZ, yaw: number, then?: () => void) {
    if (this.moving) return;
    this.moving = true;
    this.sound('toggle', 0.4);
    void this.s.hud.fade(1, 0.22).then(() => {
      if (this.s.live) { sweepArea(this.s, p, 6, undefined, this.car); this.place(p, yaw); then?.(); this.refresh(); }
      this.moving = false;
      void this.s.hud.fade(0, 0.35);
    });
  }
  creep(top: number, dt: number, pull = 2) {
    const v = this.car, b = v.body, sp = Math.abs(v.speed);
    const was = this.crept; this.crept = sp;
    if (!b?.isValid() || !b.isDynamic() || sp < 0.2 || v.handling?.airborne) return;
    const cap = was > top ? Math.max(top, was - 5 * dt) : Math.min(top, Math.max(was, 0.4) + pull * dt);
    if (sp <= cap) return;
    const lv = b.linvel(), k = cap / sp;
    b.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
    this.crept = cap;
  }
  private crept = 0;
  open(p: XZ, yaw: number, w: number, l: number) {
    const ph = this.s.ctx.physics;
    return !ph.world.intersectionWithShape({ x: p[0], y: this.ground(p[0], p[1]) + 1.0, z: p[1] }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
      new ph.R.Cuboid(w / 2, 0.45, l / 2), ph.R.QueryFilterFlags.EXCLUDE_SENSORS, (0xffff << 16) | 34);
  }
  sweep(p: XZ, r: number, keep: (v: Vehicle) => boolean = () => false) { sweepArea(this.s, p, r, keep, this.car); }

  enter(i: number) { this.advance = false; this.begin?.(i); if (this.target) this.s.step.at = this.target; this.show(); }

  frame(dt: number) {
    this.ui.tick(dt);
    if (!this.S.vehicles.all.includes(this.car)) { this.s.fail('Your car is gone'); return; }
    if (this.moving) { this.s.hold(this.car); return; }
    if (!this.driving) {
      if (!this.out) this.ui.say('{F} to get back in your car');
      this.out += dt; this.calm = 1;
      this.s.step.at = this.here; this.s.step.progress = `Back to your car · ${Math.max(0, Math.ceil(LEAVE - this.out))}s`;
      if (Math.ceil(LEAVE - this.out) <= 5 && Math.ceil(LEAVE - this.out) !== Math.ceil(LEAVE - this.out + dt)) this.sound('timer_tick', 0.6);
      if (this.out > LEAVE) this.s.fail('You left your car behind');
      return;
    }
    if (this.out > 0) { const long = this.out > 3; this.out = 0; this.s.step.progress = undefined; this.hudT = 0; if (long) this.returned?.(); }
    this.feel(dt);
    this.early -= dt;
    const inp = this.s.ctx.input;
    if (inp.pressed('interact') && this.idlePress && !this.s.ctx.interactions.active.some((q) => q.action === 'interact') && this.pressedAt !== this.s.ctx.time) this.idlePress();
    this.lull = this.talk.tick(dt);
    this.tick(dt);
    if (!this.s.live) return;
    if (this.target) this.s.step.at = this.target;
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.1; this.show(); }
  }
  refresh() { this.hudT = 0; }
  get hidden() { return !this.target && this.driving; }

  draw(fx: Markers) {
    for (const { p, c } of this.pops) fx.burst(p[0], this.ground(p[0], p[1]), p[1], c);
    this.pops.length = 0;
    if (!this.driving) fx.cue(this.car.position.x, this.car.position.z, this.s.color, this.s.icon);
    this.paint(fx);
  }
  private feel(dt: number) {
    const v = this.car;
    if (dt <= 0) return;
    let a = (v.speed - this.sp) / dt, l = (wrapAngle(v.yaw - this.yaw) / dt) * v.speed;
    if (Math.abs(v.speed - this.sp) > 6) this.calm = 0.5;
    this.sp = v.speed; this.yaw = v.yaw;
    if (v.handling) { a = v.handling.accel; l = v.handling.lateral; }
    const grip = v.handling?.load;
    if ((this.calm -= dt) > 0) a = l = 0;
    const k = 1 - Math.exp(-dt * 6);
    this.load += ((this.calm > 0 ? 0 : Math.min(1.3, grip ?? 1.3, Math.abs(l) / 10)) - this.load) * k;
    this.accel += (Math.max(-20, Math.min(20, a)) - this.accel) * k; this.sway += (Math.max(-20, Math.min(20, l)) - this.sway) * k;
    if ((this.probeT -= dt) <= 0) { this.probeT = 0.3; this.offroad = /grass|dirt|mud|mulch|soil|sand|field|lawn/.test(this.S.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? ''); }
  }
  finish(score: number, note: string, finale: [string, string], bonus = 0.35) {
    this.s.score = Math.min(1, Math.max(0, score)); this.s.note = note; this.s.plan.finale = finale;
    this.s.bonus = Math.round(this.s.plan.reward * bonus * this.s.score);
  }
  private dispose() {
    this.close(this.won.yes);
    for (const f of this.people) f.remove();
    for (const d of this.paints) d.dispose();
    this.ui.remove();
    this.root.removeFromParent();
  }
}

export interface TripSpec {
  reward: number; text: string; vehicle: NonNullable<Plan['vehicle']>;
  fits?: (k: VehicleKind) => boolean;
  steps?: number;
  course?: Path;
  script?: Partial<PlanScript>;
  make(s: Session, car: Vehicle): Trip;
}

export function tripPlan(o: TripSpec): Plan {
  let trip: Trip | undefined;
  const fits = o.fits ?? isCar;
  const steps: Step[] = Array.from({ length: o.steps ?? 1 }, (_, i) => ({
    type: 'custom', text: o.text, at: o.course ? o.course.points[o.course.points.length - 1].at : o.vehicle.at, radius: 10, ...(o.course ? { s: o.course.length } : {}),
    script: {
      enter: () => trip?.enter(i),
      tick: (_s, dt) => { trip?.frame(dt); return !!trip?.advance; },
      hide: () => !!trip?.hidden,
      draw: (_s, fx) => trip?.draw(fx),
    },
  }));
  return {
    reward: o.reward, vehicle: { room: { riders: 1 }, ...o.vehicle }, steps, ...(o.course ? { course: o.course } : {}),
    script: {
      police: false, fastTravel: false, traffic: 0.6, ...(o.course ? { countdown: 0 } : {}), ...o.script,
      begin(s) {
        clearAfter();
        let car = s.ride;
        if (!car || !fits(car.kind)) { s.fail('No car available here'); return; }
        const v = o.vehicle;
        sweepArea(s, v.at, 6, undefined, car);
        if (s.car !== car && !s.ctx.services.vehicles.enter(car)) { s.fail('Could not get in the car'); return; }
        car = s.car ?? car;
        trip = o.make(s, car);
        if (dist(xz(car), v.at) > 0.5 || Math.abs(wrapAngle(car.yaw - v.yaw)) > 0.2) trip.place(v.at, v.yaw);
        trip.start();
        if (s.live) trip.show();
      },
      end(_s, won) { if (trip) trip.won.yes = won; trip = undefined; },
    },
  };
}

watchTrips(Trip.prototype, Person.prototype);
