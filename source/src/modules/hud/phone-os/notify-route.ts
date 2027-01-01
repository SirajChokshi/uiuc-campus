import type { Control } from './api.ts';

export type Taker = (c: Control, repeat: boolean, pass: () => boolean | 'pass', code: string) => boolean | 'passed';

const takers = new WeakMap<object, Taker[]>();

export function takeKeys(os: object, f: Taker, first = false) {
  const list = takers.get(os) ?? [];
  if (first) list.unshift(f); else list.push(f);
  takers.set(os, list);
}
export const takersOf = (os: object | undefined) => (os ? takers.get(os) : undefined);

export function offerKey(os: object | undefined, c: Control, repeat: boolean, code: string, run: () => boolean | 'pass'): { took: boolean; out: boolean | 'pass' } | undefined {
  const list = takersOf(os);
  if (!list) return undefined;
  let out: boolean | 'pass' | undefined;
  const pass = () => (out ??= run());
  for (const f of list) {
    let r: boolean | 'passed' = false;
    try { r = f(c, repeat, pass, code); } catch (err) { console.error('[phone]', err); }
    if (r === 'passed') return { took: false, out: pass() };
    if (r) return { took: true, out: true };
  }
  return out === undefined ? undefined : { took: false, out };
}

export interface Inline { on(): boolean; arrived(): void }
export const inlines = new WeakMap<object, Inline>();
