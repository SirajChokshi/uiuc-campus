import { approaching, type Motion, type Reach } from '../../../core/preload-approach.ts';
import type { Quality } from '../../../core/types.ts';
import { judgeHall } from './walkin-ahead-hall.ts';

export interface Door<K, T = unknown> { key: K; x: number; y: number; z: number; fx: number; fz: number; ref: T;   fame?: number;   hall?: number; heavy?: boolean }

export interface Ranges {
  stash: number;
  load: Reach;
  gpu: Reach;
}

const scaled = (k: number): Ranges => ({
  stash: 80 * Math.max(k, 0.6),
  load: { near: 6, far: 26 * Math.max(k, 0.7), lead: 6, park: 0, slack: 8 },
  gpu: { near: 8, far: 20 * Math.max(k, 0.7), lead: 6, park: 0, slack: 10 },
});
export const RANGES: Record<Quality, Ranges> = { ultra: scaled(1), high: scaled(1), medium: scaled(0.8), low: scaled(0.7) };

const JOG = 2.6;
export const SPRINT = 5.5;
export const AT_DOOR = 4.5;
export const MARKED = 30, VISITED = 6;
const CROWD = 15;
const LEAD = 20, BESIDE = 8, LATE = 8;
const FAME = 12, FACED = 5;
const NOTABLE = 0.7, BEYOND = 14;
const CLEAR = 14;

export interface Seen<K, T = unknown> {
  door: Door<K, T>;
  d: number;
  cost: number;
  sure: boolean;
  guess: boolean;
  sign: boolean;
  ahead: boolean;
  leans?: boolean;
  soon?: boolean;
  crowd: number;
}

export interface Walker {
  m: Motion; y: number;
    lx: number; lz: number;
    wx?: number; wz?: number; ws?: number;
    cx?: number; cz?: number;
    top?: number;
}

export class Course {
  x = 0; z = 0; top = 0;
  private t = -Infinity;
  follow(m: Motion, t: number) {
    const dt = Math.min(1, Math.max(0, t - this.t));
    this.t = t;
    this.top = Math.max(m.speed, this.top - dt * 1.2);
    if (m.speed < 1.5) { const k = Math.max(0, 1 - dt / 3); this.x *= k; this.z *= k; return; }
    const k = Math.min(1, dt / 2.5);
    this.x += (m.vx / m.speed - this.x) * k; this.z += (m.vz / m.speed - this.z) * k;
  }
  get dir(): [number, number] { const n = Math.hypot(this.x, this.z); return n > 0.4 ? [this.x / n, this.z / n] : [0, 0]; }
}

