import { exitwarm } from '../core/exitwarm.ts';
import { tripcalm, type WayOut } from './tripcalm-hooks.ts';
import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { pacingOf } from '../core/pipelines.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any } from './api.ts';
import { doorexpo } from './doorexpo.ts';
import { ledger } from './doorprep-binds.ts';
import { Builder, buildable, indoors, learn, outdoors } from './exitwarm-build.ts';
import { homeOf, under, wanted, type Want } from './exitwarm-find.ts';
import { Payer, type Moment } from './exitwarm-pay.ts';




export const BOOT = 5000, TRIP = 2000;
const AHEAD = 20000;
const TURN = 30, HURRY = 3, SLICE = 3, CALM = 1;
const EASE = { rest: [3, 60], move: [8, 250] } as const;
const LOOK = 1, SETTLE = 0.5;
const DRIVEN = 6;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

export class ExitWarm {
  readonly stats: Record<string, number> = { holds: 0, waitMs: 0, late: 0 };
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private b: Builder;
  private pay: Payer;
  private shared: typeof ledger | null;
  private view: IndoorView | null = null;
  private todo: Want[] = [];
  private done = { out: new WeakMap<object, object>(), in: new WeakMap<object, object>() };
  private fresh = true;
  private holding = false;
  private off = false;
  private look = 0;
  private looks = 0;
  private calm = 0;
  private next = 0;
  private yaw = 0;
  private still = 0;
  private joined = false;

  static of(ctx: Ctx): ExitWarm | null {
    const env: Any = ctx.services.env, r: Any = ctx.renderer;
    if (!env?.movers?.target || typeof env.cross !== 'function' || !env.ahead || !buildable(r)) return null;
    return new ExitWarm(ctx, env);
  }

