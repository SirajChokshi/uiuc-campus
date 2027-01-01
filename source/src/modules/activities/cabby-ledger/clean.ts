import type { Store } from '../cabby-core/parts.ts';

export const BUDGET = 10240;
const LONGEST = 65536;
export const ONE = 1e6, ALL = 1e10;

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);
export const own = (o: Record<string, unknown>, k: string): unknown => (Object.hasOwn(o, k) ? o[k] : undefined);

export const whole = (v: unknown, most = ONE): number => (isNum(v) && v > 0 ? Math.min(most, Math.round(v)) : 0);
export const add = (a: number, b: number): number => Math.min(ALL, a + b);
export const hundredths = (v: number): number => Math.round(v * 100) / 100;

export function hour(v: unknown): number {
  if (!isNum(v)) return 0;
  const h = hundredths(((v % 24) + 24) % 24);
  return h >= 24 ? 0 : h;
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

export function text(v: unknown, most: number): string {
  if (typeof v !== 'string') return '';
  const s = v.slice(0, most * 4).replace(CONTROL, ' ').replace(LONE, '').replace(/\s+/g, ' ').trim();
  if (s.length <= most) return s;
  return `${s.slice(0, most - 1).replace(LONE, '').trimEnd()}…`;
}

export function ident(v: unknown, most = 64): string {
  if (typeof v !== 'string' || !v || v.length > most) return '';
  return v.replace(CONTROL, '').replace(LONE, '') === v ? v : '';
}

export const absent = (raw: unknown): boolean => raw === undefined || raw === null;

export function parse(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.length > LONGEST) return null;
  try {
    const o: unknown = JSON.parse(raw);
    return isObj(o) ? o : null;
  } catch { return null; }
}

export function count(store: Store, k: string): number {
  try { const v = store.num(k); return isNum(v) && v > 0 ? v : 0; } catch { return 0; }
}

export function fit(history: unknown[], encode: () => object): string {
  let s = JSON.stringify(encode());
  while (s.length > BUDGET && history.length > 1) { history.pop(); s = JSON.stringify(encode()); }
  return s;
}

export function writer(store: Store, k: string, was: unknown): (s: string) => void {
  let last = was;
  return (s) => {
    if (s === last) return;
    last = s;
    try { store.set(k, s); } catch (e) { console.warn(`[cabby] ${k}`, e); }
  };
}
