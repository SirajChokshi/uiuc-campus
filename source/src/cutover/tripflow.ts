

import { bounded } from '../core/preload-pace.ts';
import { frameRules } from '../core/seamless/tripflow-frame.ts';
import { landRules } from '../core/seamless/tripflow-land.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';

export const MOST = 1500, GRACE = 600, AFTER = 300;
export const FENCE = 150;
const POLL = 16;

const nap = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class EngineFlow {
  readonly stats = { waits: 0, scenery: 0, sceneryMs: 0, pipesMs: 0, gpuMs: 0, ms: 0 };
  private ctx: Ctx;
  private e: Engine;
  private now: () => number;

  constructor(ctx: Ctx, e: Engine, now = () => performance.now()) { this.ctx = ctx; this.e = e; this.now = now; }

  use() {
    landRules.reuse = false;
    Object.assign(frameRules, { most: MOST, grace: GRACE, afterMs: AFTER, after: () => this.after() });
  }

  private owed(): number {
    const app: Any = this.e.app;
    try {
      const tiles = app?.loader?.plugged ? 0 : app?.plug?.pending?.() ?? 0;
      if (app?.homehop?.state?.()?.phase) return tiles;
      return tiles + Math.max(0, this.e.pending() - (app?.bootStart?.pending?.() ?? 0));
    } catch { return 0; }
  }

  private async timed(k: 'sceneryMs' | 'pipesMs' | 'gpuMs', work: () => Promise<unknown> | undefined) {
    const t = this.now();
    try { await work(); } catch {   }
    this.stats[k] += Math.round(this.now() - t);
  }

  async after() {
    const t0 = this.now(), app: Any = this.e.app, end = t0 + AFTER;
    this.stats.waits++;
    const q = app?.device?.queue ?? (this.ctx.renderer as Any)?.backend?.device?.queue;
    const fence = () => this.timed('gpuMs', () => (q?.onSubmittedWorkDone ? bounded(q.onSubmittedWorkDone(), FENCE) : undefined));
    const gpu = fence();
    let more = false;
    if (this.owed() > 0) {
      this.stats.scenery++; more = true;
      await this.timed('sceneryMs', async () => { while (this.owed() > 0 && this.now() < end) await nap(POLL); });
    }
    await this.timed('pipesMs', () => (app?.first4 ?? app?.ufast)?.settle?.());
    await gpu;
    if (more && this.now() < end) await fence();
    this.stats.ms += Math.round(this.now() - t0);
  }
}
