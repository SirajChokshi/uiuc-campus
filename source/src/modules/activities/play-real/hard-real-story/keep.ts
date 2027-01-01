import type { Person, RealService } from '../api.ts';
import type { Registry } from '../registry.ts';

export function partNow(real: RealService, p: Person) {
  if (p.seized) (real as Registry).part?.(p);
}

export function keepRole(p: Person) {
  const want = p.opts?.role;
  if (want && p.role !== want && p.alive && !p.released) p.role = want;
}

export const swapped = (p: Person | null) => !!p?.actor && p.alive && !p.released;

export function rivalRunner(st: { clock?: unknown; s?: { gauges?: { title?: string } | null } }, p: { mode: string; who: { role: string } }) {
  return !!st.clock && p.mode === 'walk' && !p.who.role && /rush|race/i.test(st.s?.gauges?.title ?? '');
}
