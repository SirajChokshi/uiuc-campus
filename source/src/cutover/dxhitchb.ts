import type { DxPart } from '../core/dx-sim3.ts';
import { exitview } from '../core/exitview.ts';
import { pacingOf } from '../core/pipelines.ts';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { doorprep } from './doorprep.ts';
import { Builder } from './dxhitchb-build.ts';
import { FADES, THRESHOLD, wanted, type Want } from './dxhitchb-find.ts';
import { Payer, type Moment } from './dxhitchb-pay.ts';
import { Seen } from './dxhitchb-view.ts';
import { buildable, indoors, outdoors } from './exitwarm-build.ts';




const REACH = 20;
const SETTLE = 0.5, LOOK = 1;
const SLICE = 2;
const EASE = { rest: [1.5, 40], move: [3, 60], near: [0.5, 20] } as const;
const DISSOLVES = 2;

export class ExitPrep {
  readonly stats: Record<string, number | string> = { looks: 0, todo: 0, built: 0, made: 0, buildMs: 0, buildWorst: 0, bound: 0, k: 0, bindMs: 0, bindWorst: 0, owed: 0, ms: 0, frames: 0, worst: 0, late: 0, failed: 0 };
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private sw: DxPart;
  private seen: Seen;
  private b: Builder;
  private pay: Payer;
  private todo: Want[] = [];
  private done = { out: new WeakMap<object, object>(), in: new WeakMap<object, object>(), fade: new WeakMap<object, object>() };
  private calm = 0;
  private look = 0;
  private next = 0;
  private last = 0;
  private been = false;
  private wasNear = false;
  private closed = false;
  private left = 0;
  private off = false;
  private dissolves = 0;
  private inView: IndoorView | null = null;
  private outView: IndoorView | null = null;
  private ms = 0;

  static of(ctx: Ctx, sw: DxPart): ExitPrep | null {
    const env: Any = ctx.services.env, r: Any = ctx.renderer;
    if (!env?.movers?.target || !env.ahead || !buildable(r) || !pacingOf(r) || !doorprep.usable) return null;
    return new ExitPrep(ctx, env, sw);
  }