  private constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer;
    this.b = new Builder(this.r, ctx.scene, ctx.camera);
    this.shared = cut.notes.doorprep ? ledger : null;
    this.pay = new Payer(this.r.backend, this.shared);
    tripcalm.way = this.way;
  }

  get report() { return { hold: this.stats, build: this.b.stats, pay: this.pay.stats }; }

  private free() { const r = this.r; return !this.off && !r._precompilationState && !r._currentRenderContext && !r._isDeviceLost && !!this.env.within; }

  private fail(e: unknown) { this.off = true; this.todo = []; this.pay.drop(); console.warn('[exitwarm] off', e); }

  private join() {
    if (this.joined) return;
    this.joined = true;
    const P: Any = pacingOf(this.r);
    P?.follow?.(() => this.tick());
  }

  private lingers(home: Any) { return !!home && doorexpo.on.door; }

  private gather() {
    const home = homeOf(this.ctx.scene);
    if (!home && !this.fresh) { this.todo = []; return; }
    let list = wanted(this.ctx, { home, fresh: this.fresh, lingers: this.lingers(home), crowds: exitwarm.crowds ?? [] });
    if (home && tripcalm.widens?.() && tripcalm.widen) {
      const own = new Set(list.map((w) => w.m));
      list = tripcalm.widen(list, home);
      this.extra = list.filter((w) => !own.has(w.m));
    }
    this.todo = list.filter((w) => (w.inside ? this.done.in : this.done.out).get(w.m) !== w.m.material);
  }

  private viewOf(inside: boolean): IndoorView | null {
    if (inside) return indoorView.view?.(this.r) ?? null;
    this.view ??= learn(this.r, this.ctx.scene, this.ctx.camera, this.env.movers.target);
    if (!this.view) throw new Error('no outdoor view');
    return this.view;
  }

  private gone: ((rank: number) => boolean) | null = null;
  private extra: Want[] = [];
  private spared = new WeakSet<object>();

  private found = (p: Any, rank: number) => {
    if (this.off || this.shared?.known(p)) return;
    if (this.gone?.(rank)) { if (this.b.made(p)) this.spared.add(p); return; }
    if (this.spared.has(p)) {
      if (!tripcalm.drives?.()) return;
      this.spared.delete(p);
    }
    const f = this.shared ? this.b.fit(p) ?? this.shared.fit(p) : this.b.made(p) ? this.b.fit(p) : null;
    if (f) this.pay.want(p, codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), f, rank);
  };

  private make(make: (m: Any, tag: number) => boolean, w: Want) {
    const host = under.get(w.m);
    if (!host) return make(w.m, w.rank);
    let top = w.m;
    while (top.parent) top = top.parent;
    let up = host;
    while (up.parent) up = up.parent;
    if (up !== this.ctx.scene || top === up) return make(w.m, w.rank);
    top.parent = host;
    try { return make(w.m, w.rank); } finally { top.parent = null; }
  }

  private build(until: number, most: number, one: boolean): boolean {
    let any = false;
    while (this.todo.length && this.b.flight.size < most) {
      const inside = this.todo[0].inside;
      const run = () => {
        const v = this.viewOf(inside);
        if (!v) { this.todo = this.todo.filter((w) => w.inside !== inside); return; }
        const done = inside ? this.done.in : this.done.out;
        this.b.within(v, this.found, (make) => {
          while (this.todo.length && this.todo[0].inside === inside) {
            const w = this.todo.shift()!;
            done.set(w.m, w.m.material);
            if (this.make(make, w)) { any = true; if (one || this.b.flight.size >= most) return; }
            if (performance.now() > until) return;
          }
        });
      };
      if (inside) indoors(this.env, run); else outdoors(this.ctx, this.env, run);
      if ((one && any) || performance.now() > until) break;
    }
    return any;
  }

  hold(ms: number, hidden: () => boolean = () => true): Promise<void> | undefined {
    this.join();
    if (!this.env.within) { this.fresh = false; return undefined; }
    if (this.holding || !this.free()) return undefined;
    try { this.gather(); } catch (e) { this.fail(e); return undefined; }
    if (!this.todo.length && !this.pay.working) return undefined;
    return this.work(ms, hidden);
  }

  ahead(like: Any, going: () => boolean): void {
    this.join();
    if (this.holding || !this.free() || !going()) return;
    try {
      const list = wanted(this.ctx, { home: like, fresh: false, lingers: this.lingers(like), crowds: [] });
      this.todo = list.filter((w) => (w.inside ? this.done.in : this.done.out).get(w.m) !== w.m.material);
    } catch (e) { this.fail(e); return; }
    if (!this.todo.length) return;
    this.early = this.work(AHEAD, going).finally(() => { this.todo = []; this.early = null; });
  }
  private early: Promise<void> | null = null;

  holdAfter(ms: number, hidden: () => boolean): Promise<void> | undefined {
    if (!this.early) return this.hold(ms, hidden);
    const t0 = performance.now();
    this.todo = [];
    return Promise.race([this.early, nap(ms)]).then(() => {
      const left = ms - (performance.now() - t0);
      return !this.early && left > 0 && hidden() ? this.hold(left, hidden) : undefined;
    });
  }

  private async work(ms: number, hidden: () => boolean) {
    const t0 = performance.now(), end = t0 + ms;
    this.holding = true; this.stats.holds++;
    try {
      while (this.env.within && !this.off && hidden() && performance.now() < end) {
        if (this.free() && this.todo.length) this.build(performance.now() + TURN, HURRY, false);
        const paid = this.pay.tick('covered');
        if (!this.todo.length && !this.b.flight.size && !paid) break;
        if (this.todo.length && this.b.flight.size < HURRY) await nap(0);
        else await Promise.race([paid ?? Promise.race(this.b.flight), nap(Math.max(0, Math.min(100, end - performance.now())))]).catch(() => {});
      }
      if (this.todo.length || this.pay.working) this.stats.late++;
    } catch (e) { this.fail(e); } finally {
      this.holding = false;
      this.stats.waitMs += Math.round(performance.now() - t0);
      this.calm = 0;
    }
  }

  get way(): WayOut {
    const pay = this.pay, self = this;
    const safely = <T>(f: () => T, or: T): T => { if (this.off) return or; try { return f(); } catch (e) { this.fail(e); return or; } };
    return {
      look: () => safely(() => { self.join(); if (self.holding || !self.free()) return false; if (tripcalm.widens?.()) self.gone = null; self.gather(); return true; }, false),
      push: (ms) => safely(() => {
        if (self.holding) return;
        if (self.free() && self.todo.length) self.build(performance.now() + ms, DRIVEN, false);
        void pay.tick('covered', true);
      }, undefined),
      get busy() { return self.holding; },
      owes: () => !self.off && (self.todo.length > 0 || self.b.flight.size > 0 || pay.working),
      get flying() { return pay.flying; },
      drop: (which) => {
        if (!self.holding) self.todo = self.todo.filter((w) => !which(w.rank));
        self.gone = which;
        const gone = pay.drop(which);
        for (const p of gone) if (self.b.made(p)) self.spared.add(p);
        if (gone.length || self.b.flight.size) for (const w of self.extra) if (which(w.rank)) (w.inside ? self.done.in : self.done.out).delete(w.m);
      },
      owe: (p, chars, fit, rank) => { if (!self.off && !self.shared?.known(p)) pay.want(p, chars, fit, rank); },
    };
  }

  private last = 0;
  private tick() {
    const now = performance.now(), dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.off || this.holding || (this.env.within && tripcalm.drives?.())) return;
    if (!this.env.within) {
      this.fresh = false;
      if (this.todo.length || this.pay.working) { this.todo = []; this.pay.drop(); this.done = { out: new WeakMap(), in: new WeakMap() }; }
      this.calm = 0; this.look = 0; this.looks = 0;
      return;
    }
    const P: Any = this.ctx.services.player;
    if (!P || this.ctx.state?.paused || !this.free()) return;
    try {
      this.calm += dt;
      if (this.calm < SETTLE && this.env.inside) return;
      if (this.env.inside && (this.look -= dt) <= 0 && !this.todo.length) { this.look = this.looks++ < 4 ? LOOK : LOOK * 5; this.gather(); }
      const yaw = P.cameraYaw ?? 0, moving = (P.velocity?.lengthSq?.() ?? 0) > 0.25 || Math.abs(yaw - this.yaw) > 0.002;
      this.yaw = yaw; this.still = moving ? 0 : this.still + dt;
      const m: Moment = covered() ? 'covered' : !this.env.inside ? 'leave' : this.still > 0.3 ? 'rest' : 'move';
      void this.pay.tick(m);
      if (!this.todo.length || now < this.next || m === 'leave') return;
      const built = this.build(now + SLICE, CALM, true);
      if (built) { const [ease, least] = EASE[m === 'move' ? 'move' : 'rest']; this.next = performance.now() + Math.max(least, (performance.now() - now) * ease); }
    } catch (e) { this.fail(e); }
  }
}
