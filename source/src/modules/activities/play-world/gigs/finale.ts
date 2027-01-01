import type { Ctx } from '../../../../core/types.ts';
import type { Path } from '../../graph.ts';
import { layer } from './cast.ts';

export function finaleDue(sh: { s?: { ctx: Ctx }; L: { path: Path } }, left: number) {
  const w = layer(sh.s?.ctx);
  if (!w) return left < 220;
  return left < 220 || (left < 340 && !w.seen(sh.L.path.sample(sh.L.path.length).at, 25));
}
