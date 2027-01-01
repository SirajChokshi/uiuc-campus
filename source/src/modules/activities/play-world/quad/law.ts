import type { Ctx } from '../../../../core/types.ts';
import '../../../police/api.ts';
import type { Session } from '../../packs.ts';

export const CALLED_OFF = 'Called off. Lose the police first';

export function watchArrests(ctx: Ctx) {
  ctx.events.on('police:busted', () => { held.add(ctx); });
}
const held = new WeakSet<object>();

export function chased(ctx: Ctx) {
  const S = ctx.services, P = S.police;
  if (!P) return false;
  if (held.has(ctx)) {
    if (S.player.mode === 'locked') return true;
    held.delete(ctx);
  }
  return P.level > 0;
}

export function keepLawOut(s: Session): () => boolean {
  const P = s.ctx.services.police;
  if (!P) return () => false;
  let off = false;
  const check = () => {
    if (off) return true;
    if (!s.live || !chased(s.ctx)) return false;
    off = true;
    s.fail(CALLED_OFF);
    return true;
  };
  s.on('police:level', (e) => { if (e.level > 0) check(); });
  return check;
}
