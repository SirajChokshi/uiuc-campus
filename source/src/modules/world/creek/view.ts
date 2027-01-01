import { openGround } from '../cuts/collide.ts';
import type { Cuts } from '../cuts/plan.ts';
import type { PartView } from '../infra/view.ts';
import { Ahead } from './ahead.ts';
import { creeksOf, sunkIn } from './index.ts';
import { openFor } from './openings.ts';

export const view: PartView = ({ ctx, M, plan, onUpdate }) => {
  if (onUpdate && creeksOf(M)?.built.length) { const ahead = new Ahead(plan.bodies); if (ahead.pending) onUpdate((_dt, x, z) => ahead.step(x, z)); }
  const C = sunkIn(M);
  if (!C) return;
  const F = C.field, old = M.cuts?.list.length ? M.cuts : undefined;
  openFor(M, F);
  if (!old) openGround(ctx.physics, ctx.data.terrain, F as unknown as Cuts);
  ctx.geo.openCuts((x, z) => {
    const y = old ? old.floor(x, z) : NaN;
    if (!Number.isNaN(y)) return y;
    const f = F.floor(x, z);
    if (Number.isNaN(f)) return f;
    return C.carried?.(x, z) ? NaN : f;
  });
};
