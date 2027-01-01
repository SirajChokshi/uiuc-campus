import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { Builder, buildable, learn } from './exitwarm-build.ts';
import { bodyOf, under } from './exitwarm-find.ts';
import { Payer } from './exitwarm-pay.ts';

const FLIGHT = 3, LOOK = 5, SLICE = 3;
export const BOOT = 400;

export class BodyAhead {
  private ctx: Ctx;
  private b: Builder;
  private pay: Payer;
  private view: IndoorView | null = null;
  private done = new WeakMap<object, object>();
  private ready = new WeakMap<object, object>();
  private todo: Any[] = [];
  private frames = 0;
  private off = false;

  static of(ctx: Ctx, shared: boolean) {
    const env: Any = ctx.services.env;
    return env?.movers?.target && buildable(ctx.renderer) ? new BodyAhead(ctx, shared) : null;
  }

  private constructor(ctx: Ctx, shared: boolean) {
    this.ctx = ctx;
    const r: Any = ctx.renderer;
    this.b = new Builder(r, ctx.scene, ctx.camera);
    this.pay = new Payer(r.backend, shared ? ledger : null);
  }

  get stats() { return { ...this.b.stats, paid: this.pay.stats.bound }; }

  has(m: Any) { return this.ready.get(m) === m.material && !this.b.flight.size; }

  async boot(drew: (o: object) => boolean, ms = BOOT) {
    const end = performance.now() + ms;
    this.frames = 0;
    this.tick(drew, true);
    while (!this.off && performance.now() < end && (this.todo.length || this.b.flight.size || this.pay.working)) {
      await new Promise((ok) => { setTimeout(ok, 4); });
      this.tick(drew, true);
    }
  }

  tick(drew: (o: object) => boolean, covered = false) {
    if (this.off) return;
    const r: Any = this.ctx.renderer, env: Any = this.ctx.services.env;
    if (env.within || r._precompilationState || r._currentRenderContext || r._isDeviceLost) return;
    try {
      void this.pay.tick(covered ? 'covered' : 'leave');
      if (!this.todo.length && (covered || this.frames++ % LOOK === 0)) this.todo = bodyOf(this.ctx).filter((m) => !drew(m) && this.done.get(m) !== m.material);
      if (!this.todo.length || this.b.flight.size >= FLIGHT) return;
      this.view ??= learn(r, this.ctx.scene, this.ctx.camera, env.movers.target);
      if (!this.view) { this.off = true; return; }
      const end = performance.now() + (covered ? 25 : SLICE);
      this.b.within(this.view, (p) => {
        const f = this.b.made(p) ? this.b.fit(p) : undefined;
        if (f) this.pay.want(p, codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), f, 0);
      }, (make) => {
        while (this.todo.length && this.b.flight.size < FLIGHT) {
          const m = this.todo.shift();
          this.done.set(m, m.material);
          if (drew(m)) continue;
          const fresh = this.make(make, m);
          this.ready.set(m, m.material);
          if ((fresh && !covered) || performance.now() > end) break;
        }
      });
    } catch (e) { this.off = true; console.warn('[steady-pipes] body shaders ahead are off', e); }
  }

  private make(make: (m: Any, tag: number) => boolean, m: Any) {
    const host = under.get(m);
    let top = m;
    while (top.parent) top = top.parent;
    if (!host || top === this.ctx.scene) return make(m, 0);
    top.parent = host;
    try { return make(m, 0); } finally { top.parent = null; }
  }
}
