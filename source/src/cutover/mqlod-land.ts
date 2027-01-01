
import { isHop } from '../core/indoors-hop.ts';
import { settleWork } from '../core/progress.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';

export const MOVED = 40;
export const MOST = 15000;
const AGAIN = 20000;

interface Spot { x: number; z: number }
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

export class Landing {
  readonly stats = { settles: 0, held: 0, started: 0, waitMs: 0 };
  private ctx: Ctx;
  private e: Engine;
  private settle: (x: number, z: number) => Promise<void>;
  private flying = new Set<Promise<void>>();
  private from: Spot | null = null;
  private last: (Spot & { t: number }) | null = null;
  private seq = 0;
  private now: () => number;

  constructor(ctx: Ctx, e: Engine, now = () => performance.now()) {
    this.ctx = ctx; this.e = e; this.now = now;
    (e.app as Any).landing.arm();
    const settle = e.settle.bind(e);
    this.settle = (x, z) => {
      this.stats.settles++;
      this.last = { x, z, t: this.now() };
      const job: Promise<void> = Promise.resolve(settle(x, z)).finally(() => { this.flying.delete(job); if (this.last) this.last.t = this.now(); });
      this.flying.add(job);
      return job;
    };
    e.settle = this.settle;
    const hud: Any = ctx.services.hud, fade = hud?.fade;
    if (typeof fade === 'function') hud.fade = (to: number, sec?: number) => this.fade(fade, to, sec);
  }

  private here(): Spot | null { const p = this.ctx.services.player?.position; return p ? { x: p.x, z: p.z } : null; }

  private fresh(at: Spot) { const l = this.last; return !!l && gap(l, at) < MOVED && this.now() - l.t < AGAIN; }
  private start(at: Spot) { this.stats.started++; return this.settle(at.x, at.z).catch(() => {}); }

  owed(at: Spot | null, moved: boolean): Promise<unknown> | null {
    if (this.flying.size) return Promise.allSettled([...this.flying]);
    if (!at || !moved || this.fresh(at)) return null;
    const C: Any = this.ctx.chunks;
    if (typeof C?.settle !== 'function') return this.start(at);
    this.stats.started++;
    return Promise.resolve(C.settle(at.x, at.z)).catch(() => {});
  }

  async beside(x: number, z: number) {
    const hop = isHop(), L = (this.e.app as Any).landing;
    const work = settleWork();
    if (work && L.progress) { L.begin(); work.part(20).follow(() => L.progress()); }
    if (!hop || this.flying.size || this.fresh({ x, z })) return;
    if (this.e.pending() > 0 && (this.e.app as Any).landing.lacks(x, z)) await this.start({ x, z });
  }

  private fade(fade: (to: number, sec?: number) => Promise<void>, to: number, sec?: number): Promise<void> {
    const id = ++this.seq;
    if ((Number(to) || 0) >= 0.9) { this.from ??= this.here(); return fade(to, sec); }
    const from = this.from, at = this.here();
    this.from = null;
    if (at && from && gap(from, at) > MOVED) (this.e.app as Any).landing.trip?.(at.x, at.z);
    const job = from ? this.owed(at, !!at && gap(from, at) > MOVED) : null;
    if (!job) return fade(to, sec);
    this.stats.held++;
    const t0 = this.now();
    let t: ReturnType<typeof setTimeout>;
    return Promise.race([job, new Promise((ok) => { t = setTimeout(() => { (this.e.app as Any).landing.leave?.(); ok(undefined); }, Math.min(MOST, (this.e.app as Any).landing.left?.() ?? MOST)); })]).then(() => {
      clearTimeout(t);
      this.stats.waitMs = Math.round(this.now() - t0);
      return id === this.seq ? fade(to, sec) : undefined;
    });
  }
}
