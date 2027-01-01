import { Vector3 } from 'three';
import type * as THREE from 'three';
import { markDoors } from './dooranim/mark.ts';
import { RIG, type Rig } from './mesh.ts';

export function driverDoor(scene: THREE.Object3D, doors: unknown): Rig | null {
  const d = (doors as { door_fl?: { axis?: number[]; open_rad?: number } } | undefined)?.door_fl, node = scene.getObjectByName('door_fl');
  if (!node || typeof d?.open_rad !== 'number' || !Array.isArray(d.axis) || Math.abs(d.axis[1]) < 0.99) return null;
  const at = node.getWorldPosition(new Vector3()), ang = Math.max(-1.4, Math.min(1.4, d.open_rad * Math.sign(d.axis[1])));
  return [at.x, ang, at.z, RIG.door];
}

export function levelDoors(scene: THREE.Object3D, doors: unknown, had: Map<string, Rig>): Map<string, Rig> {
  if (!doors || typeof doors !== 'object') return had;
  const out = new Map(had), left = out.has('door_fl') ? null : driverDoor(scene, doors);
  if (left) out.set('door_fl', left);
  return markDoors(scene, doors, out);
}
