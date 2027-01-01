import { allows } from '../../../core/peaceful.ts';

export const refusedAccusals = { n: 0 };
const quiet = function* () {};
const guarded = new WeakSet<object>();

export function calmAccusers(owners: object) {
  const o = owners as { accuse?: (...a: unknown[]) => Generator<unknown> }, accuse = o.accuse;
  if (typeof accuse !== 'function' || guarded.has(o)) return;
  guarded.add(o);
  o.accuse = function (this: unknown, ...a: unknown[]) {
    if (allows('fight')) return accuse.apply(this, a);
    refusedAccusals.n++;
    return quiet();
  };
}
