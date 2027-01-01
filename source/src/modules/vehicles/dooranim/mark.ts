import { Vector3, type Object3D } from 'three';
import type { P3, Rig } from '../mesh.ts';

export const isP3 = (v: unknown): v is P3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
export type Hinge = { axis?: number[]; open_rad?: number; slide?: number[]; separable?: boolean; handle?: number[] };

export const SLOTS = ['fl', 'fr', 'rl', 'rr'];
export const MARK = 100;

export const slides = (d: Hinge) => d.separable !== false && isP3(d.slide) && Math.abs(d.slide[2]) > 0.1;
export const swings = (d: Hinge) => d.separable !== false && typeof d.open_rad === 'number' && Math.abs(d.open_rad) > 0.2 && (!d.axis || (isP3(d.axis) && Math.abs(d.axis[1]) >= 0.99));
export const hingesIn = (doors: unknown) => (doors && typeof doors === 'object' ? doors : {}) as Record<string, Hinge | undefined>;

export function markDoors(scene: Object3D, doors: unknown, rigs: Map<string, Rig>) {
  scene.updateMatrixWorld();
  const said = hingesIn(doors);
  SLOTS.forEach((k, i) => {
    const name = `door_${k}`, d = said[name];
    if (!d || typeof d !== 'object' || !(slides(d) || (!rigs.has(name) && swings(d)))) return;
    const node = scene.getObjectByName(name);
    if (!node) return;
    const at = node.getWorldPosition(new Vector3());
    rigs.set(name, [at.x, MARK + i, at.z, 0]);
  });
  return rigs;
}
