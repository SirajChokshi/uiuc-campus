import type { V3 } from '../../../core/physics.ts';
import { clamp, damp, ramp } from './math.ts';

export interface Mover { readonly position: V3; readonly yaw: number; readonly speed: number; readonly size: V3 }

export const passes = (o: Mover) => Math.abs(o.speed) > 6 && o.size.z < 7;

const AHEAD = 0.45;

export function liftOver(o: Mover, p: V3, vx: number, vz: number) {
  const rise = o.position.y + o.size.y + 0.35 - p.y;
  if (rise <= 0 || p.y < o.position.y - 1) return 0;
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = p.x - o.position.x, dz = p.z - o.position.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const rx = vx * c - vz * s, rz = vx * s + vz * c + o.speed;
  const hw = o.size.x / 2 + 0.45, hl = o.size.z / 2 + 0.5;
  let enter = 0, leave = AHEAD;
  if (Math.abs(rx) < 1e-4) { if (Math.abs(x) > hw) return 0; }
  else { const a = (-hw - x) / rx, b = (hw - x) / rx; enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b)); }
  if (Math.abs(rz) < 1e-4) { if (Math.abs(z) > hl) return 0; }
  else { const a = (-hl - z) / rz, b = (hl - z) / rz; enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b)); }
  return enter <= leave ? rise * (1 - 0.4 * ramp(0.25, AHEAD, enter)) : 0;
}

export class Dodge {
  lift = 0;
  reset() { this.lift = 0; }
  update(goal: number, dt: number, snap: boolean) {
    const to = clamp(goal, 0, 4);
    this.lift = snap ? to : this.lift + (to - this.lift) * damp(to > this.lift ? 14 : 4, dt);
    if (to === 0 && this.lift < 0.005) this.lift = 0;
    return this.lift;
  }
}
