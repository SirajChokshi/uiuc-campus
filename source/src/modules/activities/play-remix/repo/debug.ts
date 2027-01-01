import { allowedForce } from '../../peaceful-missions/jobs/variants.ts';
import type { Ctx } from '../../../../core/types.ts';

export interface Forced { kind: string; variant?: string }
let forced: Forced[] | null = null;

export const parse = (q: string | null | undefined): Forced[] | null => {
  const list = (q ?? '').split('+').map((x) => x.trim()).filter(Boolean).map((x) => { const [kind, variant] = x.split(':'); return { kind, variant }; });
  return list.length ? list.slice(0, 2) : null;
};
const allowed = (l: Forced[] | null) => {
  const k = l?.map((f) => allowedForce('garage-pickup', f)).filter((f): f is Forced => !!f);
  return l && k && k.length !== l.length ? (k.length ? k : null) : (k ?? l);
};
export const force = (q: string | null) => { forced = allowed(parse(q)); };
export const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);
export const forcedNow = (): Forced[] | null => allowed(forced ?? parse(pageCtx()?.config?.params?.get('pickup')));

export function expose(id: string, kinds: Record<string, readonly string[]>, last: () => unknown) {
  if (typeof window === 'undefined') return;
  (window as unknown as { pickupDebug: unknown }).pickupDebug = {
    kinds,
    force,
    get run() { return (pageCtx()?.services.activities as unknown as { run?: { session?: { data: Record<string, unknown> } } } | undefined)?.run?.session?.data.pickup ?? null; },
    get last() { return last(); },
    start(q: string) {
      for (const f of parse(q) ?? []) if (!kinds[f.kind] || !allowedForce('garage-pickup', f)) throw new Error(`Unknown pickup ${f.kind}. Try ${Object.keys(kinds).join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force(q);
      A.start(id);
      force(null);
    },
  };
}
