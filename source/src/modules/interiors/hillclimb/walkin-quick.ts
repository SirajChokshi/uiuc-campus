
import { startupFor } from '../../../core/startup.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Held, Owner } from '../ewperf/inwalk-hold.ts';
import type { Threshold } from './walkin-api.ts';
import { TURN, Turn, goalOf, leadsTo, markedDoor, turnIn, type Front } from './walkin-quick-intent.ts';
import { lightIndoors } from './walkin-quick-light.ts';

const LOOK = 0.25;
const SWITCH = 6;

export interface Host {
  offers(t: Threshold): boolean;
  begin(t: Threshold): void;
  held(): Held | null;
  open(): boolean;
}

export class Quicken {
  readonly stats = { turns: 0 };
  private ctx: Ctx; private O: Owner; private host: Host;
  private near: { t: Threshold; g: Front }[] = [];
  private look = 0;
  private turn = new Turn<Threshold>();
  private left: string | null = null;

  constructor(ctx: Ctx, O: Owner, host: Host) {
    this.ctx = ctx; this.O = O; this.host = host;
    lightIndoors(ctx, O.surf);
  }

  moved() { this.look = 0; this.near.length = 0; this.turn.clear(); }

  marked(far: number): Threshold | null {
    const g = goalOf(this.ctx);
    if (!g) return null;
    const pl = this.ctx.services.player;
    return markedDoor(g, this.O.shown.keys(), pl.position, pl.velocity, far, (t) => t.b.id !== this.left && (t.b.id === this.host.held()?.id || this.host.offers(t)));
  }
  holds(t: Threshold) { const g = goalOf(this.ctx); return !!g && leadsTo(g, t); }

  tick(dt: number, ux: number, uz: number, speed: number) {
    const O = this.O;
    if (O.inside) { this.left = O.inside.building?.id ?? null; this.near.length = 0; return; }
    const p = this.ctx.services.player.position;
    if ((this.look -= dt) <= 0) {
      this.look = LOOK; this.near.length = 0;
      let gone = !!this.left;
      for (const t of O.shown.keys()) {
        const dx = Math.abs(t.at.x - p.x), dz = Math.abs(t.at.z - p.z);
        if (gone && t.b.id === this.left && dx < 40 && dz < 40) gone = false;
        if (dx > TURN + 3 || dz > TURN + 3 || Math.abs(t.at.y - p.y) > 2.5) continue;
        this.near.push({ t, g: { x: t.at.x, z: t.at.z, nx: -Math.sin(t.e.yaw), nz: -Math.cos(t.e.yaw), half: Math.min(t.e.width ?? 1.4, 3) / 2 } });
      }
      if (gone) this.left = null;
    }
    if (!this.near.length || speed < 0.8) { this.turn.clear(); return; }
    const h = this.host.held();
    let best: Threshold | null = null, low = Infinity;
    for (const { t, g } of this.near) {
      const s = turnIn(g, p.x, p.z, ux, uz);
      if (s < low && (t.b.id === h?.id || this.host.offers(t))) { low = s; best = t; }
    }
    if (best && best.b.id === h?.id) { this.turn.clear(); return; }
    const t = this.turn.step(best, low, dt);
    if (!t || (h && low > SWITCH) || !this.host.open() || startupFor(this.ctx.assets).pending) return;
    this.turn.clear();
    this.stats.turns++;
    this.host.begin(t);
  }

  rest() { this.near.length = 0; this.turn.clear(); }
}
