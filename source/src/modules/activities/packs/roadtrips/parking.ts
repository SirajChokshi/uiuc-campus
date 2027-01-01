import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { grade } from '../../missions/career.ts';
import { giveWay } from '../../play-real/traffic/loose.ts';
import type { PackActivity, Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { pick, rngFrom } from '../../sites.ts';
import { layCourse, type Bay, type Course, type Lot, type Pose } from './lot.ts';
import { many, type Paint } from './props.ts';
import { tripCones } from '../../play-real/jobs/trips.ts';
import { clamp, local, relative, xz, type Rng } from './routes.ts';
import { fit, LEVELS, overlap, PAR, parkPoints, parkWord, tolerance, touches, type Fit, type Level, type Move } from './rules.ts';
import { boxOf, dressed, isCompact, Trip, tripPlan, type Person } from './trip.ts';
import { BAD, GOOD, WARN, type Row } from './ui.ts';
import { VEGA } from './voices.ts';

export const PARKING = 'roadtrips-parking';
const COACH = 'Coach Vega';
const TEXT: Record<Move, string> = { either: 'Park any way you like', nose: 'Park nose first', back: 'Back into the space', parallel: 'Parallel park' };
const SHORT: Record<Move, string> = { either: 'Open space', nose: 'Nose in', back: 'Back in', parallel: 'Parallel park' };
const FILLER: VehicleKind[] = ['sedan', 'hatchback', 'suv', 'sedan'];
const PAINTS = ['#8a1c1c', '#d8dadd', '#2b4f7e', '#5c6168', '#1f2226', '#6b7d5a', '#b9a47e'];

export const levelOf = (done: number): Level => Math.min(2, done) as Level;
const pay = (l: Level) => kit.wage([110, 125, 150][l], 1 + l * 0.15);

export function parkingTrip(lot: Lot, done: () => number): PackActivity {
  const a = lot.aisle, where = lot.name;
  const side = a.rows.get(1)!.length >= a.rows.get(-1)!.length ? -1 : 1;
  return {
    id: PARKING, kind: 'precision_parking', name: 'Precision parking', meet: true, suggest: 4,
    at: local(a.origin, a.yaw, 0, side * (a.half + 1.5)), reward: pay(levelOf(done())),
    description: `Join Coach Vega’s parking bootcamp ${lot.lot ? `in ${where}${lot.place && !where.includes(lot.place) ? ` near ${lot.place}` : ''}` : `on ${lot.name}`}. Nail each spot and spare the cones.`,
    plan(_from, n, rng) {
      const level = levelOf(done()), seed = `park${rng()}`;
      const count = n < 0 ? 1 : layCourse(a, level, rngFrom(seed), () => true).bays.length;
      return tripPlan({
        reward: pay(level), text: TEXT.either, steps: Math.max(1, count), fits: isCompact,
        vehicle: { kind: 'hatchback', at: local(a.origin, a.yaw, 1), yaw: a.yaw, seat: true, color: '#2f7fe0' },
        script: { traffic: 0.2, crowd: 0.2 },
        make: (s, car) => new Parking(s, car, lot, level, rngFrom(seed)),
      });
    },
  };
}

interface Cone { p: XZ; v: XZ; fall: number; yaw: number; down: boolean; bay: number }
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

export class Parking extends Trip {
  readonly course: Course; readonly level: Level; readonly lot: Lot;
  i = 0;
  points: number[] = [];
  now!: Fit;
  private clock = 0; private settle = 0; private shifts = 0; private gear = 0; private hits = 0; private knock = 0;
  private swept = 0; private stuck = 0; private touching = new Set<Vehicle>();
  private coached = false;
  private cars: Vehicle[] = [];
  private cones: Cone[] = [];
  private coneMesh: THREE.InstancedMesh;
  private mark: Paint; private prep: Paint;
  private view: CanvasRenderingContext2D;
  private coach: Person | null = null;
  private rng: Rng;
  private pause = 0; private inside = false; private sensor = 0; private watching = 0; private fadeIn = 0;
  private tickT = 0; private lined = false; private prepOut = 1;
  get setup(): Pose | null {
    const b = this.bay;
    if (b.move === 'back') return b.gate;
    return b.move === 'parallel' ? { at: local(b.at, b.yaw, b.cars.length ? dist(b.cars[0].at, b.at) - 1 : 6, -b.side * (this.box.w / 2 + 1.9)), yaw: b.yaw } : null;
  }
  private zoom = 8;
  dropped = 0;

  constructor(s: Session, car: Vehicle, lot: Lot, level: Level, rng: Rng) {
    super(s, car, `${LEVELS[level]} course`, ['Care'], COACH);
    this.lot = lot; this.level = level; this.rng = rng;
    this.clearAll();
    const free = (p: XZ, yaw: number, w: number, l: number) => !s.sites.blocked(p) && this.open(p, yaw, w, l);
    let course = layCourse(lot.aisle, level, rngFrom(String(rng())), free, this.box);
    if (course.bays.length < 2) course = layCourse(lot.aisle, level, rng, () => true, this.box);
    this.course = course;
    this.mark = this.decal(); this.prep = this.decal();
    this.view = this.ui.canvas().getContext('2d')!;
    this.course.bays.forEach((b, k) => { for (const p of b.cones) this.cones.push({ p, v: [0, 0], fall: 0, yaw: 0, down: false, bay: k }); });
    this.coneMesh = many('cone', Math.max(1, this.cones.length), !this.low);
    this.root.add(this.coneMesh);
    s.cleanup(() => this.coneMesh.dispose());
  }
  get bay(): Bay { return this.course.bays[this.i]; }

  private inZone(p: XZ, pad = 0) {
    const z = this.course?.aisle ?? { a: { at: this.lot.aisle.origin, yaw: this.lot.aisle.yaw }, length: this.lot.aisle.length, reach: this.lot.aisle.half + 6.5 };
    const [f, r] = relative(z.a.at, z.a.yaw, p);
    return f > -8 - pad && f < z.length + 8 + pad && Math.abs(r) < z.reach + pad;
  }
  private clearAll() { this.sweep(this.lot.center, this.lot.aisle.length / 2 + 20, (v) => !this.inZone(xz(v))); }

  start() {
    const { s } = this;
    if (this.course.bays.length && s.plan.steps.length !== this.course.bays.length) s.plan.steps.length = Math.min(s.plan.steps.length, this.course.bays.length);
    this.course.bays.length = Math.min(this.course.bays.length, s.plan.steps.length);
    if (!this.course.bays.length) { s.fail('The lot is full today'); return; }
    this.cones = this.cones.filter((c) => c.bay < this.course.bays.length);
    this.S.vehicles.setDamageRules?.(this.car, { scale: 0 });
    s.cleanup(() => this.S.vehicles.setDamageRules?.(this.car, null));
    for (const b of this.course.bays) for (const c of b.cars) {
      const v = s.spawn(pick(FILLER, this.rng), c.at, c.yaw, { color: pick(PAINTS, this.rng), kinematic: true, driver: 'none', enterable: false });
      if (v) { this.cars.push(v); giveWay(v, { from: 3, tether: 0.8 }); }
    }
    this.layCones(); tripCones(this, this.cones, (dt) => this.moveCones(dt), () => this.bump(null, true));
    this.action(() => 'Line up and try again', () => this.canReset, () => this.reset(), 4);
    const spot = this.stand(this.bay, 4);
    if (spot) { this.coach = this.person(dressed(s.ctx, { seed: 4410, outfit: 'casual', shirt: '#2f7fe0', backpack: false }, 'female', /jogger|athlete/), spot, kit.yawTo(spot, this.here), 'wave'); }
    this.talk.must(s.retried ? VEGA.again : this.level ? this.talk.fill(VEGA.up, '{LEVEL}', LEVELS[this.level]) : VEGA.hello);
    this.now = fit(this.bay.at, this.bay.yaw, this.bay.move, this.level, this.here, this.car.yaw, this.box);
  }
  private stand(b: Bay, more = 0): XZ | undefined {
    const z = this.lot.aisle, [u, r] = relative(z.origin, z.yaw, b.at), k = Math.sign(r);
    return [[u + 8 + more, k * (z.half + 3.5)], [u - 8 - more, k * (z.half + 3.5)], [u + 8, k * (z.half + 5.5)], [u - 8, k * (z.half + 1.5)]]
      .map(([f, q]) => local(z.origin, z.yaw, f, q)).find((p) => !this.s.sites.blocked(p, 0.5) && this.cars.every((o) => dist(xz(o), p) > 3.5) && this.course.bays.every((q) => dist(q.at, p) > 4));
  }
  override idlePress() {
    if (this.pause > 0 || this.advance) return;
    this.refuse(this.now.inside ? 'Just hold still in the box' : 'Give it a shot first');
  }
  get canReset() { return !this.now.inside && this.pause <= 0 && (this.clock > 15 || (this.clock > 6 && this.hits > 0) || this.stuck > 2); }

  override begin(i: number) {
    this.i = Math.min(i, this.course.bays.length - 1);
    this.s.step.text = TEXT[this.bay.move];
    this.clock = this.settle = this.shifts = this.gear = this.hits = this.stuck = 0;
    this.coached = false; this.lined = false; this.prepOut = 1; this.inside = false; this.fadeIn = 0;
    this.now = fit(this.bay.at, this.bay.yaw, this.bay.move, this.level, this.here, this.car.yaw, this.box);
    if (i === 0 && this.bay.move === 'either' && !this.s.retried) return;
    this.talk.must(VEGA.moves[this.bay.move]);
    const f = this.coach, spot = i && f ? this.stand(this.bay) : undefined;
    if (f && spot) { this.watching = 1e9; f.play('idle'); f.walk(spot, () => { this.watching = 0; f.face(this.here); }, 3); }
  }

  private reset() {
    const g = this.bay.gate;
    this.relocate(g.at, g.yaw, () => { this.shifts += 2; this.gear = 0; this.stuck = 0; this.touching.clear(); this.sound('car_lock', 0.6); });
  }

  tick(dt: number) {
    const b = this.bay, v = this.car, p = this.here, d = dist(p, b.at), sp = v.speed;
    if ((this.swept -= dt) <= 0) { this.swept = 1; this.clearAll(); }
    if (!this.inZone(p, 60)) { this.s.fail('You drove off the course'); return; }
    if (this.pause > 0) { this.pause -= dt; this.s.hold(v); this.moveCones(dt); if (this.pause <= 0) this.advance = true; return; }
    if (this.advance) return;
    this.fadeIn = Math.min(1, this.fadeIn + dt * 2.5);
    if (this.lined) this.prepOut = Math.max(0, this.prepOut - dt * 3);
    if (d < 22 || this.clock > 0) this.clock += dt;
    const tol = tolerance(this.level, b.move, this.box);
    this.creep(3.8 + clamp((d - 8) / 14) * 7, dt, d < 14 ? 2.6 : 4.5);
    this.watch(dt);
    const ease: Level = this.clock > 70 ? 0 : this.level;
    const f = (this.now = fit(b.at, b.yaw, b.move, ease, p, v.yaw, this.box));
    const g0 = this.setup;
    if (g0 && !this.lined && (dist(p, g0.at) < 3 || d < 4)) { this.lined = true; this.sound('select', 0.6); this.s.ctx.input.rumble?.(0.15, 60); this.refresh(); }
    if (this.clock > 0) {
      const g = sp > 0.4 ? 1 : sp < -0.4 ? -1 : this.gear;
      if (this.gear && g !== this.gear && ++this.shifts === (b.move === 'nose' || b.move === 'either' ? 4 : 6)) this.talk.react('shifts', VEGA.shifts, 40, 1);
      this.gear = g;
    }
    this.knock -= dt;
    const box = { w: this.box.w - 0.15, l: this.box.l - 0.1 };
    for (const o of this.cars) {
      const hit = overlap(p, v.yaw, box, xz(o), o.yaw, boxOf(o), 0.03);
      if (hit && !this.touching.has(o)) { this.touching.add(o); this.bump(o, false); } else if (!hit && this.touching.has(o) && !overlap(p, v.yaw, box, xz(o), o.yaw, boxOf(o), 0.3)) this.touching.delete(o);
    }
    for (const c of this.cones) if (!c.down && touches(p, v.yaw, box, c.p, 0.15)) {
      c.down = true; this.dropped++; this.fx('dust', c.p, 0.2, 6, 0.4);
      const l = dist(p, c.p) || 1, push = 1.5 + Math.abs(sp) * 0.8;
      c.v = [((c.p[0] - p[0]) / l) * push, ((c.p[1] - p[1]) / l) * push]; c.yaw = Math.atan2(-c.v[0], -c.v[1]);
      this.bump(null, true);
    }
    this.moveCones(dt);
    const inp = this.s.ctx.input;
    this.stuck = Math.abs(sp) < 0.3 && (inp.held('forward') || inp.held('back')) ? this.stuck + dt : 0;
    if (!this.coached && f.reversed && b.move !== 'either' && Math.abs(f.across) < 1.2 && Math.abs(f.along) < 1.8 && Math.abs(f.angle) > Math.PI - tol.angle * 1.5) {
      this.coached = true;
      this.talk.cut(b.move === 'back' ? VEGA.wrongBack : VEGA.wrongIn);
    }
    if (f.inside !== this.inside) {
      if (f.inside && this.tickT <= 0) { this.tickT = 1; this.sound('toggle', 0.7, undefined, 1.2); this.s.ctx.input.rumble?.(0.15, 60); this.refresh(); }
      this.inside = f.inside;
    }
    this.tickT -= dt;
    this.sense(dt, sp);
    this.settle = f.inside && Math.abs(sp) < 0.7 ? this.settle + dt : 0;
    if (this.settle > 0.8) this.score();
    else if (this.clock > PAR[b.move] * 1.8 && this.clock < PAR[b.move] * 1.8 + 5) this.talk.react('slow', VEGA.slow, 90, 1);
  }

  private watch(dt: number) {
    if (!this.coach || (this.watching -= dt) > 0) return;
    this.watching = 1; this.coach.face(this.here);
    if (this.clock > 40 && this.clock < 41.5) this.coach.gesture('check_watch');
  }
  private sense(dt: number, sp: number) {
    if (Math.abs(sp) < 0.4 || (this.sensor -= dt) > 0) return;
    this.sensor = 0.15;
    const nose = local(this.here, this.car.yaw, Math.sign(sp) * this.box.l * 0.5), reach = [1.4, 0.8, 0.4].findIndex((r) => {
      const q = local(this.here, this.car.yaw, Math.sign(sp) * (this.box.l / 2 + r * 0.7));
      return this.cars.some((o) => dist(xz(o), nose) < 5 && overlap(q, this.car.yaw, { w: this.box.w * 0.9, l: r * 1.2 }, xz(o), o.yaw, boxOf(o))) || this.cones.some((c) => !c.down && dist(c.p, q) < r * 0.8 + 0.2);
    });
    if (reach < 0) return;
    this.sensor = [0.55, 0.32, 0.16][reach];
    this.sound('timer_tick', 0.35, undefined, 1.5);
    if (reach === 2) this.s.ctx.input.rumble?.(0.12, 50);
  }

  override crashed(force: number, other?: Vehicle) { if (force > 1.5 && this.pause <= 0) { if (other) this.touching.add(other); this.bump(other ?? null, false, force); } }
  private bump(o: Vehicle | null, cone: boolean, force = 0) {
    if (cone) { this.sound('impact_plastic', 0.9, undefined, 0.92 + (this.dropped % 4) * 0.06); this.coach?.gesture('shrug'); }
    this.s.ctx.input.rumble?.(cone ? 0.25 : 0.6, cone ? 80 : 160);
    if (this.knock > 0) return;
    this.knock = 1.2; this.hits++; this.refresh();
    if (!cone) { if (!force) this.sound('crash_light', 0.5); this.S.player.shake(0.12); if (o) o.indicator = 'hazard'; this.coach?.gesture('flinch'); }
    this.ui.shout(cone ? 'Cone down' : 'Bump!', '−12 points', BAD, 1.2);
    if (cone) this.talk.react('cone', VEGA.cone, 10, 3); else this.talk.react('ouch', VEGA.ouch, 12, 3);
  }

  private score() {
    const b = this.bay, pts = parkPoints(b.move, this.now.neat, this.clock, this.shifts, this.hits);
    this.points.push(pts);
    for (const o of this.cars) o.indicator = null;
    this.sound('handbrake', 0.8);
    this.pop(this.here, pts >= 65 ? GOOD : WARN);
    this.feelGood(parkWord(pts), `${pts} points${this.hits ? '' : ' · clean'}`, pts >= 65 ? GOOD : WARN, pts >= 80 ? 'unlock_reward' : 'checkpoint', 0.6 + pts / 100);
    if (pts >= 92) this.fx('confetti', this.here, 2.2, 30, 0.8);
    this.coach?.gesture(pts >= 80 ? 'cheer_pump' : 'nod');
    this.pause = 0.9;
    this.settle = 0; this.refresh();
    if (this.i === this.course.bays.length - 1) {
      const total = this.points.reduce((t, x) => t + x, 0), avg = total / this.points.length, key = `roadtrips.park.${this.level}`, best = this.s.eco.num(key);
      if (total > best) this.s.eco.set(key, total);
      this.finish(grade(avg, 62, 80), `${total} points${best && total > best ? ', a new best' : ''}`, [COACH, this.dropped >= 4 && avg < 80 ? this.talk.pick(VEGA.messy) : avg >= 80 ? (this.level < 2 ? `Magnificent! Next time it’s the ${LEVELS[this.level + 1]} course, champ!` : this.talk.pick(VEGA.top)) : this.talk.pick(this.level < 2 ? VEGA.grad : VEGA.okayEnd)]);
    } else {
      const streak = !this.cheered && pts >= 85 && this.points[this.i - 1] >= 85;
      if (streak) this.cheered = true;
      this.talk.cut(streak ? VEGA.streak : pts >= 85 ? VEGA.praise : pts >= 65 ? VEGA.okay : VEGA.meh);
    }
  }

  private cheered = false;

  private moveCones(dt: number) {
    let any = false;
    for (const c of this.cones) {
      if (!c.down || (c.fall >= 1 && Math.hypot(...c.v) < 0.05)) continue;
      any = true; c.fall = Math.min(1, c.fall + dt * 3.5);
      c.p = [c.p[0] + c.v[0] * dt, c.p[1] + c.v[1] * dt];
      const k = Math.exp(-dt * 3); c.v = [c.v[0] * k, c.v[1] * k];
    }
    if (any) this.layCones();
  }
  private layCones() {
    this.cones.forEach((c, i) => {
      e3.set(-c.fall * 1.35, c.yaw, 0, 'YXZ');
      m4.compose(v3.set(c.p[0], this.ground(c.p[0], c.p[1]) + c.fall * 0.12, c.p[1]), q4.setFromEuler(e3), one);
      this.coneMesh.setMatrixAt(i, m4);
    });
    this.coneMesh.count = this.cones.length; this.coneMesh.instanceMatrix.needsUpdate = true;
  }

  show() {
    if (!this.now || !this.bay) return;
    const b = this.bay, f = this.now, sum = this.points.reduce((t, x) => t + x, 0), tol = tolerance(this.level, b.move, this.box);
    this.ui.title(`${LEVELS[this.level]} course`, `${sum} pts`);
    this.s.step.progress = `${this.points.length}/${this.course.bays.length}`;
    this.ui.bar(0, (parkPoints(b.move, f.inside ? f.neat : 0.9, this.clock, this.shifts, this.hits) - 30) / 70);
    const from = clamp(this.i - 1, 0, Math.max(0, this.course.bays.length - 3));
    this.ui.rows(this.course.bays.map((q, k) => ({ text: SHORT[q.move], right: k < this.points.length ? String(this.points[k]) : '', state: (k < this.points.length ? 'done' : k === this.i ? 'on' : '') as Row['state'] })).slice(from, from + 3));
    let note = '';
    const near = Math.abs(f.along) < 4 && Math.abs(f.across) < 2.5;
    if (this.pause > 0 || this.points.length > this.i) note = '';
    else if (f.inside) note = Math.abs(this.car.speed) < 0.7 ? 'Hold it there…' : 'Stop here';
    else if (near) {
      const [fw] = relative(this.here, this.car.yaw, b.at);
      if (Math.abs(f.angle) > Math.PI / 2) note = 'Facing the wrong way';
      else if (Math.abs(f.angle) > tol.angle) note = 'Straighten up';
      else if (Math.abs(f.across) > tol.across) note = 'Off center. Back out and straighten';
      else note = fw > 0 ? 'A bit forward' : 'A bit back';
    } else if (this.clock > PAR[b.move] * 2) note = 'Stuck? {E} starts this spot over';
    const g = this.setup, way = (b.side > 0) === (Math.cos(this.car.yaw - b.gate.yaw) > 0) ? 'right' : 'left';
    if (g && this.lined && !note && this.pause <= 0 && !this.inside) note = b.move === 'back' ? `Reverse ({S}) and steer ${way}` : `Reverse ({S}), steer ${way}, then straighten`;
    this.ui.say(g && !this.lined ? 'Head for the blue outline' : b.move === 'nose' ? 'Swing wide, then turn in' : 'Stop when the box turns green', note);
    this.drawView();
  }

  private drawView() {
    const g = this.view, W = 260, H = 300, b = this.bay, p = this.here, d = dist(p, b.at);
    this.zoom += (clamp(125 / Math.max(8, d + 5), 5, 15) - this.zoom) * 0.25;
    const k = this.zoom;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.scale(k, k); g.rotate(this.car.yaw); g.translate(-p[0], -p[1]);
    const at = (q: XZ, yaw: number, fn: () => void) => { g.save(); g.translate(q[0], q[1]); g.rotate(-yaw); fn(); g.restore(); };
    const round = (w: number, l: number, r: number) => { g.beginPath(); g.roundRect(-w / 2, -l / 2, w, l, r); };
    for (const o of this.cars) at(xz(o), o.yaw, () => { round(o.size.x, o.size.z, 0.4); g.fillStyle = this.touching.has(o) ? BAD : '#69737f'; g.fill(); });
        const pre = this.setup;
    if (pre && !this.lined) at(pre.at, pre.yaw, () => { g.strokeStyle = '#6aa8ff'; g.lineWidth = 0.15; g.strokeRect(-this.box.w / 2 - 0.2, -this.box.l / 2 - 0.2, this.box.w + 0.4, this.box.l + 0.4); });
    at(b.at, b.yaw, () => {
      const c = this.now.inside ? GOOD : WARN;
      g.fillStyle = c; g.globalAlpha = 0.25; g.fillRect(-b.w / 2, -b.l / 2, b.w, b.l); g.globalAlpha = 1;
      g.strokeStyle = c; g.lineWidth = 0.22; g.strokeRect(-b.w / 2, -b.l / 2, b.w, b.l);
      if (b.move !== 'either') { g.beginPath(); g.moveTo(-0.6, -0.6); g.lineTo(0, -1.3); g.lineTo(0.6, -0.6); g.stroke(); }
    });
    g.fillStyle = '#f2641a';
    for (const c of this.cones) if (!c.down) { g.beginPath(); g.arc(c.p[0], c.p[1], 0.25, 0, 7); g.fill(); }
    at(p, this.car.yaw, () => {
      round(this.car.size.x, this.car.size.z, 0.4); g.fillStyle = '#4c9bff'; g.fill();
      g.fillStyle = '#d9ecff'; g.fillRect(-this.car.size.x * 0.36, -this.car.size.z * 0.22, this.car.size.x * 0.72, 0.5);
      g.fillStyle = '#ffe9a8'; for (const s of [-1, 1]) g.fillRect(s * this.car.size.x * 0.3 - 0.17, -this.car.size.z / 2, 0.34, 0.2);
    });
  }

  override paint(fx: Markers) {
    const b = this.bay;
    if (!b || !this.now) return;
    const good = this.now.inside || this.pause > 0, c = good ? GOOD : WARN;
    this.mark.draw(`${this.i}${c}${Math.floor(this.s.elapsed / 10) < 1 ? 0 : 1}`, b.at, (m) => {
      m.box(b.at, b.yaw, b.w, b.l, c, 0.2, 0.3);
      m.halo(b.at, b.yaw, b.w, b.l, good ? 0.7 : 1.4, c, 0.55);
      if (b.move === 'either') { m.chevron(b.at, b.yaw, 0.9, 0.6, c, 0.7); m.chevron(b.at, wrapAngle(b.yaw + Math.PI), 0.9, 0.6, c, 0.7); }
      else for (const f of [-1, 0.1, 1.2]) m.chevron(b.at, b.yaw, f, 0.6, c, 0.75);
    });
        this.mark.gain = this.fadeIn * (good ? 1 : 0.85 + Math.sin(this.s.ctx.time * 4) * 0.12);
    const d = dist(this.here, b.at), g = this.setup;
    if (g && this.prepOut > 0) {
      this.prep.draw(`${this.i}`, g.at, (m) => { m.box(g.at, g.yaw, this.box.w + 0.4, this.box.l + 0.4, '#6aa8ff', 0.12, 0.12); m.chevron(g.at, g.yaw, 0, 0.6, '#6aa8ff', 0.7); });
      this.prep.gain = this.fadeIn * this.prepOut;
    } else this.prep.hide();
    if (d > 7) fx.icon(this.s.icon, b.at[0], this.ground(b.at[0], b.at[1]) + 3 + Math.sin(this.s.ctx.time * 2) * 0.12, b.at[1], 0.5 * clamp((d - 7) / 5));
    const z = this.course.aisle, [me] = relative(z.a.at, z.a.yaw, this.here), [to] = relative(z.a.at, z.a.yaw, b.gate.at);
    if (Math.abs(to - me) > 12 && !this.lined) { const dir = Math.sign(to - me), pts: XZ[] = []; for (let u = Math.floor(me / 3) * 3 + dir * 5; (to - u) * dir > 0; u += dir * 1.5) pts.push(local(z.a.at, z.a.yaw, u)); fx.guide(pts, this.s.color, 1.2, Math.floor(me / 3) * 3 * dir); }
  }
  override close(won: boolean) { this.seeOff(this.coach, won); }
}
