import { modelFit, type Fit } from '../nheavy/models.ts';
import { burn, pedals } from '../nheavy/burnout.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import { nodOnShift } from '../ninput/motor.ts';
import { senseTraction } from '../ntraffic2/traction.ts';
import { senseGround } from '../nroad/offroad.ts';
import { senseWet } from '../ntraffic2/wet.ts';
import type { Car } from '../vehicle.ts';
import { clamp } from './tune.ts';
import { feelTrim, senseTrim } from '../nheavy/trim.ts';
import { park } from '../ncarin1/park.ts';

interface Felt { sliding: boolean; quiet: number; landed: number; warned: boolean }
const felt = new WeakMap<Chassis, Felt>();

export function accent(ctx: Ctx, v: Car, c: Chassis, dt: number) {
  let f = felt.get(c);
  if (!f) felt.set(c, (f = { sliding: false, quiet: 0, landed: 99, warned: false }));
  const H = c.state, inp = ctx.input;
  f.quiet -= dt;
  burn(v, c, dt);
  const buzz = (s: number, ms: number) => { if (f.quiet > 0 || !inp?.usingPad) return; f.quiet = 0.4; inp.rumble?.(s, ms); };

  const sliding = H.drift > 0.3;
  if (sliding && !f.sliding) {
    buzz(0.18, 90);
    v.rollV -= Math.sign(H.lateral || v.ctl.steer) * 0.08;
  }
  f.sliding = sliding;
  feelTrim(ctx, v, c);

  if (H.sinceLanding < f.landed && H.landing > 3) buzz(clamp(H.landing / 30, 0.12, 0.45), 140);
  f.landed = H.sinceLanding;
  nodOnShift(v, c);

  const limit = !sliding && v.speed > 18 && H.load > 0.97;
  if (limit && !f.warned) buzz(0.08, 60);
  if (limit) f.warned = true; else if (H.load < 0.6) f.warned = false;
}

export interface Upgrades { accel: number; grip: number; brake: number }
const mult = (x: number | undefined) => (typeof x === 'number' && Number.isFinite(x) ? clamp(x, 0.5, 2) : 1);
export const upgrades = (m: Partial<Upgrades> | null | undefined): Upgrades | null => (m ? { accel: mult(m.accel), grip: mult(m.grip), brake: mult(m.brake) } : null);

export function prepare(ctx: Ctx, v: Car, c: Chassis) {
  park(v, v.ctl);
  v.ctl.analog = !!ctx.input?.usingPad;
  pedals(ctx, v, c);
  c.upgrades = v.upgrades;
  senseWet(ctx, v, c);
  senseGround(ctx, v, c);
  if (!v.spec.two) (c as { fit?: Fit | null }).fit = modelFit(v.kind, v.owner, v.model?.key, ctx.assets?.entries.get(v.model?.key)?.extra);
  senseTraction(ctx, v, c);
  if (c.arcade) c.arcade.gearless = !!v.object?.userData.electric;
  senseTrim(ctx, v, c);
}
