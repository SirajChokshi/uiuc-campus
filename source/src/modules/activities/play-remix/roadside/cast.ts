import type { Ctx } from '../../../../core/types.ts';

export type Role = 'client' | 'host' | 'ally' | 'foe' | 'extra' | 'exempt';
export interface Cast { role: Role; readonly alive: boolean; readonly seized: boolean; readonly hurt?: boolean; readonly opts: { ownFight?: boolean } }

export const castOf = (ctx: Ctx, who: object | null | undefined): Cast | null =>
  (ctx.services as { real?: { find?(who: object | null | undefined): Cast | null } }).real?.find?.(who) ?? null;