export function judge<K, T>(w: Walker, door: Door<K, T>, crowd = 0, R: Reach = RANGES.ultra.load): Seen<K, T> {
  const { m } = w, dx = door.x - m.x, dz = door.z - m.z, d = Math.hypot(dx, dz), n = d || 1;
  const ux = dx / n, uz = dz / n;
  const steered = w.ws !== undefined && w.wx !== undefined && w.wz !== undefined;
  const sp = steered ? w.ws! : m.speed, moving = sp > 0.8;
  const look = ux * w.lx + uz * w.lz;
  const front = -(dx * door.fx + dz * door.fz), side = Math.abs(dx * door.fz - dz * door.fx);
  const fair = Math.abs(door.y - w.y) < 3 && front > -1.5;
  const gaze = look > 0.92 && -(w.lx * door.fx + w.lz * door.fz) > 0.6;
  const top = w.top ?? (Number.isFinite(m.peak) ? m.peak : 0), slowing = top > JOG && sp < top * 0.6;
  let cost = d, sure = false, sign = false, ahead = false, guess = false, leans = false, soon = false;
  if (moving) {
    let vx = steered ? w.wx! : m.vx, vz = steered ? w.wz! : m.vz;
    const v = Math.hypot(vx, vz) || 1; vx /= v; vz /= v;
    const along = dx * vx + dz * vz, miss = Math.abs(dx * vz - dz * vx);
    const into = -(vx * door.fx + vz * door.fz);
    const hit = into > 0.2 && front > 0 ? Math.abs((dx - (vx * front) / into) * door.fz - (dz - (vz * front) / into) * door.fx) : Infinity;
    const was = -((w.cx ?? 0) * door.fx + (w.cz ?? 0) * door.fz);
    const turned = !!(w.cx || w.cz) && Math.abs(was) < 0.4 && into > 0.5;
    const aimed = along > 0 && into >= 0.6 && hit < Math.max(1.8, d * 0.1);
    const far = sp > SPRINT ? 10 : 20;
    sure = aimed && (d < 10 || (d < far && ((turned && d < 14) || into > 0.8)));
    sign = sure || (sp <= SPRINT && slowing && d < 7 && along > 0 && into > 0.4);
    const by = -((dx - vx * along) * door.fx + (dz - vz * along) * door.fz);
    const passes = front > -1.5 ? front < BESIDE || by < BESIDE : by > 0.5 && by < BESIDE;
    const fame = door.fame ?? 0, level = Math.abs(door.y - w.y) < 3;
    soon = fame >= NOTABLE && along > LATE && miss < BESIDE && passes && level && d >= R.far && d < R.far + BEYOND;
    if (along > LATE && miss < BESIDE && passes && d < R.far && level) {
      ahead = true;
      guess = sp <= SPRINT && m.speed <= SPRINT;
      const faced = Math.max(0, Math.min(1, (look - 0.8) / 0.2));
      cost = Math.abs(along - LEAD) + miss + (crowd > 1 ? 3 : 0) - FAME * fame - FACED * faced;
    }
    leans = d < CLEAR && along > -0.5 && sp <= SPRINT && (into > 0.15 || slowing || (look > 0.85 && -(w.lx * door.fx + w.lz * door.fz) > 0.3) || (d < 10 && miss < 4 && look > 0.7));
    if (sign) cost = d - 20;
  } else {
    cost += 3 * (1 - look);
    sign = gaze && d < 8 && m.still >= 1;
    sure = d < AT_DOOR && side < 2.5 && m.still >= 1 && look > 0.5;
    if (sign) cost -= 20;
    leans = d < CLEAR && look > 0.5;
  }
  return { door, d, cost, sure: sure && fair, guess: guess || ((sure || sign) && fair), sign: sign && fair, ahead, leans: leans && fair, soon, crowd };
}

export function rank<K, T>(w: Walker, doors: readonly Door<K, T>[], R?: Reach): Seen<K, T>[] {
  const best = new Map<K, Seen<K, T>>();
  for (const door of doors) {
    if (Math.abs(door.x - w.m.x) > 130 || Math.abs(door.z - w.m.z) > 130) continue;
    let crowd = 0;
    const others: K[] = [];
    for (const o of doors) if (o.key !== door.key && Math.abs(o.x - door.x) < CROWD && Math.abs(o.z - door.z) < CROWD && o.fx * door.fx + o.fz * door.fz > 0.5 && !others.includes(o.key)) { others.push(o.key); crowd++; }
    const s = door.hall !== undefined ? judgeHall(w, door, R ? Math.min(1, R.far / 26) : 1) : judge(w, door, crowd, R), was = best.get(door.key);
    if (!was || better(s, was) < 0) best.set(door.key, s);
  }
  const all = [...best.values()];
  if (all.some((s) => s.soon)) for (const s of all) if (!s.sign && !s.sure && s.door.hall === undefined && (s.door.fame ?? 0) < NOTABLE) s.guess = false;
  return order(all);
}
const better = (a: Seen<unknown>, b: Seen<unknown>) => +b.sure - +a.sure || +b.guess - +a.guess || a.cost - b.cost;
export const order = <S extends Seen<unknown>>(l: S[]) => l.sort(better);

export const close = (m: Motion, s: Seen<unknown>, R: Reach, was = false) => s.sure || ((s.sign || !!s.leans) && approaching(m, s.door.x, s.door.z, R, was, s.d));

export class Guesses {
  private at: number[] = [];
  private gap: number; private most: number; private span: number;
  constructor(gap = 4, most = 8, span = 60) { this.gap = gap; this.most = most; this.span = span; }
  may(t: number) {
    while (this.at.length && t - this.at[0] > this.span) this.at.shift();
    return this.at.length < this.most && (!this.at.length || t - this.at[this.at.length - 1] >= this.gap);
  }
  took(t: number) { this.at.push(t); }
  repay() { this.at.pop(); }
}
