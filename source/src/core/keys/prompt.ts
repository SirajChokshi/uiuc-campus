


import type { Context } from './scheme.ts';
import type { Named } from './keys-text/lookup.ts';

export { now, reach, reachable, reachNow, reachHere, caps, controlName, type Group, type Named, type Reach } from './keys-text/lookup.ts';
export { fill, hasTokens, pressPhrase, spokenName } from './keys-text/phrase.ts';

const token = (kind: string, n: Named, c?: Context) => `{${kind}:${n}${c ? `@${c}` : ''}}`;
export const key = (n: Named, c?: Context) => token('key', n, c);
export const pressKey = (n: Named, c?: Context) => token('press', n, c);
