import { capAction, legacyCap, listSituation, situation } from '../../../core/keys/legacy.ts';
import { controlName, hasTokens, now, reachHere, reachNow, type Named, type Reach } from '../../../core/keys/prompt.ts';
import { isGroup } from '../../../core/keys/keys-text/lookup.ts';
import { OFFERS, type Act, type Context } from '../../../core/keys/scheme.ts';
import { here, padNow } from './words.ts';

export function promptReach(a: string, c: Context, pad: boolean): Reach | null {
  const act = a as Act;
  if (act in OFFERS && (!now.offered || now.offered === act || (OFFERS[act] ?? 0) > (OFFERS[now.offered] ?? 0))) return reachHere(act, c, pad, act);
  return reachHere(act, c, pad);
}

const make = (name: string, pad: boolean) => {
  const e = document.createElement('kbd');
  e.textContent = name;
  if (pad) { e.className = 'gc-pad'; e.dataset.b = name; }
  else if (name.length > 5) e.className = 'gc-wide';
  return e;
};

export function capOf(r: Reach | null, pad: boolean): HTMLElement {
  if (!r) return make('', pad);
  const k = make(r.name, pad);
  if (r.how === 'press') return k;
  const e = document.createElement('span');
  e.className = 'gc-hold';
  const w = document.createElement('i');
  w.textContent = r.how === 'settings' ? 'Settings' : 'Hold';
  if (r.how === 'settings') e.append(k, w); else e.append(w, k);
  return e;
}

export const liveCap = (a: string, c = here(), pad = padNow()) => capOf(promptReach(a, c, pad) ?? reachNow(a as Act, c, pad), pad);
export const liveReach = (a: string, c = here(), pad = padNow()) => !!promptReach(a, c, pad);

export const hintContext = (list: readonly [string, string][], c: Context): Context => listSituation(list.map(([, l]) => l).join(' · '), c);

export function hintReach(k: string, label: string, c: Context, pad: boolean): Reach | null {
  const a = capAction(k, c);
  const token = hasTokens(k);
  if (!a) {
    if (!k || token) return null;
    if (!pad) return { name: k, how: 'press' };
    return k === 'Enter' ? { name: 'A', how: 'press' } : null;
  }
  const n: Named = a.n, at = token ? a.c : situation(n, label, c);
  if (isGroup(n)) return { name: controlName(n, at, pad), how: 'press' };
  const r = reachHere(n, at, pad);
  return r && (token || r.how === 'press' || r.how === 'hold') ? r : null;
}

export function hintCaps(list: readonly [string, string][], c = here(), pad = padNow()): [HTMLElement, string][] {
  const at = hintContext(list, c), used = new Set<string>(), out: [HTMLElement, string][] = [];
  for (const [k, l] of list) {
    const r = hintReach(k, l, at, pad);
    if (!r || used.has(r.name)) continue;
    used.add(r.name);
    out.push([capOf(r, pad), l]);
  }
  return out;
}

export const viaWheel = (a: string, c: Context, pad: boolean) => promptReach(a, c, pad)?.how === 'wheel';

export const capNamedLive = (k: string) => capOf(hintReach(k, '', here(), padNow()), padNow());
export const namedLive = (k: string) => !!hintReach(k, '', here(), padNow());

export function menuCaps(ks: string[], bs: string[], derived: boolean): [string[], string[]] {
  if (!ks.some(hasTokens)) return [ks, bs];
  const name = (k: string, pad: boolean) => (hasTokens(k) ? legacyCap(k, here(), pad) : k);
  return [ks.map((k) => name(k, false)), derived ? ks.map((k) => name(k, true)).filter(Boolean) : bs];
}
