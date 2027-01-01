import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../buildings/api.ts';
import type {} from '../../../landmarks/api.ts';

export const shellAway = (ctx: Ctx, id: string) => !!ctx.services.buildings?.isHidden?.(id) || !!ctx.services.landmarks?.get(id)?.hidden;
