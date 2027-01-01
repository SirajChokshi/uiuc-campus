import type { DrivenBody } from '../player/api.ts';
import type { SkatePhase } from './api.ts';
import { abreast, follow, offset, scan, topAhead, wayRound } from './assist.ts';
import { findEdge, readAhead, track, type Ahead, type Edge, type Probe } from './ledges.ts';
import { Fetch } from './ntrap/fetch.ts';
import { clamp, CRUISE, damp, GRAVITY, LIFT, mix, popSpeed, Ride, smooth, surfaceOf, TOP, wrap, type Controls, type Surface } from './ride.ts';
import { Combo, flipFor, grindFor, halfTurns, manualPoints, grindPoints, type Done, type Flip, type Grind } from './tricks.ts';

export interface Input extends Controls { ollie: boolean;   manual: boolean; grab: boolean }

export interface World {
  probe: Probe;
  ramps(): boolean;
  steps(x: number, z: number): boolean;
  people(x: number, y: number, z: number, dx: number, dz: number, speed: number): { avoid: number; hit: number };
}

export type BailReason = 'wall' | 'drop' | 'person' | 'water' | 'hit';
export type SkateEvent =
  | { t: 'pop'; full: boolean } | { t: 'land'; impact: number;   sketchy?: boolean } | { t: 'push' } | { t: 'flip'; flip: Flip } | { t: 'catch' }
  | { t: 'grind'; on: boolean } | { t: 'manual' } | { t: 'bump'; force: number } | { t: 'lip' } | { t: 'refuse'; why: string } | { t: 'warn' }
  | { t: 'trick'; done: Done } | { t: 'bank'; points: number; count: number } | { t: 'bail'; reason: BailReason; hard: boolean } | { t: 'recover' } | { t: 'stairs' };

const fx = (yaw: number) => -Math.sin(yaw), fz = (yaw: number) => -Math.cos(yaw), yawOf = (x: number, z: number) => Math.atan2(-x, -z);
const BUFFER = 0.25, COYOTE = 0.15, MAX_MANUAL = 8, CURB_REACH = 1.15;
const TALLEST = 1.35, GRIND_FROM = 1.8, TOO_FAR = 25;
const LEAST_FLIP = 0.13;
const SHOULDER = [0.18, -0.18];
const EARLY = 0.1;

export class Skater {
  readonly ride = new Ride();
  readonly combo = new Combo();
  readonly ahead: Ahead = { grade: 0, stairs: 0, lip: 0 };
  readonly input: Input = { push: 0, brake: 0, steer: 0, hard: false, ollie: false, manual: false, grab: false };
  phase: SkatePhase = 'off';
  surface: Surface = surfaceOf('');
  surfaceKey = 'concrete';

  t = 0;
  prevYaw = 0;
  swung = 0;
  prevSpin = 0;
  flip: Flip | null = null;
  flipT = 0;
  spin = 0;
  turned = 0;
  turns = 0;
  prevFlipT = 0;
  prevPush = -1;
  fakie = false;
  popped = false;
  grind: Grind | null = null;
  edge: Edge | null = null;
  noseManual = false;
  wobble = 0;
  lean = 0;
  soak = 0;
  slide = 0;
  hardBail = false;
  thrownBack = false;
  bailFor = 0;
  readonly fetch = new Fetch();
  shaky = 0;
  bailSpeed = 0;
  readonly settled = { x: 0, y: 0, z: 0 };
  settles = 0;
  bailFakie = false;

  private queuedFlip: Flip | null = null;
  private early = 0;
  private next: { grind: boolean; lift: boolean; to?: Edge } | null = null;
  private lifting = false;
  private wantGrind = false;
  private pending: Flip | null = null;
  private aim: Edge | null = null;
  private buffer = 0;
  private base = 0;
  private air: Done[] = [];
  private sense = 0;
  private seek = 0;
  private nth = 0;
  private picks = [0, 0, 0, 0, 0, 0];
  private held = 0;
  private goal = { x: 0, y: 0, z: 0 };
  private at = { x: 0, y: 0, z: 0 };
  private run = 0;
  private cool = 0;
  private knock = 0;
  private stairsTime = 0;
  private vx = 0; private vz = 0;
  private c: Controls = { push: 0, brake: 0, steer: 0, hard: false };
  private spinGoal: number | null = null;
  private steerSpent = false;
  private age = { back: 0, steer: 0, sign: 0 };
  private bodyG = GRAVITY;
  private manualSpent = false;
  private from = { x: 0, y: 0, z: 0 };
  private glide = 0.16;
  private grace = 0;
  private climbTo = NaN;
  private climbFor = 0;
  private climbs = 0;
  private boosted = false;
  private cameIn = 0;
  private aimT = 0;
  private hurried = false;
  private left = 0;
  private gauge = 0;
  private setOff = { x: 0, z: 0 };
  private dodge = 0;
  private watch = 0;
  private need = { o: 0 };
  private world: World;
  private emit: (e: SkateEvent) => void;

  constructor(world: World, emit: (e: SkateEvent) => void) { this.world = world; this.emit = emit; }

  get stopped(): boolean { return this.phase === 'off'; }
  get busy() { return this.phase === 'air' || this.phase === 'grind' || this.phase === 'manual'; }
  get heldFor() { return this.held; }
  get holding() {
    if (this.phase === 'grind' && this.grind) return this.combo.value(this.grind.name, grindPoints(this.grind, this.held));
    if (this.phase === 'manual' && this.held > 0.35) return this.combo.value(this.manualName, manualPoints(this.held));
    if (this.phase === 'air') return this.air.reduce((s, a) => s + (this.flip && a.name === 'Ollie' ? 0 : this.combo.value(a.name, a.points)), 0) + (this.flip ? this.combo.value(this.flip.name, this.flip.points) : 0);
    return 0;
  }
  get airName() { return this.flip?.name ?? this.air[this.air.length - 1]?.name ?? ''; }
  get manualName() { return this.noseManual ? 'Nose Manual' : 'Manual'; }

