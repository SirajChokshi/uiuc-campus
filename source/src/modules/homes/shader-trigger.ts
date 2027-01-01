
import { onPreload } from '../../core/preload-ready.ts';
import type { Ctx } from '../../core/types.ts';
import type { Estate } from './estate.ts';
import { HomeShaders } from './shader-ahead.ts';

export const REACH = 220, SLACK = 30;
export const SLOW = 4, PARK = 60;
const SURE = 3;
const EVERY = 0.5;

export interface Mover { riding: boolean; speed: number }

export function wants(d: number, m: Mover, inside: boolean, slowFor: number) {
  if (inside) return true;
  if (m.riding) return d < PARK && slowFor >= SURE;
  return d < REACH;
}

export class ShaderTrigger {
  private ctx: Ctx; private homes: Estate[]; private shaders: HomeShaders;
  private t = 0; private slow = 0;
  private within: Estate | null = null; private seen: unknown = null;

  static of(ctx: Ctx, homes: Estate[]) { const s = homes.length ? HomeShaders.of(ctx) : null; return s ? new ShaderTrigger(ctx, homes, s) : null; }
  private constructor(ctx: Ctx, homes: Estate[], s: HomeShaders) {
    this.ctx = ctx; this.homes = homes; this.shaders = s;
    onPreload(ctx, (p, e) => {
      if (p.kind !== 'home') return;
      if (e === 'freed') s.gone(p.owner as Estate);
      if (e === 'loaded' && this.t !== Infinity) this.t = 0;
    });
  }

  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) {
      if (this.t === Infinity) return;
      let now: Estate | null = null;
      for (const e of this.homes) if (e.here) { now = e; break; }
      if (now === this.within && (!now || now.model === this.seen)) return;
    } else this.t = EVERY;
    this.within = this.homes.find((e) => e.here) ?? null; this.seen = this.within?.model ?? null;
    try { this.look(); } catch (e) { console.warn('[homes] shader preparation off', e); this.t = Infinity; for (const h of this.homes) this.shaders.gone(h); }
  }

  private look() {
    const P = this.ctx.services.player, v = P.vehicle, riding = !!v || P.mode === 'drive' || P.mode === 'ride';
    const speed = v ? Math.abs(v.speed) : Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0);
    this.slow = riding && speed < SLOW ? this.slow + 1 : 0;
    for (const e of this.homes) {
      if (!e.model) { this.shaders.gone(e); continue; }
      let d = Infinity;
      for (const q of e.entrances) d = Math.min(d, Math.hypot(q.at[0] - P.position.x, q.at[1] - P.position.z));
      if (wants(d, { riding, speed }, !!e.here, this.slow)) this.shaders.coming(e, e.here ? 0 : d / Math.max(3, speed));
      else if (d > REACH + SLACK) this.shaders.gone(e);
      else this.shaders.pause(e);
    }
  }
}
