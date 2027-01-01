
import type { Ctx } from '../../../../core/types.ts';

type Any = any;
let found: Any = null;
try {
  for (const m of Object.values(import.meta.glob<Any>('../../climb/sit/handle.ts', { eager: true }))) found = m;
} catch {   }
let marked: ((prompt: object) => boolean) | null = null;
try {
  for (const m of Object.values(import.meta.glob<Any>('../../climb/sit/use.ts', { eager: true }))) marked = m.isSelfActed ?? null;
} catch {   }

export function selfActed(ctx: Ctx, prompt?: object | null) {
  if (prompt && marked?.(prompt)) return true;
  return !!(ctx.services.activities as Any)?.eco?.sessions?.busy;
}

export function stillBody(ctx: Ctx, m: Any = found) {
  const proto = m?.Handle?.prototype, pose = proto?.pose;
  if (typeof pose !== 'function' || proto.fpHooked) return;
  proto.fpHooked = true;
  proto.pose = function (this: Any, ...a: Any[]) {
    if (!ctx.services.characters?.firstPerson?.shown) return pose.apply(this, a);
    this.shown = 0;
    if (a[7]) m.unstep?.(a[7]);
  };
}