  start(b: DrivenBody, yaw: number, speed: number) {
    this.ride.reset(yaw, speed);
    this.prevYaw = yaw; this.prevSpin = this.swung = 0;
    this.combo.clear();
    this.clearMoves();
    this.early = this.buffer = this.lean = this.soak = this.slide = this.cool = this.knock = this.stairsTime = this.held = 0;
    this.fakie = false;
    this.next = null; this.shaky = this.grace = this.dodge = this.watch = 0;
    this.manualSpent = this.input.manual;
    this.sense = 0;
    this.set('roll');
    this.read(b);
  }

  stop() { this.fetch.end(); this.bank(); this.clearMoves(); this.phase = 'off'; this.ride.speed = 0; }

  private set(p: SkatePhase) { this.phase = p; this.t = 0; }
  private clearMoves() {
    this.flip = this.queuedFlip = this.pending = null; this.grind = null; this.edge = this.aim = null;
    this.air = []; this.spin = this.prevSpin = this.prevFlipT = 0;
    this.wantGrind = this.popped = this.steerSpent = this.lifting = this.hurried = this.boosted = false; this.spinGoal = null;
    this.climbTo = NaN; this.climbFor = this.climbs = this.gauge = this.dodge = 0; this.left = 1;
  }

  pressOllie() { if (this.phase !== 'bail' || this.t > this.bailFor * 0.8 - BUFFER) this.queue(false, false); }
  get jumping() { return !!this.next && (this.phase === 'roll' || this.phase === 'manual' || this.phase === 'grind' || (this.phase === 'air' && !this.popped && this.t < COYOTE)); }
  get tiring() { return this.phase === 'manual' && this.held > MAX_MANUAL - 3; }
  private queue(grind: boolean, lift: boolean, to?: Edge) { this.buffer = this.phase === 'bail' ? Math.max(BUFFER, this.bailFor - this.t) : BUFFER; this.next = { grind, lift, to }; }

  private chosen(): Flip {
    const i = this.input, A = this.age, lim = this.phase === 'air' ? Math.max(0.3, this.t + 0.15) : 0.3;
    const sg = Math.abs(i.steer) > 0.4 ? Math.sign(i.steer) : 0, side = sg && (sg !== A.sign || A.steer <= lim) ? -i.steer : 0;
    if (i.grab) return flipFor(false, side, this.nth++, true);
    const back = i.brake > 0.4 && A.back <= lim + 0.2, k = (back ? 3 : 0) + (side ? (side < 0 ? 1 : 2) : 0);
    return flipFor(back, side, this.picks[k]++);
  }

