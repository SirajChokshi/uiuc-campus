import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import type { Car } from '../vehicle.ts';
import { Damp } from './damp.ts';
import { Kit } from './kit.ts';
import { limp } from './limp.ts';
import { Surge } from './surge.ts';

export class Trim {
  readonly surge = new Surge();
  readonly kit = new Kit();
  readonly damp = new Damp();
  kicked = 0; vented = 0;
  seen = 0;

  reset() { this.surge.reset(); }
}

export function senseTrim(ctx: Ctx, v: Car, c: Chassis) {
  if (v.spec.two) return;
  limp(ctx, v, c);
  const env = ctx.services.env;
  const T = c.arcade?.trim;
  if (!env || !T) return;
  T.damp.sense(ctx.time - T.seen, env.wetness ?? 0, v.surf ?? 1);
  T.seen = ctx.time;
}

export function feelTrim(ctx: Ctx, v: Car, c: Chassis) {
  const T = c.arcade?.trim;
  if (!T) return;
  const S = T.surge, electric = !!v.object?.userData?.electric;
  if (S.kicks !== T.kicked) {
    T.kicked = S.kicks;
    v.pitchV += electric ? 0.14 : 0.06;
  }
  if (S.vents !== T.vented) {
    T.vented = S.vents;
    if (c.dead || c.speed < 5) return;
    v.pitchV -= 0.1;
    if (!electric) ctx.services.audio?.play('turbo_blowoff', { volume: 0.35, pitch: v.spec.mass > 4000 ? 0.7 : 0.9 });
    if (ctx.input?.usingPad) ctx.input.rumble?.(0.08, 80);
  }
}
