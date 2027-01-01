import type * as THREE from 'three/webgpu';
import { Enclosed } from '../enclosure-view.ts';

const HOLD = 100;

type Open = { root: THREE.Object3D | null; job: unknown; last: number };

export function enclosedOf(renderer: unknown): Enclosed | null {
  const e = (renderer as { drawingPipeline?: { occlusion?: { enclosed?: unknown } } } | undefined)?.drawingPipeline?.occlusion?.enclosed;
  return e instanceof Enclosed ? e : null;
}

export function holdWalls(host: Enclosed | null, root: THREE.Object3D) {
  const H = host as unknown as Open | null;
  if (H && H.root === root && H.job) H.last = performance.now() + HOLD;
}
