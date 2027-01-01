import { key, now, reach } from '../../../core/keys/prompt.ts';
import { hint } from '../peaceful-offers/hints.ts';

interface Device { controls?: unknown; usingPad?: boolean }

const K = key('horn', 'foot'), W = key('wheel', 'foot');
const ownKey = (pad = now.pad) => reach('horn', 'foot', pad)?.how === 'press';

export const garageHow = (input: Device) => (ownKey(!!input.usingPad) ? `Press ${K} on foot` : `Hold ${W} on foot and choose My garage on the wheel`);

export function garageNudge(input: Device, t: string) {
  t = hint(t, 'street');
  if (ownKey(!!input.usingPad)) return t.replace('{how}', garageHow(input));
  return t.replace('{how} any time to call it.', `Hold ${W} and choose My garage on the wheel to call it any time.`)
    .replace('{how}', `Hold ${W} and choose My garage on the wheel`);
}

export const garagePrompt = (input: Device) => !input.controls || (!input.usingPad && ownKey(false) && now.context === 'foot');

export function garageAbout(t: string) {
  t = hint(t, 'street');
  if (!now.live) return t;
  const own = ownKey(false);
  return t.replace('opens with H on foot', own ? `opens with ${K} on foot` : `is on the action wheel: hold ${W} on foot`)
    .replace('(H on foot)', own ? `(${K} on foot)` : `(hold ${W} on foot for the action wheel)`);
}
