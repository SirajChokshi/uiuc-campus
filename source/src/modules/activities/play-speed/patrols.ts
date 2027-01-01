import type { Ctx } from '../../../core/types.ts';

export function clearPatrols(S: Ctx['services']) {
  const police = S.police, vs = S.vehicles;
  if (!police?.units || !vs || police.level > 0) return 0;
  let n = 0;
  for (const v of [...police.units]) {
    if (v.driver !== 'ai' || v === S.player?.vehicle) continue;
    S.traffic?.release(v);
    vs.remove(v);
    n++;
  }
  return n;
}
