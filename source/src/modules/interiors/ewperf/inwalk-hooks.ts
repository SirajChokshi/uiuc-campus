
import { link, type Link } from '../../../core/hillclimb/walkin-hooks.ts';

type Any = any;

interface Layer extends Link { mine: Any; run: Any }

const methods = new WeakMap<object, Layer>();
const flags = new WeakMap<object, Layer>();

export function around<A extends Any[], T>(o: object, k: string, before: () => T, after: (t: T, ...a: A) => void): () => void {
  const r = o as Any;
  const take = (L: Layer) => { if (r[k] !== L.mine) return; if (L.own) r[k] = L.under; else delete r[k]; methods.delete(o); };
  const old = methods.get(o);
  if (old) take(old);
  const L: Layer = { under: r[k], own: Object.hasOwn(r, k), run: null, mine: (...a: A) => (L.run ? L.run(...a) : L.under.apply(r, a)) };
  L.run = (...a: A) => { const t = before(); L.under.apply(r, a); after(t, ...a); };
  link(L.mine, L); methods.set(o, L); r[k] = L.mine;
  return () => { L.run = null; take(L); };
}

function getterOf(o: object, k: string) {
  for (let p: object | null = o; p; p = Object.getPrototypeOf(p)) { const d = Object.getOwnPropertyDescriptor(p, k); if (d) return d; }
  return undefined;
}

export interface Claim {   raise(): void; drop(): void }

export function claim(o: object, k: string, asks: () => boolean): Claim | null {
  const r = o as Any;
  if (!getterOf(o, k)?.get) return null;
  const top = (L: Layer | undefined) => !!L && Object.getOwnPropertyDescriptor(r, k)?.get === L.mine;
  let L = flags.get(o);
  const lay = () => {
    if (L) L.run = null;
    const desc = Object.getOwnPropertyDescriptor(r, k);
    const N: Layer = (L = { under: getterOf(r, k)!.get, own: !!desc, desc, run: asks, mine: () => (N.run ? N.run() : false) || N.under.call(r) });
    link(N.mine, N); flags.set(o, N);
    Object.defineProperty(r, k, { configurable: true, get: N.mine });
  };
  if (top(L)) L!.run = asks; else lay();
  let on = true;
  return {
    raise() { if (on && !top(L)) lay(); },
    drop() {
      if (!on) return;
      on = false; L!.run = null;
      if (!top(L)) return;
      if (L!.own) Object.defineProperty(r, k, L!.desc!); else delete r[k];
      flags.delete(o);
    },
  };
}
