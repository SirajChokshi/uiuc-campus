
import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { swapsOf } from './swap.ts';

interface Level { obj?: Object3D | null }

export function alone(ctx: Ctx, levels: readonly Level[], shown: Object3D | null) {
  const full = levels[0]?.obj;
  if (!full || full !== shown || !full.visible) return false;
  for (let i = 1; i < levels.length; i++) if (levels[i].obj?.visible) return false;
  return !swapsOf(ctx)?.holds(full);
}
