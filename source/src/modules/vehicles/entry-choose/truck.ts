import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { WayOut } from '../../characters/animcarin/across.ts';
import type { Character } from '../../characters/api.ts';
import { Linger } from '../../player/bugenter/linger.ts';
import { pressed } from '../../player/bugenter/pace.ts';
import { Climb, type Carry, type P3 } from '../../player/interact/climb.ts';
import type { Vehicle } from '../api.ts';
import { hasteFor } from '../entry-cast/clock.ts';
import { jacking } from '../carin/state.ts';
import { seatUnder } from '../entry-cover/underseat.ts';
import { dropSlide } from '../entry-slide/slide.ts';
import { takeover, type Takeover } from '../entry-strain/takeover.ts';
import type { Car } from '../vehicle.ts';
import { forgetLeaving, leftOff, noteLeaving } from './again.ts';
import { cabOf, truckCab, type Cab } from './cab.ts';
import { Course, ease, STAND, type Body, type Given } from './path.ts';

type Plan = ConstructorParameters<typeof Climb>[0];

const HURRY = 1.8, CHASED = 2.1, CAUGHT = 1.4;
const SHUT = 0.36, SETTLE = 0.22, ACROSS = 0.5;
const EASE = 0.3, LEAST = 0.4;
const RAISED = 0.15;
const CUT = 1.2;

const handover = (v: Vehicle) => { const q = takeover(); return q && (q.v as Vehicle) === v && !q.left && !q.over ? q : null; };
const staged = (v: Vehicle) => { const j = jacking(); return j?.v === (v as Car) && j.plan.style !== 'scramble' && handover(v)?.view !== j; };

const fresh = (): Body => ({ out: 0, y: 0, z: 0, face: 0, lean: 0, twist: 0, tilt: 0, look: 0, gaze: 0 });

export class TruckClimb extends Climb {
  readonly v: Vehicle;
  readonly cab: Cab;
  course: Course;
  readonly ch: Character;
  u = 0;
  readonly across: number;
  over = 1;
  settled = 0;
  readonly turned: boolean;
  readonly theft: Takeover | null;
  drawn: Given | null = null;
  freed = false;
  ran = 0;
  easing = EASE;
  readonly now = fresh();
  private span: number;
  private rate = 1; private calm = 1; private haste = { gain: HURRY, pickup: 12 };
  private grace = new Linger();
  private led: { progress?: () => number } | null = null;
  private kept = false;
  private posed = false;
  private left = Infinity;
  private clipLen: number;

  constructor(o: Plan, v: Vehicle, cab: Cab, ch: Character, across: number, was: TruckClimb | null = null) {
    super(o);
    this.theft = o.entering ? handover(v) : null;
    this.v = v; this.cab = cab; this.ch = ch; this.across = across; this.clipLen = o.clip;
    const g = this.outside;
    const stand = { out: g.x * cab.side, y: g.y, z: g.z };
    this.course = new Course(cab, o.entering, stand, this.theft ? { ...stand, y: g.y + STAND, face: 0 } : undefined);
    this.span = this.length = this.course.time + (across ? ACROSS : 0);
    this.turned = o.from !== undefined;
    if (across) this.over = o.entering ? 0 : 1;
    if (this.turned) {
      if (across && o.entering) this.phase = 'clip';
      const left = was && (was.held ? was.drawn : was.now);
      this.u = left ? this.course.nearest(left) : this.course.at(o.from!);
      if (across) this.over = was ? was.over : o.entering ? 0 : 1;
      if (left) {
        const b = this.course.body(this.u, this.now);
        this.easing = Math.min(0.45, EASE + 0.3 * Math.hypot(b.out - left.out, b.y - left.y, b.z - left.z));
      }
      this.left = Math.max(0.05, (1 - this.done) * this.total);
      if (o.entering && across) this.easing = Math.min(this.easing, this.left * 0.8);
    }
    this.place();
  }

  get held() { return !!this.theft && !this.freed; }
  get watched() { return !!this.theft && this.seated < 0.4; }
  private get total() { return this.course.time + (this.across ? ACROSS : 0); }
  private get done() {
    const c = this.course.time, x = this.across ? ACROSS : 0;
    return (this.u * c + x * (this.entering ? this.over : 1 - this.over)) / (c + x);
  }

