import type { V3 } from '../../../core/physics.ts';
import type { RagdollStart } from '../../characters/wipeout/api.ts';
import { allowsFall, tipOver } from './falls-rules.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const HARD_SPILL = 9.5;

export interface SpillCause { impact: number; skid: boolean; rammed: boolean }

export type SpillWay = 'bars' | 'slide' | 'wall' | 'shoved';

export interface SpillPlan { kind: 'over' | 'on' | 'crumple'; x: number; z: number; g: number; dx: number; dz: number; land: number; rest: number; landY: number; restY: number; near: number; far: number; top: number; air: number; slide: number }

const RIDES = new Set(['bike_race', 'bike_share', 'bike_time_trial', 'bike_chase', 'errand_parcel', 'errand_books']);
export const allowsSpill = (a: { kind: string } | null | undefined, left?: number) => allowsFall(a, left) || (!!a && RIDES.has(a.kind));

export const hardSpill = (c: SpillCause) => c.impact >= HARD_SPILL;

export function spillWay(c: SpillCause, plan: SpillPlan | null, ahead: number): SpillWay {
  if (c.rammed) return 'shoved';
  if (plan?.kind === 'over') return 'bars';
  if (c.skid || ahead < 0.8) return 'slide';
  return plan?.kind === 'crumple' ? 'wall' : 'bars';
}

const unit = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return { dx: x / l, dz: z / l }; };

export const airFor = (vy: number, h: number, g: number) => (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, h))) / g;

export function spillStart(way: SpillWay, c: SpillCause, at: V3, vx: number, vz: number, tx: number, tz: number, h: number, most: number, plan: SpillPlan | null, yaw: number, out: number): RagdollStart {
  const sp = Math.hypot(vx, vz), k = clamp((c.impact - HARD_SPILL) / 8, 0, 1);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), mx = sp > 0.5 ? vx / sp : fx, mz = sp > 0.5 ? vz / sp : fz;
  const ex = tx - at.x, ez = tz - at.z, d = Math.hypot(ex, ez), dx = d > 0.05 ? ex / d : mx, dz = d > 0.05 ? ez / d : mz;
  const right = out < 0 ? -1 : 1;
  const base = { least: Math.min(0.8, most), most, brake: 7 };
  const toward = (vy: number, g: number, share: number) => { const s = Math.min(11, (d * share) / airFor(vy, h - 0.3, g)); return { x: dx * s, y: vy, z: dz * s }; };
  switch (way) {
    case 'bars': {
      const over = plan?.kind === 'over' ? plan : null, vy = over ? clamp(2.5 + over.top, 3, 4.2) : 2.4 + k;
      const velocity = toward(vy, 11, over ? 1 : 0.85), air = airFor(vy, h - 0.3, 11);
      return { ...base, style: 'dive', velocity, spin: tipOver(dx, dz, 2, right * 0.4), level: { dx, dz, tilt: 1.7, over: Math.min(0.55, air * 0.75), twist: right * 0.4 }, ...(over && { cross: { x: over.x, z: over.z, dx: over.dx, dz: over.dz, near: over.near, far: over.far, top: over.g + over.top, g: over.g } }) };
    }
    case 'slide': {
      const sx = -fz * right, sz = fx * right, carry = Math.min(plan?.kind === 'crumple' ? 3.5 : 10, sp * 0.85);
      return { ...base, style: 'flung', brake: 5, velocity: { x: mx * carry + sx * 2.2, y: 0.6, z: mz * carry + sz * 2.2 }, spin: tipOver(sx, sz, 3, -right), level: { dx: sx, dz: sz, tilt: 1.45, over: 0.3, twist: -right }, blow: { at: { x: at.x, y: at.y - 0.5, z: at.z }, dv: { x: -sx * 2.5, y: 0, z: -sz * 2.5 } } };
    }
    case 'wall': {
      const s = clamp(sp * 0.4, 2.5, 5);
      return { ...base, style: 'flung', velocity: { x: mx * s + dx * 1.2, y: 2 + k * 0.8, z: mz * s + dz * 1.2 }, spin: tipOver(-mx * 0.6 + dx * 0.8, -mz * 0.6 + dz * 0.8, 2.8, right), level: { ...unit(-mx * 0.6 + dx * 0.8, -mz * 0.6 + dz * 0.8), tilt: 1.4, over: 0.4, twist: right } };
    }
    case 'shoved': {
      const s = clamp(sp * 0.5, 2.5, 6), v = toward(2.6 + k * 1.4, 13, 1);
      return { ...base, style: 'flung', velocity: { x: v.x * 0.6 + mx * s * 0.5, y: v.y, z: v.z * 0.6 + mz * s * 0.5 }, spin: tipOver(dx, dz, 2.2 + k * 0.8, right * 0.8), level: { dx, dz, tilt: 1.5, over: 0.4, twist: right * 0.8 }, blow: { at: { x: at.x - mx * 0.2, y: at.y - 0.2, z: at.z - mz * 0.2 }, dv: { x: mx * (1.2 + k), y: 0.4, z: mz * (1.2 + k) } } };
    }
  }
}
