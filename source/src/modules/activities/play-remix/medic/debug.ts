import { allowedForce, peacefulJobs } from '../../peaceful-missions/jobs/variants.ts';
import type { Ctx } from '../../../../core/types.ts';

export interface Forced { calls: { kind: string; variant?: string; wave: number }[]; level?: number }
let forced: Forced | null = null;

export const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export function parse(q: string, known: (k: string) => boolean, level?: number): Forced | null {
  const calls = q.split(',').flatMap((w, wave) => w.split(/[+ ]/).map((s) => { const [kind, variant] = s.split(':'); return { kind, variant, wave }; })).filter((c) => known(c.kind));
  return calls.length ? { calls, level } : null;
}
const allowed = (f: Forced | null): Forced | null => {
  if (!f || !peacefulJobs()) return f;
  const calls = f.calls.map((c) => allowedForce('jobs-medic', c)).filter((c): c is Forced['calls'][number] => !!c);
  return calls.length ? { ...f, calls } : null;
};
export function force(f: Forced | null) { forced = allowed(f); }
export function forcedCalls(known: (k: string) => boolean): Forced | null {
  if (forced) return allowed(forced);
  const q = pageCtx()?.config?.params?.get('medic');
  return q ? allowed(parse(q, known)) : null;
}

export function expose(kinds: Record<string, readonly string[]>) {
  if (typeof window === 'undefined') return;
  (window as unknown as { medicDebug: unknown }).medicDebug = {
    kinds,
    get shift() { return (pageCtx()?.services.activities as unknown as { run?: { session?: { data: { shift?: unknown } } } })?.run?.session?.data.shift; },
    start(q: string, o: { level?: number; variant?: string } = {}) {
      const f = allowed(parse(o.variant ? `${q}:${o.variant}` : q, (k) => k in kinds, o.level));
      if (!f) throw new Error(`Unknown medic call ${q}. Try ${Object.keys(kinds).join(', ')}`);
      const A = pageCtx()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force(f);
      A.start('jobs-medic');
      setTimeout(() => force(null), 8000);
    },
  };
}
