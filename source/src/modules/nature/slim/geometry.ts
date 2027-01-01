import type * as THREE from 'three/webgpu';
import { codeGrown } from '../hillclimb/mem-nat-geometry.ts';
import type { Authored } from '../library.ts';

export function codeTrees(ctx: { renderer: THREE.WebGPURenderer; events: { on(k: 'game:ready', f: () => void): unknown } }, models: Authored[]) {
  codeGrown(ctx, models);
}
