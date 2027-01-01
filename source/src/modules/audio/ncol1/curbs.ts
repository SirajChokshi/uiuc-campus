import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { leanOf } from '../action/contact.ts';
import { groundOf, throughCabin } from '../action/model.ts';
import { carFxOf } from '../carfx/index.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Engines } from '../engines.ts';
import { SOUNDS, type Surface } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';

interface Ride { pitch: number; crisp: number; weight: number; rattle: number }
const ride = (pitch: number, crisp: number, weight: number, rattle: number): Ride => ({ pitch, crisp, weight, rattle });
const PLAIN = ride(1, 1, 0, 0.5);
const RIDES: Partial<Record<VehicleKind, Ride>> = {
  sports: ride(1.2, 1.8, 0, 0),
  hatchback: ride(1.1, 1.3, 0, 0.4),
  suv: ride(0.9, 0.7, 0.5, 0.6),
  pickup: ride(0.88, 0.8, 0.6, 1),
  van: ride(0.86, 0.6, 0.7, 1),
  ambulance: ride(0.84, 0.6, 0.8, 1),
  truck: ride(0.76, 0.4, 1, 1),
  firetruck: ride(0.76, 0.4, 1, 1),
  bus: ride(0.74, 0.3, 1, 0.8),
};

export interface Crossing {
  kind: VehicleKind;
  bump: number;
  speed: number;
  span: number;
  ground: Surface;
  cabin: number;
  detail: boolean;
}
export interface Beat extends PlayOpts { name: string; volume: number }

export const axleGap = (span: number, speed: number) => clamp(span / Math.max(1, Math.abs(speed)), 0.07, 0.7);

export const forceOf = (bump: number, speed: number) => clamp(smoothstep(0.15, 0.5, bump) * 0.5 + smoothstep(3, 24, Math.abs(speed)) * 0.5);

export function curbBeats(c: Crossing, rand: () => number): Beat[] {
  const R = RIDES[c.kind] ?? PLAIN, g = groundOf(c.ground), k = forceOf(c.bump, c.speed), gap = axleGap(c.span, c.speed);
  const hard = g === 'hard', soft = g === 'soft' || g === 'carpet' || g === 'water';
  const vol = lerp(0.27, 0.5, k) * (hard ? 1 : soft ? 0.7 : 0.85), pitch = R.pitch * lerp(1.06, 0.95, k);
  const cut = throughCabin(c.cabin, hard ? lerp(1200, 9000, k) * R.crisp : soft ? 900 : 2200, hard ? 2500 : 900);
  const out: Beat[] = [], vary = () => 0.9 + rand() * 0.2;
  const axle = (delay: number, share: number, low: number) => {
    const at = { delay: delay || undefined, force: true, cutoff: cut };
    out.push({ ...at, name: 'bump_suspension', volume: vol * share * clamp(1.25 - R.crisp * 0.25, 0.8, 1.1) * vary(), pitch: pitch * low });
    if (hard) out.push({ ...at, name: 'road_joint', volume: vol * share * R.crisp * lerp(0.7, 1.3, k) * vary(), pitch: pitch * low * 0.9 });
  };
  axle(0, 1, 1);
  axle(gap, 0.85, 0.93);
  if (!c.detail) return out;
  if (R.weight > 0 && k > 0.3) out.push({ name: 'hit_mass', volume: R.weight * k * 0.28, pitch: 0.9, cutoff: 700 });
  if (c.cabin > 0.3) out.push({ name: 'hit_cabin', volume: c.cabin * (0.1 + k * 0.2), pitch: R.pitch });
  if (g === 'soft') out.push({ name: 'turf_tear', volume: 0.25 + k * 0.35, pitch: 1, delay: gap });
  if (g === 'loose' && c.ground !== 'snow') out.push({ name: 'tire_gravel_kick', volume: 0.2 + k * 0.35, pitch: 0.95, delay: 0.03 });
  if (R.rattle >= 0.4 && k > 0.3) out.push({ name: 'body_settle', volume: R.rattle * (0.4 + k * 0.8), pitch: Math.max(0.85, R.pitch), delay: gap + 0.12 + rand() * 0.08 });
  if (R.rattle >= 1 && k > 0.3) out.push({ name: 'road_joint', volume: vol * 0.9 * vary(), pitch: 1.5, delay: gap + 0.09 + rand() * 0.05, force: true });
  return out;
}

type Body = Vehicle & { chassis?: { bumpFront?: number; bumpSide?: number } | null; spec?: { axles?: readonly number[] } };

export function struckSide(ctx: Ctx, v: Body, span: number): number {
  const C = v.chassis, told = clamp(C?.bumpSide || 0, -1, 1), W = ctx.services.world, G = ctx.geo;
  if (!W?.groundY || !G?.height) return told;
  const { x, y, z } = v.position, c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0), dir = v.speed < 0 ? -1 : 1;
  const half = (v.size?.x ?? 1.8) * 0.42, front = (span / 2) * dir, back = 0.6 + Math.abs(v.speed) / 20;
  const lift = (side: number, ahead: number) => {
    const X = x + c * side - s * ahead, Z = z - s * side - c * ahead;
    return W.groundY(X, Z, y) - G.height(X, Z);
  };
  const L = Math.abs(lift(-half, front + 0.3 * dir) - lift(-half, front - back * dir));
  const R = Math.abs(lift(half, front + 0.3 * dir) - lift(half, front - back * dir));
  if (!(Math.max(L, R) > 0.06)) return told;
  return clamp((R - L) / Math.max(L, R), -1, 1) * (Math.min(L, R) > 0.06 ? 0.6 : 1);
}

const spot = { x: 0, z: 0 };

export function crossCurb(ctx: Ctx, m: Mixer, e: Engines, v: Body, k: number, ground: Surface): boolean {
  const C = v.chassis, sp = v.speed || 0, h = v.handling;
  if (!C || Math.abs(sp) < 1.5 || k > 0.6 || (h && h.sinceLanding < 0.3) || (!C.bumpFront && !C.bumpSide)) return false;
  const a = v.spec?.axles, span = a && a.length > 1 ? Math.abs(a[a.length - 1] - a[0]) : (v.size?.z ?? 4.6) * 0.62;
  spot.x = struckSide(ctx, v, span);
  const pan = leanOf(spot, v.yaw || 0, m.facing.x, m.facing.z, 0.45);
  const beats = curbBeats({ kind: v.kind, bump: (0.1 + k * 1.4) / 1.5, speed: sp, span, ground, cabin: e.ear.cabin, detail: m.maxVoices > 20 }, m.rng);
  const bank = carFxOf(m)?.bank;
  for (const { name, ...o } of beats) {
    o.pan = pan;
    const def = SOUNDS.get(name);
    if (def) m.play(def, o); else bank?.play(name, o);
  }
  return true;
}
