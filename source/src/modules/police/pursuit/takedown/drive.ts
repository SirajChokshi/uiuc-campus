import { wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { overlap, type Body, type Driver } from '../../driver.ts';
import { clamp, dist } from '../../nav.ts';
import type { Quarry, Unit } from '../../tactics/pacer.ts';
import type { Move } from './pressure.ts';

export interface Target extends Quarry {
  yaw: number;
  braking?: boolean;
  steer?: number;
  boosting?: boolean;
  backing?: boolean;
  gas?: boolean;
}
export type Phase = 'close' | 'warn' | 'strike' | 'hold' | 'after';
export type Dodge = 'swerve' | 'brake' | 'away' | 'boost';

export interface MoveRules { warn: number; turn: number; brake: number; top: number; accel: number; wheel?: number }
export interface MoveEvents { warn(): void; beaten(how: Dodge): void; lapsed(why: string): void }
export interface Way {
  tracks: Tracks;
  bodies(u: Unit): readonly Body[];
  clear(u: Unit, x: number, z: number): boolean;
  along?(x: number, z: number, fx: number, fz: number): [number, number] | null;
}

export class Tracks {
  private pts: [number, number][] = [];
  clear() { this.pts.length = 0; }
  add(x: number, z: number) {
    const l = this.pts[this.pts.length - 1];
    if (l) { const d = dist(l[0], l[1], x, z); if (d < 2.5) return; if (d > 30) this.pts.length = 0; }
    this.pts.push([x, z]);
    if (this.pts.length > 40) this.pts.shift();
  }
  ahead(x: number, z: number, ahead: number): [number, number] | null {
    let bi = -1, bd = 10;
    for (let i = 0; i < this.pts.length; i++) { const d = dist(this.pts[i][0], this.pts[i][1], x, z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) return null;
    for (let i = bi + 1, run = 0; i < this.pts.length; i++) {
      run += dist(this.pts[i - 1][0], this.pts[i - 1][1], this.pts[i][0], this.pts[i][1]);
      if (run >= ahead) return this.pts[i];
    }
    return null;
  }
}

export function jammed(d: Driver, x: number, z: number, bodies: readonly Body[], skip?: (b: Body) => boolean) {
  const l = dist(d.x, d.z, x, z) || 1, fx = (x - d.x) / l, fz = (z - d.z) / l;
  for (const b of bodies) {
    const ox = b.x - d.x, oz = b.z - d.z, a = ox * fx + oz * fz;
    if (a < 0 || Math.abs(-ox * fz + oz * fx) > d.hw + b.hl + 0.5 || skip?.(b)) continue;
    const rel = d.speed - (b.vx * fx + b.vz * fz), foot = b.hl < 1;
    const reach = Math.min(Math.max(l, 6), clamp(3 + rel * 0.7, foot ? 8 : 4, foot ? 14 : 18));
    if (a - d.hl - b.hl > reach) continue;
    for (let k = 0.5; k <= reach; k += 1.5) if (overlap(d.x + fx * k, d.z + fz * k, fx, fz, d.hw + (foot ? 0.6 : 0.1), d.hl, b)) return true;
  }
  return false;
}

export function rel(d: { x: number; z: number }, q: { x: number; z: number }, fx: number, fz: number): [number, number] {
  const ox = d.x - q.x, oz = d.z - q.z;
  return [ox * fx + oz * fz, -ox * fz + oz * fx];
}

export function hand(u: Unit) { u.cutting = false; u.d.nimble = 1; u.repath = 0; u.d.resume(); }

export function run(d: Driver, dt: number, q: Quarry, fx: number, fz: number, L: number, want: number, accel: number, look: number, lean = 0.45, decel = 14) {
  const [al, lat] = rel(d, q, fx, fz), l = lat + clamp(L - lat, -look * lean, look * lean), a = al + look;
  d.steerAt(dt, q.x + fx * a - fz * l, q.z + fz * a + fx * l, Math.max(0, want), accel, decel);
}

export function behind(d: Driver, q: Quarry, al: number, lat: number, sp: number, want: number, keep = 1.5) {
  if (al >= 0 || Math.abs(lat) > d.hw + q.hw + 0.4) return want;
  const gap = -al - d.hl - q.hl - keep;
  return Math.min(want, Math.max(0, sp + (gap > 0 ? Math.sqrt(14 * gap) : gap * 2)));
}

export function lean(d: Driver, dt: number, q: Target, pace = 7) {
  const ox = q.x - d.x, oz = q.z - d.z, gap = Math.hypot(ox, oz) || 1, [ux, uz] = yawForward(d.yaw);
  if ((ux * ox + uz * oz) / gap < 0.4) { d.halt(dt, 14); return; }
  if (overlap(d.x, d.z, ux, uz, d.hw + 0.1, d.hl + 0.1, q)) { d.halt(dt, 20); return; }
  const near = overlap(d.x + ux * 2, d.z + uz * 2, ux, uz, d.hw, d.hl, q);
  d.steerAt(dt, q.x, q.z, near ? 2 : clamp(pace, 3, 10), 10, 16);
}

export class Answer {
  line = 0;
  pace = 0;
  private braked = 0;
  private shoved = 0;
  start(fx: number, fz: number, sp: number) { this.line = yawFromDir(fx, fz); this.pace = sp; this.braked = this.shoved = 0; }
  turned(q: Target) { return Math.abs(wrapAngle(q.yaw - this.line)); }
  read(q: Target, sp: number, dt: number, r: MoveRules, boost: boolean, follow = 0.15): Dodge | null {
    if (q.braking) this.braked += dt;
    this.shoved = boost && q.boosting ? this.shoved + dt : Math.max(0, this.shoved - dt);
    if (this.shoved > 0.6) return 'boost';
    if (this.braked > 0.3 && this.pace - sp > r.brake) return 'brake';
    if (sp > 3) {
      const off = wrapAngle(yawFromDir(q.vx, q.vz) - this.line);
      if (Math.abs(off) > r.turn) return 'swerve';
      this.line = wrapAngle(this.line + clamp(off, -follow * dt, follow * dt));
    }
    this.pace = Math.max(this.pace, sp);
    return null;
  }
}

export class Intent {
  private wheel = 0;
  private brake = 0;
  private gas = 0;
  private turned = 0;
  private braked = 0;
  start() { this.wheel = this.brake = this.gas = this.turned = this.braked = 0; }
  watch(q: Target, dt: number) {
    const s = q.steer ?? 0;
    this.wheel = Math.abs(s) > 0.5 ? this.wheel + Math.sign(s) * dt : this.wheel * Math.max(0, 1 - 2 * dt);
    this.turned = Math.max(this.turned, Math.abs(this.wheel));
    this.brake = q.braking ? this.brake + dt : Math.max(0, this.brake - dt);
    this.braked = Math.max(this.braked, this.brake);
    if (q.gas) this.gas += dt;
  }
  meant(how: Dodge) {
    switch (how) {
      case 'swerve': return this.turned >= 0.25;
      case 'brake': return this.braked >= 0.25;
      case 'away': return this.gas >= 0.5;
      case 'boost': return true;
      default: { const never: never = how; return never; }
    }
  }
}

export abstract class Maneuver<U extends Unit = Unit> {
  abstract readonly kind: Move;
  phase: Phase = 'close';
  t = 0;
  side: number;
  readonly u: U;
  readonly r: MoveRules;
  protected ev: MoveEvents;
  protected answer = new Answer();
  private over = false;
  private checks = new Map<U, number>();

  constructor(u: U, side: number, r: MoveRules, ev: MoveEvents) { this.u = u; this.side = side; this.r = r; this.ev = ev; }

  get units(): U[] { return [this.u]; }
  has(u: Unit) { return !this.over && this.units.includes(u as U); }
  get done() { return this.over; }
  get live() { return !this.over && (this.phase === 'warn' || this.phase === 'strike' || this.phase === 'hold'); }
  armed(u: U) { return !this.over && this.has(u) && (this.phase === 'strike' || this.phase === 'hold'); }
  get fuse() { return this.phase === 'warn' ? clamp(1 - this.t / this.r.warn, 0, 1) : 0; }
  get out() { return -this.side; }

  end() {
    if (this.over) return;
    this.over = true;
    for (const u of this.units) hand(u);
  }
  protected go(p: Phase) { this.phase = p; this.t = 0; }
  protected lapse(why: string) { this.end(); this.ev.lapsed(why); return false; }
  protected miss(how: Dodge) { this.go('after'); this.ev.beaten(how); }
  protected blocked(u: U, dt: number, x: number, z: number, w: Way, upto = Infinity) {
    const c = (this.checks.get(u) ?? 0) - dt;
    this.checks.set(u, c > 0 ? c : 0.12);
    if (c > 0) return false;
    const d = u.d;
    return !w.clear(u, x, z) || jammed(d, x, z, w.bodies(u), upto < Infinity ? (b) => b.hl >= 1 && dist(d.x, d.z, b.x, b.z) > upto : undefined);
  }

  abstract tick(dt: number, q: Target): void;
  abstract drive(u: U, dt: number, q: Target, w: Way): boolean;
  abstract landed(): void;
}
