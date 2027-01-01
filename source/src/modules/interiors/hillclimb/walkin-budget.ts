
import { budgetFor as shared, type WalkBudget } from '../../../core/hillclimb/walkin-budget.ts';
import type { Ctx } from '../../../core/types.ts';
import { settle } from './walkin-budget-size.ts';

export { CAPS, RANK, WalkBudget, footprint, type Evict, type Footprint, type Key, type Level, type Outer, type Size, type Urgency } from '../../../core/hillclimb/walkin-budget.ts';
export { estimate, measure } from './walkin-budget-size.ts';

let told: object | null = null;

export function budgetFor(ctx: Ctx): WalkBudget {
  const b = shared(ctx);
  if (told === ctx) return b;
  told = ctx;
  const r = ctx.renderer as { backend?: { isWebGPUBackend?: boolean }; hasFeature?(f: string): boolean } | undefined;
  const mode = ctx.config?.params?.get?.('bc');
  let blocks = mode !== 'off' && !(ctx.config?.capture && mode !== 'on');
  try { if (blocks && r?.hasFeature) blocks = !!r.hasFeature('texture-compression-bc'); } catch { blocks = false; }
  settle({ library: ctx.assets, blocks, gpuOnly: r?.backend ? !!r.backend.isWebGPUBackend : true, quality: ctx.config?.quality });
  return b;
}
