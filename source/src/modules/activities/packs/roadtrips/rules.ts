import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { clamp, relative, shuffled } from './routes.ts';

export type Move = 'nose' | 'back' | 'either' | 'parallel';
export type Level = 0 | 1 | 2;
export const LEVELS = ['Rookie', 'Regular', 'Pro'] as const;

export interface Box { w: number; l: number }
const REF: Box = { w: 1.7, l: 4.1 };
export function tolerance(level: Level, move: Move, car: Box = REF) {
  const k = [1.3, 1.12, 1][level] + clamp((car.l - REF.l) / REF.l, 0, 0.25), side = move === 'parallel';
  return { across: (side ? 0.8 : 0.65) * k, along: (side ? 1.5 : 1.05) * k, angle: (side ? 0.22 : 0.24) * k };
}
export const PAR: Record<Move, number> = { nose: 24, either: 22, back: 38, parallel: 45 };
export interface Fit { along: number; across: number; angle: number; inside: boolean;   neat: number; reversed: boolean }

export function fit(at: XZ, yaw: number, move: Move, level: Level, car: XZ, heading: number, box: Box = REF): Fit {
  const [along, across] = relative(at, yaw, car), tol = tolerance(level, move, box);
  let angle = wrapAngle(heading - yaw);
  const reversed = Math.abs(angle) > Math.PI / 2;
  if (reversed && move === 'either') angle = wrapAngle(angle + Math.PI);
  const e = [Math.abs(across) / tol.across, Math.abs(along) / tol.along, Math.abs(angle) / tol.angle];
  const inside = e.every((v) => v <= 1);
  const neat = clamp(1 - Math.max(0, (e[0] * 0.4 + e[1] * 0.2 + e[2] * 0.4) - 0.2) / 1.1);
  return { along, across, angle, inside, neat, reversed };
}

export function parkPoints(move: Move, neat: number, seconds: number, shifts: number, hits: number) {
  const par = PAR[move], free = move === 'nose' || move === 'either' ? 2 : 4;
  const quick = clamp(1 - (seconds - par) / (par * 2));
  return Math.round(clamp(35 + 40 * neat + 25 * quick - 4 * Math.max(0, shifts - free) - 12 * hits, 20, 100));
}
export const parkWord = (p: number) => (p >= 92 ? 'Perfect park' : p >= 80 ? 'Textbook' : p >= 65 ? 'Solid park' : p >= 45 ? 'Close enough' : 'It counts');

export function overlap(a: XZ, ya: number, A: Box, b: XZ, yb: number, B: Box, pad = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (dx * dx + dz * dz > ((A.l + B.l + A.w + B.w) / 2 + pad) ** 2) return false;
  const ax = [-Math.sin(ya), -Math.cos(ya)], bx = [-Math.sin(yb), -Math.cos(yb)];
  const axes = [[ax[0], ax[1]], [-ax[1], ax[0]], [bx[0], bx[1]], [-bx[1], bx[0]]];
  const ext = (f: number[], box: Box, e: number, u: number[]) => (Math.abs(f[0] * u[0] + f[1] * u[1]) * box.l) / 2 + (Math.abs(-f[1] * u[0] + f[0] * u[1]) * box.w) / 2 + e;
  return axes.every((u) => Math.abs(dx * u[0] + dz * u[1]) < ext(ax, A, 0, u) + ext(bx, B, pad, u));
}
export function touches(c: XZ, yaw: number, box: Box, p: XZ, r: number) {
  const [f, s] = relative(c, yaw, p);
  return Math.hypot(Math.max(0, Math.abs(f) - box.l / 2), Math.max(0, Math.abs(s) - box.w / 2)) < r;
}

export const MPH = 2.23694;
export const PASS = 65;
export const grace = (limit: number) => Math.max(6 / MPH, limit * 0.22);
export type Fault = 'speed' | 'stop' | 'over' | 'red' | 'signal' | 'late' | 'lane' | 'curb' | 'crash' | 'bump' | 'ped' | 'route' | 'horn' | 'drift';
export const FAULTS: Record<Fault, { points: number; label: string; rest: number }> = {
  speed: { points: 5, label: 'Speeding', rest: 10 },
  stop: { points: 10, label: 'Rolled the stop sign', rest: 3 },
  over: { points: 5, label: 'Overshot the finish', rest: 3 },
  red: { points: 15, label: 'Ran a red light', rest: 5 },
  signal: { points: 5, label: 'No turn signal', rest: 2 },
  late: { points: 2, label: 'Signaled late', rest: 2 },
  lane: { points: 5, label: 'Wrong side of the road', rest: 10 },
  curb: { points: 5, label: 'Off the road', rest: 10 },
  crash: { points: 15, label: 'Collision', rest: 3 },
  bump: { points: 6, label: 'Fender bender', rest: 3 },
  ped: { points: 20, label: 'Hit a pedestrian', rest: 4 },
  route: { points: 8, label: 'Left the route', rest: 8 },
  horn: { points: 2, label: 'Needless honking', rest: 6 },
  drift: { points: 8, label: 'Reckless driving', rest: 8 },
};

