import { allowedForce } from '../../peaceful-missions/jobs/variants.ts';
import type { Ctx } from '../../../../core/types.ts';

export interface Forced { id: string; variant?: string; level?: number }
let forced: Forced | null = null;
export const debug = { branch: -1, careless: false, hasty: false, ignore: false, half: false };

const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export function forcedRun(): Forced | null {
  return allowedForce('jobs-parade', forced ?? asked());
}

function asked(): Forced | null {
  const q = pageCtx()?.config?.params?.get('parade');
  if (!q) return null;
  const [id, variant] = q.split(':');
  return { id, variant };
}

export function expose(kinds: Record<string, readonly string[]>) {
  if (typeof window === 'undefined') return;
  (window as unknown as { paradeDebug: unknown }).paradeDebug = {
    kinds,
    start(id: string, o: Omit<Forced, 'id'> = {}) {
      if (!kinds[id] || !allowedForce('jobs-parade', { id })) throw new Error(`Unknown parade situation ${id}. Try ${Object.keys(kinds).join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      forced = { ...o, id };
      A.start('jobs-parade');
      setTimeout(() => { forced = null; }, 8000);
    },
    pick(i: number) { debug.branch = i; },
    careless(on = true) { debug.careless = on; },
    ignore(on = true) { debug.ignore = on; },
    half(on = true) { debug.half = on; },
    hasty(on = true) { debug.hasty = on; },
  };
}
