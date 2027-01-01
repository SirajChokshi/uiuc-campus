
import { layout } from '../../../core/keys/layout.ts';
import { capAction, CLASSIC, legacyCap, legacyText } from '../../../core/keys/legacy.ts';
import { controlName, hasTokens, key, now, reach, spokenName, type Named } from '../../../core/keys/prompt.ts';
import type { Act, Context } from '../../../core/keys/scheme.ts';
import { hint } from '../peaceful-offers/hints.ts';

export type Piece = string | { cap: string };

export interface Dialect {
  stamp(): string;
  say(t: string): string;
  caps(m: string, pad: boolean): string[];
}

const dialects = new WeakMap<object, Dialect>();
export const speakOn = (panel: object, d: Dialect) => { dialects.set(panel, d); };
export const mark = (m: string) => `\uE010${m}\uE011`;

interface Device { usingPad?: boolean; controls?: { context: Context } | null; lockRefused?: boolean }

const NAMES = [...Object.keys(CLASSIC), 'WASD'].sort((a, b) => b.length - a.length).join('|');
const TOKEN = String.raw`\{key:(\w+)(?:@(\w+))?\}`;
const FORM = new RegExp(String.raw`\[${TOKEN}\]|\(${TOKEN}\)|${TOKEN}|\[(${NAMES}|[WASD](?:[ /][WASD])+)\]|\((F)\)|\uE010(\w+)\uE011`, 'g');
const GROUPS = new Set<string>(['move', 'steer', 'pedals', 'look', 'updown']);
const DRIVING = new Set<Act>(['horn', 'lights']);

const contextOf = (i: Device | undefined): Context => i?.controls?.context ?? now.context;
const padOf = (i: Device | undefined) => !!(i ? i.usingPad : now.pad);

export const live = () => now.live;

let seen = '', turns = 0;
export function turn(i?: Device) {
  const s = `${+padOf(i)}${contextOf(i)}${now.version}.${layout.version}`;
  if (s !== seen) { seen = s; turns++; }
  return turns;
}
export const stamp = (panel: object, i: Device) => `${turn(i)}${i.lockRefused ? 'r' : ''}${dialects.get(panel)?.stamp() ?? ''}`;

function named(n: Named, where: Context, pad: boolean) {
  if (GROUPS.has(n)) return controlName(n, where, pad);
  return reach(n as Act, where, pad)?.how === 'settings' ? spokenName(n, where, pad) : controlName(n, where, pad);
}

function token(n: string, at: string | undefined, c: Context, pad: boolean) {
  const k = capAction(`{key:${n}${at ? `@${at}` : ''}}`, c);
  return k ? named(k.n, k.c, pad) : '';
}

function classic(k: string, rest: string, c: Context, pad: boolean) {
  const a = Object.hasOwn(CLASSIC, k) ? CLASSIC[k] : undefined;
  if (!a) return legacyCap(k, c, pad);
  const where = DRIVING.has(a) || (a === 'sprint' && /^ to boost\b/.test(rest)) ? 'drive' : c;
  return named(a, where, pad) || k;
}

export function pieces(t: string, i?: Device, panel?: object): Piece[] {
  const d = panel && dialects.get(panel);
  t = d?.stamp() ? hint(t, 'fire') : hint(t);
  if (!t) return [];
  const c = contextOf(i), pad = padOf(i);
  const src = d ? d.say(t) : t, out: Piece[] = [];
  const words = (w: string) => { if (w) out.push(legacyText(w, c, pad)); };
  let at = 0;
  for (const m of src.matchAll(FORM)) {
    words(src.slice(at, m.index));
    at = m.index + m[0].length;
    const n = m[1] ?? m[3] ?? m[5];
    if (m[9]) {
      (d?.caps(m[9], pad) ?? []).forEach((cap, j) => { if (j) out.push('/'); out.push({ cap }); });
      continue;
    }
    const cap = n ? token(n, m[2] ?? m[4] ?? m[6], c, pad) : classic(m[7] ?? m[8], src.slice(at, at + 12), c, pad);
    if (cap) out.push({ cap });
  }
  words(src.slice(at));
  return out;
}

export function draw(el: HTMLElement, t: string, i: Device, panel?: object) {
  const pad = padOf(i), list = pieces(t, i, panel);
  const paired = (n: number) => list[n] === '/' && typeof list[n - 1] === 'object' && typeof list[n + 1] === 'object';
  let into = el;
  list.forEach((p, n) => {
    if (typeof p === 'string') { into.append(p); return; }
    if (paired(n + 1) && into === el) { into = document.createElement('span'); into.style.whiteSpace = 'nowrap'; el.append(into); }
    const cap = document.createElement('kbd');
    cap.textContent = p.cap; cap.style.margin = '0 .1em';
    if (pad) { cap.className = 'gc-pad'; cap.dataset.b = p.cap; }
    into.append(cap);
    if (!paired(n + 1)) into = el;
  });
}

const plainCache = new Map<string, string>();
let plainTurn = -1;

export function plain(t: string, i?: Device): string {
  t = hint(t);
  if (!t || !now.live) return t;
  const n = turn(i);
  if (n !== plainTurn || plainCache.size > 300) { plainCache.clear(); plainTurn = n; }
  let v = plainCache.get(t);
  if (v === undefined) { v = pieces(t, i).map((p) => (typeof p === 'string' ? p : p.cap)).join(''); plainCache.set(t, v); }
  return v;
}

export const useToken = () => key('interact');

const BACK: Record<string, string> = { interact: 'E', vehicleFire: 'E', attack: 'E', horn: 'H', sprint: 'Shift', vehicle: 'F' };
export const bracketed = (t: string) => (hasTokens(t)
  ? t.replace(/\[?\{key:(interact|vehicleFire|attack|horn|sprint|vehicle)(?:@\w+)?\}(\])?/g, (m, n: string, close?: string) => (m[0] === '[') === !!close ? `[${BACK[n]}]` : m)
  : t);
