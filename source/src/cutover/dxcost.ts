import { dx } from '../core/dx-sim9.ts';
import { exitview } from '../core/exitview.ts';
import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { door } from './door.ts';
import { doorprep } from './doorprep.ts';
import { ledger } from './doorprep-binds.ts';
import { needs, wayOut, type Need, type Out } from './dxcost-find.ts';
import { Pay, type When } from './dxcost-pay.ts';
import { Builder, buildable, indoors, learn, outdoors } from './exitwarm-build.ts';




export const part = dx('cost');

const SETTLE = 0.5, LOOK = 0.6, IDLE = 1.5;
const SLICE = 0.7, FLIGHT = 2;
const EASE = { rest: [3, 60], move: [5, 100], leave: [3, 60] } as const;
const CLEAR = 0.4;
const BUILDS = 14;
const AFTER = 3;
const GONE = 12;
const AGAIN = 30;

const inbind = (): Any => (globalThis as Any).__inbind;
const genc = () => (globalThis as Any).__dx?.genc?.on === true;

export class Exit {
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private b: { out: Builder; in: Builder; twin: Builder };
  private pay: Pay;
  private view: IndoorView | null = null;
  private seen = 0;
  private space: string | null = null;
  private todo: Need[] = [];
  private done = new Set<string>();
  private looks = 0;
  private near = false;
  private flying = new Map<Any, number>();
  private built = 0;
  private of: unknown = null;
  private came = { x: 0, z: 0 };
  private way: Out | null = null;
  private calm = 0;
  private look = 0;
  private next = 0;
  private last = 0;
  private yaw = 0;
  private still = 0;
  private off = false;
  private left = 0;
  private spent = 0;
  private frames = 0;
  private worst = 0;
  private held = 0;
  private hook: unknown = null;
  private stats = part.stats;

  static of(ctx: Ctx): Exit | null {
    const env: Any = ctx.services.env, r: Any = ctx.renderer;
    if (!env?.movers?.target || typeof env.cross !== 'function' || !buildable(r)) return null;
    return new Exit(ctx, env);
  }

