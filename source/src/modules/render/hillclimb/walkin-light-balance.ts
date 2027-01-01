


import type { Grade } from '../features/grade/model.ts';
import { LOCAL } from '../features/grade/cine.ts';
import { DAY } from '../features/grade/daymeter.ts';
import { GRID } from '../features/grade/local.ts';
import { ADAPT } from '../features/grade/tuning.ts';
import { smooth } from '../weather.ts';
import { clamp01, lerp } from './walkin-light-ease.ts';

export const BALANCE = {
  darken: Math.log2(5),
  street: 2.5,
  from: 0.3, to: 3,
  pace: 2,
  trust: [0.08, 0.4] as [number, number],
  fill: 0.7,
  follow: 2.5,
};

type V2 = [number, number];
export interface Metering { prior: number; base: number; adapt: V2; far: V2; range: V2 }

export function meteringOf(g: Pick<Grade, 'prior' | 'base' | 'adapt' | 'far' | 'range'>, bias = 0, day = 0, shift = 0): Metering {
  const m = (a: V2, b: readonly number[]): V2 => [lerp(a[0], b[0], day), lerp(a[1], b[1], day)];
  return {
    prior: g.prior + shift * day, base: Math.min(ADAPT.limits[1], Math.max(ADAPT.limits[0], g.base + bias)),
    adapt: m(g.adapt, DAY.adapt), far: m(g.far, [DAY.adapt[0], DAY.adapt[1] + DAY.deep]), range: m(g.range, DAY.range),
  };
}

export function fixFor(m: Metering, x: number) {
  const d = m.prior - x, i = d < 0 ? 0 : 1, far = Math.max(Math.abs(d) - ADAPT.calm, 0);
  const v = m.adapt[i] * d + Math.max(m.far[i] - m.adapt[i], 0) * Math.sign(d) * ((far * far) / (far + ADAPT.calm));
  return Math.min(m.range[1], Math.max(-m.range[0], v));
}

export function roomShift(gap: number, off: number, k: number, b = BALANCE) {
  return (1 - clamp01(k)) * Math.min(0, Math.max(-b.darken, gap + off));
}

const soft = (x: number, most: number) => x / Math.sqrt(1 + (x / most) ** 2);
export const broadAt = (a: number, hold = 1) => soft(Math.max(-a - LOCAL.open, 0) * LOCAL.share, LOCAL.openMost) - soft(Math.max(a - LOCAL.hold, 0) * LOCAL.holdShare, LOCAL.holdMost) - hold * soft(Math.max(a - GRID.hold, 0) * GRID.holdShare, GRID.holdMost);
export const asBefore = (d: number, a: number, cine: number, hold = 1) => Math.min(0, d + cine * (broadAt(a + d, hold) - broadAt(a, hold)));

export function streetShift(out: number, live: number, s: number, k: number, b = BALANCE) {
  if (k <= 0 || s >= k) return 0;
  return (1 - clamp01(s) / k) * Math.min(b.street, Math.max(-b.street, out - live));
}

export function closing(was: number, now: number, inside: boolean) {
  const a = inside ? was : 1 - was, b = inside ? now : 1 - now;
  if (b >= 1) return 1;
  return b > a ? clamp01((b - a) / (1 - a)) : 0;
}

export interface Sill { x: number; y: number; z: number; nx: number; nz: number; width: number }

export function sillGap(d: Sill, x: number, y: number, z: number) {
  const rx = x - d.x, rz = z - d.z, a = rx * d.nx + rz * d.nz, s = Math.abs(rz * d.nx - rx * d.nz);
  const aside = Math.max(0, s - d.width / 2), up = Math.max(0, Math.abs(y - 1.6 - d.y) - 1.5);
  return Math.hypot(a < 0 ? -a : Math.max(0, a - 6), aside, up);
}

export const deepAt = (gap: number, b = BALANCE) => smooth(b.from, b.to, gap);

export const toward = (v: number, want: number, dt: number, pace = BALANCE.pace) => v + Math.max(-pace * dt, Math.min(pace * dt, want - v));
