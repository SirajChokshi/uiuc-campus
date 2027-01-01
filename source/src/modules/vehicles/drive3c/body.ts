import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import { clamp, follow, mix, ramp } from '../drive/tune.ts';
import { laden } from '../nroad/air.ts';
import { ladenOf } from '../nroad/load.ts';
import type { Offroad } from '../nroad/offroad.ts';
import { stir } from '../nroad/stir.ts';
import { shift } from '../nroad/weight.ts';
import { costOf, fixedHit } from '../durable/rules.ts';
import { DAMAGED } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';
import type { Flight } from './flight.ts';

const out = { x: 0, v: 0 };

export function swing(x: number, v: number, to: number, w: number, damp: number, dt: number) {
  const a = damp * w, b = w * Math.sqrt(1 - damp * damp), e = Math.exp(-a * dt), c = Math.cos(b * dt), s = Math.sin(b * dt) / b;
  const d = x - to;
  out.x = to + e * (d * c + (v + a * d) * s);
  out.v = e * (v * c - (a * v + w * w * d) * s);
  return out;
}

export const kick = (reach: number, w: number, damp: number) => {
  const r = Math.sqrt(1 - damp * damp);
  return reach * w * Math.exp((damp / r) * Math.acos(damp));
};

const ease = (x: number) => Math.tanh(x);

interface Memory { along: number; across: number; was: number; landed: number }
const memory = new WeakMap<Chassis, Memory>();
const recall = (c: Chassis) => {
  let m = memory.get(c);
  if (!m) memory.set(c, (m = { along: 0, across: 0, was: 0, landed: 99 }));
  return m;
};

export function carry(v: Car, c: Chassis, F: Flight, dt: number, O?: Offroad) {
  const k = F.k, s = v.spec, H = c.state, m = recall(c), ground = c.grounded > 0;
  const lead = (H.accel - m.was) / Math.max(dt, 1 / 240) / 7;
  m.was = H.accel;
  const sp = Math.abs(c.speed), held = c.braking && sp < 4 ? Math.min(3, 4 / Math.max(sp, 1)) : 1;
  m.along = follow(m.along, sp < 0.4 ? 0 : (H.accel + clamp(lead, -4, 4)) * held, 30, dt);
  m.across = follow(m.across, clamp(F.load, -40, 40), 30, dt);

  const grip = 9.81 * s.grip * 1.28, brakes = s.brake * 1.18;
  const S = stir(O, k, sp, dt);
  const lean = ground ? S.roll -k.roll * 1.06 * ease((m.across * (1 - 0.2 * H.drift)) / (grip * 0.62)) : 0;
  const push = m.along + (sp < 0.4 ? 0 : clamp(v.accel, -15, 15) * 0.08) + H.wheelspin * 2;
  const U = ladenOf(c);
  U.step(dt, c, k, Math.min(1, Math.abs(lean) / k.roll), ground && push < 0 ? -ease((push / brakes) * 2) : 0);
  const base = !ground ? 0 : (push < 0 ? k.dive * k.aim * 1.04 * ease((push / brakes) * 2) : k.squat * U.squat * k.aim * 1.1 * ease((push / Math.max(2, s.accel)) * 1.3));
  const { roll, pitch, heave } = shift(c, k, lean, ground ? S.pitch + U.pitch + base : 0, H.airborne ? 0.035 : S.heave + U.heave, base, U.pitch, dt);

  const shove = F.take();
  if (ground && H.sinceLanding > 0.5) v.heaveV -= clamp(shove, -2, 2) * 0.35 * k.sink;

  const hw = k.w * 1.15, hd = Math.min(0.8, k.damp + 0.08), t = Math.min(dt, 0.1);
  const stretched = Math.abs(v.roll) > Math.abs(roll) && v.roll * v.rollV > 0 ? ramp(Math.abs(v.roll) / k.roll, 0.9, 1.2) : 0;
  let o = swing(v.roll, v.rollV, roll, k.w, mix(k.damp, 0.95, stretched), t); v.roll = o.x; v.rollV = o.v;
  o = swing(v.pitch, v.pitchV, pitch, k.w * U.rate, k.damp, t); v.pitch = o.x; v.pitchV = o.v;
  const L = laden(H.sinceLanding, H.landing, v.heaveV > 0), deep = k.maxSink * L.room;
  o = swing(v.heave, v.heaveV, heave, hw * L.rate, hd, t); v.heave = o.x; v.heaveV = o.v;

  if (Math.abs(v.roll) > k.maxRoll) { v.roll = clamp(v.roll, -k.maxRoll, k.maxRoll); if (v.rollV * v.roll > 0) v.rollV = 0; }
  if (Math.abs(v.pitch) > k.maxPitch) { v.pitch = clamp(v.pitch, -k.maxPitch, k.maxPitch); if (v.pitchV * v.pitch > 0) v.pitchV = 0; }
  if (v.heave < -deep || v.heave > 0.05) { v.heave = clamp(v.heave, -deep, 0.05); if (v.heaveV * v.heave > 0) v.heaveV = 0; }
}

export const fallCost = (fall: number, tough: number, health: number) =>
  fall <= 15 ? 0 : Math.max(0, Math.min(health - DAMAGED, costOf(fixedHit('sturdy', fall, fall, 0, fall), tough)));

export function touchdown(ctx: Ctx, v: Car, c: Chassis, F: Flight, hurt?: (v: Car, loss: number) => void) {
  const H = c.state, m = recall(c), fresh = H.sinceLanding < m.landed;
  m.landed = H.sinceLanding;
  if (!fresh || H.landing < 2) return;
  const k = F.k, hit = ramp(H.landing, 2, 14);
  const L = laden(0, H.landing, false);
  v.heaveV = -kick(k.maxSink * L.room * k.sink * (0.25 + 0.75 * hit) + Math.max(0, v.heave) * 0.5, k.w * 1.15 * L.rate, Math.min(0.8, k.damp + 0.08));
  const nod = clamp(0.35 - F.nose * 4, -0.8, 1.1);
  v.pitchV -= kick(k.dive * nod * (0.4 + 0.6 * hit), k.w, k.damp);
  v.rollV += kick(k.roll * clamp(F.cant * 5, -0.8, 0.8) * (0.4 + 0.6 * hit), k.w, k.damp);
  const hard = Math.max(ramp(H.landing, 13, 22), F.rough * 0.4 * hit);
  if (hard > 0.05) ctx.services.player?.shake?.(0.3 + 0.3 * hard);
  const cost = F.clean && !c.water ? fallCost(H.landing, v.spec.tough, v.health) : 0;
  if (cost > 0) hurt?.(v, cost);
}
