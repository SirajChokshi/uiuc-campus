import type { InteriorLayout } from '../api.ts';

const late = new WeakMap<InteriorLayout, () => void>();
export const afterSeat = (L: InteriorLayout, fn: () => void) => { late.set(L, fn); };
export function seatedLate(L: InteriorLayout) {
  try { late.get(L)?.(); } catch (err) { console.warn('[interiors] could not keep the aligned floors', err); }
}
