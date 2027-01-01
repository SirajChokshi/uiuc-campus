import type { InfraPlan } from '../infra/plan.ts';
import type { Body, Draw } from '../infra/types.ts';
import type { Kind } from '../props.ts';

export interface LooseBody {
  x: number; y: number; z: number; yaw: number;
  like: Kind;
  draw: Draw;
}
const loose = new WeakMap<Body, LooseBody>();

export function loosen(p: InfraPlan, piece: LooseBody) { loose.set(p.bodies[p.bodies.length - 1], piece); }
export const looseOf = (b: Body) => loose.get(b);
