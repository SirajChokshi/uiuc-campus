import type { Ctx } from '../../../core/types.ts';

interface Chat { readonly partner: unknown; end(): void }

export function tooBusy(ctx: Pick<Ctx, 'services'>, chat: Chat) {
  if (!ctx.services.activities?.active) return false;
  if (chat.partner) chat.end();
  return true;
}
