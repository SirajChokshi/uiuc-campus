import { BINDINGS } from '../../../core/input.ts';
import { keymap } from '../../../core/keymap.ts';
import type { Control } from './api.ts';
import { capOf, digit, layout, recaps, resolve, type Layout } from './nav-keys.ts';

import { scheme, schemeCloses, schemeCode, schemeName, schemePhoneKey, schemeSource, schemeStamp, schemeWalks } from './nav-scheme.ts';

const MOVES = ['forward', 'left', 'back', 'right'] as const;
const table = () => BINDINGS as unknown as Record<string, readonly string[] | undefined>;

export const isPhoneKey = (code: string) => (scheme() ? schemeCloses(code) : !!table().phone?.includes(keymap.code(code)));

export const walks = (code: string) => (scheme() ? schemeWalks(code) : code !== 'Enter' && code !== 'NumpadEnter' && MOVES.some((a) => table()[a]?.[0] === keymap.code(code)));

export function awayKey(): string {
  if (scheme()) { const k = schemePhoneKey(); return schemeCloses(k) ? k : ''; }
  return (table().phone ?? []).map((c, i) => (i === 0 ? keymap.keyOf('phone') || c : c)).find((p) => isPhoneKey(p) && !controlOf(p, false, true)) ?? '';
}

let cached: { sig: string; l: Layout } | undefined;
export function keys(): Layout {
  const t = table(), live = schemeStamp(), sig = `${live}|${keymap.version}|${t.phone}|${MOVES.map((a) => t[a]?.[0])}`;
  if (cached?.sig !== sig) {
    if (live) {
      const gone = (c: string) => schemeCloses(c) || (schemeSource(c) === c && schemeWalks(c));
      cached = { sig, l: layout({ toggles: schemeCloses, claimed: schemeCloses, walks: (c) => !schemeCloses(c) && gone(c) }) };
    } else {
      cached = { sig, l: layout({ toggles: isPhoneKey, claimed: (c) => keymap.moved(c) && isPhoneKey(c), walks }) };
    }
  }
  return cached.l;
}

export const does = (code: string, c: Control) => !isPhoneKey(code) && !walks(code) && controlOf(scheme() ? schemeCode(code) : code, false, false) === c;

export function controlOf(code: string, pad: boolean, bound = isPhoneKey(code)): Control | null {
  if (pad) return resolve(code, true, false);
  const c = resolve(code, false, bound, keys());
  return c ?? (!bound && walks(code) ? resolve(code, false, false) : null);
}

export function digitOf(code: string): number {
  const n = digit(code);
  return n < 0 || isPhoneKey(code) || walks(code) || keys().map.has(code) ? -1 : n;
}

export const capFor = (c: Control) => {
  const k = keys().main.get(c) ?? '';
  if (scheme()) { const from = schemeSource(k); if (from !== k) return schemeName(from); }
  return capOf(k);
};
export const fixCaps = (caps: string[], all: string, cap = capFor) => {
  const out = recaps(caps, keys(), cap, all);
  return out.includes('E') && scheme() && schemeSource('KeyE') !== 'KeyE' ? out.map((k) => (k === 'E' ? cap('alt') : k)) : out;
};
