import { offline } from '../../../core/offline.ts';
import { indexPath } from '../../../core/prebuilt/format.ts';
import { openPrebuilt, type PrebuiltSet } from '../../../core/prebuilt/index.ts';
import type { Ctx } from '../../../core/types.ts';
import { planOf } from '../infra/build.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { InfraInput } from '../infra/types.ts';
import type { Model } from '../model.ts';
import { openCorner } from '../realism/curbs-plan.ts';
import { decode } from './wplan-codec.ts';
import { restore, type Baked } from './wplan-restore.ts';

declare const __WPLAN__: string | undefined;
export const PATIENCE = { wait: 8000, again: [250, 750] };

export const setName = (tier: string) => `frame.infraplan.${tier}`;
export const wplanStats = { state: 'none', bytes: 0, ms: 0, again: 0 };
(globalThis as { wplanStats?: typeof wplanStats }).wplanStats = wplanStats;

interface Hook { done?: () => Uint8Array; error?: string }
const hook = () => (globalThis as { __wplanBake?: Hook }).__wplanBake;

async function patiently<T>(ask: () => Promise<T | null>): Promise<T | null> {
  for (let k = 0; ; k++) {
    const got = await ask().catch(() => null);
    const pause = PATIENCE.again[k];
    if (got || pause === undefined) return got;
    wplanStats.again++;
    await new Promise((ok) => setTimeout(ok, pause));
  }
}

async function awaited(got: Promise<Baked | null>): Promise<Baked | null> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => { t = setTimeout(() => { wplanStats.state = 'late'; ok(null); }, PATIENCE.wait); });
  try { return await Promise.race([got, late]); } finally { clearTimeout(t); }
}

export async function fetchPlan(ctx: Ctx): Promise<Baked | null> {
  const rev = typeof __WPLAN__ === 'string' ? __WPLAN__ : '', name = setName(ctx.config.quality);
  if (!rev || offline.on || hook() || typeof Worker === 'undefined' || ctx.data.manifest.fixture || ctx.config.seed !== 1) return null;
  for (const k of ['infra', 'raw', 'skip', 'data', 'noassets', 'curbs', 'ground', 'groundraw']) if (ctx.config.params.has(k)) return null;
  if (!ctx.assets.packed?.has(indexPath(name))) { wplanStats.state = 'missing'; return null; }
  try {
    const set = await patiently<PrebuiltSet>(() => openPrebuilt(ctx.assets, name));
    if (set && set.rev !== rev) { wplanStats.state = 'stale'; return null; }
    const bytes = set?.has('plan') ? await patiently(() => set.read('plan')) : null;
    if (!bytes) { wplanStats.state = 'missing'; return null; }
    wplanStats.bytes = set!.stats.bytes;
    return decode<Baked>(bytes);
  } catch (e) { console.warn('[wplan] unavailable', e); wplanStats.state = 'damaged'; return null; }
}

export async function bakedPlan(M: Model, input: InfraInput, got: Promise<Baked | null>): Promise<InfraPlan | null> {
  const h = hook();
  if (h) {
    const { recorder } = await import('./wplan-record.ts');
    const rec = recorder(M, input), p = planOf(M)!;
    try { const r = rec(p); h.done = () => { if (!r.tended) throw new Error('wplan: nature tended no trees'); return r.finish(input.drawn); }; } catch (e) { h.error = String((e as Error).stack ?? e); }
    return p;
  }
  const B = await awaited(got);
  if (!B) return null;
  const t = performance.now();
  try {
    const p = restore(M, input, B, openCorner, () => planOf(M, [])!);
    wplanStats.state = 'baked'; wplanStats.ms = performance.now() - t;
    return p;
  } catch (e) { console.warn('[wplan] planning live', e); wplanStats.state = 'stale'; return null; }
}
