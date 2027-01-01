import type { Character } from '../../characters/api.ts';

export const KEPT_REACH = 70;
const kept = new Set<object>();

export function keepBody(ped: object, on: boolean) { if (on) kept.add(ped); else kept.delete(ped); }
export const keepsBody = (ped: object, d: number) => kept.size > 0 && d < KEPT_REACH && kept.has(ped);

export function bodyOf(actor: object): Character | null {
  const a = actor as { ped?: { view?: { full?: Character | null } | null }; ride?: { rider?: { body?: Character } | null } | null; afterglow?: { rider: { body?: Character } } | null };
  return a.ped?.view?.full ?? a.ride?.rider?.body ?? a.afterglow?.rider.body ?? null;
}

export const taken = (actor: object) => !!(actor as { loan?: unknown }).loan;
