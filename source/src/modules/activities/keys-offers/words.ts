import { keymap } from '../../../core/keymap.ts';
import { legacyText } from '../../../core/keys/legacy.ts';
import { hasTokens, key, now, type Named } from '../../../core/keys/prompt.ts';
import type { Context } from '../../../core/keys/scheme.ts';

export const named = (n: Named, classic: string, c?: Context) => (now.live ? key(n, c) : classic);
export const phrase = (n: Named, c: Context, say: (k: string) => string, classic: () => string) => (now.live ? say(key(n, c)) : classic());

const RIDING = /^(?:to |for )?(?:pedal|boost|speed up|speed\b|on the straights)/;
const RUNNING = /^(?:and run|to (?:run|sprint))/;

function sprint(after: string) {
  if (RIDING.test(after)) return key('sprint', 'drive');
  if (RUNNING.test(after)) return key('sprint', 'foot');
  return key('sprint');
}

const ANY = /WASD|Shift|\((?:F|Y|H|L3|P)\)|[Pp]ress [EMH]\b|M is the map/;

export function tokens(t: string, goal = false): string {
  if (!t || !ANY.test(t)) return t;
  const out = t
    .replace(/\(WASD to /g, `(${key('move', 'foot')} to `)
    .replace(/\b([Hh]old) Shift\b(?=(\s*)([^.,!)]*))/g, (_, v: string, _s: string, after: string) => `${v} ${sprint(after)}`)
    .replace(/\(Shift\)/g, `(${key('sprint')})`)
    .replace(/(phone) \(P\)/g, `$1 (${key('phone')})`)
    .replace(/\bM is the map\b/g, `${key('map')} is the map`)
    .replace(/\b([Pp]ress) H\b(?! on foot)/g, `$1 ${key('horn', 'drive')}`)
    .replace(/\((?:H|L3)\)/g, `(${key('horn', 'drive')})`);
  if (goal) {
    return out.replace(/\b([Pp]ress) E\b(?!\))/g, `$1 ${key('interact')}`);
  }
  return out
    .replace(/\b([Pp]ress) E\b/g, `$1 ${key('interact')}`)
    .replace(/\b([Pp]ress) M\b/g, `$1 ${key('map')}`)
    .replace(/\([FY]\)/g, `(${key('vehicle')})`);
}

const cache = new Map<string, string>();
const cached = (t: string, goal: boolean) => {
  if (!t) return t;
  const k = goal ? `\u0001${t}` : t;
  let v = cache.get(k);
  if (v === undefined) { if (cache.size > 300) cache.clear(); cache.set(k, (v = tokens(t, goal))); }
  return v;
};
export const told = (t: string) => cached(t, false);

export function cardWords(t: string, pad: boolean): string {
  if (!t) return t;
  if (pad) return legacyText(t, now.context, true);
  if (!hasTokens(t) && keymap.words(t) === t && legacyText(t, now.context, false) !== t) return t;
  const out = legacyText(t, now.context, false);
  return legacyText(out, now.context, false) === out ? out : keymap.filled(out);
}
