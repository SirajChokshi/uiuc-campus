import { coastScrub, driveLeft, gasScrub } from '../drive/balance.ts';
import { partDrag } from '../drive/pad.ts';
import { clamp, mix, ramp } from '../drive/tune.ts';

export function easedDrag(drag: number, decel: number, a: number, engine: number, scrubbing: number, entry: number, v: number, settle: number) {
  if (scrubbing <= 0 || a < 0 || engine <= 0) return drag;
  const roll = mix(2.6, 1, ramp(v, 0.5, 3)) + v * 0.022, ground = decel - partDrag(v, settle, 1 + v * 0.022);
  const left = driveLeft(scrubbing, entry), scrub = gasScrub(scrubbing, entry, v);
  const coast = -(roll + ground + coastScrub(scrubbing, entry, engine, roll + ground, v));
  const full = engine * left - scrub - ground;
  const now = a * left - scrub - decel;
  const want = mix(coast, Math.max(coast, full), clamp(a / engine, 0, 1));
  return Math.max(0, drag - Math.max(0, want - now));
}
