import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';
import { upness, type FleetHost } from '../roadlife/state.ts';
import { stillFree } from '../peaceful-borrow-keep/keep.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

export const DARK = 0.15, LIGHT = 0.35;

export class Righting {
  private ctx: Ctx;
  private host: FleetHost;
  private v: Car | null = null;
  private t = 0;
  private go: (() => void) | null = null;
  private going = false;

  constructor(ctx: Ctx, host: FleetHost) { this.ctx = ctx; this.host = host; }

  ask(v: Car, go: () => void) {
    if (!coverMayWalk(v)) return false;
    if (this.going) return false;
    if (this.v) return true;
    const hud = this.ctx.services.hud;
    if (v.spec.two || !hud?.fade || this.host.current || upness(v) >= 0.5) return false;
    this.v = v; this.t = 0; this.go = go;
    void hud.fade(1, DARK);
    return true;
  }

  update(dt: number) {
    const v = this.v;
    if (!v || (this.t += dt) < DARK + 0.05) return;
    const go = this.go!, S = this.ctx.services, P = S.player;
    this.v = null; this.go = null;
    try {
      if (stillFree(v) && v.alive && !v.disabled && !this.host.current && P.mode === 'foot' && Math.hypot(P.position.x - v.position.x, P.position.z - v.position.z) < 15) {
        if (upness(v) < 0.5) this.host.recover(v);
        S.audio?.play('impact_soft', { volume: 1.2, pitch: 0.7, at: v.position });
        this.going = true;
        if (P.asKeyed) P.asKeyed(go); else go();
      }
    } finally {
      this.going = false;
      void S.hud?.fade(0, LIGHT);
    }
  }
}
