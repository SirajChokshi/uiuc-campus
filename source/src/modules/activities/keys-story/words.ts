import { keymap } from '../../../core/keymap.ts';
import { CLASSIC, legacyText } from '../../../core/keys/legacy.ts';
import { controlName, fill, key, now, type Named } from '../../../core/keys/prompt.ts';
import { ACT, type Classic, type Context } from '../../../core/keys/scheme.ts';
import { allows } from '../../../core/peaceful.ts';
import { hint } from '../peaceful-offers/hints.ts';
import type { Field } from '../peaceful-offers/words.ts';

interface Device { controls?: unknown; usingPad?: boolean }

export const live = (input?: Device | null) => (input ? !!input.controls : now.live);

export const named = (input: Device | null | undefined, a: Named, classic: string, at?: Context) => (live(input) ? key(a, at) : classic);

export const ticked = (input: Device, a: Named, classic: string, at?: Context) =>
  live(input) && input.usingPad ? controlName(a, at ?? now.context, true) : named(input, a, classic, at);

export const storyKeys = (t: string, input: Device) =>
  storyHint(t).replace(/\((F|Y|H|L3)\)/, (_m, k: string) => `(${k === 'F' || k === 'Y' ? ticked(input, 'vehicle', k) : ticked(input, 'horn', k, 'drive')})`);

const storyHint = (t: string) => (allows('theft') ? t : t.replace(/^Find a car to drive/, 'Get in your car'));

export const driftTip = (input: Device, classic: string) =>
  live(input) ? `Tap ${key('jump', 'drive')} in a turn, then hold ${key('forward', 'drive')} and steer to keep sliding` : classic;

export const swung = (input: { controls?: unknown; pressed?(a: Classic): boolean } | undefined) =>
  allows('fight') && (!!input?.pressed?.('attack') || (!!input?.controls && !!input.pressed?.(ACT.heavy)));


const PAD_X = /(\b(?:[Pp]ress|[Hh]old|[Tt]ap|[Rr]elease) |\(|\[)X\b/g;
export const ownX = (t: string) => (t.includes('X') && !/slid/i.test(t) ? t.replace(PAD_X, `$1${key('interact')}`) : t);

export const drawn = (t: string, at: Context = now.context, pad = now.pad, field?: Field) => { t = hint(t, field); return now.live && t ? legacyText(pad ? ownX(t) : t, at, pad) : t; };

export const stamp = () => (now.live ? `${now.pad}|${now.context}|${now.version}` : '');


const SLOT = /\{(\w|key:\w+(?:@\w+)?)\}/g;
const slot = (k: string) => (Object.hasOwn(CLASSIC, k) ? CLASSIC[k] : undefined);

export function tripTokens(t: string) {
  return t.includes('{') ? t.replace(/\{(\w)\}/g, (m, k: string) => {
    const a = slot(k);
    return a ? key(a, a === 'vehicle' ? 'foot' : 'drive') : m;
  }) : t;
}

export function tripKeys(t: string, pad: boolean) {
  const out = legacyText(tripTokens(hint(t, 'errand')), 'drive', pad);
  return pad || out === t ? out : keymap.filled(out);
}

export const tripParts = (t: string, pad: boolean) => hint(t, 'errand').split(SLOT).map((part, i) => {
  if (i % 2 === 0) return part && legacyText(part, 'drive', pad);
  if (part.length > 1) return fill(`{${part}}`, 'drive', pad);
  const a = slot(part);
  return (a && controlName(a, 'drive', pad)) || part;
});
