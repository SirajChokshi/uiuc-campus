import type { Ctx } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';

const kept = new WeakMap<object, () => MaterialsService | undefined>();

export function keepMaterials(ctx: object, of: () => MaterialsService | undefined) { kept.set(ctx, of); }

export const materialsOf = (ctx: Pick<Ctx, 'services'>): MaterialsService | undefined => kept.get(ctx)?.() ?? ctx.services.materials;
