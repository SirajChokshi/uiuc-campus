

import { intentOf } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';

type Settle = (e: Engine, x: number, z: number) => Promise<void>;

export function indoors(ctx: Ctx): boolean {
  const S: Any = ctx.services;
  if (S.interiors?.inside || S.homes?.current) return true;
  return !!ctx.scene?.children.some((o) => (o as Any).detailOf?.here);
}

export class IndoorStart {
  readonly stats = { waited: false, ms: 0 };
  private ctx: Ctx;
  private engine: () => Engine | null;
  private full: () => Settle | undefined;
  private over = false;
  private job: Promise<void> | null = null;

  constructor(ctx: Ctx, engine: () => Engine | null, full: () => Settle | undefined) {
    this.ctx = ctx; this.engine = engine; this.full = full;
    ctx.events.on('game:ready', () => { this.over = true; });
  }

  settle(x: number, z: number): Promise<void> {
    if (this.over) return Promise.resolve();
    if (this.job) return this.job;
    if (intentOf(this.ctx, x, z) !== 'indoor' && !indoors(this.ctx)) return Promise.resolve();
    const e = this.engine(), full = this.full();
    if (!e || !full) return Promise.resolve();
    const t0 = performance.now();
    this.stats.waited = true;
    return (this.job = full(e, x, z).catch((err) => console.warn('[exitres]', err)).finally(() => { this.stats.ms = Math.round(performance.now() - t0); this.over = true; }));
  }
}

const APART = 160;
const TILES = 10000, POLL = 30;

export class Tiles {
  readonly stats = { asked: 0, late: 0 };
  private ctx: Ctx;
  private engine: () => Engine | null;
  private most: number;
  private opening = true;

  constructor(ctx: Ctx, engine: () => Engine | null, most = TILES) {
    this.ctx = ctx; this.engine = engine; this.most = most;
    ctx.events.on('game:ready', () => { this.opening = false; });
  }

  async settle(x: number, z: number) {
    const app = this.engine()?.app, P = app?.plug;
    if (!P || app.loader?.plugged) return;
    if (intentOf(this.ctx, x, z) !== 'indoor' && !indoors(this.ctx)) return;
    const e = app.frame?.eye, p = this.ctx.services.player?.position;
    const beside = (u: number, v: number) => Math.hypot(u - x, v - z) < 20;
    try {
      if (e && beside(e[0], e[2])) P.tick(e[0], e[2], e[1]);
      else P.tick(x, z, (p && beside(p.x, p.z) ? p.y : this.ctx.geo?.height?.(x, z) ?? 0) + 2.2);
      this.stats.asked++;
      if (!this.opening) return;
      const end = performance.now() + this.most;
      while (P.pending()) {
        if (performance.now() > end) { this.stats.late++; return; }
        await new Promise((ok) => setTimeout(ok, POLL));
      }
    } catch (err) { console.warn('[exitres]', err); }
  }

  tick() {
    const app = this.engine()?.app, P = app?.plug, p = this.ctx.services.player?.position, e = app?.frame?.eye;
    if (!P || !p || !e || !this.ctx.services.interiors?.inside || (this.ctx.chunks as Any)?.settling) return;
    if (Math.hypot(e[0] - p.x, e[2] - p.z) < APART) P.tick(e[0], e[2], e[1]);
  }
}
