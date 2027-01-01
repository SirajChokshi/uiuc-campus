
import type { Motion } from '../../../core/preload-approach.ts';
import type { Ctx } from '../../../core/types.ts';
import { Braking } from '../homes-entry/braking.ts';
import { AHEAD_MOST, LOAD_S, nearHomeStats } from './near-homes.ts';

export const DRIVE_HOLD = 1;
export const DRIVE_MISS = 35, DRIVE_NEAR = 80;
export const BRAKE_FROM = 40;
export const PASSED_S = 2;

const lives = new WeakMap<object, { id: string; home: object }[]>();
export const noteHomes = (ctx: object, list: { id: string; home: object }[]) => { lives.set(ctx, list); };
export function livesIn(ctx: Ctx, home: object) {
  const list = lives.get(ctx);
  if (!list) return false;
  const last = ctx.services?.homes?.last?.id;
  return (last ? list.find((h) => h.id === last) : list[0])?.home === home;
}

export function followsRoad(road: readonly (readonly [number, number])[] | null, m: Motion, d: number) {
  if (!road || road.length < 2) return false;
  let len = 0, ahead = road[1];
  for (let i = 1; i < road.length; i++) {
    if (len < 10) ahead = road[i];
    len += Math.hypot(road[i][0] - road[i - 1][0], road[i][1] - road[i - 1][1]);
  }
  const x = ahead[0] - m.x, z = ahead[1] - m.z, k = Math.hypot(x, z);
  return k > 0 && len < d * 1.6 + 20 && (x * m.vx + z * m.vz) / (k * (m.speed || 1)) > 0.7;
}

export class DriveIntent {
  on = false;
  private held = 0; private off = 0; private at = -Infinity;
  private asked = -Infinity; private along = false;
  private brakes = new Braking();
  gone = false;

  judge(m: Motion, x: number, z: number, d: number, reach: number, t: number, named = false, road?: () => readonly (readonly [number, number])[] | null) {
    const dt = Math.min(1, Math.max(0, t - this.at));
    this.at = t;
    if (!m.riding) { this.drop(); return false; }
    const c = m.closing(x, z), r = Math.hypot(x - m.x, z - m.z), edge = Math.max(0, r - d);
    if (this.gone) {
      if (c > 0.5 * m.speed && m.speed > 3 && d < reach + AHEAD_MOST) this.drop();
      else return false;
    }
    if (d > reach + AHEAD_MOST + 40) { if (this.on) this.pass(); else this.drop(); return false; }
    if (this.on) {
      this.off = c < -0.3 * m.speed && m.speed > 2 ? this.off + dt : 0;
      if (this.off > PASSED_S) this.pass();
      return this.on;
    }
    const cos = m.speed > 3 ? c / m.speed : 0, miss = r * Math.sqrt(Math.max(0, 1 - cos * cos));
    const soon = d - reach < Math.min(AHEAD_MOST, Math.max(m.speed, 8) * LOAD_S);
    let toward = cos > 0.5 && (named || miss < edge + DRIVE_MISS || (d < reach + DRIVE_NEAR && miss < edge + 2 * DRIVE_MISS));
    if (!toward && soon && road && cos > 0.3) {
      if (t - this.asked >= 1 || t < this.asked) { this.asked = t; this.along = followsRoad(road(), m, d); }
      toward = this.along;
    }
    this.held = toward ? this.held + dt : Math.max(0, this.held - dt);
    if (this.held >= DRIVE_HOLD && soon) { this.on = true; nearHomeStats.drive++; }
    return this.on;
  }
  braking(m: Motion, v: number, x: number, z: number, d: number, reach: number, t: number) {
    if (!m.riding || d > reach + BRAKE_FROM) { this.brakes.drop(); return false; }
    this.brakes.note(t, v);
    const ahead = this.brakes.stop();
    if (ahead === Infinity || m.speed < 1) return false;
    const k = ahead / m.speed, r = Math.hypot(m.x - x, m.z - z) - d;
    return Math.hypot(m.x + m.vx * k - x, m.z + m.vz * k - z) - r < reach + 5;
  }
  brake() { if (this.on) return; this.drop(); this.on = true; nearHomeStats.drive++; }
  pass() { this.drop(); this.gone = true; }
  drop() { this.on = this.gone = false; this.held = this.off = 0; this.asked = -Infinity; this.along = false; }
}
