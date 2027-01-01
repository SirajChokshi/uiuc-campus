import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { pacingOf } from '../core/pipelines.ts';
import { startupFor } from '../core/startup.ts';
import { binder, followBinder } from './stall-limit.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import type { Chosen, Enclosed, InbindApi } from './inbind-api.ts';
import { Maker, buildable, drawable } from './inbind-build.ts';
import { deepen, keepDepth } from './inbind-depth.ts';
import { Doors, type Door } from './inbind-door.ts';
import { followStock, ofFloor, routeFloor } from './inbind-floor.ts';
import { prepareHomes, type Homes } from './inbind-homes.ts';
import { Kernels } from './inbind-kernels.ts';
import { Beside, others, rejoin, type Others } from './inbind-peer.ts';
import { Folk, seldom } from './inbind-people.ts';
import { ALWAYS, BODY, MAYBE, NEXT, Queue, USUAL, drivable, type Due } from './inbind-queue.ts';



const CLOSE = 8, BRISK = 4.5;
const HEAD_START = 1;
const RESUME = 0.5, CALM = 1.5;

export class Inbind {
  readonly stats: Record<string, number> = { on: 0, stage: 0, leftK: 0, built: 0, buildMs: 0, buildWorst: 0 };
  private ctx: Ctx;
  private env: Any;
  private P: Any;
  private r: Any;
  private off: Set<string>;
  private q: Queue | null = null;
  private maker: Maker | null = null;
  private folk: Folk | null = null;
  private doors: Doors | null = null;
  private look = 0;
  private staged = false;
  private failed = false;
  private others: Others;
  private beside: Beside | null = null;
  private B: Any = null;
  private depth: { mended: number } | null = null;
  private floor: { routed: number } | null = null;
  private resting = -1;
  private kernels: Kernels | null = null;
  private homes: Homes | null = null;

  static start(ctx: Ctx, off: Set<string>) {
    const env: Any = ctx.services.env, P = env?.ahead, r: Any = ctx.renderer;
    if (!P || typeof P.tick !== 'function' || typeof P.left !== 'function' || typeof P.calm !== 'number' || !buildable(r) || typeof r._pipelines.updateForRender !== 'function') return null;
    return new Inbind(ctx, env, P, off);
  }

  private constructor(ctx: Ctx, env: Any, P: Any, off: Set<string>) {
    this.ctx = ctx; this.env = env; this.P = P; this.r = ctx.renderer; this.off = off; this.others = others();
    const tick = P.tick, left = P.left, shown = P.shown, self = this;
    if (P.stage === 0 && P.calm === 0) P.calm = HEAD_START;
    P.tick = function (dt: number) {
      if (self.resting >= 0 && (self.resting += dt) >= RESUME) { self.resting = -1; P.calm = Math.max(P.calm, CALM); }
      tick.call(P, dt);
      if (self.failed) return;
      try { self.tick(dt); } catch (e) { self.fail(e); }
    };
    if (typeof shown === 'function') P.shown = function () {
      if (!P.drawn && self.q) { const I: Any = (ctx.services as Any).interiors; self.q.visit(I?.hero ? 'authored' : I?.inside ? 'generated' : self.doors?.door?.kind); }
      return shown.call(P);
    };
    const furnish = env.furnish;
    if (typeof furnish === 'function') env.furnish = function () {
      const rig = furnish.apply(env, arguments);
      if (rig?.ahead?.binds && !self.q && !self.failed) { try { self.attach(rig.ahead); } catch (e) { self.fail(e); } }
      return rig;
    };
    if (!off.has('-homes')) this.homes = prepareHomes(ctx, env, () => (this.failed ? null : this.q));
    P.left = function () {
      left.call(P);
      try { self.left(); } catch (e) { self.fail(e); }
    };
  }

  private fail(e: unknown) {
    this.failed = true; this.stats.on = -1;
    console.warn('[inbind] preparation off', e);
  }

