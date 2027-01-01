import { clamp, driveTime, hardness, mix, moveLevel, type MoveLevel } from '../../packs/jobs/rules.ts';
import type { Item, Needs, Round } from './api.ts';

export const roundsAt = (level: number) => (level <= 3 ? 2 : 3);

export function sway(level: number): MoveLevel {
  const l = moveLevel(level);
  return { ...l, limit: l.limit * 1.08, hurt: l.hurt * 0.9 };
}

export const parFor = (d: number, stops: number, level: number) => Math.round(d / mix(12, 13.5, hardness(level)) + stops * 3 + 4);
export const clockFor = (d: number, stops: number, level: number) => driveTime(d, level, 8.5, 10.5, 14) + stops * 5;

export function wear(n: Needs, speed: number, moving: boolean, braced: boolean) {
  const rate = n.rate ?? 0.02;
  let w = n.fade ?? 0;
  if (n.maxSpeed !== undefined && speed > n.maxSpeed) w += rate * clamp(0.5 + (speed - n.maxSpeed) / 5, 0.5, 2) * (braced ? 0.4 : 1);
  if (n.minSpeed !== undefined && moving && speed < n.minSpeed) w += rate * clamp(0.5 + (n.minSpeed - speed) / 6, 0.5, 1.5);
  return w;
}

export const crashLoss = (k: number) => Math.min(0.12, k * 0.7);

export function cruiseFor(list: readonly Needs[], base = 15) {
  let lo = 0, hi = 99;
  for (const n of list) { if (n.minSpeed) lo = Math.max(lo, n.minSpeed + 2.5); if (n.maxSpeed) hi = Math.min(hi, n.maxSpeed - 1.5); if (n.fade) base = Math.max(base, 16.5); }
  return lo > hi ? (lo + hi) / 2 : clamp(base, lo, hi);
}

export const rattleAt = (level: number) => mix(17.5, 17, hardness(level));

export class Rattle {
  private hard = 0; private top: number;
  constructor(level: number) { this.top = rattleAt(level); }
  fast(speed: number) { return speed > this.top + 0.5; }
  tick(dt: number, speed: number, accel: number, braced: boolean) {
    this.hard = accel < -3.5 ? this.hard + dt : Math.max(0, this.hard - dt * 0.5);
    const w = Math.min(6, Math.max(0, speed - this.top)) * 0.0065 + (this.hard > 0.4 ? Math.max(0, -accel - 3.5) * 0.012 : 0);
    return w * (braced ? 0.4 : 1);
  }
}

export const LATE = 0.25;

export const careMark = (c: number) => clamp((c - 0.45) / 0.45);
export const paceMark = (t: number, par: number) => clamp(1 - (t - par) / (par * 0.8));
export const roundScore = (condition: number, t: number, par: number, bonus: number) => clamp(0.7 * careMark(condition) + 0.26 * paceMark(t, par) + 0.04 + bonus);
export const payShare = (score: number) => 0.45 + 0.55 * clamp(score / 0.85);

export const inUnits = (t: string, metric: boolean) => (metric ? t.replace(/(?:(\d+) \/ (<)?)?(\d+)(?:–(\d+))? mph/g, (_m, now, lt, a, b) => { const k = (v: string) => Math.round(Number(v) * 1.609); return `${now ? `${k(now)} / ${lt ?? ''}` : ''}${k(a)}${b ? `–${k(b)}` : ''} km/h`; }) : t);

export function required(items: readonly Item[]) {
  const seen = new Set<string>();
  return items.filter((i) => {
    if (i.optional || i.hidden) return false;
    if (!i.group) return true;
    if (seen.has(i.group)) return false;
    seen.add(i.group); return true;
  });
}
export const endOf = (r: Round) => r.end ?? (required(r.items).at(-1) ?? r.items[r.items.length - 1]).to;

export const paidWork = (par: number, level: number) => {
  const old = moveLevel(level), was = 15 + old.drops * (old.far * 0.075 + 10);
  return clamp(par * 1.35, was, Math.max(was, 420));
};
