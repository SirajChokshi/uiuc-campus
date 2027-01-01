import { layout } from '../../../core/keys/layout.ts';
import { CLASSIC, legacyCap } from '../../../core/keys/legacy.ts';
import { controlName, key } from '../../../core/keys/prompt.ts';
import { BUTTONS, KEYS, OFFERS, PAD_NAMES, useIn, type Act, type Context, type Use } from '../../../core/keys/scheme.ts';
import type { Hint } from '../missions/cards.ts';

export type Answer = 'swap' | 'talent';
export const isAnswer = (a: string): a is Answer => a === 'swap' || a === 'talent';

export interface Asked extends Hint { phone?: string }
export const ask = (a: Act, text: string, more: { dim?: boolean; phone?: string } = {}): Asked => ({ key: key(a), text, ...more });

const TOKEN = /^\{key:(\w+)(?:@\w+)?\}$/;
export function actOf(k: string, pad: boolean): Act | '' {
  const m = TOKEN.exec(k);
  if (m) return m[1] as Act;
  if (pad || !Object.hasOwn(CLASSIC, k)) return '';
  return k === 'R' ? 'activities' : CLASSIC[k];
}

export function capFor(a: Act, c: Context, pad: boolean, owner: Act | ''): string {
  const sends = (u: Use | undefined, shared: boolean) => !!u && (u.does === 'more') === shared && (shared ? (owner || u.idle) === a : u.does === a);
  for (const shared of [false, true]) {
    if (pad) { for (const b of BUTTONS) if (sends(useIn(b, c), shared)) return PAD_NAMES[b.b]; }
    else for (const s of KEYS) { const k = layout.keyOf(s.id); if (k && sends(useIn(s, c), shared)) return layout.name(k); }
  }
  return '';
}

export const answerable = (c: Context) => c !== 'fight' && c !== 'game';

export function ownerOf(asked: Iterable<Act | ''>, other: Act | '' = ''): Act | '' {
  let top = other, best = other ? OFFERS[other] ?? 0 : -Infinity;
  for (const a of asked) if (a && isAnswer(a) && (OFFERS[a] ?? 0) > best) { top = a; best = OFFERS[a] ?? 0; }
  return top;
}

export interface Moment {
  context: Context; pad: boolean; owner: Act | '';
  taken?: boolean;
}

const BY_PHONE: Record<string, string> = { 'Open to accept': 'Choose it on your phone', 'Retry now': 'Retry from your phone', 'Retry or skip': 'Retry from your phone', 'Choose a talent': 'Choose a talent on your phone' };
function byPhone(a: Act, h: Asked): [string, number] | null {
  if (a === 'interact') return [h.phone ?? BY_PHONE[h.text] ?? 'Choose it on your phone', 4];
  if (a === 'talent') return [h.phone ?? BY_PHONE[h.text] ?? h.text, 3];
  if (a === 'swap') return h.phone ? [h.phone, 2] : null;
  if (a === 'activities') return [h.phone ?? BY_PHONE[h.text] ?? h.text, h.text === 'More' ? 0 : 1];
  return null;
}

export function settle(list: readonly Asked[], m: Moment): Hint[] {
  const out: (Hint | null)[] = list.map(() => null), used = new Set<string>(), later: [number, string, number][] = [];
  let wheeled = false;
  list.forEach((h, i) => {
    const a = actOf(h.key, m.pad);
    if (!a) {
      const cap = m.pad ? legacyCap(h.key, m.context, true) : h.key;
      if (cap && !used.has(cap)) { used.add(cap); out[i] = { key: cap, text: h.text, dim: h.dim }; }
      return;
    }
    if (a === 'phone' && h.text === 'More') { later.push([i, h.text, 0]); return; }
    const cap = (a === 'interact' && m.taken) || (isAnswer(a) && m.owner !== a) ? '' : capFor(a, m.context, m.pad, m.owner);
    if (cap && !used.has(cap)) { used.add(cap); out[i] = { key: cap, text: h.text, dim: h.dim }; return; }
    if (cap) return;
    if (isAnswer(a) && (a === 'talent' || h.phone) && m.context !== 'game') {
      const w = controlName('wheel', m.context, m.pad);
      if (w) {
        if (wheeled) return;
        wheeled = true; used.add(w);
        out[i] = { key: w, text: `Hold for ${a === 'talent' ? 'talents' : 'your chain'} on the wheel`, dim: a === 'talent' ? h.dim : true };
        return;
      }
    }
    const alt = byPhone(a, h);
    if (alt) later.push([i, alt[0], alt[1]]);
  });
  if (wheeled && later.every((l) => l[2] === 0)) later.length = 0;
  const phone = later.length ? capFor('phone', m.context, m.pad, m.owner) : '';
  if (phone && !used.has(phone)) {
    const [i, text] = later.reduce((x, y) => (y[2] > x[2] ? y : x));
    const h = list[i];
    out[i] = { key: phone, text, dim: actOf(h.key, m.pad) === 'talent' ? h.dim : true };
  }
  return out.filter((h): h is Hint => !!h);
}