  private attach(A: Any) {
    const B = A.binds;
    if (!this.depth && !this.off.has('-depth')) {
      this.depth = keepDepth(this.r, () => A.post?.graph?.pass?.renderTarget);
      const st = A.view?.state;
      if (st && deepen(st.renderContext, st.renderTarget)) this.depth.mended++;
    }
    if (!drivable(B)) { this.failed = true; return; }
    this.B = B;
    rejoin(this.others.prep, B, () => { for (const k of ['tick', 'want', 'owes', 'drain', 'send']) delete B[k]; }, () => { this.q = new Queue(B, this.r, codeLength); });
    const q = this.q!, maker = (this.maker = new Maker(this.ctx, A, q));
    q.settle();
    const effects = !this.off.has('-effects');
    maker.spared = (root, m) => (root === 'squirrels' && !!cut.notes.wildlifeStreet?.on) || (effects && seldom(root, m));
    this.doors = new Doors(this.ctx, maker, q);
    q.housed = () => !!this.env.within;
    const pace: Any = pacingOf(this.r);
    if (typeof pace?.flight === 'number') q.compiling = () => pace.flight > 0;
    q.covers = !this.off.has('-cover');
    q.takes = !this.off.has('-take');
    q.arrived = () => (this.ctx.services as Any).interiors?.hero?.got?.group ?? null;
    if (!this.off.has('-kernels')) this.kernels = new Kernels(() => !B.busy && !this.beside?.flying);
    this.ctx.events.on('interior:enter', () => this.kernels?.rush());
    const pipes = this.r._pipelines, get = pipes.getForRender, self = this;
    pipes.getForRender = function (ro: Any, promises?: Any) {
      const p = get.call(this, ro, promises ?? null);
      if (promises && B.on && q.now === null && p) {
        q.learn(ro.initialCacheKey, p);
        if (B.rank <= 1) q.need(p);
        else if (B.kind === 'generated' && ofFloor(ro.object)) q.want(p, NEXT);
      }
      return p;
    };
    const stock = (this.ctx.services as Any).interiors?.stock;
    followStock(this.r, stock, B, (p) => q.want(p, NEXT));
    this.floor = routeFloor(this.ctx, this.env, B);
    if (!this.off.has('-stage')) this.watchStage(q);
    try { followBinder(q, B); } catch (e) { binder.failed(e); }
    this.stats.on = 1;
  }

  private join() {
    const P = this.P, A = P.rig?.ahead;
    if (!A?.binds) return false;
    if (!this.q) this.attach(A);
    if (!this.q || this.B !== A.binds) return false;
    if (!this.folk && !this.off.has('-people') && P.people) {
      this.folk = new Folk(this.ctx, this.maker!, this.q);
      this.folk.effects = !this.off.has('-effects');
      P.people.tick = () => false;
      const E = this.second ?? this.enclosed();
      if (E) this.enclose(E);
    }
    return true;
  }

  private second: Enclosed | null = null;
  private enclose(E: Enclosed) {
    this.folk!.enclosed = E;
    this.q!.widen();
  }

  private enclosed(): Enclosed | null {
    const F = this.env.host?.shared?.infeat, E = F?.people, lights = F?.lists?.inside;
    if (!E || !lights || typeof E.takes !== 'function' || typeof E.tick !== 'function') return null;
    if ('lent' in F) F.lent = true; else E.tick = () => {};
    return { lights, takes: (m) => !!E.takes(m) };
  }

  private tick(dt: number) {
    const c = this.ctx, pl = c.services.player, P = this.P, r = this.r;
    if (!pl || pl.mode !== 'foot' || pl.vehicle || c.state?.paused || r._precompilationState || r._isDeviceLost || startupFor(c).pending) return;
    if (!this.joined && !(this.joined = this.join())) return;
    if (!this.maker!.ready) return;
    if (!this.beside && this.others.ahead?.host) this.beside = Beside.of(this.others, this.q!, r);
    const D = this.doors!, still = P.still > 0.5;
    if ((this.look -= dt) <= 0) {
      this.look = 0.5;
      const F = this.folk, W = this.beside?.on ? this.beside : null, body = !this.off.has('-body'), old = W && !W.picks ? W : null;
      const walks = this.off.has('-ahead') ? old : W;
      if (walks && !old && body && F && !this.roomed) { this.roomed = true; this.q!.widen(BODY); }
      D.toward = W?.toward ?? null;
      D.look();
      if (F) {
        if (body && (D.door?.roomy || (walks && D.door?.hero))) F.showBody();
        else if (body && walks && !F.sampling) F.showBody(USUAL);
        if (D.door?.kind === 'generated') F.enclose(true, body && D.door.roomy);
        else if (!F.sampling && P.stage >= 4) F.enclose(false, false);
        if (old?.coming) for (const p of F.wanted(body)) old.give(p, true);
      }
      W?.relay();
      if (this.kernels && (P.stage >= 4 || D.door)) this.kernels.begin();
      this.report();
    }
    const near = !!D.door, W = this.beside?.on ? this.beside : null;
    this.q!.hold = D.expects; this.q!.waiting = !!this.folk?.sampling;
    this.q!.moment = !near ? 'rest' : still ? 'door' : this.nearing(D.door!) ? 'walk' : 'stroll';
    if (!this.staged && !this.off.has('-stage') && (P.stage >= 4 || near)) { this.staged = true; this.stage(); return; }
    if (!this.off.has('-room') && !W?.tends) D.tick();
    this.folk?.tick(still, near);
  }
  private joined = false;
  private roomed = false;