export class Scorecard {
  points = 100;
  log: Fault[] = [];
  private last = new Map<string, number>();
  mark(f: Fault, now: number) {
    const group = f === 'bump' ? 'crash' : f, d = FAULTS[f];
    if (now - (this.last.get(group) ?? -99) < d.rest) return 0;
    this.last.set(group, now);
    this.points = Math.max(0, this.points - d.points);
    this.log.push(f);
    return d.points;
  }
  get failed() { return this.points < PASS; }
}

export class Linger {
  t = 0;
  private need: number;
  constructor(need: number) { this.need = need; }
  feed(on: boolean, dt: number) {
    this.t = on ? this.t + dt : Math.max(0, this.t - dt * 1.5);
    if (this.t < this.need) return false;
    this.t = 0;
    return true;
  }
}

export type Light = 'green' | 'yellow' | 'red' | 'none';
export type Outcome = '' | 'good' | Fault | 'pass';

export class Approach {
  readonly kind: 'stop' | 'signal';
  slowest = Infinity;
  done = false;
  private red = 0;
  private waited = 0;
  private crossed: Light | null = null;
  constructor(kind: 'stop' | 'signal') { this.kind = kind; }

  feed(dt: number, gap: number, speed: number, light: Light, rightTurn: boolean): Outcome {
    if (this.done) return '';
    const v = Math.abs(speed);
    if (this.kind === 'stop') {
      if (gap < 35) this.slowest = Math.min(this.slowest, v);
      if (this.stopped) return this.end('good');
      return gap < -7 ? this.end('stop') : '';
    }
    this.red = light === 'red' ? this.red + dt : 0;
    if (light === 'red' && gap < 40 && gap > -3 && v < 1.5) this.waited += dt;
    if (this.crossed === null && gap < -1.5) this.crossed = this.red > 1.6 ? 'red' : light === 'red' ? 'yellow' : light;
    if (this.crossed === null) return '';
    if (gap > -7) return '';
    if (this.crossed === 'red' && !(rightTurn && this.waited > 0.5)) return this.end('red');
    return this.end(this.waited > 0.5 ? 'good' : 'pass');
  }
  get stopped() { return this.slowest < 1.6; }
  private end(o: Outcome) { this.done = true; return o; }
}

export function turnSignal(ahead: number | null, room: number): Outcome {
  if (ahead === null) return 'signal';
  return ahead >= Math.min(12, room * 0.4) ? 'good' : 'late';
}

export type Wish = 'tune' | 'grab' | 'swing' | 'cruise' | 'brisk' | 'honk';
export const CRUISE = 15, BRISK = 17;
export const WISH: Record<Wish, { need: number; left: number }> = {
  tune: { need: 1, left: 25 }, honk: { need: 1, left: 40 }, grab: { need: 3, left: 40 },
  swing: { need: 2, left: 45 }, cruise: { need: 5, left: 35 }, brisk: { need: 2.5, left: 35 },
};
export function wishOrder(thrill: boolean, radio: boolean, rng: () => number): Wish[] {
  const tune: Wish[] = radio ? ['tune'] : [];
  if (thrill) { const [a, b, ...more] = shuffled<Wish>(['swing', 'honk', 'brisk'], rng); return ['grab', a, ...tune, b, ...more]; }
  return [...tune, 'grab', ...shuffled<Wish>(['honk', 'swing'], rng), 'cruise', 'brisk'];
}

export class Mood {
  value = 0.55;
  private jolt = 0;
  readonly thrill: boolean;
  constructor(thrill = false) { this.thrill = thrill; }
  add(d: number) { this.value = clamp(this.value + d, 0.05, 1); }
  stunt(size = 1) { this.add((this.thrill ? 0.03 : -0.025) * size); }
  feel(dt: number, speed: number, load: number, offroad: boolean, drift: number) {
    const rough = (load > 1 && speed > 8) || speed > (this.thrill ? 26 : 32) || drift > 0.5 || (offroad && speed > 6);
    if (rough) {
      if (!this.thrill) this.add(-dt * 0.05);
      this.jolt += dt;
      return this.jolt > 0.6;
    }
    this.jolt = Math.max(0, this.jolt - dt);
    if (speed > 4 && this.value < 0.62) this.add(dt * 0.003);
    return false;
  }
  crash(force: number) {
    if (force < 4) return 0;
    if (this.thrill && force < 8) return 0;
    const d = clamp(force * 0.015, 0.06, 0.2);
    this.add(-d);
    return d;
  }
  get word() { return this.value > 0.85 ? 'Delighted' : this.value > 0.6 ? 'Happy' : this.value > 0.35 ? 'Content' : 'Queasy'; }
}

export class Corners {
  private arc = 0; private slack = 0;
  feed(dt: number, turned: number, speed: number) {
    if (speed < 5 || Math.abs(turned) / (dt || 1) < 0.3 || Math.sign(turned) !== (Math.sign(this.arc) || Math.sign(turned))) {
      if ((this.slack += dt) > 0.4) this.arc = this.slack = 0;
      return false;
    }
    this.slack = 0; this.arc += turned;
    if (Math.abs(this.arc) < 1.1) return false;
    this.arc = 0;
    return true;
  }
}

export const tourScore = (mood: number, granted: number, asked: number) => 0.6 * mood + 0.4 * (asked ? clamp(granted / Math.max(1, asked > 2 ? asked - 1 : asked)) : 0.8);
export const TOUR_MEDALS: [number, number] = [0.42, 0.85];
