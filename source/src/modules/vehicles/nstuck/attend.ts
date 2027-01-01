import type { Controls } from '../chassis.ts';

const EASY = 6.5;
const WITHIN = 3;
const ONSET = 0.35;
const STILL = 0.4;

interface Driven { speed: number; spec: { brake: number; two?: unknown } }

const held = new WeakMap<Driven, number>();

export function attend(v: Driven, k: Controls, away: boolean, dt: number) {
  const sp = Math.abs(v.speed);
  if (!away || v.spec.two || sp < STILL) { if (held.has(v)) held.delete(v); return; }
  const t = (held.get(v) ?? 0) + dt;
  held.set(v, t);
  const want = Math.max(EASY, sp / WITHIN) / Math.max(1, v.spec.brake);
  k.brake = Math.max(k.brake, Math.min(0.85, want) * Math.min(1, 0.25 + (0.75 * t) / ONSET));
}
