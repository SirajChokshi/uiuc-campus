import { yawForward } from '../../../core/geo.ts';
import type { Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { fallHurt } from '../twowheel/model.ts';
import { harmAllowed } from '../../player/peaceful-harm/block.ts';
import type { Car } from '../vehicle.ts';

export const JUMP = 8;

const ROLL = 0.6, GENTLE = 12;

export const haltRate = (speed: number) => Math.max(GENTLE, (speed * speed) / (2 * ROLL));

export function halt(physics: Physics, v: Car) {
  const c = v.chassis, b = v.body;
  if (!c || !b?.isValid() || v.depth) return;
  const u = b.linvel(), rate = haltRate(Math.hypot(u.x, u.z));
  let t = 0;
  const step = (dt: number) => {
    t += dt;
    if (t > 1 || !v.alive || v.chassis !== c || v.driver !== 'none' || v.kinematic || Math.abs(v.roll) > 0.9 || c.water > 0.05) { physics.beforeStep.delete(step); return; }
    const w = b.linvel(), s = Math.hypot(w.x, w.z);
    if (s < 0.05 && t > 0.2) { physics.beforeStep.delete(step); return; }
    const k = s > 1e-4 ? Math.max(0, s - rate * dt) / s : 0;
    b.setLinvel({ x: w.x * k, y: w.y, z: w.z * k }, true);
    const a = b.angvel();
    b.setAngvel({ x: a.x, y: a.y * k, z: a.z }, true);
    c.preVel.set(w.x * k, w.y, w.z * k);
  };
  physics.beforeStep.add(step);
}

export function dismount(ctx: Ctx, v: Car) {
  const b = v.body, P = ctx.services.player;
  if (!v.chassis || !b?.isValid() || v.depth) return 0;
  const u = b.linvel(), speed = Math.hypot(u.x, u.z);
  if (speed >= JUMP && P.mode === 'foot' && !P.dead && harmAllowed()) {
    const e = { vehicle: v, velocity: { x: u.x, y: u.y, z: u.z }, speed, damage: fallHurt(speed, 0, ctx.state.health), handled: false };
    ctx.events.emit('vehicle:bailout', e);
    if (e.handled) {
      ctx.services.audio?.play('scuff_hard', { volume: 0.8 });
      const [fx, fz] = yawForward(v.yaw);
      return (P.position.z - v.position.z) * fx - (P.position.x - v.position.x) * fz > 0 ? -1 : 1;
    }
  }
  halt(ctx.physics, v);
  return 0;
}
