

type Any = any;

export interface Link { under: Any; own: boolean; desc?: PropertyDescriptor }
const links = new WeakMap<object, Link>();
export const link = (mine: object, l: Link) => void links.set(mine, l);
function unlink(top: Any, mine: Any, under: Any, own: boolean, desc?: PropertyDescriptor) {
  const l = top && links.get(top);
  if (l && l.under === mine) { l.under = under; l.own = own; l.desc = desc; }
}

export class Hooks {
  private undo: (() => void)[] = [];
  get on() { return this.undo.length > 0; }

  put<T extends object, K extends keyof T>(o: T, k: K, mine: T[K]) {
    const r = o as Any, own = Object.hasOwn(r, k), was = r[k];
    r[k] = mine;
    const put = r[k];
    this.undo.push(() => {
      if (r[k] !== mine && (put === was || r[k] !== put)) { unlink(r[k], mine, was, own); return; }
      if (own) r[k] = was; else delete r[k];
    });
  }
  wrap<T extends object, K extends keyof T>(o: T, k: K, make: (was: T[K]) => T[K]) { this.put(o, k, make((o as Any)[k].bind(o))); }
  get<T extends object, K extends keyof T>(o: T, k: K, make: (was: () => T[K]) => () => T[K]) {
    let p: object | null = o, d: PropertyDescriptor | undefined;
    const own = Object.getOwnPropertyDescriptor(o, k);
    while (p && !(d = Object.getOwnPropertyDescriptor(p, k))) p = Object.getPrototypeOf(p);
    const was = d!.get!, mine = make(() => was.call(o));
    Object.defineProperty(o, k, { configurable: true, get: mine });
    this.undo.push(() => { const now = Object.getOwnPropertyDescriptor(o, k)?.get; if (now !== mine) { unlink(now, mine, was, !!own, own); return; } if (own) Object.defineProperty(o, k, own); else delete (o as Any)[k]; });
  }
  off() { for (const u of this.undo.splice(0).reverse()) u(); }
}
