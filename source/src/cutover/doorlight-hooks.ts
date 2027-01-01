import type { Any } from './api.ts';


export function wrap(o: Any, k: string, make: (was: Any) => Any): () => void {
  const own = Object.hasOwn(o, k), was = o[k];
  let live = true;
  const mine = make(was);
  const outer = function (this: Any, ...a: Any[]) { return (live ? mine : was).apply(this, a); };
  o[k] = outer;
  const put = o[k];
  return () => {
    if (!live) return;
    live = false;
    if (o[k] !== outer && (put === was || o[k] !== put)) return;
    if (own) o[k] = was; else delete o[k];
  };
}

export class Hooks {
  private undo: (() => void)[] = [];
  get on() { return this.undo.length > 0; }
  wrap(o: Any, k: string, make: (was: Any) => Any) { if (o && typeof o[k] === 'function') this.undo.push(wrap(o, k, make)); }
  add(f: () => void) { this.undo.push(f); }
  off() { for (const f of this.undo.splice(0).reverse()) f(); }
}

export const share = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
export const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
