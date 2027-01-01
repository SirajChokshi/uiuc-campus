import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import type { Car } from '../vehicle.ts';
import { accent } from '../drive/feedback.ts';
import { carry, touchdown } from '../drive3c/body.ts';
import { texture } from '../nroad/texture.ts';
import { clamp } from './drift.ts';

const spring = (x: number, v: number, to: number, w: number, damp: number, dt: number) => v + ((to - x) * w * w - v * w * 2 * damp) * dt;

export function sway(v: Car, c: Chassis, dt: number) {
  if (c.arcade?.active) return carry(v, c, c.arcade.ride.flight, dt, c.arcade.offroad);
  const s = v.spec, H = c.state, u = c.tune;
  const tall = clamp(s.h / 1.5, 0.85, 1.4), soft = 0.0038 * u.lean * tall;
  const reach = 2.8 / Math.max(2.8, s.axles[s.axles.length - 1] - s.axles[0]);
  const w = 10.5 / Math.sqrt(u.lean * tall), damp = clamp(0.9 - 0.12 * u.lean, 0.72, 0.85);
  const most = Math.min(0.065, 0.025 + 0.03 * u.lean), dive = Math.min(0.036, 0.02 + 0.012 * u.lean) * reach;
  const ground = c.grounded > 0;
  const roll = ground ? clamp(-H.lateral * (1 - 0.35 * H.drift) * soft, -most, most) : 0;
  const push = H.accel * 0.9 + clamp(v.accel, -15, 15) * 0.1 + H.wheelspin * 2;
  const pitch = ground ? clamp(push * soft * reach, -dive, dive) : 0;
  const heave = H.airborne ? 0.035 : 0;
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) {
    const h = Math.min(left, 1 / 60);
    v.roll += (v.rollV = spring(v.roll, v.rollV, roll, w, damp, h)) * h;
    v.pitch += (v.pitchV = spring(v.pitch, v.pitchV, pitch, w, damp, h)) * h;
    v.heave += (v.heaveV = spring(v.heave, v.heaveV, heave, w, damp, h)) * h;
  }
  v.heave = clamp(v.heave, -0.08, 0.05);
  v.roll = clamp(v.roll, -0.09, 0.09);
}

export function feel(ctx: Ctx, v: Car, c: Chassis, mine: boolean, dt: number, hurt?: (v: Car, loss: number) => void) {
  if (mine && c.arcade?.active) { accent(ctx, v, c, dt); touchdown(ctx, v, c, c.arcade.ride.flight, hurt); texture(ctx, v, c, dt); }
  if (c.landed) { ctx.events.emit('vehicle:land', { vehicle: v, airTime: c.landed, force: c.state.landing }); c.landed = 0; }
  const T = c.touch;
  if (!mine || !T || (T.quiet -= dt) > 0 || T.scrape < 0.2) return;
  T.quiet = 0.5;
  ctx.services.audio?.play('scrape', { volume: 0.3 + T.scrape * 0.5, pitch: 0.85 + T.scrape * 0.3 });
  ctx.services.player.shake(0.04 + T.scrape * 0.06);
}