  private nearing(d: Door) {
    const { position: p, velocity: v } = this.ctx.services.player, x = d.x - p.x, z = d.z - p.z, far = Math.hypot(x, z), speed = v ? Math.hypot(v.x, v.z) : 0;
    if (far > CLOSE || speed > BRISK) return false;
    return speed < 0.5 || far < 2.5 || (v.x * x + v.z * z) / (speed * far) > 0.6;
  }

  private watchStage(q: Queue) {
    const X: Any = (this.ctx.services as Any).portals;
    if (!X || X.stage || typeof X.nearing !== 'function') { this.staged = true; return; }
    const be = this.r.backend, make = be.createRenderPipeline;
    let on = true;
    const done = () => { if (!on) return; on = false; if (be.createRenderPipeline === hook) be.createRenderPipeline = make; };
    const self = this;
    const hook = function (this: Any, ro: Any, promises: Any) {
      const n = promises?.length ?? 0;
      make.call(this, ro, promises);
      if (on && X.stage && ro.object === X.stage.quad) { if (promises && promises.length > n) q.take(ro, promises[promises.length - 1], self.beside?.on ? USUAL : ALWAYS); done(); }
    };
    be.createRenderPipeline = hook;
  }

  private stage() {
    const X: Any = (this.ctx.services as Any).portals;
    if (!X || X.broken || X.trip) return;
    if (!X.stage) {
      const nearing = X.nearing;
      X.nearing = () => true;
      try { X.update(0); } finally { delete X.nearing; if (X.nearing !== nearing) X.nearing = nearing; }
    }
    this.stats.stage = X.stage ? 1 : 0;
  }

  readonly api: InbindApi = ((self: Inbind): InbindApi => {
    const out = (o: Due | undefined): Chosen | null => (o ? { p: o.p, chars: o.chars, order: o.ib ?? MAYBE, ...(o.kind ? { kind: o.kind as Chosen['kind'] } : {}) } : null);
    return {
      get ready() { return !self.failed && !!self.maker?.ready; },
      get rooms() { return !self.off.has('-room'); },
      get hero() { return self.doors?.hero ?? null; },
      chosen(order = USUAL, hero) {
        if (self.failed || !self.q) return [];
        const other = hero !== undefined && (!hero || hero !== this.hero);
        return self.q.pending(order).filter((o) => !(other && (o.ib === NEXT || o.kind === 'generated'))).map((o) => out(o)!);
      },
      owed: (p) => out(self.q?.owed(p)),
      owedBy: (gpu) => out(self.q?.owedBy(gpu)),
      pipelines(m, generated = false) {
        if (!this.ready || !m || !drawable(m, self.ctx.camera)) return [];
        const E = generated ? self.folk?.enclosed : null;
        try { const lights = E?.takes(m.material) ? E.lights : undefined; return self.maker!.within(MAYBE, lights ? 'generated' : undefined, (one) => one(m), lights); } catch (e) { self.fail(e); return []; }
      },
      enclose(second) {
        if (self.failed || self.off.has('-people') || !second?.lights || typeof second.takes !== 'function') return false;
        self.second = second;
        if (self.folk) self.enclose(second);
        return true;
      },
      get encloses() { return !self.failed && !!(self.folk?.enclosed ?? self.second); },
      spare: () => self.q?.spare ?? 0,
    };
  })(this);

  prune() { this.doors?.prune(); }

  private left() { this.look = 0; this.resting = this.P.stage >= 4 && this.P.calm < 0 ? 0 : -1; }

  private report() {
    const S = this.stats, M = this.maker!.stats;
    this.q!.count();
    if (this.beside) S.handed = this.beside.stats.handed;
    if (this.depth) S.mended = this.depth.mended;
    if (this.floor?.routed) S.routed = this.floor.routed;
    if (this.homes) { this.homes.count(); Object.assign(S, this.homes.stats); }
    if (this.kernels?.stats.kernels) Object.assign(S, this.kernels.stats);
    for (const [k, v] of Object.entries(this.q!.stats)) S[k] = Math.round(v);
    Object.assign(S, this.folk?.stats, { rooms: this.doors!.stats.rooms, roomBuilt: this.doors!.stats.built, leftK: Math.round(this.q!.left() / 1000), built: M.built, buildMs: Math.round(M.ms), buildWorst: Math.round(M.worst) });
  }
}
