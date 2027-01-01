import type * as THREE from 'three/webgpu';
import type { Binding } from '../pose/lane.ts';
import { lifeOf } from './life.ts';

export const KEY = 'hand_correctives';

export function markOf(b: Binding, m: number) {
  const x = (b.skins[m].material as THREE.Material | undefined)?.userData?.[KEY];
  return typeof x === 'number' && x > 0 && b.parts[m].kind === 'body' ? Math.min(2, x) : 0;
}

export const marked = (b: Binding) => b.parts.some((_, m) => markOf(b, m) > 0);

export const lifeIn = (b: Binding) => b.parts.reduce((x, p, m) => (p.kind === 'body' ? Math.max(x, lifeOf(b.skins[m]?.material)) : x), 0);

export const THUMB_REST = [[0.82, 0.5, 0.38], [0.93, 0.18, 0.42], [0.9, 0.08, 0.48]];
export const THUMB_ROOM = 0.17;
export const EASE = [-0.06, -0.18, -0.05];
