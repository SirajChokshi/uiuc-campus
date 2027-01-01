import { key } from '../../../core/keys/prompt.ts';
import type { Act, Context } from '../../../core/keys/scheme.ts';

interface Keys { controls?: unknown; usingPad?: boolean }

export const tipKey = (i: Keys | null | undefined, a: Act, classic: string, pad: string, c?: Context) =>
  i?.controls ? key(a, c) : i?.usingPad ? pad : classic;

export function slideKey(i: Keys | null | undefined, ride?: { kind: string } | null) {
  return tipKey(i, ride && ride.kind !== 'moped' ? 'interact' : 'jump', 'Space', 'A', 'drive');
}
