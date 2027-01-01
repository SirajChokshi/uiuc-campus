import type { Action } from '../../../../core/input.ts';
import type { Ctx } from '../../../../core/types.ts';

const KEYS: readonly Action[] = ['forward', 'back', 'left', 'right', 'jump'];
const SETTLE = 0.4;

export function rising(ctx: Ctx) {
  const since = ctx.time;
  let released = false;
  return () => {
    const i = ctx.input;
    if (i.blocked) { released = false; return false; }
    const push = Math.max(...KEYS.map((k) => (i.pressed(k) ? 1 : i.value?.(k) ?? 0)));
    if (push < 0.2) { released = true; return false; }
    return released && push > 0.5 && ctx.time - since > SETTLE;
  };
}
