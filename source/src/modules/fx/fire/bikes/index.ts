import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Car, Run } from '../../driving/drive.ts';
import type { Fx } from '../../system.ts';
import { fireOf } from '../api.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { clearBikes, sweepBikes } from './burn.ts';
import { bikeMayBurn } from './damage.ts';
import { bikeFrame, bikeKind, bikeVent, isBike } from './kind.ts';
import { BikePose } from './pose.ts';
import { bikeVents } from './vents.ts';

export { bikeFire, burnBike, endBike } from './burn.ts';
export { bikeDamage, bikeMayBurn, immuneBike } from './damage.ts';
export { bikeFrame, bikeFuel, bikeKind, isBike, type BikeKind } from './kind.ts';
export { bikePatches } from './layout.ts';

export function ventBike(s: Fx, c: Car, r: Run) {
  if (!isBike(c.v)) return false;
  bikeVents(s).run(c, r, true);
  return true;
}
export function idleBike(s: Fx, c: Car, dt: number) {
  if (!isBike(c.v)) return false;
  bikeVents(s).wake(c, dt);
  return true;
}
export function igniteBike(s: Fx, v: Vehicle, vx: number, vz: number) {
  if (!isBike(v)) return false;
  bikeVents(s).ignite(v, vx, vz);
  return true;
}
export function restartBike(s: Fx, v: Vehicle) { if (isBike(v)) bikeVents(s).restart(v); }
export function watchBikes(s: Fx) { bikeVents(s); }

export const mayVent = (ctx: Ctx | undefined, v: Vehicle) => !isBike(v) || bikeMayBurn(ctx, v);

export function bikeBay(v: Vehicle) {
  const o = bikeVent(bikeFrame(v));
  return { y: o.y, f: -o.z };
}
export const bikeSmokes = (v: Vehicle) => bikeKind(v) !== 'moped';
const pose = new BikePose();
export function bikePoint(v: Vehicle, x: number, y: number, z: number, out: V3) {
  pose.read(v);
  pose.world(x, y, z, out);
  out.y = Math.max(out.y, v.position.y + 0.05);
  return out;
}

export function createLayer(w: FireWorld): FireLayer {
  const service = () => fireOf(w.ctx) ?? w.ctx.services?.fx?.fire ?? null;
  return {
    step() { const s = service(); if (s) sweepBikes(s); },
    sync() {},
    sweep() {},
    clear() { const s = service(); if (s) clearBikes(s); },
  };
}
