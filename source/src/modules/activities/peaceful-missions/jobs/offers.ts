import { missionAllowed, type Mission } from '../index.ts';
import { peacefulJobs } from './variants.ts';

export function garageOffers<T extends { label: string }>(acts: readonly Mission[], rows: T[]): T[] {
  if (!peacefulJobs()) return rows;
  const gone = acts.filter((a) => a.name && !missionAllowed(a)).map((a) => `${a.name} · `);
  return gone.length ? rows.filter((r) => !gone.some((g) => r.label.startsWith(g))) : rows;
}

export const offerAllowed = (a: Mission) => missionAllowed(a);
