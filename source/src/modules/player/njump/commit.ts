import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { clamp } from '../jumpb/arc.ts';

interface Wish { x: number; z: number; speed: number }

const BEND = 0.5;
const BACK = 2;
const BRAKE = 6;

const out: Wish = { x: 0, z: 0, speed: 0 };

export function committed(w: Wish, heading: number, v: V3, dt: number): Wish {
  if (w.speed <= 0) return w;
  const d = wrapAngle(yawFromDir(w.x, w.z) - heading);
  if (Math.abs(d) <= BEND) return w;
  if (Math.abs(d) > BACK) {
    const fx = -Math.sin(heading), fz = -Math.cos(heading), sp = Math.max(0, v.x * fx + v.z * fz - BRAKE * dt);
    v.x = fx * sp; v.z = fz * sp;
    out.speed = 0;
    return out;
  }
  const a = heading + clamp(d, -BEND, BEND);
  out.x = -Math.sin(a); out.z = -Math.cos(a); out.speed = w.speed;
  return out;
}
