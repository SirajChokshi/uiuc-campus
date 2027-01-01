import type { Services } from '../../../core/types.ts';
import '../../homes/api.ts';
import '../../interiors/api.ts';
import type { MeleeEnd } from '../melee/api.ts';

export function placeOf(S: Services): string {
  if (S.interiors?.floor?.group?.userData?.walked === true) return '';
  const inside = S.interiors?.inside;
  if (inside) return inside.building?.id ?? 'inside';
  const home = S.homes?.current;
  return home ? home.buildingId ?? home.id : '';
}

export class Doorstep<F extends { ended: boolean }> {
  private began = new WeakMap<F, string>();
  private S: Services;
  constructor(S: Services) { this.S = S; }

  join(f: F) { this.began.set(f, placeOf(this.S)); }

  check(foes: readonly F[], end: (f: F, why: MeleeEnd) => void) {
    const here = placeOf(this.S);
    for (let i = foes.length - 1; i >= 0; i--) {
      const f = foes[i];
      if (!f.ended && (this.began.get(f) ?? here) !== here) end(f, 'escaped');
    }
  }
}
