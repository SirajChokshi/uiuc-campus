import { peaceful } from '../../../core/peaceful.ts';
import { here, marked, type Marked } from './rules.ts';
import { calm, type Field } from './words.ts';

export const hint = (t: string, field: Field = here()) => (peaceful() && t ? calm(t, field) : t);

const FIGHTING = /^(?:heavy|punch|jab|shove|tackle|guard|fight|steal|carjack|arrest|takedown)$/i;
export const fighting = (k: string) => peaceful() && FIGHTING.test(k);

export function gameRows<T extends [string, string, ...unknown[]]>(rows: T[]): T[] {
  if (!peaceful()) return rows;
  const out: T[] = [];
  for (const r of rows) {
    const mark = marked(r as unknown as Marked);
    if (mark === false || (mark !== true && fighting(r[0]))) continue;
    const l = mark ? r[1] : calm(r[1], 'game');
    if (!l) continue;
    const c = [...r] as T;
    c[1] = l;
    out.push(c);
  }
  return out;
}

export function skateRows<T extends readonly unknown[]>(rows: T[]): T[] {
  if (!peaceful()) return rows;
  const out: T[] = [];
  for (const r of rows) {
    const mark = marked(r as unknown as Marked);
    if (mark === false) continue;
    const l = mark ? String(r[2]) : calm(String(r[2]), 'skate');
    if (!l) continue;
    const c = [...r];
    c[2] = l;
    if (typeof c[3] === 'string' && !mark) c[3] = calm(c[3], 'skate') || undefined;
    out.push(c as unknown as T);
  }
  return out;
}

interface Board {
  setHint?(...rows: [string, string][]): void;
  keys?(...rows: [string, string, string?][]): void;
  setInfo?(t: string): void;
  setNote?(t: string, ...r: unknown[]): void;
  shout?(t: string, s?: string, ...r: unknown[]): void;
  pairs?: [string, string, string?][];
}
const boards = new WeakSet<object>();
export function guardBoard(b: Board | null | undefined) {
  if (!peaceful() || !b || boards.has(b)) return;
  boards.add(b);
  if (typeof b.setHint === 'function') {
    const set = b.setHint.bind(b);
    b.setHint = (...rows) => set(...gameRows(rows));
    if (b.pairs?.length) b.setHint(...b.pairs.map(([k, l]): [string, string] => [k, l]));
  }
  if (typeof b.keys === 'function') {
    const set = b.keys.bind(b);
    b.keys = (...rows) => set(...gameRows(rows));
    if (b.pairs?.length) b.keys(...b.pairs);
  }
  if (typeof b.setInfo === 'function') { const set = b.setInfo.bind(b); b.setInfo = (t) => set(calm(t, 'game')); }
  if (typeof b.setNote === 'function') { const set = b.setNote.bind(b); b.setNote = (t, ...r) => set(calm(t, 'game'), ...r); }
  if (typeof b.shout === 'function') { const set = b.shout.bind(b); b.shout = (t, s, ...r) => set(calm(t, 'game'), s && calm(s, 'game'), ...r); }
}

interface Card { eye?: string; aside?: string; title?: string; body?: string; note?: string; extra?: string[]; act?: [string, string] | null }
export function fieldCard<T extends Card>(c: T): T {
  if (!peaceful()) return c;
  const out = { ...c }, say = (t: string) => calm(t, 'orient');
  for (const k of ['eye', 'aside', 'title', 'body', 'note'] as const) if (c[k]) out[k] = say(c[k]!);
  if (c.extra) out.extra = c.extra.map(say).filter(Boolean);
  if (c.act) { const t = say(c.act[1]); out.act = t ? [c.act[0], t] : null; }
  return out;
}
