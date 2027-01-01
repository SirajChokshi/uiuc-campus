import { layout } from './layout.ts';
import { controlName, isGroup, now, reachNow, stamp as state, type Named } from './keys-text/lookup.ts';
import { CLASSIC, GROUP_NAMES } from './keys-text/meaning.ts';
import { hasTokens, tokenOf } from './keys-text/phrase.ts';
import { translate } from './keys-text/translate.ts';
import type { Context } from './scheme.ts';

export { CLASSIC };
export { mayName } from './keys-text/translate.ts';
export { listSituation, situation } from './keys-text/meaning.ts';

const own = <T>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);

export function capAction(k: string, c: Context = now.context): { n: Named; c: Context } | null {
  if (!k) return null;
  if (hasTokens(k)) { const t = tokenOf(k.trim(), c); return t && { n: t.n, c: t.c }; }
  const g = own(GROUP_NAMES, k);
  if (g) return { n: g, c: g === 'jump' ? 'fight' : c };
  const a = own(CLASSIC, k);
  return a ? { n: a, c: a === 'horn' || a === 'lights' ? 'drive' : c } : null;
}

export function legacyCap(k: string, c: Context = now.context, pad = now.pad): string {
  if (!k) return k;
  if (hasTokens(k)) {
    const t = tokenOf(k.trim(), c);
    if (!t) return translate(k, c, pad);
    return isGroup(t.n) ? controlName(t.n, t.c, pad) : reachNow(t.n, t.c, pad)?.name ?? '';
  }
  if (k === 'WASD' || k === 'W A S D') return controlName('move', c, pad);
  if (/^[WASD]([ /][WASD])+$/.test(k)) {
    if (pad) return k.replace(/[^AD]/g, '').length === 2 ? controlName('steer', c, pad) : controlName('updown', c, pad);
    return k.replace(/[WASD]/g, (x) => controlName(CLASSIC[x], c, pad));
  }
  if (k === 'Mouse') return controlName('look', c, pad);
  if (k === 'Click' || k === 'LMB') return pad ? controlName('attack', c, pad) || k : k;
  const a = own(CLASSIC, k);
  if (!a) return k;
  return controlName(a, a === 'horn' ? 'drive' : c, pad) || k;
}

const cache = new Map<string, string>();
const done = new Set<string>();
const from = new Map<string, string>();
let stamp = '';

export function legacyText(t: string, c: Context = now.context, pad = now.pad): string {
  if (!t || typeof t !== 'string') return t;
  const s = `${c}|${pad ? 1 : 0}|${state()}`;
  if (s !== stamp || cache.size > 600) { cache.clear(); done.clear(); stamp = s; }
  let v = cache.get(t);
  if (v === undefined) {
    if (done.has(t)) return t;
    v = translate(t, c, pad);
    cache.set(t, v);
    if (v !== t && !pad && layout.changed) done.add(v);
    if (v !== t && !pad) { if (from.size > 300) from.clear(); from.set(v, t); }
  }
  return v;
}

export const sourceOf = (t: string) => from.get(t);
