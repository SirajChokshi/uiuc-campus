import { awakeTimeout } from '../core/awake.ts';
import { outOfMemory } from '../core/hillclimb/gpuloss/glrecover-policy.ts';
import { inTransit } from '../core/seamless/lock.ts';
import { waitingPlayer } from '../core/signin.ts';
import type { Ctx, GameEvents } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any, type Lane } from './api.ts';
import { dual, failed, gpuFailed } from './dual-client.ts';
import { watched, watchSlow, type Busy } from './dual-slow.ts';

export const STREAK = 30;
const OPEN_MS = 180000;

const GPU = /GPU|pipeline|shader|WGSL|OperationError/i;
const text = (e: unknown) => String((e as Error)?.message ?? e);
const give = (why: string, e: unknown = why) => (outOfMemory(text(e)) || GPU.test(`${(e as Error)?.name ?? ''} ${text(e)}`) ? gpuFailed(why) : failed(why));

export function streak(o: Any, k: string, out: (e: unknown) => void, most = STREAK) {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  let n = 0;
  o[k] = function (this: unknown, ...a: unknown[]) {
    try { const r = f.apply(this, a); n = 0; return r; } catch (e) { if (++n === most) out(e); throw e; }
  };
}

const MOVES = ['player:teleport', 'interior:enter', 'interior:floor', 'interior:exit'] as (keyof GameEvents)[];

export function busyIn(ctx: Ctx, g: Any, engine: Any): Busy {
  const S: Any = ctx.services, hud = ctx.ui?.querySelector?.('.gc');
  const arriving = () => { try { return (engine?.pending?.() ?? 0) > 0; } catch { return false; } };
  return {
    held: () => (typeof document !== 'undefined' && document.hidden) || covered() || waitingPlayer() || inTransit(ctx) || !!S.homes?.busy || !!S.player?.moving || !!hud?.classList.contains('gc-arriving'),
    loading: () => !!ctx.chunks.settling || (g.pipes?.stats?.pending ?? 0) > 0 || arriving(),
  };
}

let opening = () => {};

export const lane: Lane = {
  open() {
    if (!dual || dual.webgl) return;
    opening = awakeTimeout(() => { if (!cut.engine) failed('the engine took too long to start'); }, OPEN_MS);
  },
  async start(ctx: Ctx) {
    if (!dual || dual.webgl) return;
    opening();
    const E: Any = cut.engine;
    if (!E) {
      const why = String(cut.notes.errors?.find((m: string) => m.startsWith('engine:')) ?? 'engine: did not start');
      give(why, why.slice(7));
      await new Promise(() => {});
    }
    const app = E.app;
    streak(app?.renderer, 'frame', (e) => give(`render failed: ${text(e)}`, e));
    streak(app?.loader, 'update', (e) => give(`loading failed: ${text(e)}`, e));
    for (const k of ['opaque', 'hdr']) streak((globalThis as Any).__compose, k, (e) => give(`compositing failed: ${text(e)}`, e));
    if (!watched && dual.auto && dual.tier && !ctx.config.params.has('dynres')) {
      const tier = dual.tier, tiers = dual.tiers;
      const wait = setInterval(() => {
        const g = (globalThis as Any).game;
        if (!g) return;
        clearInterval(wait);
        if (!g.dynres) return;
        const slow = watchSlow(g.dynres, tier, tiers, busyIn(ctx, g, E));
        cut.notes.slow = slow;
        document.addEventListener('visibilitychange', () => slow.rest());
        for (const e of MOVES) ctx.events.on(e, () => slow.rest());
      }, 500);
    }
  },
};
