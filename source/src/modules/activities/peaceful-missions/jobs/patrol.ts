import type { CaseKind } from '../../play-popin/pursuit/api.ts';
import type { CaseMaker, Chain } from '../../play-popin/pursuit/contract.ts';
import { variantAllowed } from './variants.ts';

export const patrolAllows = (kind: string, variant?: string) => variantAllowed('jobs-pursuit', kind, variant);

export const NO_CHAIN: Chain = { slots: [], backup: 0, next: () => null, forgives: () => false, score: () => 0, closing: () => ({ note: '', finale: ['', ''] }) };

export function guardedCases(all: Record<CaseKind, CaseMaker>): Record<CaseKind, CaseMaker> {
  const out = { ...all };
  for (const k of Object.keys(all) as CaseKind[]) out[k] = (sc) => (patrolAllows(k) ? all[k](sc) : { start() {}, tick() {} });
  return out;
}
