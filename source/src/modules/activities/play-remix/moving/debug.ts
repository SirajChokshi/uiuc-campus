import { allowedForce } from '../../peaceful-missions/jobs/variants.ts';
import type { Ctx } from '../../../../core/types.ts';

export interface Forced { kind: string; variant?: string; level?: number }
let forced: Forced | null = null;

const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);
export function force(f: Forced | null) { forced = allowedForce('jobs-moving', f); }

export function forcedRound(known: (id: string) => boolean): Forced | null {
  if (forced) return known(forced.kind) ? allowedForce('jobs-moving', forced) : null;
  const q = pageCtx()?.config?.params?.get('moving') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('moving'));
  if (!q) return null;
  const [kind, variant] = q.split(':');
  return known(kind) ? allowedForce('jobs-moving', { kind, variant }) : null;
}

export function expose(kinds: () => Record<string, readonly string[]>) {
  if (typeof window === 'undefined') return;
  (window as unknown as { movingDebug: unknown }).movingDebug = {
    kinds: kinds(),
    shift: () => (pageCtx()?.services.activities as unknown as { run?: { session?: { data: { shift?: unknown } } } } | undefined)?.run?.session?.data.shift,
    start(kind: string, o: Omit<Forced, 'kind'> = {}) {
      if (!(kind in kinds()) || !allowedForce('jobs-moving', { kind })) throw new Error(`Unknown moving kind ${kind}. Try ${Object.keys(kinds()).join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force({ ...o, kind });
      A.start('jobs-moving');
      setTimeout(() => force(null), 5000);
    },
  };
}
