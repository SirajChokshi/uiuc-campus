import { BINDINGS, PAD_BINDINGS, type Action } from '../../../../core/input.ts';
import { keyLabel } from '../../../../core/keymap.ts';
import type { Ctx } from '../../../../core/types.ts';
import { padFor } from '../../../hud/pad.ts';

export const FIRE: Action = 'attack';
const PAD_SPARE: Action = 'horn';

export const FIRE_CODE: string = BINDINGS.attack[0];

const padFire = (): Action => (Object.values(PAD_BINDINGS.drive).some((c) => (BINDINGS.attack as readonly string[]).includes(c)) ? FIRE : PAD_SPARE);

export const fireAction = (input: Ctx['input']): Action => (input.usingPad ? padFire() : FIRE);

export function fireLabel(input: Ctx['input']) {
  if (input.usingPad) return padFor(padFire(), 'drive');
  const k = keyLabel('J');
  return /click|lmb|mouse/i.test(k) ? k : `${k} / click`;
}
