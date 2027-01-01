import { GROUP, groups, RAPIER, type Physics } from '../../core/physics.ts';
import type { Services } from '../../core/types.ts';
import type {} from '../heroes/api.ts';
import type { Surroundings } from './parking.ts';

export const keptOf = ({ heroes: H }: Partial<Services>): Surroundings['kept'] => H?.clearance && ((x, z) => H.clearance!.clears('vehicles', x, z));

export const sunk = (ph: Physics, x: number, y: number, z: number, yaw: number) =>
  !!ph.world.intersectionWithShape({ x, y: y + 0.4, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new RAPIER.Cuboid(0.25, 0.15, 0.8), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static), undefined, undefined,
    (c) => { const k = ph.tagOf(c)?.kind; return k === 'building' || k === 'landmark'; });
