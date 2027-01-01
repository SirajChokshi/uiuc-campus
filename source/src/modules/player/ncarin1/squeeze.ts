import { GROUP } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { contact } from '../tumble/choice.ts';

const sides = new WeakMap<Body, { car: Vehicle; ox: number; oz: number }>();

export function squeezeOut(b: Body, car: Vehicle | null | undefined) {
  if (!car || !b.clearLine) { sides.delete(b); return; }
  const f = b.feet, c = contact(car, f);
  if (c.speed < 1 || c.exit <= 0 || c.ahead < -1.5 || c.ahead > 1 + c.speed * 0.3 || Math.abs(f.y - car.position.y) > 0.8) return;
  const eye = { x: f.x, y: f.y + 0.7, z: f.z }, look = 1 + Math.min(c.speed, 14) * 0.2, mask = GROUP.static | GROUP.prop | GROUP.vehicle;
  if (b.clearLine(eye, { x: f.x + c.ax * look, y: eye.y, z: f.z + c.az * look }, mask)) return;
  let s = sides.get(b);
  if (s?.car !== car) {
    const open = (k: number, d: number) => b.clearLine(eye, { x: f.x + c.ox * k * d, y: eye.y, z: f.z + c.oz * k * d }, mask);
    const k = !open(1, c.exit) && open(-1, car.size.x + 0.9 - c.exit) ? -1 : 1;
    sides.set(b, (s = { car, ox: c.ox * k, oz: c.oz * k }));
  }
  const left = Math.max(0.15, (Math.max(0, c.ahead) + 0.5) / c.speed), pace = Math.min(9, Math.max(4, c.exit / left));
  const have = b.vel.x * s.ox + b.vel.z * s.oz;
  if (have < pace) { b.vel.x += s.ox * (pace - have); b.vel.z += s.oz * (pace - have); }
}
