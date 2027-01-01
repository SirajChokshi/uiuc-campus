import type { PackHost } from '../packs.ts';
import type { Store } from './parts.ts';

export const storeOf = (h: PackHost): Store => ({
  num: (k) => h.eco.num(k),
  set: (k, v) => h.eco.set(k, v),
  get: (k) => h.ctx.state.flags[`activities.${k}`],
});

export function memoryStore(init: Record<string, number | string> = {}): Store & { data: Record<string, number | string> } {
  const data = { ...init };
  return { data, num: (k) => (typeof data[k] === 'number' ? data[k] as number : 0), set: (k, v) => { if (v === undefined || v === 0) delete data[k]; else data[k] = v; }, get: (k) => data[k] };
}

export class Signal<T> {
  private fns = new Set<(e: T) => void>();
  on(fn: (e: T) => void) { this.fns.add(fn); return () => { this.fns.delete(fn); }; }
  emit(e: T) { for (const f of [...this.fns]) try { f(e); } catch (err) { console.warn('[cabby]', err); } }
}

export const unchain = (a: object) => { (a as { unchained?: boolean }).unchained = true; };
