import { watchOccupied, type Borrowable } from '../../../core/peaceful-borrow/borrow.ts';

type Inside = (v: Borrowable) => boolean;
const all = new Set<Inside>();
const shown = new WeakSet<object>();

const aboard = (q: unknown) => (typeof q === 'number' ? q > 0 : Array.isArray(q) ? q.length > 0 : q instanceof Set || q instanceof Map ? q.size > 0 : !!q);

export function ridersShow(v: object) {
  if (shown.has(v) || !Object.isExtensible(v)) return;
  const was = Object.getOwnPropertyDescriptor(v, 'occupants');
  if (was && !was.configurable) return;
  let own = was?.value ?? 0;
  Object.defineProperty(v, 'occupants', {
    configurable: true, enumerable: false,
    get() {
      if ((v as Borrowable).driver !== 'player') for (const f of all) if (f(v as Borrowable)) return 1;
      return was?.get ? was.get.call(v) : own;
    },
    set(n) { if (was?.set) was.set.call(v, n); else own = n; },
  });
  shown.add(v);
}

export function ridersWatchShown(f: Inside) {
  all.add(f);
  watchOccupied((v) => {
    if (!f(v)) return false;
    ridersShow(v);
    return aboard((v as { occupants?: unknown }).occupants);
  });
}

const opened = new WeakSet<object>();
export function ridersOpenWhen(v: object, may: () => boolean) {
  if (opened.has(v) || !Object.isExtensible(v)) return;
  const was = Object.getOwnPropertyDescriptor(v, 'enterable');
  if (was && !was.configurable) return;
  let own = was?.value ?? true;
  Object.defineProperty(v, 'enterable', {
    configurable: true, enumerable: true,
    get() { return (was?.get ? was.get.call(v) : own) || may(); },
    set(e) { if (was?.set) was.set.call(v, e); else own = e; },
  });
  opened.add(v);
}
