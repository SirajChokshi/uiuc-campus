import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export const strayPatrol = (v: Vehicle, stolen: boolean) => stolen && v.kind === 'police' && v.owner === 'traffic' && !v.unoccupied;

export function patrolDoor(v: Vehicle): XZ {
  const [fx, fz] = yawForward(v.yaw), o = (v.size?.x || 1.9) / 2 + 1;
  return [v.position.x - fz * o, v.position.z + fx * o];
}