  override get seated() { return this.course ? (this.phase === 'walk' ? 0 : this.course.height(this.u)) : super.seated; }
  override get progress() {
    if (!this.course || this.phase === 'walk') return super.progress;
    return this.phase === 'clip' ? Math.min(0.99, this.done) : 1;
  }
  override get whole() { return this.course ? Math.max(1.05, this.span) : super.whole; }
  override get clock() { return this.course ? this.u * this.clipLen : super.clock; }
  override gain() { return this.course ? this.haste.gain : super.gain(); }
  override get body(): P3 {
    if (!this.course || this.phase === 'walk') return super.body;
    return { x: this.now.out * this.cab.side, y: this.course.stand.y, z: this.now.z };
  }

  override paceFor(ctx: Parameters<Climb['paceFor']>[0], carry?: Carry) {
    const was = this.length;
    super.paceFor(ctx, carry);
    if (this.entering && !this.round) this.grace.begin(ctx);
    this.haste = hasteFor(ctx, this.v, HURRY);
    if (pressed(ctx)) this.calm = this.rate = CHASED;
    if (!this.entering && ctx.services?.player?.mode === 'locked') this.calm = this.rate = CAUGHT;
    this.length = this.span = this.total / this.calm;
    if (this.turned && !this.entering) {
      const left = Math.max(LEAST, (1 - this.done) * this.span);
      carry?.quicken(left / this.length);
    }
    carry?.quicken(this.length / was);
  }

  override update(dt: number) {
    if (!this.course) return super.update(dt);
    this.timeDoor();
    if (this.phase === 'walk') {
      if (!super.update(dt)) return false;
      if (this.phase === 'walk') return true;
      this.place();
      this.begin();
      this.step = 0;
      return true;
    }
    if (!this.posed) this.begin();
    if (this.held) {
      if (dt <= 0 && !this.theft!.over && !this.theft!.left && this.theft!.back < 0) { this.step = 0; return true; }
      this.free();
    }
    this.step = dt;
    if (this.phase === 'settle') {
      this.settled += dt;
      if (this.settled < SETTLE) return true;
      this.phase = 'done';
      return false;
    }
    if (this.phase !== 'clip') return false;
    if (dt > 0) this.hurry = this.grace.means(this.hurry, dt);
    const want = this.hurry ? Math.max(this.haste.gain, this.calm) : this.calm;
    this.rate += (want - this.rate) * Math.min(1, dt * this.haste.pickup);
    this.ran += dt;
    let t = dt * this.rate;
    if (this.turned && !this.entering) t = Math.min(t, (dt * this.left) / LEAST);
    const cross = () => {
      const left = (this.entering ? 1 - this.over : this.over) * ACROSS, use = Math.min(left, t);
      this.over = Math.min(1, Math.max(0, this.over + ((this.entering ? 1 : -1) * use) / ACROSS));
      t -= use;
    };
    if (this.across && !this.entering) cross();
    const go = Math.min(t, (1 - this.u) * this.course.time);
    this.u = t > go ? 1 : Math.min(1, this.u + go / this.course.time);
    t -= go;
    if (this.across && this.entering && this.u >= 1) cross();
    this.place();
    if (this.u < 1 || (this.across && this.entering && this.over < 1)) return true;
    if (this.entering) { this.phase = 'done'; return false; }
    this.phase = 'settle';
    this.ch.play('idle'); this.ch.update(CUT);
    this.place();
    return true;
  }
  private free() {
    this.freed = true;
    const g = this.drawn, stand = this.course.stand;
    if (!g) return;
    if (g.y - stand.y - STAND > RAISED) {
      this.u = Math.min(this.course.nearest(g), this.course.sit[0]);
      const b = this.course.body(this.u, this.now);
      this.easing = Math.min(0.45, EASE + 0.3 * Math.hypot(b.out - g.out, b.y - g.y, b.z - g.z));
    } else this.course = new Course(this.cab, true, stand, g);
    this.place();
  }
  get settleShare() { return Math.min(1, this.settled / SETTLE); }

  private begin() {
    this.posed = true;
    this.ch.play('drive'); this.ch.update(CUT);
  }

  private place() {
    const A = this.at, S = this.seat, b = this.course.body(this.u, this.now);
    if (this.phase === 'walk') return;
    this.anim = 'door';
    A.yaw = 0;
    if (!this.entering && (this.phase === 'settle' || this.phase === 'done')) {
      const g = this.course.stand; A.x = g.out * this.cab.side; A.y = g.y; A.z = g.z;
      return;
    }
    if (this.across) b.out -= Math.abs(this.across) * ease(0, 1, this.over);
    const home = this.course.seated(this.u);
    A.x = (b.out * this.cab.side) * (1 - home) + (S.x + (this.across ? this.across * ease(0, 1, this.over) : 0)) * home;
    A.z = b.z * (1 - home) + S.z * home;
    A.y = Math.max(S.y - 0.5, Math.min(S.y, b.y - STAND)) * (1 - home) + S.y * home;
  }

