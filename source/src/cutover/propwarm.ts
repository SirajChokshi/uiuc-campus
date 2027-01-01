import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { Builder, buildable, drawable } from './exitwarm-build.ts';
import { Payer, WORTH, keyOf } from './exitwarm-pay.ts';
import { indoors } from './inbind-homes.ts';
import { propsOf, stageGear, type Found } from './propwarm-find.ts';




export const BOOT = 3000;
export const MOST = 500_000;
const HURRY = 3;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

export interface PropStats { bootMs: number; staged: number; late: number; built: number; failed: number; bound: number; k: number; ms: number; worst: number; left: number }
export const propStats = (): PropStats => ({ bootMs: 0, staged: 0, late: 0, built: 0, failed: 0, bound: 0, k: 0, ms: 0, worst: 0, left: 0 });

export function usable(ctx: Ctx) {
  const env: Any = ctx.services.env;
  return !!env?.movers?.target && typeof env.ahead?.ready === 'function' && buildable(ctx.renderer);
}

export async function warmProps(ctx: Ctx, S: PropStats, hold = BOOT) {
  const env: Any = ctx.services.env, r: Any = ctx.renderer;
  if (env.within) return S;
  const t0 = performance.now(), until = t0 + hold;
  let b: Builder | null = null, pay: Payer | null = null, over = false;
  try {
    S.staged = stageGear((ctx.services as Any).questWorld);
    ctx.camera.updateMatrixWorld();
    const todo: Found[] = propsOf(ctx.scene, ctx.camera);
    if (!todo.some((f) => f.far !== Infinity)) return S;
    if (env.ahead.stage < 2) env.ahead.ready();
    const v: IndoorView | null = env.indoor?.ahead?.view ?? indoorView.view?.(r) ?? null;
    if (!v) return S;
    const B = (b = new Builder(r, ctx.scene, ctx.camera)), L = (globalThis as Any).__doorprep?.usable ? ledger : null, P = (pay = new Payer(r.backend, L));
    const seen = new Set<string>();
    let asked = 0;
    const found = (p: Any, rank: number) => {
      if (over || L?.known(p)) return;
      const f = L ? B.fit(p) ?? L.fit(p) : B.made(p) ? B.fit(p) : null, key = keyOf(p);
      if (!f || seen.has(key)) return;
      seen.add(key);
      const chars = codeLength(p.vertexProgram) + codeLength(p.fragmentProgram);
      if (chars < WORTH || asked + chars > MOST) return;
      asked += chars;
      P.want(p, chars, f, rank);
    };
    while (performance.now() < until) {
      if (todo.length && !r._precompilationState && !r._isDeviceLost) {
        const end = performance.now() + 30;
        indoors(ctx, env, () => B.within(v, found, (one) => {
          while (todo.length && B.flight.size < HURRY && performance.now() < end) { const { m, far } = todo.shift()!; if (drawable(m, ctx.camera)) one(m, Math.min(far, 1e6)); }
        }));
      }
      const paid = P.tick('covered');
      if (todo.length && B.flight.size < HURRY) { await nap(0); continue; }
      const wait = paid ?? (B.flight.size ? Promise.race(B.flight) : null);
      if (!wait) { if (P.working) continue; break; }
      await Promise.race([wait, nap(Math.max(0, Math.min(100, until - performance.now())))]).catch(() => {});
    }
    if (todo.length || P.working) S.late = 1;
  } catch (e) { console.warn('[propwarm] off', e); } finally {
    over = true;
    S.bootMs = Math.round(performance.now() - t0);
    if (b) { S.built = b.stats.built; S.failed = b.stats.failed; }
    if (pay) { const { bound, k, ms, worst, left } = pay.stats; Object.assign(S, { bound, k, ms, worst, left }); pay.drop(); }
  }
  return S;
}
