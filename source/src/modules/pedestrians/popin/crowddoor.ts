
import type { Ctx } from '../../../core/types.ts';
import type { Character, Crowd } from '../../characters/api.ts';
import { BUDGETS } from '../../characters/crowds/budget.ts';
import { canDissolve, veil, type Veil } from '../../characters/popin/misc.ts';
import type { Agent } from '../agent.ts';
import type { Through } from '../bugpeds/through.ts';

interface Drawn { refresh(): void; drawnBy(a: Agent): [Character | Crowd, number] | null }
type Marked = Agent & { popFade?: number };
interface Pass { t: Through; veil: Veil | null; body: object | null; waited: number; plain: boolean }

const TOLD = 0.4;
const PATIENCE = 0.25;

export class DoorVeils {
  private ctx: Ctx;
  private view: Drawn;
  private passes = new Map<Agent, Pass>();
  private told: { a: Marked; left: number }[] = [];
  private from = Infinity;

  constructor(ctx: Ctx, view: Drawn) {
    this.ctx = ctx; this.view = view;
    const close = canDissolve(ctx) ? BUDGETS[ctx.config.quality]?.close : undefined;
    if (close?.length) this.from = close[close.length - 1][0];
  }

  takes(a: Agent) {
    if (this.passes.has(a)) return true;
    const c = this.ctx.camera.position, p = a.position;
    return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > this.from;
  }

  has(a: Agent) { return this.passes.has(a); }

  fade(a: Agent, alpha: number): boolean {
    const t = a.passage;
    if (!t) return true;
    let p = this.passes.get(a);
    if (!p) {
      this.passes.set(a, (p = { t, veil: null, body: null, waited: 0, plain: false }));
      (a as Marked).popFade = Math.max(0.3, t.len);
      if (t.out) this.view.refresh();
    }
    this.follow(a, p, alpha);
    return !t.out || p.plain || !!p.veil?.begun;
  }

  end(a: Agent) {
    const p = this.passes.get(a);
    if (!p) return;
    p.veil?.stop();
    this.passes.delete(a);
    this.told.push({ a, left: TOLD });
  }

  body(a: Agent) { const d = this.passes.has(a) ? this.view.drawnBy(a) : null; return d && d[1] < 0 ? (d[0] as Character) : null; }

  update(dt: number) {
    if (this.told.length) {
      for (const k of this.told) if ((k.left -= dt) <= 0 && !this.passes.has(k.a)) delete k.a.popFade;
      if (this.told[0].left <= 0) this.told = this.told.filter((k) => k.left > 0);
    }
    if (!this.passes.size) return;
    for (const [a, p] of this.passes) {
      if (!a.alive || a.passage !== p.t) { this.end(a); continue; }
      this.follow(a, p, p.t.alpha);
      if (p.veil && !p.veil.begun && (p.waited += dt) > PATIENCE) this.give(p);
    }
  }

  private give(p: Pass) { p.veil?.stop(); p.veil = null; p.plain = true; }

  private follow(a: Agent, p: Pass, alpha: number) {
    if (p.plain) return;
    if (p.veil?.over) { this.give(p); return; }
    if (alpha >= 1) { p.veil?.stop(); p.veil = null; p.body = null; if (p.t.out) p.plain = true; return; }
    const d = this.view.drawnBy(a), id = d && d[1] >= 0 ? d[1] : undefined;
    const body = !d ? null : id === undefined ? d[0] : (d[0] as { walkers?: object[] }).walkers?.[id] ?? null;
    if (body !== p.body) {
      const begun = !!p.veil?.begun;
      p.veil?.stop(); p.veil = null; p.body = body; p.waited = 0;
      if (d && body) {
        p.veil = veil(this.ctx, d[0], alpha, p.t.len, id);
        if (!p.veil) { this.give(p); return; }
        p.veil.begun = begun;
      }
    }
    if (p.veil) p.veil.shown = alpha;
  }
}
