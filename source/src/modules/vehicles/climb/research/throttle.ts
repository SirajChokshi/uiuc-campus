import type { Character } from '../../../characters/api.ts';
import type { Model } from '../../model.ts';
import { restTurn } from '../../twowheel/ridefeel/share.ts';

export const throttled = (m: Model) => m.anim === 'ride' && !!m.fit?.crank && (!!m.shared || /(^|_)veo(_|$)/i.test(m.key));

export function restFeet(r: Character, m: Model) {
  r.play('ride', 4);
  r.update(0.9 * restTurn(m.fit));
  r.play('ride', 0);
}