  private constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer;
    const make = () => new Builder(this.r, ctx.scene, ctx.camera);
    this.b = { out: make(), in: make(), twin: make() };
    this.pay = new Pay(this.r.backend, {
      known: (p) => this.known(p),
      mark: (p) => { ledger.mark(p); inbind()?.q?.drew?.(p); },
      busy: () => ledger.busy,
    });
    this.watch();
    this.hold();
    this.stats.on = 1;
  }

  private known(p: Any) { return ledger.known(p) && !inbind()?.q?.owed?.(p); }

  private fail(e: unknown) { this.off = true; this.drop(); this.stats.off = 1; console.warn('[dxcost] off', e); }

  private watch() {
    const r = this.r, list = r._renderObjects, { scene, camera } = this.ctx, env = this.env, self = this;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (part.on && !env.within && cam === camera && s === scene && pass === null && items.length && r._precompilationState == null && !s.overrideMaterial
        && r._renderTarget === env.movers.target && r._currentRenderObjectFunction === r.renderObject && self.seen-- <= 0) {
        self.seen = AGAIN;
        self.space = r._currentRenderContext?.textures?.[0]?.colorSpace ?? null;
        self.view = { state: r._getPrecompilationState(), lights, lamps: r._renderLists.get(s, cam, r.lighting).lightsArray.slice(), clip: items[0].clippingContext ?? r._currentRenderContext?.clippingContext ?? null };
      }
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private clearing() {
    if (!this.left || !part.on || this.off || !this.way) return false;
    if (this.env.within) { this.left = performance.now(); return true; }
    const P: Any = this.ctx.services.player, x = this.way.x - P.position.x, z = this.way.z - P.position.z, d = Math.hypot(x, z);
    const v = P.velocity, speed = v ? Math.hypot(v.x, v.z) : 0, t = performance.now() - this.left;
    if (t > AFTER * 1000 || d > GONE || (t > 500 && speed > 0.5 && (v.x * x + v.z * z) / (speed * d) > 0.6 && d > 1)) { this.left = 0; return false; }
    return true;
  }

  private hold() {
    const P = this.env.ahead, tick = P?.tick, self = this;
    if (typeof tick !== 'function' || tick === this.hook) return;
    this.hook = P.tick = function (dt: number) {
      if (!self.env.within && P.stage >= 4 && self.clearing()) { self.stats.held = ++self.held; return; }
      return tick.call(this, dt);
    };
  }

  private drop() {
    this.todo = []; this.flying.clear(); this.pay.drop();
    this.done.clear(); this.looks = 0; this.near = false;
    this.calm = 0; this.look = 0; this.of = null; this.built = this.builds();
  }

  private free() { const r = this.r; return !r._precompilationState && !r._currentRenderContext && !r._isDeviceLost && !this.env.lending; }

  tick() {
    const now = performance.now(), dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.off) return;
    const S: Any = this.ctx.services, I = S.interiors, env = this.env, P = S.player;
    if (!part.on) { if (this.of) this.drop(); this.left = 0; return; }
    const inside = !!env.within && !!env.inside && !!I?.inside && !I.hero && !S.homes?.current;
    if (!inside) {
      if (this.of) { this.drop(); this.hold(); this.left = now; this.seen = 0; this.report(); }
      else if (this.left && env.within) this.left = now;
      return;
    }
    if (!P || this.ctx.state?.paused || !this.free() || !cut.notes.doorprep) return;
    try {
      if (this.of !== I.floor) { this.drop(); this.of = I.floor; this.left = 0; this.came = { x: P.position.x, z: P.position.z }; }
      this.calm += dt;
      if (this.calm < SETTLE || env.ahead?.drawn === false) return;
      const yaw = P.cameraYaw ?? 0, moving = (P.velocity?.lengthSq?.() ?? 0) > 0.25 || Math.abs(yaw - this.yaw) > 0.002;
      this.yaw = yaw; this.still = moving ? 0 : this.still + dt;
      const heading = exitview.near && Number.isFinite(exitview.due);
      const when: When = heading ? 'leave' : this.still > 0.2 ? 'rest' : 'move';
      if (heading && exitview.due < CLEAR) return;
      if (exitview.near && exitview.far < 1.5 && moving) return;
      const v = door.view;
      if (v?.live && v.eye === 'outside') return;
      if (exitview.near && !this.near) this.look = 0;
      this.near = exitview.near;
      if ((this.look -= dt) <= 0 && !this.todo.length) { this.gather(); return this.count(now); }
      this.pay.tick(when);
      if (this.todo.length && now >= this.next && this.pay.stats.left < 4 && !this.pay.busy) {
        const t0 = performance.now(), built = this.build(t0 + SLICE), took = performance.now() - t0, [ease, least] = EASE[when];
        this.next = performance.now() + (built ? Math.max(least, took * ease) : took * ease);
      }
      this.count(now);
    } catch (e) { this.fail(e); }
  }

  private count(from: number) {
    const took = performance.now() - from;
    this.spent += took; this.frames++; this.worst = Math.max(this.worst, took);
    this.report();
  }

  private gather() {
    const way = wayOut(this.ctx, this.came);
    if (this.way && Math.hypot(way.x - this.way.x, way.z - this.way.z) > 3) this.looks = 0;
    this.way = way;
    this.todo = needs(this.ctx, this.env, way, genc()).filter((w) => !this.done.has(w.key));
    this.look = this.looks++ < 3 || this.todo.length ? LOOK : IDLE;
    for (const [p, k] of this.flying) { if (this.known(p)) this.flying.delete(p); else this.found(p, k); }
  }

  private found = (p: Any, rank: number) => {
    if (this.off || !this.of || this.known(p)) return;
    const f = this.b.out.fit(p) ?? this.b.in.fit(p) ?? this.b.twin.fit(p) ?? ledger.fit(p) ?? inbind()?.q?.owed?.(p);
    if (f) { this.flying.delete(p); this.pay.want(p, codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), f, Math.round(rank)); }
    else if (this.flying.size < 40) this.flying.set(p, rank);
  };

  private make(make: (m: Any, tag: number) => boolean, w: Need) {
    const m = w.m;
    let top = m;
    while (top.parent) top = top.parent;
    if (top !== this.ctx.scene) return false;
    if (!m.isInstancedMesh || m.count > 0) return make(m, w.rank);
    m.count = 1;
    try { return make(m, w.rank); } finally { m.count = 0; }
  }

  private build(until: number): boolean {
    if (this.b.out.flight.size + this.b.in.flight.size + this.b.twin.flight.size >= FLIGHT) return false;
    if (this.builds() - this.built >= BUILDS) { this.todo = []; this.look = 1e9; return false; }
    const before = this.builds();
    const inside = this.todo[0].inside;
    let any = false;
    const run = (b: Builder, v: IndoorView, stop?: () => boolean) => {
      b.within(v, this.found, (make) => {
        while (this.todo.length && this.todo[0].inside === inside) {
          const w = this.todo[0];
          if (stop?.()) return;
          this.todo.shift();
          this.done.add(w.key);
          if (this.make(make, w)) { any = true; return; }
          if (performance.now() > until) return;
        }
      });
    };
    if (!inside) {
      outdoors(this.ctx, this.env, () => {
        this.view ??= learn(this.r, this.ctx.scene, this.ctx.camera, this.env.movers.target);
        if (!this.view) throw new Error('no outdoor view');
        const t = this.view.state.renderContext?.textures?.[0], was = t?.colorSpace;
        if (t && this.space !== null) t.colorSpace = this.space;
        try { run(this.b.out, this.view); } finally { if (t) t.colorSpace = was; }
      });
      return any && this.builds() > before;
    }
    const v = doorprep.view() ?? indoorView.view?.(this.r);
    if (!v) { this.todo = this.todo.filter((w) => !w.inside); return false; }
    const feat = this.env.host?.shared?.infeat, twin: IndoorView | null = feat?.twin?.(v) ?? null;
    const inner = (w: Need) => !!twin && this.make((m) => feat.baker.ahead(m, m.material, v.lights) === twin.lights, w);
    indoors(this.env, () => {
      const first = inner(this.todo[0]);
      if (first) run(this.b.twin, twin!, () => !inner(this.todo[0]));
      else run(this.b.in, v, () => inner(this.todo[0]));
    });
    return any && this.builds() > before;
  }

  private builds() { const B = this.b; return B.out.stats.built + B.in.stats.built + B.twin.stats.built; }

  private report() {
    const S = this.stats, B = this.b, P = this.pay.stats;
    S.built = this.builds();
    S.made = B.out.stats.made + B.in.stats.made + B.twin.stats.made;
    S.paid = P.bound; S.paidK = P.k; S.left = P.left; S.todo = this.todo.length;
    S.payWorst = P.worst;
    S.cpu = Math.round((this.spent / Math.max(1, this.frames)) * 100) / 100;
    S.cpuWorst = Math.round(this.worst); S.cpuMs = Math.round(this.spent);
  }
}
