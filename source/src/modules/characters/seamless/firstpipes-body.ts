
import type * as THREE from 'three/webgpu';
import { interleavedGradientNoise, screenCoordinate, uniform } from 'three/tsl';

export const FADE = 'indoorFade';
const solid = uniform(1).onObjectUpdate(({ object }) => (object?.userData[FADE] as number | undefined) ?? 1);
const mask = interleavedGradientNoise(screenCoordinate.xy).lessThan(solid);

export function dissolvable(m: THREE.NodeMaterial | undefined): boolean {
  if (!m || Array.isArray(m) || !m.isNodeMaterial || m.colorWrite === false) return false;
  if (m.maskNode && !m.userData[FADE]) return false;
  if (!m.maskNode) { m.maskNode = mask; m.userData[FADE] = true; m.needsUpdate = true; }
  return true;
}
