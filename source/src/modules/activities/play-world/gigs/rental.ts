import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { layer } from './cast.ts';

export function giveBack(ctx: Ctx, v: Vehicle) {
  const w = layer(ctx);
  if (!w) return false;
  w.letGo(v);
  return true;
}
