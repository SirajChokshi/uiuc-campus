
import { link } from '../../../../core/hillclimb/walkin-hooks.ts';

export function under<F extends (...a: never[]) => unknown>(o: object, name: string) {
  const own = (o as Record<string, F>)[name], up = Object.getPrototypeOf(o) as Record<string, F> | null;
  const u = {
    under: own, own: Object.hasOwn(o, name), base: own, mine: own as F, inside: false, missed: false, ran: false,
    get: () => { const f = u.own || !up ? u.under : up[name]; return f === u.mine ? own : f; },
  };
  return u;
}
export function over<F extends (...a: never[]) => unknown>(o: object, name: string, u: ReturnType<typeof under<F>>, mine: F) {
  u.mine = mine;
  link(mine, u);
  (o as Record<string, F>)[name] = mine;
}
export function again<F extends (...a: never[]) => unknown>(o: object, name: string, u: ReturnType<typeof under<F>>, missed = false, frame = true) {
  const r = o as Record<string, F>, now = r[name];
  if (frame) u.missed = u.ran = false;
  if (now === u.mine) return;
  const own = Object.hasOwn(o, name);
  if (own && now !== u.under && now !== u.base && !missed) return;
  u.own = own;
  u.under = now;
  r[name] = u.mine;
}
const watched = new WeakSet<object>();
export function watch(o: object, name: string, of: (o: object) => { inside: boolean; missed: boolean } | undefined) {
  for (let at = Object.getPrototypeOf(o); at && at !== Object.prototype; at = Object.getPrototypeOf(at)) {
    const f = at[name];
    if (!Object.hasOwn(at, name) || typeof f !== 'function') continue;
    if (watched.has(f)) return true;
    const g = function (this: object) {
      const u = of(this);
      if (u && !u.inside) u.missed = true;
      return f.apply(this, arguments as unknown as []);
    };
    watched.add(g);
    at[name] = g;
    return true;
  }
  return false;
}
