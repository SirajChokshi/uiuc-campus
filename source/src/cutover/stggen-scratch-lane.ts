import { memcap, type Budget } from '../core/memcap/index.ts';
import type { Ctx } from '../core/types.ts';
import { floodBytes, forgetFloods } from '../modules/interiors/climb/clear-b-body.ts';
import { forgetTrails, trailBytes } from '../modules/interiors/climb/prep-furnish.ts';
import { cut, type Any, type Lane } from './api.ts';



export const IDLE = 10;
const LEAST = 1 << 20;

export class Scratch {
  readonly stats = { dropped: 0, mb: 0 };
  private idle = 0;
  private seen = 0;
  private budget: Budget;

  constructor(budget: Budget = memcap) {
    this.budget = budget;
    budget.hold({ name: 'start.genScratch', tiers: ['spare'], held: () => ({ cpu: this.bytes }), evict: (_t, _w, pool) => (pool === 'cpu' ? this.drop() : 0) });
  }

  get bytes() { const n = floodBytes() + trailBytes(); return n > LEAST ? n : 0; }

  drop() {
    const n = this.bytes;
    if (!n) return 0;
    forgetFloods(); forgetTrails();
    this.seen = 0; this.idle = 0;
    this.stats.dropped++; this.stats.mb += n / 1048576;
    return n;
  }

  tick(dt: number, planning: boolean) {
    const n = this.bytes;
    if (!n) return;
    if (planning || n !== this.seen) { this.seen = n; this.idle = 0; return; }
    const scale = (this.budget as Any).scale?.('cpu') ?? 1;
    if ((this.idle += dt) >= IDLE * scale) this.drop();
  }
}

export function planning(I: Any, walk: Any) {
  if (!I) return false;
  if (I.transit > 0 || I.fading || I.moving || I.warming) return true;
  const h = walk?.held;
  return !!h && !h.over && h.state !== 'ready' && h.state !== 'inside';
}

let scratch: Scratch | null = null;

export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.capture) return;
    scratch = new Scratch();
    cut.notes.stggenScratch = scratch.stats;
  },
  lateUpdate(dt, ctx) {
    scratch?.tick(dt, planning((ctx.services as Any).interiors, (globalThis as Any).__inwalk));
  },
};
