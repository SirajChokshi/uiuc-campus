import { allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { Ctx } from '../../../../core/types.ts';

let forced: string[] | null = null;
const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);
const split = (q: string | null | undefined) => (q ?? '').split(',').map((x) => x.trim()).filter(Boolean);

export function wanted(ctx?: Ctx): string[] {
  if (forced) return allowedVariants('veo-shift', forced);
  const c = ctx ?? pageCtx();
  return allowedVariants('veo-shift', split(c?.config?.params?.get('veoshift') ?? (typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('veoshift'))));
}
export function force(ids: string[] | null) { forced = ids; }

export function expose(id: string, kinds: string[], state: () => unknown, live: () => unknown) {
  if (typeof window === 'undefined') return;
  (window as unknown as { veoShift: unknown }).veoShift = {
    kinds, state, live,
    start(...ids: string[]) {
      const all = ids.flatMap(split), bad = all.filter((k) => !kinds.includes(k));
      if (bad.length) throw new Error(`Unknown ${bad.join(', ')}. Try ${kinds.join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force(all);
      A.start(id, { travel: true });
      setTimeout(() => force(null), 8000);
    },
  };
}
