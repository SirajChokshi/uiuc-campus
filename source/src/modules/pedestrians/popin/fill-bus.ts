
import type { Ctx } from '../../../core/types.ts';
import type { Character, Crowd } from '../../characters/api.ts';
import { BUDGETS } from '../../characters/crowds/budget.ts';
import { canDissolve, veil, type Veil } from '../../characters/popin/misc.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';

export const AISLE = 0.5;
const EARLY = 0.15;
const TOLD = 0.4;
const PATIENCE = 0.3;

interface Drawn { update(sim: Sim, dt: number): void; refresh(): void; drawnBy(a: Agent): [Character | Crowd, number] | null }
type Marked = Agent & { popFade?: number };
interface Rider { off: boolean; veil: Veil | null; body: object | null; k: number; waited: number; told: number; done: boolean; seen: boolean }

export class AisleVeils {
  private ctx: Ctx;
  private view: Drawn;
  private riders = new Map<Marked, Rider>();

  constructor(ctx: Ctx, view: Drawn) { this.ctx = ctx; this.view = view; }

  before(sim: Sim) {
    const doors = sim.crowd.riders.doors;
    if (doors.any) doors.each((a, off) => { if (off && !this.riders.has(a) && !this.view.drawnBy(a)) this.view.refresh(); });
  }

  update(sim: Sim, dt: number) {
    const doors = sim.crowd.riders.doors;
    if (!this.riders.size && !doors.any) return;
    for (const r of this.riders.values()) r.seen = false;
    doors.each((a: Marked, off, left) => {
      let r = this.riders.get(a);
      if (!r) {
        if (!off && left >= AISLE + EARLY) return;
        this.riders.set(a, (r = { off, veil: null, body: null, k: off ? 0 : 1, waited: 0, told: 0, done: false, seen: true }));
      }
      r.seen = true;
      if (r.done) { if (a.popFade !== undefined && (r.told -= dt) <= 0) delete a.popFade; return; }
      if (r.veil?.begun) r.k = Math.min(1, Math.max(0, r.k + ((off ? 1 : -1) * Math.min(dt, 0.05)) / AISLE));
      if (off && r.k >= 1) this.finish(r);
      else this.follow(a, r, dt);
    });
    for (const [a, r] of this.riders) {
      if (r.seen) continue;
      if (a.alive || !r.veil?.begun || r.k > 0.25) delete a.popFade;
      r.veil?.stop();
      this.riders.delete(a);
    }
  }

  private finish(r: Rider) { r.veil?.stop(); r.veil = null; r.done = true; r.told = TOLD; }

  private follow(a: Marked, r: Rider, dt: number) {
    const shown = r.k * r.k * (3 - 2 * r.k);
    if (!r.veil?.over) {
      const d = this.view.drawnBy(a), id = d && d[1] >= 0 ? d[1] : undefined;
      const body = !d ? null : id === undefined ? d[0] : (d[0] as { walkers?: readonly (object | undefined)[] }).walkers?.[id] ?? null;
      if (body !== r.body) {
        const begun = !!r.veil?.begun;
        r.veil?.stop(); r.body = body; r.waited = 0;
        r.veil = d && body ? veil(this.ctx, d[0], shown, AISLE, id) : null;
        if (r.veil) r.veil.begun = begun;
      }
      if (r.veil?.begun || (r.waited += dt) <= PATIENCE) {
        if (r.veil) { r.veil.shown = shown; a.popFade = AISLE; }
        return;
      }
    }
    delete a.popFade;
    this.finish(r);
  }
}

export function veilAisles(ctx: Ctx, view: Drawn) {
  if (!canDissolve(ctx) || !BUDGETS[ctx.config.quality]) return;
  const veils = new AisleVeils(ctx, view), update = view.update.bind(view);
  view.update = (sim, dt) => { veils.before(sim); update(sim, dt); veils.update(sim, dt); };
}
