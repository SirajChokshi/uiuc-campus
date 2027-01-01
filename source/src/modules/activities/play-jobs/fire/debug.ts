import { allowedForce } from '../../peaceful-missions/jobs/variants.ts';
import type { Ctx } from '../../../../core/types.ts';
import { KINDS, type Kind } from './api.ts';

export interface Forced { kind: Kind; variant?: string; level?: number; near?: boolean }
let forced: Forced | null = null;

export const isKind = (k: unknown): k is Kind => KINDS.includes(k as Kind);
export const forcedCall = () => allowedForce('jobs-fire', forced);
export function force(f: Forced | null) { forced = allowedForce('jobs-fire', f); }

export function readForced(ctx: Ctx | undefined): Forced | null {
  const q = ctx?.config?.params?.get('fire');
  if (!q) return null;
  const [kind, variant] = q.split(':');
  return isKind(kind) ? allowedForce('jobs-fire', { kind, variant }) : null;
}

export function expose(variants: () => Record<Kind, readonly string[]>) {
  if (typeof window === 'undefined') return;
  (window as unknown as { fireDebug: unknown }).fireDebug = {
    kinds: variants(),
    start(kind: string, o: Omit<Forced, 'kind'> = {}) {
      if (!isKind(kind) || !allowedForce('jobs-fire', { kind })) throw new Error(`Unknown fire kind ${kind}. Try ${KINDS.join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force({ ...o, kind });
      A.start('jobs-fire');
      setTimeout(() => force(null), 5000);
    },
  };
}
export const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);
