import type { Obstacle } from './pilot.ts';

export const carSized = (o: Obstacle) => o.kind !== 'person' && !o.rider && o.hw >= 0.65 && o.hl >= 1.3;

const inside = (o: Obstacle, x: number, z: number, m: number) => {
  const rx = x - o.x, rz = z - o.z;
  return Math.abs(rx * o.dx + rz * o.dz) < o.hl + m && Math.abs(rz * o.dx - rx * o.dz) < o.hw + m;
};

export function quarryAt(obs: Obstacle[], x: number, z: number): Obstacle | null {
  let car: Obstacle | null = null, cd = 3, small: Obstacle | null = null, sd = 2;
  for (const o of obs) {
    const d = Math.hypot(o.x - x, o.z - z);
    if (carSized(o)) { if ((d < cd || (!car && d < o.hl && inside(o, x, z, 0))) && (inside(o, x, z, 0.4) || d < 1.5)) { car = o; cd = d; } }
    else if (d < sd) { small = o; sd = d; }
  }
  if (!small || !car) return car ?? small;
  if (small.kind === 'person' && inside(car, small.x, small.z, -0.2)) return car;
  return sd <= cd || !inside(car, x, z, 0) ? small : car;
}
