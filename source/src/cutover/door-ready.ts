import { buildParts } from '../modules/render/door-parts.ts';
import { warmStore } from './door-kernel.ts';
import { Paced } from './door-pace.ts';
import * as THREE from 'three/webgpu';
import { latecomers, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { doorExt, type TargetHold } from './door-ext.ts';
import { ledger, type Binds } from './doorprep-binds.ts';
import { Shadows, type ShadowView } from './door-shadow.ts';


export interface PrepareOptions {
  hurry?: boolean;
  targets?: boolean;
}

export interface Hold {
  readonly ready: Promise<boolean>;
  hurry(): void;
  release(): void;
}

export type State = 'off' | 'idle' | 'preparing' | 'ready' | 'drawing';

export interface Room {
  readonly view: IndoorView | null;
  readonly target: THREE.RenderTarget;
  readonly fx: { names: string[]; features: Any[] };
  readonly host: Any;
  readonly sun: Any;
  readonly post: Any;
  readonly lighting: Any;
  readonly env: Any;
  readonly shadow: ShadowView | null;
  within<T>(fn: () => T): T;
  noting(on: boolean): void;
  readonly binds: Binds;
}

const SLICE = 4, HURRIED = 8, GRACE = 3;

interface Held { hurry: boolean; targets: boolean; done: ((ok: boolean) => void) | null; lent: TargetHold | null; lentUp: boolean }

const size = new THREE.Vector2();

export class Keeper {
  readonly stats = { prepMs: 0, prepWorst: 0, prepSteps: 0, woken: 0, targetMB: 0 };
  fitted: ((t: THREE.RenderTarget) => Promise<unknown> | void) | null = null;
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private holds = new Set<Held>();
  private told = new Set<(r: Room) => void>();
  private rig: Any = null;
  private made: Room | null = null;
  private sleep: (() => void) | null = null;
  private owed = false;
  private up = false;
  private queue: (() => void)[] | null = null;
  private waiting = false;
  private failed = false;
  private idle = 0;
  private lent = false;
  private shadows: Shadows | null = null;
  private outer = false;
  private warm: Promise<void> | null = null;
  private paced: Paced | null = null;
  private parts: Generator<void, void, void> | null | undefined;

  constructor(ctx: Ctx, env: Any) { this.ctx = ctx; this.env = env; this.r = ctx.renderer; }

  get busy() { return this.holds.size > 0 || this.up || this.owed; }
  get held() { return this.holds.size > 0 || this.waiting; }

  get state(): State {
    if (this.failed) return 'off';
    if (this.env.within) return 'drawing';
    for (const h of this.holds) if (h.done) return 'preparing';
    return this.holds.size ? 'ready' : 'idle';
  }

  get drawable() { return !!this.rig && (this.up || !!this.env.within); }

  hold(o: PrepareOptions = {}): Hold {
    let done!: (ok: boolean) => void;
    const ready = new Promise<boolean>((ok) => (done = ok));
    const h: Held = { hurry: !!o.hurry, targets: o.targets !== false, done, lent: null, lentUp: false };
    if (this.failed) done(false);
    else {
      if (h.targets && doorExt.targets) {
        h.lent = doorExt.targets({ ...o });
        void h.lent.ready.then((ok) => { if (!this.holds.has(h)) return; if (ok) { h.lentUp = true; this.settle(); } else { this.holds.delete(h); h.done?.(false); h.done = null; } });
      }
      this.holds.add(h); this.idle = 0; this.settle();
    }
    return {
      ready,
      hurry: () => { h.hurry = true; h.lent?.hurry?.(); },
      release: () => { if (!this.holds.delete(h)) return; h.lent?.release(); h.done?.(false); h.done = null; },
    };
  }

  room(): Room | null { this.adopt(); return this.made; }

  onRoom(fn: (r: Room) => void) {
    this.told.add(fn);
    if (this.room()) fn(this.made!);
    return () => { this.told.delete(fn); };
  }

  private get wantsTargets() { for (const h of this.holds) if (h.targets) return true; return false; }

  private adopt() {
    const rig = this.env.indoor;
    if (!rig || rig === this.rig) return;
    this.rig = rig;
    const sleep = (this.sleep = rig.sleep.bind(rig)), wake = rig.wake.bind(rig);
    this.outer = !!doorExt.targets;
    this.paced = Paced.of(rig);
    this.shadows = new Shadows(this.r, this.ctx.scene, this.ctx.camera, rig.rig);
    if (!this.outer) rig.sleep = () => {
      if (this.holds.size && (this.wantsTargets || !rig.ahead?.over)) {
        if (rig.ahead && this.wantsTargets && !this.queue && this.up) rig.ahead.over = true;
        this.owed = true;
        return;
      }
      this.up = false; this.owed = false; this.queue = null;
      sleep();
    };
    if (!this.outer) rig.wake = () => { wake(); this.up = true; this.queue = null; };
    const env = this.env, self = this, g = rig.rig;
    this.made = {
      get view() { return rig.ahead?.view ?? null; },
      get shadow() { return self.shadows?.view ?? null; },
      get target() { return g.post.graph.pass.renderTarget; },
      get fx() { return g.fx; },
      host: env.host,
      get sun() { return g.sun; },
      get post() { return g.post; },
      get lighting() { return g.lighting; },
      env,
      within: (fn) => self.within(fn),
      noting: (on) => { const b = rig.ahead?.binds; if (b) { b.on = on && !env.within; b.rank = 2; } },
      binds: ledger,
    };
    for (const f of this.told) { try { f(this.made); } catch (e) { console.warn('[door]', e); } }
  }

  private within<T>(fn: () => T): T {
    const env = this.env, g = this.rig.rig;
    if (env.within || this.lent) return fn();
    const { scene } = this.ctx, r = this.r, h = env.host;
    const was = { q: env.q, atmo: env.atmo, sky: env.sky, sun: env.sun, fx: env.fx, post: env.post, envRT: env.envRT, envKey: env.envKey, bakedL: env.bakedL };
    const host = { preset: h.preset, atmo: h.atmo, sky: h.sky, sun: h.sun, post: h.post };
    const lit = r.lighting, fog = scene.fogNode, sky = scene.environment, held = latecomers.held;
    const put = (x: Any) => { env.q = x.q; env.atmo = x.atmo; env.sky = x.sky; env.sun = x.sun; env.fx = x.fx; env.post = x.post; env.envRT = x.envRT; env.envKey = x.envKey; env.bakedL = x.bakedL; };
    put(g);
    Object.assign(h, { preset: g.q, atmo: g.atmo, sky: g.sky, sun: g.sun, post: g.post });
    scene.remove(was.sun.light); scene.add(g.sun.light);
    r.lighting = g.lighting; scene.fogNode = g.fog;
    if (g.envRT) scene.environment = g.envRT.texture;
    this.lent = true;
    try { return fn(); } finally {
      this.lent = false;
      scene.remove(g.sun.light); scene.add(was.sun.light);
      put(was); Object.assign(h, host);
      r.lighting = lit; scene.fogNode = fog; scene.environment = sky;
      latecomers.held = held;
    }
  }

  private settle() {
    const rig = this.rig;
    if (!rig) return;
    const seen = !rig.ahead || !!rig.ahead.view || !!this.env.within;
    for (const h of this.holds) {
      if (!h.done || !seen) continue;
      if (h.targets && !this.env.within && (!this.up || this.waiting)) continue;
      if (h.lent && !h.lentUp) continue;
      const f = h.done; h.done = null; f(true);
    }
  }

  private fail(e: unknown) {
    this.failed = true;
    console.warn('[door] the indoor renderer cannot be prepared', e);
    for (const h of this.holds) { h.lent?.release(); h.done?.(false); h.done = null; }
    this.holds.clear();
  }

  tick(dt: number) {
    const env = this.env, r = this.r;
    this.adopt();
    if (!this.holds.size) {
      if (this.outer) { this.up = false; return; }
      if (!this.owed && !this.up) return;
      if (env.within) { this.idle = 0; return; }
      if ((this.idle += dt) < GRACE || r._currentRenderContext) return;
      this.idle = 0; this.up = this.owed = false; this.queue = null;
      if (!this.rig.ahead || this.rig.ahead.over) this.sleep?.();
      return;
    }
    if (r._precompilationState || r._isDeviceLost || r._currentRenderContext) return;
    if (env.within) { this.settle(); return; }
    let hurry = false, pending = false;
    for (const h of this.holds) { if (h.done) { pending = true; hurry ||= h.hurry; } }
    if (!pending) return;
    const t0 = performance.now();
    try { this.step(t0 + (hurry ? HURRIED : SLICE)); } catch (e) { this.fail(e); return; }
    const took = performance.now() - t0;
    this.stats.prepMs += took; this.stats.prepSteps++; this.stats.prepWorst = Math.max(this.stats.prepWorst, took);
    this.settle();
  }

  private step(until: number) {
    const env = this.env;
    if (!this.rig) {
      if (this.parts === undefined) this.parts = buildParts(this.ctx, env);
      if (this.parts) {
        try { while (!this.parts.next().done) if (performance.now() >= until) return; } catch (e) { console.warn('[door] building the renderer whole', e); }
        this.parts = null;
        if (performance.now() >= until) return;
      }
      if (!env.furnish()) throw new Error('no indoor renderer');
      this.adopt();
      return;
    }
    const rig = this.rig, A = rig.ahead, P = env.ahead;
    if (!rig.rig.envRT) { env.bakeAhead(); return; }
    if (typeof P?.ready === 'function') {
      if (P.stage >= 0 && P.stage < 2) { P.ready(); return; }
    } else {
      if (A && !A.view) { A.learn(); return; }
      if (P && P.stage >= 0 && P.stage < 2) { P.rig = rig; P.stage = 2; }
    }
    if (A && !A.view) { A.learn(); if (!A.view) throw new Error('the indoor view could not be learned'); }
    if (!this.wantsTargets) return;
    if (A && !A.over) {
      if (this.paced) this.paced.run(until);
      else do { A.owed = 0; } while (!rig.prepare(true) && performance.now() < until);
      if (!A.over) return;
      if (P && P.stage === 3) P.stage = 4;
      this.owed = true;
      return;
    }
    if (this.up || this.waiting) return;
    if (this.outer && ![...this.holds].some((h) => h.lentUp)) return;
    const q = (this.queue ??= this.waking());
    do { q.shift()?.(); } while (q.length && performance.now() < until);
    if (q.length) return;
    this.queue = null;
    const warm = this.warm; this.warm = null;
    const fit = this.fitted?.(rig.rig.post.graph.pass.renderTarget);
    const job = warm ? Promise.all([warm, fit]) : fit;
    this.stats.woken++;
    this.stats.targetMB = Math.round(this.bytes() / 1048576);
    const end = () => { this.waiting = false; if (!this.queue) this.up = true; this.settle(); };
    if (job) { this.waiting = true; this.owed = true; Promise.resolve(job).then(end, end); } else { this.owed = true; end(); }
  }

  private waking(): (() => void)[] {
    const rig = this.rig, R = rig.rest, r = this.r, g = rig.rig.post.graph, pass = g.pass, out: (() => void)[] = [];
    if (!this.outer) {
      const gone: { t: Any; w: number; h: number; d: number }[] = Array.isArray(R?.gone) && typeof R.size === 'function' ? R.gone : [];
      for (const x of gone) out.push(() => { if (R.gone.includes(x) && x.t.width === 1 && x.t.height === 1) R.size(x.t, x.w, x.h, x.d); });
      out.push(() => R?.wake());
    }
    out.push(() => {
      pass._setupRenderTarget(r);
      r.getDrawingBufferSize(size); pass.setSize(size.x, size.y);
      r._textures.updateRenderTarget(pass.renderTarget);
      r._textures.get(pass.renderTarget).depthInitialized = true;
    });
    out.push(() => { g.S?.set?.(this.ctx.camera, size.x, size.y); this.warm = warmStore(r, g.S?.store); });
    out.push(() => this.within(() => this.shadows?.learn()));
    return out;
  }

  private bytes() {
    let n = 0;
    for (const t of this.rig.rest?.own ?? []) for (const x of [...(t.textures ?? []), t.depthTexture]) if (x) n += this.r.info?.memoryMap?.get(x)?.size ?? 0;
    return n;
  }
}
