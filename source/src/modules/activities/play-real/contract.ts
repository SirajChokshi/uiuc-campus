import type { Ctx } from '../../../core/types.ts';
import type { RealService } from './api.ts';

export interface Part { update?(dt: number): void; lateUpdate?(dt: number): void }
export type Install = (ctx: Ctx, real: RealService) => Part;
