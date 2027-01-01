import { allows } from '../../../core/peaceful.ts';

export type Any = (...a: any[]) => any;
export type Bag = Record<string, any>;
type Rule = (inner: Any) => Any;

export const blocked: Record<string, number> = {};
const count = (what: string) => { blocked[what] = (blocked[what] ?? 0) + 1; };
export const off = () => !allows('police');
export const refused = (what: string) => { if (!off()) return false; count(what); return true; };

const sealed = new WeakSet<Any>();
const held = new WeakSet<object>();
const sealedBy = new WeakMap<object, Set<string>>();

function seal(o: Bag | null | undefined, name: string, rule: Rule) {
  if (!o || typeof o[name] !== 'function') return;
  const proto = Object.getPrototypeOf(o);
  if (proto && proto !== Object.prototype && Object.hasOwn(proto, name) && Object.hasOwn(o, name)) seal(proto, name, rule);
  const done = sealedBy.get(o) ?? new Set<string>();
  if (done.has(name)) return;
  done.add(name);
  sealedBy.set(o, done);
  const wrap = (f: Any) => { if (sealed.has(f) || typeof f !== 'function') return f; const g = rule(f); sealed.add(g); return g; };
  const was = Object.getOwnPropertyDescriptor(o, name);
  if (was && was.configurable === false) return;
  if (was?.set) {
    o[name] = wrap(o[name]);
    return;
  }
  let outer = wrap(o[name]);
  Object.defineProperty(o, name, {
    configurable: true, enumerable: was?.enumerable ?? false,
    get: () => outer,
    set: (f: Any) => { outer = wrap(f); },
  });
}

export function refuse(o: Bag | null | undefined, list: Record<string, unknown>, tag: string) {
  for (const k of Object.keys(list)) seal(o, k, (inner) => function (this: unknown, ...a: any[]) {
    if (refused(`${tag}.${k}`)) return Array.isArray(list[k]) ? [] : list[k];
    return inner.apply(this, a);
  });
}

export function hold(o: Bag | null | undefined, rest: Record<string, unknown>, tag: string) {
  if (!o) return;
  for (const k of Object.keys(rest)) {
    const was = Object.getOwnPropertyDescriptor(o, k);
    if (!was || !('value' in was) || !was.configurable) continue;
    let v = was.value;
    Object.defineProperty(o, k, {
      configurable: true, enumerable: true,
      get: () => (off() ? rest[k] : v),
      set: (n) => { if (off()) { if (n !== rest[k]) count(`${tag}.${k}`); v = rest[k]; } else v = n; },
    });
  }
}

export function upright(b: Bag | null | undefined, tag: string) {
  if (!b || held.has(b)) return b;
  held.add(b);
  refuse(b, { lie: undefined, pose: undefined, shift: undefined }, tag);
  return b;
}

export function after(o: Bag | null | undefined, name: string, f: (r: any, a: any[]) => void) {
  seal(o, name, (inner) => function (this: unknown, ...a: any[]) {
    const r = inner.apply(this, a);
    if (off()) f(r, a);
    return r;
  });
}