  private timeDoor() {
    if (this.led) {
      if (this.freed && !this.kept && !this.led.progress) {
        this.kept = true;
        (this.v as Car).doors.use(this.cab.leaf.seat, { entering: true, seconds: 1, sound: false, keys: [-1, -0.5, 1, 1 + SHUT], progress: () => (live === this ? 0.5 : 1) });
      }
      return;
    }
    const g = this.cab.leaf.grips?.findLast((q) => q.progress && !q.over && !q.body && q !== this.theft?.mine);
    if (!g) return;
    this.led = g;
    const c = this.course, T = this.total, pre = this.across && !this.entering ? ACROSS : 0, at = (u: number) => (pre + u * c.time) / T;
    const ajar = c.open || (this.turned && (this.cab.leaf.open > 0.3 || this.u > c.latch));
    g.keys = ajar ? [-1, -0.5, 1, 1 + SHUT / g.len] : [at(c.latch), at(c.wide), 1, 1 + SHUT / g.len];
  }
}

let live: TruckClimb | null = null, last: TruckClimb | null = null;
export const truckClimbOf = (body: Object3D) => (live && live.ch.object === body ? live : null);
export const endTruckClimb = () => {
  if (!live) return;
  if (live.phase === 'clip') leftOff(); else forgetLeaving();
  last = live; live = null; seatUnder(null);
};
export const truckBackOut = (v: Vehicle) => (live?.v === v && live.entering && live.across && live.over < 0.5 ? live.cab.side : 0);
export const truckCaught = (v: Vehicle) => (live?.v === v ? backable(live) : 0);
function backable(c: TruckClimb) {
  if (!c.entering || c.phase !== 'clip') return 0;
  if (c.across) return c.over < 0.5 ? c.cab.side : 0;
  return c.u < (c.course.sit[0] + c.course.sit[1]) / 2 ? c.cab.side : 0;
}

export function stepsClimb(ctx: Ctx, v: Vehicle, ch: Character, way: WayOut | null, o: Plan, usual?: Climb): Climb {
  const other = () => usual ?? new Climb(o);
  if (!truckCab(v) || (usual && usual.constructor !== Climb) || !ch.object?.isObject3D) return other();
  const cut = last;
  last = null; forgetLeaving();
  if (o.entering && staged(v)) return other();
  const d = v.cabin!.seats[0], side = Math.sign(o.door.x), by = way?.follow ? d.at.x - o.seat.x : 0;
  const was = o.from !== undefined && cut?.v === v && cut.cab.side === side && cut.entering !== o.entering && cut.phase === 'clip' ? cut : null;
  if (!o.entering && ctx.services?.player?.mode === 'locked' && !(was && backable(was))) return other();
  const cab = cabOf(v, side, { x: d.at.x - by, y: d.at.y, z: d.at.z });
  if (!cab) return other();
  if (way?.follow) {
    delete way.follow; delete way.slide; dropSlide(ch.object);
    v.cabin!.sit(ch.object, d, { keep: true, mirror: false });
  }
  if (by && !o.entering) noteLeaving(v, side, ctx);
  live = new TruckClimb(o, v, cab, ch, by, was);
  seatUnder(ch.object, live);
  return live;
}

export function truckRoom(leaving: boolean, body: { free(x: number, y: number, z: number): boolean }, v: Vehicle, seat: { x: number; z: number }, d: { x: number; z: number }, y: number,
  world: (p: { x: number; z: number }, up: number) => { x: number; z: number }, room: Readonly<{ x: number; z: number }>) {
  if (!truckCab(v) || (!leaving && staged(v))) return room;
  const side = Math.sign(d.x), s = v.cabin!.seats[0].at, cab = cabOf(v, side, { x: seat.x, y: s.y, z: s.z });
  if (!cab) return room;
  const out = cab.flank + 0.42, z = cab.slides ? (cab.z0 + cab.z1) / 2 : cab.z1 + 0.02;
  for (const [o, b] of [[0, 0], [0.08, 0.1]]) {
    const p = { x: side * (out + o), z: z + b }, w = world(p, 0);
    if (body.free(w.x, y, w.z)) return { x: p.x - seat.x - d.x, z: p.z - seat.z - d.z };
  }
  return room;
}
