import type { Ctx } from '../../../core/types.ts';
import { kitFor } from './props.ts';
import { Roadblocks, type BlockHost } from './roadblocks.ts';

export type { Roadblocks };
export const roadblocks = (ctx: Ctx, force: object) => new Roadblocks(ctx, force as BlockHost, kitFor(ctx.scene));
