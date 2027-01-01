import { asides } from '../../vehicles/peaceful-impact/people.ts';

interface Body { at: object; ref?: { ch?: unknown; object?: unknown } | null }
interface Aside { able?(b: Body): boolean; of?: Map<Body, unknown>; release?(p: unknown): void }
interface Mover { aside?: Aside | null; all?: readonly Body[] }

const claimed = new Map<object, () => boolean>();
const wrapped = new WeakSet<object>();

const held = (k: unknown) => {
  if (!k || typeof k !== 'object') return false;
  const f = claimed.get(k);
  if (!f) return false;
  if (f()) return true;
  claimed.delete(k);
  return false;
};
const ours = (b: Body) => held(b.at) || held(b.ref) || held(b.ref?.ch) || held(b.ref?.object);

export function claim(keys: readonly (object | null | undefined)[], on: () => boolean) {
  for (const k of keys) if (k) claimed.set(k, on);
  const m = (asides.ctx?.services as { mover?: Mover } | undefined)?.mover, a = m?.aside;
  if (!m || !a || typeof a.able !== 'function' || typeof a.release !== 'function' || !a.of) return;
  if (!wrapped.has(a)) {
    wrapped.add(a);
    const able = a.able;
    a.able = (b) => !ours(b) && able.call(a, b);
  }
  for (const [b, p] of a.of) if (ours(b)) a.release(p);
}