  private constructor(ctx: Ctx, env: Any, sw: DxPart) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer; this.sw = sw;
    this.seen = new Seen(this.r, ctx.scene, ctx.camera, env);
    this.b = new Builder(this.r, ctx.scene, ctx.camera);
    this.pay = new Payer(this.r.backend);
    sw.stats = this.stats;
    cut.notes.dxhitchb = this.stats;
    pacingOf(this.r)!.follow(() => this.tick());
  }

  private fail(e: unknown) { this.off = true; this.stats.failed = 1; this.end(); console.warn('[dxhitchb] off', e); }

  private end() {
    if (this.todo.some((w) => !w.fade && !w.inside) || this.pay.waiting)  this.stats.late = (this.stats.late as number) + 1;
    this.todo = []; this.pay.drop();
    this.done = { out: new WeakMap(), in: new WeakMap(), fade: new WeakMap() };
    this.calm = this.look = this.left = 0; this.been = this.wasNear = this.closed = false;
    this.seen.forget();
    this.report();
  }

  private doneOf(w: Want) { return w.fade ? this.done.fade : w.inside ? this.done.in : this.done.out; }

  private found = (p: Any, rank: number) => {
    if (this.off || !this.been) return;
    const f = this.b.fit(p) ?? ledger.fit(p);
    if (f) this.pay.want(p, f, rank);
  };

  private gather(inside: boolean) {
    const I = doorprep.view(), O = this.seen.outdoor();
    if (I?.state.renderContext !== this.inView?.state.renderContext || I?.lights !== this.inView?.lights) this.done.in = new WeakMap();
    if (O?.state.renderContext !== this.outView?.state.renderContext || O?.lights !== this.outView?.lights) { this.done.out = new WeakMap(); this.done.fade = new WeakMap(); }
    this.inView = I; this.outView = O;
    this.todo = wanted(this.ctx, this.seen, exitview.way).filter((w) => (inside || !w.inside) && (!w.fade || !this.wasNear) && (w.inside ? !!I : !!O) && this.doneOf(w).get(w.m) !== w.m.material && (w.rank !== FADES || this.dissolves < DISSOLVES));
    this.todo.sort((a, b) => a.rank - b.rank);
    this.stats.looks = (this.stats.looks as number) + 1;
  }

  private build(until: number) {
    const inside = this.todo[0].inside, v = inside ? this.inView : this.outView;
    if (!v) { this.todo = this.todo.filter((w) => w.inside !== inside); return false; }
    let built = false;
    const run = () => this.b.within(v, this.found, (one) => {
      while (this.todo.length && this.todo[0].inside === inside) {
        const w = this.todo.shift()!;
        this.doneOf(w).set(w.m, w.m.material);
        if (w.rank === FADES && this.dissolves >= DISSOLVES) continue;
        if (this.make(one, w)) {
          built = true;
          if (w.rank === FADES) this.dissolves++;
          return;
        }
        if (performance.now() > until) return;
      }
    });
    if (inside) indoors(this.env, run); else outdoors(this.ctx, this.env, run);
    return built;
  }

  private make(one: (m: Any, tag: number, fade?: boolean) => boolean, w: Want) {
    let top = w.m;
    while (top.parent) top = top.parent;
    if (top === this.ctx.scene) return one(w.m, w.rank, w.fade);
    if (!w.host) return false;
    top.parent = w.host;
    try { return one(w.m, w.rank, w.fade); } finally { top.parent = null; }
  }

  private tick() {
    const now = performance.now(), dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.off) return;
    if (!this.sw.on || !this.env.within) { if (this.been || this.seen.known) this.end(); return; }
    const r = this.r, S: Any = this.ctx.services, P = S.player, I = S.interiors;
    if (!P || this.ctx.state?.paused || r._precompilationState || r._currentRenderContext || r._isDeviceLost) return;
    try {
      this.seen.follow();
      const inside = !!I?.inside;
      if (inside && !I.hero) { if (this.been) this.end(); return; }
      if (inside && this.seen.eye !== 'outside') this.been = true;
      if (!this.been) return;
      if (!inside && this.seen.eye !== 'inside') {
        if ((this.left += dt) > 0.5) this.end();
        return;
      }
      this.left = 0;
      this.calm += dt;
      if (this.calm < SETTLE) return;
      const near = !inside || exitview.near || (this.seen.eye === 'inside' && this.closed);
      if (this.seen.eye === '') this.closed = true;
      if (!near && Number.isFinite(exitview.far) && exitview.far > REACH) return;
      if (!inside && this.todo.some((w) => w.inside)) { this.todo = this.todo.filter((w) => !w.inside); this.pay.drop((k) => k === THRESHOLD); this.done.in = new WeakMap(); }
      if (near && !this.wasNear) { this.look = 0; this.todo = []; if (this.pay.drop((k) => k === FADES)) this.done.fade = new WeakMap(); }
      this.wasNear = near;
      if ((this.look -= dt) <= 0 && !this.todo.length) { this.look = near ? LOOK / 2 : LOOK; this.gather(inside); }
      const m: Moment = near ? 'near' : (P.velocity?.lengthSq?.() ?? 0) > 0.25 ? 'move' : 'rest';
      this.pay.tick(m);
      if (this.todo.length && now >= this.next && this.b.flight.size < 2 && (this.pay.waiting < 3 || this.todo[0].rank !== FADES)) {
        if (this.build(now + SLICE)) {
          const [ease, least] = EASE[m];
          this.next = performance.now() + Math.max(least, (performance.now() - now) * ease);
        }
      }
    } catch (e) { this.fail(e); return; }
    const took = performance.now() - now;
    this.ms += took;
    this.stats.frames = (this.stats.frames as number) + 1;
    this.stats.worst = Math.max(this.stats.worst as number, Math.round(took));
    this.report();
  }

  private report() {
    const b = this.b.stats, p = this.pay.stats;
    Object.assign(this.stats, { todo: this.todo.length, built: b.built, made: b.made, buildMs: b.ms, buildWorst: b.worst, bound: p.bound, k: p.k, bindMs: p.ms, bindWorst: p.worst, owed: p.left, ms: Math.round(this.ms), failed: b.failed });
  }
}
