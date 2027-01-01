import { BINDINGS, type PadLayout } from '../../../core/input.ts';
import { keyLabel } from '../../../core/keymap.ts';
import { fill, hasTokens } from '../../../core/keys/prompt.ts';
import { padFor } from '../pad.ts';
import { keyName } from '../util.ts';

const KEY = /\{key:(\w+)(?:@(\w+))?\}/g;

export function classicKeys(t: string, pad: boolean, layout: PadLayout) {
  if (!hasTokens(t)) return t;
  const out = t.replace(KEY, (all, a: string, at?: string) => {
    const code = (BINDINGS as Record<string, readonly string[]>)[a]?.[0];
    if (!code) return all;
    return (pad && padFor(a, at === 'drive' ? 'drive' : layout)) || keyLabel(keyName(code));
  });
  return fill(out, layout === 'drive' ? 'drive' : 'foot', pad);
}
