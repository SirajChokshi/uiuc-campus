import { over } from '../peaceful-missions/over.ts';

export type Loose = any;
export type XZ = [number, number];

export interface Rules {
  busy(): boolean;
  me(): XZ;
}

let rules: Rules | null = null;

export function setRules(r: Rules | null) { rules = r; }
export const roaming = () => !!rules && !rules.busy();
export const mayFollow = () => !roaming();
export const meNow = (): XZ | null => rules?.me() ?? null;

export const xz = (p: Loose): XZ | null => {
  if (!p) return null;
  const x = Array.isArray(p) ? p[0] : p.x, z = Array.isArray(p) ? p[1] : p.z;
  return Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null;
};
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const aimedAt = (f: unknown) => (typeof f === 'function' ? safely(() => xz(f())) ?? null : xz(f));
export const nearMe = (p: XZ | null, r: number) => { const me = meNow(); return !!p && !!me && gap(p, me) < r; };

export function safely<T>(f: () => T): T | undefined {
  try { return f(); } catch (e) { console.warn('[activities] free roam', e); return undefined; }
}

const wrapped = new WeakMap<object, Set<string>>();
export function wrap(o: object | null | undefined, k: string, make: (f: () => (...a: Loose[]) => Loose) => (this: Loose, ...a: Loose[]) => Loose) {
  if (!o || typeof (o as Loose)[k] !== 'function') return;
  let done = wrapped.get(o);
  if (!done) wrapped.set(o, (done = new Set()));
  if (done.has(k)) return;
  done.add(k);
  over<(...a: Loose[]) => Loose>(o, k, (f) => make(() => f()!));
}
