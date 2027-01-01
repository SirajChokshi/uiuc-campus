import { Vector3 } from 'three/webgpu';

export type Carrier = (dt: number, view: Vector3) => Vector3;

const carriers = new WeakMap<object, Carrier>();

export function carry(player: object, c: Carrier | null, was?: Carrier) {
  if (c) carriers.set(player, c);
  else if (!was || carriers.get(player) === was) carriers.delete(player);
}

export const carried = (player: object, dt: number, view: Vector3): Vector3 => carriers.get(player)?.(dt, view) ?? view;