  pressTrick(b: DrivenBody) {
    const r = this.ride;
    if (this.jumping) {
      if (this.next!.grind) return;
      this.early = EARLY; this.manualSpent = true; return;
    }
    if (this.phase === 'air') {
      if (this.aim) return;
      const grab = this.input.grab;
      if (!grab && this.cool <= 0.22 && (!this.flip || this.flipT >= this.flip.seconds * 0.6) && r.speed > GRIND_FROM) {
        const e = this.ledgeAhead(b) ?? (this.flip ? null : this.curbBelow(b));
        if (e) {
          if (Math.abs(this.input.steer) > 0.4 && Math.abs(this.spin) < 0.9) { this.steerSpent = true; this.spinGoal = 0; }
          const f = this.flip || e.curb ? null : this.chosen();
          this.lifting = false;
          this.takeAim(b, e);
          this.pending = f;
          if (this.cool <= 0) this.lockOn(b);
          return;
        }
      }
      const left = this.airLeft(b);
      if (!this.flip && left < LEAST_FLIP) return;
      if (Math.abs(this.input.steer) > 0.4 && Math.abs(this.spin) < 0.9) { this.steerSpent = true; this.spinGoal = 0; }
      if (grab && this.flip) return;
      this.doFlip(this.chosen(), left);
    } else if (this.phase === 'roll') {
      if (r.speed > GRIND_FROM) {
        const p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw);
        const e = scan(this.world.probe, p.x, p.y + 0.4, p.z, dx, dz, p.y, clamp(r.speed * 0.4, 1.6, 3.6), { up: TALLEST - 0.4, reach: 1.35, along: 0.45, thorough: true });
        if (e && e.y > p.y + 0.25 && this.meant(b, e)) { this.manualSpent = true; this.queue(true, true, e); return; }
      }
      this.early = EARLY;
    }
  }

  private meant(b: DrivenBody, e: Edge) {
    const r = this.ride, p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw), along = e.dx * dx + e.dz * dz, o = offset(e, p.x, p.z);
    if (!this.standable(b, e)) return false;
    if (along < 0.6 && dx * e.nx + dz * e.nz < 0.3 && !e.thin) return false;
    return o.ahead < 1.2 || Math.abs(o.across) < 1.2;
  }
  private standable(b: DrivenBody, e: Edge) { return b.free(e.x, e.y + 0.05, e.z) || b.free(e.x, e.y + 0.25, e.z); }
  private takeAim(b: DrivenBody, e: Edge) {
    this.wantGrind = true; this.aim = e; this.seek = 0; this.cameIn = this.ride.yaw; this.aimT = 0;
    const need = e.y + 0.3 - b.feet.y;
    if (!e.curb && need > 0) b.vel.y = Math.max(b.vel.y, Math.sqrt(2 * GRAVITY * Math.min(need, 1.6)));
  }

  private airLeft(b: DrivenBody) {
    const p = b.feet, v = b.vel.y, r = this.ride, fall = (g: number) => {
      const drop = Math.max(0, p.y - (Number.isNaN(g) ? Math.min(this.base, p.y - 1) : g));
      return (v + Math.sqrt(Math.max(0, v * v + 2 * GRAVITY * drop))) / GRAVITY + (this.lifting ? 0.08 : 0);
    };
    const g = this.world.probe.height(p.x, p.z, p.y + 0.3, 8), t = fall(g);
    if (r.speed < 1) return t;
    const d = r.speed * Math.min(t, 0.6) * 0.8, ceil = p.y + Math.max(0.3, v > 0 ? (v * v) / (2 * GRAVITY) : 0);
    const h = this.world.probe.height(p.x + fx(r.yaw) * d, p.z + fz(r.yaw) * d, ceil, 8);
    return h < ceil - 0.02 && (h > g || Number.isNaN(g)) ? fall(h) : t;
  }

  private ledgeAhead(b: DrivenBody) {
    const r = this.ride, p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw), y = Math.max(p.y, this.base + 0.5);
    const e = scan(this.world.probe, p.x, y, p.z, dx, dz, this.base, clamp(r.speed * 0.35, 1.2, 3.2), { up: clamp(this.base + TALLEST + 0.05 - y, 0.3, 1.2), reach: 1.4, along: 0.35, thorough: true });
    if (!e || e.y > this.base + TALLEST || e.y < Math.min(this.base, p.y) - 1 || p.y - e.y > 1.8 || !this.standable(b, e)) return null;
    return e;
  }

  private curbBelow(b: DrivenBody) {
    const r = this.ride, p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw), d = Math.min(3, r.speed * 0.25);
    const e = findEdge(this.world.probe, p.x + dx * d, this.base + 0.5, p.z + dz * d, dx, dz, this.base, { curbs: true, up: 0.3, reach: CURB_REACH });
    return e && p.y - e.y < 1.8 && e.dx * dx + e.dz * dz > 0.7 ? abreast(this.world.probe, e, p.x, p.z) : null;
  }

  private doFlip(f: Flip, left: number) {
    if (this.flip) { if (this.flipT > this.flip.seconds * 0.5 && this.air.length < 3) this.queuedFlip = f; return; }
    if (left < f.seconds * 0.5 && !f.grab) this.hurried = true;
    if (left < f.seconds) f = { ...f, seconds: Math.max(LEAST_FLIP, left * 0.92) };
    this.flip = f; this.flipT = this.prevFlipT = 0;
    this.emit({ t: 'flip', flip: f });
  }

  private read(b: DrivenBody) {
    const p = b.feet, r = this.ride, dx = fx(r.yaw), dz = fz(r.yaw);
    this.surfaceKey = b.surface();
    this.surface = surfaceOf(this.surfaceKey);
    readAhead(this.world.probe, p.x, p.y, p.z, dx, dz, this.world.ramps, this.ahead);
    if (!this.ahead.stairs && Math.abs(this.ahead.grade) > 0.08 && this.world.steps(p.x + dx, p.z + dz)) this.ahead.stairs = this.ahead.grade * 2.2;
  }

  step(dt: number, b: DrivenBody) {
    this.prevYaw = this.ride.yaw; this.prevSpin = this.spin; this.prevFlipT = this.flipT; this.prevPush = this.ride.pushAt;
    this.early -= dt;
    this.t += dt;
    const i = this.input, A = this.age, sg = Math.abs(i.steer) > 0.4 ? Math.sign(i.steer) : 0;
    A.back = i.brake > 0.4 ? A.back + dt : 0;
    A.steer = !sg ? 0 : sg === A.sign ? A.steer + dt : dt; A.sign = sg;
    if (!i.manual) this.manualSpent = false;
    this.buffer -= dt;
    if (this.buffer <= 0) this.next = null;
    this.cool -= dt; this.knock -= dt;
    this.soak = Math.max(0, this.soak - dt * 2.8);
    this.grace -= dt; this.shaky = Math.max(0, this.shaky - dt * 1.6);
    const banked = this.combo.tick(dt, this.busy);
    if (banked) this.emit({ t: 'bank', ...banked });
    switch (this.phase) {
      case 'roll': case 'manual': this.roll(dt, b); break;
      case 'air': this.fly(dt, b); break;
      case 'grind': this.grindOn(dt, b); break;
      case 'bail': this.tumble(dt, b); break;
      case 'off': b.step(dt); break;
      default: { const never: never = this.phase; return never; }
    }
    if (this.stopped) return;
    b.yaw = this.ride.yaw;
    b.rush = this.ride.speed > CRUISE - (b.rush ? 2.5 : 1) && this.phase !== 'bail';
  }

  private fall(dt: number, b: DrivenBody) {
    const want = b.vel.y - GRAVITY * dt;
    b.vel.y = want + this.bodyG * dt;
    const v0 = b.vel.y;
    b.step(dt);
    if (!b.grounded && b.vel.y < v0 && b.vel.y !== 0) {
      const g = (v0 - b.vel.y) / dt;
      if (g > 4 && g < 60) this.bodyG = g;
    }
  }

  private swingTo(yaw: number) { const d = wrap(yaw - this.ride.yaw); this.ride.yaw = wrap(yaw); this.prevYaw = wrap(this.prevYaw + d); this.swung += d; }
  private begin(b: DrivenBody) { this.base = b.feet.y; this.setOff.x = b.feet.x; this.setOff.z = b.feet.z; }

  private pop(b: DrivenBody) {
    const n: { grind: boolean; lift: boolean; to?: Edge } = this.next ?? { grind: false, lift: false }, fromGrind = this.phase === 'grind', r = this.ride;
    this.buffer = 0; this.next = null;
    this.endHold();
    this.clearMoves();
    this.begin(b);
    this.steerSpent = this.age.steer > 0.3 || n.grind;
    this.wantGrind = n.grind;
    this.popped = true; this.lifting = !n.lift && this.input.ollie;
    this.cool = fromGrind ? 0.3 : 0.1; this.seek = this.cool;
    this.air.push({ name: 'Ollie', points: 60 });
    b.vel.x = fx(r.yaw) * r.speed; b.vel.z = fz(r.yaw) * r.speed;
    const v0 = n.lift ? popSpeed(true) : popSpeed(false);
    b.jump(v0);
    r.pushAt = -1; r.pushing = false; r.braking = 0; this.slide = 0;
    this.set('air');
    this.emit({ t: 'pop', full: n.lift });
    if (n.grind && n.to) { this.takeAim(b, n.to); return; }
    if (!fromGrind && !n.grind) { this.clearWay(b); this.boosted = b.vel.y > v0 + 0.01; }
    if (!n.grind && this.early > 0) {
      this.early = 0;
      this.pressTrick(b);
    }
  }

  private clearWay(b: DrivenBody) {
    const r = this.ride, p = b.feet, P = this.world.probe, dx = fx(r.yaw), dz = fz(r.yaw);
    if (r.speed < 2 || !P.face || this.ahead.stairs) return;
    const look = clamp(r.speed * 0.35, 0.8, 3.2), f = P.face(p.x, p.y + 0.25, p.z, dx, dz, look);
    if (!f) return;
    const x = p.x + dx * (f.d + 0.15), z = p.z + dz * (f.d + 0.15), h = P.height(x, z, p.y + 1.3, 1.3);
    if (!(h > p.y + 0.25 && h < p.y + 1.0) || !b.free(x, h + 0.05, z)) return;
    const t = clamp((f.d - 0.3) / r.speed, 0.15, 0.3), need = h - p.y + 0.1;
    b.vel.y = Math.max(b.vel.y, Math.min(popSpeed(true), Math.max(Math.sqrt(2 * GRAVITY * need), need / t + (GRAVITY * t) / 2)));
  }

  private roll(dt: number, b: DrivenBody) {
    if (this.buffer > 0 && this.next) { this.pop(b); this.fly(dt, b); return; }
    if ((this.sense -= dt) <= 0) { this.sense = 0.08; this.read(b); }
    const r = this.ride, i = this.input, c = this.c, p = b.feet;
    if (this.surface.kind === 'water') return this.bail(b, 'water', false);
    const up = this.ahead.stairs > 0;

    const crowd = this.world.people(p.x, p.y, p.z, fx(r.yaw), fz(r.yaw), r.speed);
    if (crowd.hit > 0) {
      if (r.speed > 4) return this.bail(b, 'person', r.speed > 7.5);
      r.speed *= 0.6;
    }
    c.push = i.push; c.brake = i.brake; c.hard = i.hard; c.steer = clamp(i.steer + crowd.avoid, -1, 1); c.analog = i.analog;

    if (this.phase === 'roll' && i.manual && !this.manualSpent) {
      if (r.speed > 2 && !up) {
        this.noseManual = (this.nth++ & 1) === 1;
        this.held = 0; this.set('manual'); this.emit({ t: 'manual' });
      } else { this.manualSpent = true; if (!up) this.emit({ t: 'refuse', why: 'Get some speed to manual' }); }
    } else if (this.phase === 'manual') {
      const was = this.held;
      this.held += dt;
      const tired = clamp((this.held - (MAX_MANUAL - 3)) / 3);
      if (was < MAX_MANUAL - 3 && this.held >= MAX_MANUAL - 3) this.emit({ t: 'warn' });
      this.wobble = clamp((Math.sin(this.held * 3.1) * 0.5 + Math.sin(this.held * 7.3) * 0.2) * (1 + tired * 1.5), -1, 1);
      if (!i.manual || r.speed < 1.3 || up || this.held > MAX_MANUAL) { this.endHold(); this.manualSpent = true; this.set('roll'); }
    }
    const manual = this.phase === 'manual';
    if (manual) { c.brake = 0; r.speed = Math.max(r.speed - 0.4 * dt, 0); }

    const digging = Math.abs(r.steer) > 0.75 && r.speed > 5;
    this.slide += ((!manual && i.brake > 0.5 && Math.abs(i.steer) > 0.5 && (r.speed > 4.5 || (this.slide > 0.5 && r.speed > 2.5)) ? 1 : 0) - this.slide) * damp(10, dt);
    const grade = this.ahead.stairs ? clamp(this.ahead.stairs / 2.2, -0.6, 0.6) : this.ahead.grade;
    if (digging && r.pushAt < 0) c.push = 0;
    r.roll(c, this.surface, Math.abs(grade) < 0.02 ? 0 : grade, dt, manual ? 0.7 : (1 + this.slide * 0.45) * (1 - this.shaky * 0.3), !manual && !up);
    if (r.struck) this.emit({ t: 'push' });
    if (up) {
      r.speed = Math.max(0, r.speed - 20 * dt);
      if (r.speed < 0.6 && i.push > 0.3 && (this.stairsTime += dt) > 0.35) { this.emit({ t: 'stairs' }); return; }
    } else this.stairsTime = 0;
    this.lean += (r.steer * clamp(r.speed / 6) - this.lean) * damp(9, dt);

    const want = r.speed, x0 = p.x, y0 = p.y, z0 = p.z;
    const side = this.avoid(dt, b);
    b.vel.x = fx(r.yaw) * want + fz(r.yaw) * side; b.vel.z = fz(r.yaw) * want - fx(r.yaw) * side;
    if (want > 3.5 && this.ahead.stairs < -0.3) { this.launchOff(b); b.jump(0.6); this.fall(dt, b); return; }
    b.step(dt);
    if (!b.grounded) { this.launchOff(b); return; }
    const mx = p.x - x0, mz = p.z - z0, got = (side ? (mx * fx(r.yaw) + mz * fz(r.yaw)) : Math.hypot(mx, mz)) / dt, rise = p.y - y0;
    if (rise > 0.07) {
      this.lip(want);
      return;
    }
    if (want < 0.8 || rise > 0.04) return;
    const kept = got / want;
    let kind = Ride.impact(want, kept);
    if (kind !== 'none' && !up && this.stepUp(b, dt)) { this.lip(want); return; }
    if (kind === 'bump' || kind === 'bail') {
      const way = want > 2 ? wayRound(b, fx(r.yaw), fz(r.yaw), this.dodge || i.steer, 0, this.need) : 0;
      if (way && this.slip(dt, b, way)) {
        if (this.knock <= 0 && want > 3) { this.knock = 0.5; r.speed *= this.need.o > 0.3 ? 0.75 : 0.88; this.emit({ t: 'bump', force: want * 0.5 }); this.soak = 0.3; this.shaky = 0.5; }
        this.dodge = way * 0.1;
        return;
      }
      if (kind === 'bail' && (this.grace > 0 || want < 6.8)) kind = 'bump';
    }
    switch (kind) {
      case 'none': return;
      case 'bail':
        this.vx = -fx(r.yaw) * 2.6; this.vz = -fz(r.yaw) * 2.6;
        return this.bail(b, 'wall', true, true);
      case 'bump':
        if (want > 1.8 && this.knock <= 0) { this.emit({ t: 'bump', force: want }); this.soak = 0.5; this.knock = 0.4; if (want > 4) this.shaky = 0.7; }
        r.speed = Math.min(got, 1.2);
        if (this.phase === 'manual') { this.endHold(); this.manualSpent = true; this.set('roll'); }
        return;
      case 'glance':
        r.speed = Math.max(got, want - 12 * dt);
        r.yaw = wrap(r.yaw + clamp(wrap(yawOf(mx, mz) - r.yaw), -8 * dt, 8 * dt));
        if (this.knock <= 0 && want - got > 1.5) { this.knock = 0.6; this.emit({ t: 'bump', force: want - got }); }
        return;
      default: { const never: never = kind; return never; }
    }
  }

  private lip(want: number) {
    if (this.knock <= 0 && want > 1.5) { this.ride.speed *= 0.95; this.knock = 0.4; this.soak = 0.25; this.emit({ t: 'lip' }); }
  }

  private stepUp(b: DrivenBody, dt: number) {
    if (this.ahead.stairs) return false;
    const r = this.ride, p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw), h = topAhead(this.world.probe, b, dx, dz, 0.42);
    if (!(h > p.y + 0.04)) return false;
    this.at.x = p.x + dx * r.speed * dt; this.at.y = h + 0.01; this.at.z = p.z + dz * r.speed * dt;
    this.shift(b, true);
    return true;
  }

  private slip(dt: number, b: DrivenBody, way: number): boolean {
    const r = this.ride, p = b.feet, dx = fx(r.yaw), dz = fz(r.yaw), d = Math.min(0.12, Math.max(0.05, r.speed * 0.6 * dt));
    const x = p.x + dz * way * d, z = p.z - dx * way * d;
    if (!b.free(x, p.y + 0.05, z)) return false;
    this.at.x = x; this.at.y = p.y; this.at.z = z;
    this.shift(b, b.grounded);
    return true;
  }
  private shift(b: DrivenBody, grounded: boolean) {
    this.settled.x = this.at.x - b.feet.x; this.settled.y = this.at.y - b.feet.y; this.settled.z = this.at.z - b.feet.z;
    this.settles++;
    b.carry(this.at, grounded);
  }

  private avoid(dt: number, b: DrivenBody) {
    const r = this.ride, p = b.feet, P = this.world.probe;
    if (!this.dodge && P.face && r.speed > 3 && (this.watch -= dt) <= 0) {
      this.watch = 0.1;
      const dx = fx(r.yaw), dz = fz(r.yaw), look = Math.min(3, 0.6 + r.speed * 0.25);
      for (const o of SHOULDER) {
        const f = P.face(p.x + dz * o, p.y + 0.7, p.z - dx * o, dx, dz, look);
        if (!f || Math.abs(f.nx * dx + f.nz * dz) < 0.7) continue;
        const way = wayRound(b, dx, dz, o, f.d, this.need);
        if (way && this.need.o < 0.3) this.dodge = way * (this.need.o + 0.05);
        break;
      }
    }
    if (!this.dodge) return 0;
    const v = clamp(this.dodge * 12, -2.5, 2.5);
    this.dodge -= v * dt;
    if (Math.abs(this.dodge) < 0.01 || r.speed < 1.5) this.dodge = 0;
    return v;
  }

  private launchOff(b: DrivenBody) {
    this.endHold();
    this.clearMoves();
    this.begin(b);
    this.ride.pushAt = -1; this.ride.pushing = false; this.ride.braking = 0;
    this.cool = this.seek = 0.2;
    this.set('air');
  }

  private fly(dt: number, b: DrivenBody) {
    const r = this.ride, i = this.input, p = b.feet;
    if (!this.popped && this.t < COYOTE && this.buffer > 0 && this.next) this.pop(b);
    if (this.lifting) {
      if (i.ollie && this.t < LIFT.time) {
        b.vel.y += LIFT.accel * dt;
        if (this.boosted && b.feet.y - this.base + (b.vel.y * b.vel.y) / (2 * GRAVITY) > 1.25) this.lifting = false;
      } else this.lifting = false;
    }
    if ((this.gauge -= dt) <= 0) { this.gauge = 0.05; this.left = this.airLeft(b); } else this.left -= dt;
    if (Math.abs(i.steer) < 0.3) this.steerSpent = false;
    const turning = Math.abs(i.steer) > 0.3 && !this.steerSpent && (this.popped || this.t > 0.3);
    if (turning && this.left > 0.14) {
      this.spinGoal = null;
      this.spin += i.steer * 9 * dt;
    } else if (this.spin !== 0) {
      this.spinGoal ??= Math.sign(this.spin) * halfTurns(this.spin + (turning ? Math.sign(this.spin) * 1.2 : 0)) * Math.PI;
      this.spin += clamp((this.spinGoal - this.spin) * (this.left < 0.2 ? 24 : 16), -12, 12) * dt;
    }
    if (this.steerSpent && !this.aim && !this.flip && Math.abs(this.spin) < 0.1 && this.popped) r.yaw = wrap(r.yaw + i.steer * 0.6 * dt);
    if (this.flip) {
      if (!this.flip.grab && this.left + 0.03 < this.flip.seconds - this.flipT) this.flipT += dt;
      if ((this.flipT += dt) >= this.flip.seconds) this.catchFlip(b);
    }

    let mx = fx(r.yaw) * r.speed, mz = fz(r.yaw) * r.speed;
    if (this.aim) {
      this.aimT += dt;
      const e = this.aim;
      if (!follow(this.world.probe, e, p.x, p.z) || this.aimT > 0.9 || r.speed < 1) this.loseAim(b);
      else if (this.cool <= 0 && this.lockOn(b)) { this.grindOn(dt, b); return; }
      else {
        const o = offset(e, p.x, p.z), rise = e.y - p.y;
        const along = Math.max(3.5, r.speed);
        let cross = clamp(o.across * 7, -5.5, 5.5);
        if (rise > -0.02 && !e.curb) {
          if (Math.abs(o.across) < e.inset + 0.45 && o.ahead < 0.5) cross *= 0.15;
          b.vel.y = Math.max(b.vel.y, Math.sqrt(2 * GRAVITY * Math.min(1.5, rise + 0.3)));
        }
        if (!e.curb && o.ahead > 0.4 && b.vel.y < 0 && rise > -0.3) b.vel.y = Math.max(b.vel.y, -0.5);
        if (e.curb && b.vel.y > 1.5) b.vel.y -= 14 * dt;
        const w = 0.4 + 0.6 * smooth(0, 0.12, this.aimT);
        mx = mix(mx, e.dx * along + e.nx * cross, w); mz = mix(mz, e.dz * along + e.nz * cross, w);
        r.yaw = wrap(r.yaw + clamp(wrap(yawOf(e.dx, e.dz) - r.yaw), -3.5 * dt, 3.5 * dt));
      }
    }
    if (!this.aim && r.speed > GRIND_FROM && this.cool <= 0 && b.vel.y < 2.5 && (this.seek -= dt) <= 0) {
      this.seek = 0.06;
      if (this.tryGrind(b, false, 0.45)) { this.grindOn(dt, b); return; }
    }
    const sp = r.speed;
    const dx = fx(r.yaw), dz = fz(r.yaw), x0 = p.x, z0 = p.z;
    if (!Number.isNaN(this.climbTo)) {
      const goal = this.climbTo;
      if ((this.climbFor -= dt) <= 0 || p.y >= goal - 0.01) { this.climbTo = NaN; b.vel.y = Math.min(b.vel.y, 2.5); }
      else { this.rise(dt, b); return; }
    }
    if (!this.aim && sp > 4 && this.world.people(p.x, p.y, p.z, dx, dz, sp).hit > 0) return this.bail(b, 'person', sp > 7.5);
    b.vel.x = mx; b.vel.z = mz;
    this.fall(dt, b);
    const asked = Math.hypot(mx, mz);
    if (asked > 0.8) {
      const ax = p.x - x0, az = p.z - z0, got = Math.hypot(ax, az) / dt;
      if (got < asked * 0.7 && asked - got > 1) {
        if (this.aim ? this.lockOn(b, true) : got < asked * 0.5 && this.tryGrind(b, true, 0.8)) return;
        const left = b.vel.y > 0 ? (b.vel.y * b.vel.y) / (2 * GRAVITY) : 0;
        const h = this.climbs < 3 ? topAhead(this.world.probe, b, dx, dz, (!this.popped ? 0.35 : this.t < 0.7 ? 0.5 : 0.3) + left, 0.35) : NaN;
        if (h - this.base < 1.35) {
          this.climbs++;
          if (h > p.y + left + 0.15 && this.knock <= 0) { this.knock = 0.4; this.soak = 0.3; this.emit({ t: 'lip' }); r.speed *= 0.92; }
          this.climbTo = Math.max(h, p.y) + 0.03; this.climbFor = 0.35; this.lifting = false;
          b.jump(Math.max(b.vel.y, 1));
          this.rise(dt, b);
          return;
        }
        const way = got < asked * 0.5 && !b.grounded ? wayRound(b, dx, dz, i.steer) : 0;
        if (way && this.slip(dt, b, way)) r.speed = Math.max(Math.min(sp, 2), sp - 10 * dt);
        else if (got >= asked * 0.35) {
          r.speed = Math.max(got, sp - 25 * dt);
          r.yaw = wrap(r.yaw + clamp(wrap(yawOf(ax, az) - r.yaw), -10 * dt, 10 * dt));
          if (this.knock <= 0) { this.knock = 0.5; this.emit({ t: 'bump', force: asked - got }); }
        } else {
          if (sp > 10 && !b.grounded) { this.vx = -dx * 1.8; this.vz = -dz * 1.8; return this.bail(b, 'wall', true, true); }
          if (this.knock <= 0) { this.knock = 0.5; this.emit({ t: 'bump', force: sp }); this.shaky = 0.8; }
          r.speed = got;
        }
      }
    }
    this.lean -= this.lean * damp(5, dt);
    if (b.grounded && !(this.aim && this.lockOn(b, true))) this.land(b, this.climbs ? Math.max(b.landed, 4.5) : b.landed);
  }

  private rise(dt: number, b: DrivenBody) {
    const p = b.feet;
    this.at.x = p.x; this.at.y = Math.min(this.climbTo, p.y + clamp(b.vel.y, 4.5, 6.5) * dt); this.at.z = p.z;
    b.vel.y = Math.max(1, b.vel.y - GRAVITY * 0.5 * dt);
    b.carry(this.at, false);
  }

  private loseAim(b: DrivenBody) {
    const f = this.pending;
    this.pending = this.aim = null; this.wantGrind = false; this.seek = 0.1;
    if (f && !this.flip) { const left = this.airLeft(b); if (left > 0.18) this.doFlip(f, left); }
  }

  private lockOn(b: DrivenBody, now = false) {
    const e = this.aim, p = b.feet;
    if (!e) return false;
    follow(this.world.probe, e, p.x, p.z);
    const o = offset(e, p.x, p.z), rise = e.y - p.y;
    if (o.ahead > (now ? 1.2 : 0.35)) return false;
    if (!now) {
      if (Math.abs(o.across) > 0.75) return false;
      if (e.curb ? rise < -0.9 : rise > 0.35 || (rise < -0.7 && b.vel.y > -6) || (b.vel.y > 2 && this.aimT < 0.2)) return false;
    }
    if (!this.standable(b, e)) { this.loseAim(b); return false; }
    return this.lock(b, e, wrap(yawOf(e.dx, e.dz) - this.cameIn));
  }

  private catchFlip(b?: DrivenBody) {
    const f = this.flip!;
    if (this.air[0]?.name === 'Ollie') this.air.shift();
    this.air.push({ name: f.name, points: f.points });
    this.flip = null;
    this.emit({ t: 'catch' });
    const q = this.queuedFlip;
    this.queuedFlip = null;
    if (q && b) { const left = this.airLeft(b); if (left > q.seconds * 0.6) this.doFlip(q, left); }
  }

  private scoreJump(gap: number) {
    const spin = this.spinGoal ?? this.spin;
    this.turned = (Math.sign(spin) * halfTurns(spin)) || 0; this.turns++;
    for (const done of this.combo.addJump(this.air, spin, gap)) this.emit({ t: 'trick', done });
    if (halfTurns(spin) % 2) this.fakie = !this.fakie;
    this.air = []; this.spin = this.prevSpin = this.prevFlipT = 0; this.spinGoal = null;
  }

  private land(b: DrivenBody, impact: number) {
    const r = this.ride, caught = !!this.flip && !this.flip.grab && this.flipT < this.flip.seconds * 0.8;
    const crooked = this.spinGoal === null ? Math.abs(Math.abs(this.spin) - halfTurns(this.spin) * Math.PI) > 1.8 : Math.abs(this.spinGoal - this.spin) > 1.8;
    const sketchy = (this.hurried || caught || crooked) && r.speed > 2;
    const drop = this.base - b.feet.y;
    this.read(b); this.sense = 0.1;
    if (this.surface.kind === 'water') return this.bail(b, 'water', false);
    if (impact > TOO_FAR) return this.bail(b, 'drop', true);
    this.queuedFlip = null;
    if (this.flip) this.catchFlip();
    const gap = this.popped && drop > 0.6 ? Math.max(0.9, drop) : !this.popped && drop > 1.5 ? drop * 0.7 : 0;
    this.scoreJump(gap);
    this.clearMoves();
    this.manualSpent = false;
    this.set('roll');
    if (impact > 2.5 || sketchy) {
      this.soak = clamp(impact / 12, 0.3, 1);
      this.grace = 0.35;
      if (sketchy) this.emit({ t: 'land', impact, sketchy }); else this.emit({ t: 'land', impact });
    }
    if (sketchy) { this.shaky = 1; r.speed *= 0.85; }
    else if (impact > 14) this.shaky = Math.max(this.shaky, clamp((impact - 10) / 10, 0.5, 1));
    if (impact > 12) r.speed *= mix(0.94, 0.75, clamp((impact - 12) / 12));
    if (this.surface.kind === 'soft' && impact > 3) this.ride.speed *= 0.7;
    if (this.input.manual && this.ride.speed < 2) this.manualSpent = true;
  }

  private tryGrind(b: DrivenBody, asked: boolean, up: number) {
    const r = this.ride, p = b.feet;
    if (r.speed < GRIND_FROM || (!asked && (!this.popped || this.flip || this.cool > 0))) return false;
    if (this.flip && this.flipT < this.flip.seconds * 0.6) return false;
    const dx = fx(r.yaw), dz = fz(r.yaw), ceil = Math.min(up, this.base + TALLEST + 0.05 - p.y);
    const e = findEdge(this.world.probe, p.x + dx * 0.3, p.y, p.z + dz * 0.3, dx, dz, this.base, { up: Math.max(0.15, ceil), reach: asked ? 1.2 : 0.9, along: asked ? 0.4 : 0.78, from: asked ? undefined : this.setOff, thorough: asked });
    if (e && !asked && !e.thin && (this.setOff.x - e.x) * e.nx + (this.setOff.z - e.z) * e.nz > -0.05) return false;
    if (!e || e.y > this.base + TALLEST) return false;
    if (!asked && (e.y < p.y - 0.45 || e.rise > 1.6 || e.y < this.base - 0.2)) return false;
    if (asked && (e.y < p.y - 1 || this.cool > 0.2)) return false;
    if (!this.standable(b, e)) return false;
    return this.lock(b, e, wrap(yawOf(e.dx, e.dz) - r.yaw));
  }

  private lock(b: DrivenBody, e: Edge, turn: number) {
    const r = this.ride, p = b.feet;
    this.queuedFlip = null;
    if (this.flip) this.catchFlip();
    if (this.air[0]?.name === 'Ollie' && !halfTurns(this.spinGoal ?? this.spin)) this.air.shift();
    this.scoreJump(0);
    const keep = this.input.manual;
    this.clearMoves();
    this.manualSpent = keep;
    this.grind = grindFor(turn, e.thin || e.curb, e.curb ? 0 : this.nth++);
    if (this.grind.across) this.grind = { ...this.grind, across: this.grind.across * (turn < 0 ? -1 : 1) };
    this.edge = e;
    r.speed = clamp(Math.max(mix(r.speed * 0.8, r.speed, Math.cos(turn)), 5.2), 0, TOP);
    r.steer = r.turn = 0;
    this.swingTo(yawOf(e.dx, e.dz));
    Object.assign(this.goal, { x: e.x, y: e.y, z: e.z });
    this.held = this.run = 0;
    this.from.x = e.x - p.x; this.from.y = e.y - p.y; this.from.z = e.z - p.z;
    this.glide = clamp(0.12 + Math.hypot(this.from.x, this.from.y, this.from.z) * 0.12, 0.14, 0.3);
    this.set('grind');
    this.emit({ t: 'grind', on: true });
    return true;
  }

  private grindOn(dt: number, b: DrivenBody) {
    const e = this.edge!, r = this.ride, g = this.goal, i = this.input;
    if (this.buffer > 0 && this.next) {
      const steered = Math.abs(i.steer) > 0.4, open = e.dz * e.nx - e.dx * e.nz > 0 ? -1 : 1;
      this.swingTo(r.yaw + (steered ? Math.sign(i.steer) * 0.25 : e.thin || e.curb ? 0 : open * 0.12));
      this.pop(b);
      this.steerSpent = steered;
      return;
    }
    this.held += dt;
    this.wobble = Math.sin(this.held * 4.3) * 0.45;
    const d = r.speed * dt;
    g.x += e.dx * d; g.z += e.dz * d; this.run += d;
    let end = this.held > 12 || r.speed < 2.2 || (i.brake > 0.5 && this.t > 0.3 && this.age.back < this.t);
    let blocked = false;
    if (!end && this.run > 0.4) {
      const y0 = e.y;
      end = !track(this.world.probe, e, this.run);
      if (!end && !b.free(e.x + e.dx * 0.45, e.y + 0.3, e.z + e.dz * 0.45)) end = blocked = true;
      if (!end) r.speed = clamp(r.speed + (y0 - e.y) * 1.2, 0, TOP);
      this.run = 0;
    }
    r.speed -= 0.45 * dt;
    if (end) { this.leaveEdge(b, blocked); return; }
    const lat = (e.x - g.x) * e.nx + (e.z - g.z) * e.nz, k = damp(14, dt);
    g.x += e.nx * lat * k; g.z += e.nz * lat * k;
    g.y += (e.y - g.y) * damp(16, dt);
    const u = clamp(this.t / this.glide), ease = (k: number) => 1 - k * k * (3 - 2 * k), low = this.from.y > 0;
    const rest = ease(low ? clamp((u - 0.15) / 0.85) : u), high = ease(low ? clamp(u / 0.65) : u);
    this.at.x = g.x - this.from.x * rest; this.at.z = g.z - this.from.z * rest;
    this.at.y = g.y - this.from.y * high + (low ? Math.sin(u * Math.PI) * 0.1 : 0);
    r.yaw = wrap(r.yaw + wrap(yawOf(e.dx, e.dz) - r.yaw) * damp(12, dt));
    this.lean -= this.lean * damp(6, dt);
    b.vel.x = e.dx * r.speed; b.vel.y = 0; b.vel.z = e.dz * r.speed;
    b.carry(this.at, true);
  }

  private leaveEdge(b: DrivenBody, blocked: boolean) {
    const e = this.edge!, r = this.ride;
    this.endHold();
    const sp = Math.max(r.speed, 3), down = blocked || r.speed < 3.5;
    r.speed = sp;
    if (down && !e.curb) {
      let x = -e.nx, z = -e.nz;
      if (!b.free(b.feet.x + x, b.feet.y, b.feet.z + z)) { x = e.nx; z = e.nz; }
      this.swingTo(yawOf(e.dx + x * 0.7, e.dz + z * 0.7));
    }
    this.clearMoves();
    this.begin(b);
    this.manualSpent = false;
    this.cool = this.seek = 0.4;
    b.vel.x = fx(r.yaw) * sp; b.vel.z = fz(r.yaw) * sp;
    b.jump(1.8);
    this.set('air');
  }

  private endHold() {
    if (this.phase === 'grind' && this.grind) {
      this.emit({ t: 'grind', on: false });
      this.emit({ t: 'trick', done: this.combo.add(this.grind.name, grindPoints(this.grind, this.held)) });
      this.grind = null; this.edge = null;
    } else if (this.phase === 'manual' && this.held > 0.35) {
      this.emit({ t: 'trick', done: this.combo.add(this.manualName, manualPoints(this.held)) });
    }
    this.held = 0;
  }

  cashIn(b: DrivenBody) {
    if (this.phase === 'manual') { this.endHold(); this.manualSpent = true; this.set('roll'); }
    if (this.phase === 'grind') { this.leaveEdge(b, false); this.manualSpent = true; }
    return this.bank();
  }

  bank() {
    if (this.phase === 'grind' || this.phase === 'manual') this.endHold();
    const c = this.combo.bank();
    if (c) this.emit({ t: 'bank', ...c });
    return c?.points ?? 0;
  }

  bail(b: DrivenBody, reason: BailReason, hard: boolean, thrown = false) {
    if (this.phase === 'bail' || this.phase === 'off') return;
    const r = this.ride;
    if (this.phase === 'grind') { this.emit({ t: 'grind', on: false }); b.jump(0.5); }
    this.bailSpeed = r.speed;
    if (!thrown) { const v = Math.min(r.speed, 9) * (hard ? 0.75 : 0.6); this.vx = fx(r.yaw) * v; this.vz = fz(r.yaw) * v; }
    this.combo.clear(); this.clearMoves();
    this.held = this.buffer = this.slide = this.lean = this.soak = this.shaky = this.grace = 0; this.next = null;
    r.pushAt = -1; r.pushing = false; r.braking = 0;
    this.thrownBack = thrown; this.fetch.end();
    this.hardBail = hard;
    this.bailFor = hard ? 1.65 : 0.85;
    this.bailFakie = this.fakie;
    r.speed = Math.hypot(this.vx, this.vz);
    this.fakie = false;
    this.set('bail');
    this.emit({ t: 'bail', reason, hard });
  }

  get tumbling() { return this.hardBail && !this.thrownBack; }

  private tumble(dt: number, b: DrivenBody) {
    const F = this.fetch;
    if (F.on) F.step(dt, b, this.next !== null || this.input.push > 0.3);
    if (F.up) {
      this.vx = this.vz = this.ride.speed = 0;
      if (F.done && b.grounded) { F.end(); this.prevYaw = this.ride.yaw = F.heading; this.recovered(b); }
      return;
    }
    const k = b.grounded ? Math.exp(-(this.tumbling && this.t < 0.55 ? 3 : this.thrownBack && this.t < 0.5 ? 3.5 : 8) * dt) : 1;
    this.vx *= k; this.vz *= k;
    b.vel.x = this.vx; b.vel.z = this.vz;
    const x0 = b.feet.x, z0 = b.feet.z;
    if (b.grounded) b.step(dt); else this.fall(dt, b);
    if (Math.hypot(b.feet.x - x0, b.feet.z - z0) / dt < Math.hypot(this.vx, this.vz) * 0.5) { this.vx *= 0.4; this.vz *= 0.4; }
    this.ride.speed = Math.hypot(this.vx, this.vz);
    const ready = this.t > this.bailFor || (this.t > this.bailFor * 0.8 && (this.next !== null || this.input.push > 0.3));
    if (b.grounded && ready && !F.on) this.recovered(b);
  }
  private recovered(b: DrivenBody) {
    this.read(b);
    this.ride.reset(this.ride.yaw, this.thrownBack ? 0 : Math.min(this.ride.speed, 2));
    if (this.buffer <= 0) this.next = null; else this.buffer = BUFFER;
    this.manualSpent = this.input.manual;
    this.set('roll');
    this.emit({ t: 'recover' });
  }
}
