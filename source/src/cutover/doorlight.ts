import type * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import { latecomers } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { doorExt, type DoorFrame } from './door-ext.ts';
import type { Side, View, ViewSpec } from './door-view.ts';
import { door } from './door.ts';
import { Gates } from './doorlight-gates.ts';
import { wrap } from './doorlight-hooks.ts';
import { OutdoorLink } from './doorlight-link.ts';
import { Meter, meterOf, meterPasses, neutral, type Mask, type MeterControl } from './doorlight-meter.ts';
import { Mixer, even, weightsOf, whole, type Weights } from './doorlight-mix.ts';
import { Movers, TRAFFIC, type Around } from './doorlight-movers.ts';
import { Jumps, Occupancy } from './doorlight-occupy.ts';
import { complete, heroOf, placeOf, type Occupy } from './doorlight-place.ts';
import { Ready, sourceOf } from './doorlight-ready.ts';
import { Relief } from './doorlight-relief.ts';
import { EVERY, Warmer } from './doorlight-warm.ts';
import { drawsStreet } from './port-street.ts';



export type { LampSpec } from './doorlight-lamps.ts';
export type { Mask, Meter, MeterControl } from './doorlight-meter.ts';
export type { Occupy } from './doorlight-place.ts';

export interface LightSpec {
  insideFade?: number;
  sharedFade?: number;
  mask?: Mask | null;
  keepMask?: boolean;
  occupy?: Occupy | true | null;
  metering?: number;
  meter?: MeterControl | null;
  outdoorLink?: boolean;
  keepEngineExposure?: boolean;
  movers?: boolean;
}
export type LitSpec = ViewSpec & LightSpec;

declare module './door-view.ts' {
  interface ViewSpec extends LightSpec {}
  interface View {
    readonly mask?: Mask | null;
  }
}

const jumps = new Jumps();
let core: Core | null = null;

class Core {
  readonly stats = { frames: 0, mixed: null as Any, occupy: null as Any, link: null as Any, metered: 0, scaled: 0 };
  readonly mixer: Mixer;
  readonly occ: Occupancy;
  readonly link: OutdoorLink;
  readonly movers: Movers;
  readonly copies: Ready;
  readonly warmer: Warmer;
  private relief: Relief;
  private gates = new Gates();
  spares = true;
  meter: Meter | null = null;
  private ctx: Ctx;
  private env: Any;
  private dev: GPUDevice;
  private view: View | null = null;
  private asked: Occupy | true | null = null;
  private retry = 0;
  private refused = false;
  private shown = 0;
  private W: Weights = { street: 1, inside: 1, shared: 1 };
  private w: Weights | null = null;
  private want = false;
  private mixing = false;
  private kept = false;
  private mask: Mask | null = null;
  private own = false;
  private F: DoorFrame | null = null;
  private over: MeterControl = {};
  private linked = false;
  private views: Any;
  private sides = new Map<Any, Side>();
  private easing = false;
  private alone = false;
  private cars = true;
  private A: Around = { spec: null as Any, body: null, side: (o) => this.side(o), interior: (o) => !!this.views.roots?.includes(o) };
  eases = true;
  every = EVERY;

  constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env;
    const E: Any = cut.engine, I = (globalThis as Any).__inlight;
    this.dev = I.dev;
    this.mixer = new Mixer(this.dev, E.format ?? E.app.format);
    this.occ = new Occupancy(ctx, env, jumps);
    this.occ.lost = () => { this.refused = true; };
    this.occ.roots = () => { const i = this.view?.spec.interior; return Array.isArray(i) ? i : i ? [i] : []; };
    const solve = env.solve;
    this.link = new OutdoorLink(env, E.app.envlink, () => solve.call(env), this.occ.owns);
    this.movers = new Movers(ctx.renderer, ctx.scene, ctx.camera);
    this.copies = new Ready(sourceOf(ctx, env));
    this.warmer = new Warmer(E.app);
    this.relief = new Relief(this.dev);
    Object.assign(this.stats, { movers: this.movers.stats, copies: this.copies.stats, warm: this.warmer.stats, mixed: this.mixer.stats, occupy: this.occ.stats, link: this.link.stats, ahead: this.occ.ahead.stats });

    wrap(env, 'render', (was) => () => {
      if (!this.view) return was.call(env);
      try {
        this.guard(() => this.before());
        if (env.within) this.occ.enterFrame();
        return was.call(env);
      } finally { this.occ.leaveFrame(); this.F = null; }
    });
    const views = (this.views = doorExt.core!.views);
    wrap(views, 'draw', (was) => (y: number, post: () => void) => {
      try { return this.occ.outside(() => was.call(views, y, post)); } finally { this.warmer.done(); this.movers.end(); this.relief.end(); this.easing = false; }
    });
    if (typeof views.street === 'function') wrap(views, 'street', (was) => (h: Any) => {
      if (!this.easing) return was.call(views, h);
      const draw = () => { if (this.F?.eye === 'inside') this.street(() => was.call(views, h)); else was.call(views, h); };
      if (this.alone || !this.movers.stats.roots) draw(); else this.relief.around(h, draw);
    });
    wrap(views, 'skips', (was) => (o: Any, pass: string) => (pass === 'main' && this.easing && !this.views.I.sight.street && this.movers.twice(o) && this.recheck(o) && this.views.moved ? true : !this.cars && this.views.I.sight.street && TRAFFIC.test(o.name) ? true : pass === 'shadow' && this.occ.place && this.view?.spec.shadows === undefined && !this.views.I.sight.street ? false : was.call(views, o, pass)));
    doorExt.hooks.unshift({ begin: (f) => this.guard(() => this.begin(f)), around: (f, draw) => this.around(f, draw), end: (f) => this.end(f) });
    door.onRoom((r) => this.adopt(r));
    door.onView((v) => this.follow(v));
    if (door.view) this.follow(door.view);
  }

  private faults = 0;
  private guard(f: () => void) {
    try { f(); } catch (e) {
      if (this.faults++ < 3) { console.error('[doorlight]', e); (cut.notes.errors ??= []).push(`doorlight: ${(e as Error)?.message ?? e}`); }
    }
  }

  private passes: Any = null;
  tick(dt: number) { if (!this.view && this.early) this.guard(() => this.occ.ahead.tick(dt)); }
  early = true;

  ready() { return Promise.all([this.mixer.prepare(), this.relief.prepare().then(() => true), meterPasses(this.dev).then((p) => { this.passes = p; this.meter?.arm(p); return !!p; })]).then((a) => a.every(Boolean)); }

  private adopt(r: Any) {
    const shared = r.host.shared, day = shared.daymeter, X = shared.exposure, m = meterOf(X);
    const grade = r.fx.features[r.fx.names.indexOf('grade')];
    if (!m || !day || !grade?.preRender) return;
    let u: Any = null;
    wrap(day, 'frame', (was) => (...a: Any[]) => { u = a[4]; return was.apply(day, a); });
    wrap(grade, 'preRender', (was) => (f: Any) => {
      was.call(grade, f);
      if (!u) return;
      if (!this.meter) {
        this.meter = new Meter(this.ctx.renderer, this.dev, u, m, day);
        this.meter.mask = () => this.cover();
        this.meter.fill = () => (this.F?.eye === 'inside' ? 1 : 0);
        this.meter.arm(this.passes);
        const M = this.meter;
        Object.defineProperties(this.stats, { metered: { get: () => M.frames, enumerable: true }, scaled: { get: () => M.scaled, enumerable: true } });
      }
      this.meter.over = this.view ? this.control(this.view.spec) : null;
      this.meter.frame(f.dt);
    });
    X.meter = () => this.meter;
  }

  private control(s: LightSpec): MeterControl | null {
    if (s.metering === undefined && !s.meter) return null;
    const o = this.over as Any;
    for (const k in o) delete o[k];
    if (s.metering !== undefined) o.share = s.metering;
    if (s.meter) Object.assign(o, s.meter);
    return o;
  }

  private follow(v: View | null) {
    const was = this.view;
    this.view = v; this.mask = null; this.refused = false; this.retry = 0;
    if (v) {
      (v as Any).mask = null;
      void this.ready();
      if (!was) this.shown = 0;
      if (!v.spec.occupy) this.drop();
      return;
    }
    this.drop();
    this.copies.end();
    this.F = null; this.sides.clear(); this.A.spec = null as Any; this.A.body = null; this.A.holds = undefined;
    this.link.stop(); this.linked = false;
    this.mixer.free(); this.relief.free();
    if (this.meter) { this.meter.over = null; this.meter.free(); }
  }

  private drop() { this.occ.end(); this.asked = null; }

  private step(s: ViewSpec) {
    const o = s.openings?.[0];
    if (!o) return null;
    const d = (o.deep ?? 0) + 0.6;
    return { x: o.x - o.nx * d, y: o.y - o.hh, z: o.z - o.nz * d };
  }

  private place(s: ViewSpec, want: Occupy | true): Occupy | null {
    const at = this.step(s) ?? undefined, roots = Array.isArray(s.interior) ? s.interior : [s.interior];
    if (want !== true) return complete(this.ctx, want, at, roots);
    const h = roots.map((o) => heroOf(this.ctx, o)).find(Boolean) ?? (s.carve ? heroOf(this.ctx, s.carve.building, at) : null);
    return h && placeOf(this.ctx, h, at);
  }

  private before() {
    const v = this.view!, s = v.spec, env = this.env;
    const link = s.outdoorLink !== false;
    if (link !== this.linked) { this.linked = link; if (link) this.link.start(); else this.link.stop(); }
    if (!v.live || !env.within) return;
    const want = s.occupy || null;
    if (want !== this.asked) {
      const p = want && this.occ.place ? this.place(s, want) : null;
      if (!p || !this.occ.swap(p)) this.drop();
      this.asked = want; this.refused = false; this.retry = 0;
    }
    if (want && !this.occ.place && !this.refused && this.retry-- <= 0) {
      this.retry = 15;
      const at = this.step(s), p = this.place(s, want);
      if (p) {
        const w = weightsOf(s, this.W), hidden = (w ? Math.max(w.street, w.inside) : s.fade ?? 1) <= 0.05;
        if (this.occ.begin(p, this.shown < 2 || hidden || !!env.snap, at) && s.shadows === undefined && env.sun.cascades) env.sun.cascades.dirty = true;
      }
    }
    this.occ.before();
    this.shown++;
  }

  private side(root: THREE.Object3D): Side {
    let k = this.sides.get(root);
    if (k) return k;
    k = (this.views.sideOf?.(root) ?? 'outside') as Side;
    this.sides.set(root, k);
    return k;
  }
  private moves = (root: THREE.Object3D) => this.side(root) === 'outside';
  private shares = (root: THREE.Object3D) => { const k = this.side(root); return k === 'both' || k === 'twice'; };
  private still = (root: THREE.Object3D) => (this.movers.has(root) ? !this.movers.twice(root) : this.moves(root));
  private both = (root: THREE.Object3D) => (this.movers.has(root) ? this.movers.twice(root) : this.w!.shared < 1 && this.shares(root));
  private crowds: Any = null;
  private needs = (root: Any) => this.gates.needs(root, this.crowds);
  private copied = (root: Any) => this.copies.ready(root);
  private ahead = (root: Any) => this.copies.ahead(root);
  private admitted = (root: Any) => this.copies.again(root);
  private keptOut = (root: Any) => this.movers.has(root) && !this.movers.twice(root);

  private street(draw: () => void) {
    const I = this.views.I, thin = outlook.thin;
    this.cars = drawsStreet() && (I.sight.traffic?.() ?? true);
    if (this.cars) outlook.thin = false;
    try { draw(); } finally { outlook.thin = thin; this.cars = true; }
  }

  private begin(f: DoorFrame) {
    if (f.view !== this.view) return;
    const s = f.view.spec, c = this.ctx.canvas;
    this.stats.frames++;
    if (this.meter) this.meter.over = this.control(s);
    this.F = f; this.kept = false; this.mask = null; this.own = false;
    this.sides.clear();
    const w = (this.w = weightsOf(s, this.W));
    const mixing = !!w && !whole(w);
    const focus = (this.meter?.over?.focus ?? 0) > 0 && !neutral(this.meter?.over);
    this.want = !!s.keepMask || (mixing && !even(w!)) || focus || !!this.meter?.scaling;
    if (this.want && !s.mask && f.split) f.mask = true;
    this.mixing = false;
    if ((mixing || (s.keepEngineExposure && (w || (s.fade ?? 1) >= 1))) && !f.onto) {
      f.onto = this.mixer.target(c.width, c.height); this.mixing = mixing && !!f.onto;
      if (f.onto && !mixing) this.warmer.arm(this.every);
    }
    this.easing = this.alone = false;
    this.copies.rest();
    if (!this.mixing || w!.street >= 1) return;
    const outside = f.eye === 'outside', m = f.movers, b = f.shared;
    const join = (x: DoorFrame['movers'], y: (o: THREE.Object3D) => boolean) => (x ? (o: THREE.Object3D) => x(o) || y(o) : y);
    if (!this.eases) {
      if (s.movers ?? outside) { f.movers = join(m, this.moves); if (w!.shared < 1) f.shared = join(b, this.shares); }
      return;
    }
    if (s.movers === false) return;
    const A = this.A;
    A.spec = s; A.body = (this.ctx.services.player as Any)?.character?.object; A.holds = (f.view as Any).holds ?? s.holds;
    const n = this.movers.begin(A);

    const plan = this.views.plan, table = this.views.splitter?.table;
    this.alone = w!.street <= 0 && !(outside && f.split && plan?.count > 0 && w!.inside > 0);
    if (!this.alone && w!.street <= 0 && this.spares && table && !s.mask) {
      const cam = this.ctx.camera;
      this.gates.set(table, plan.count, cam.matrixWorld.elements, cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, cam.near);
      this.crowds = (this.ctx.services.characters as Any)?.drawn?.()?.crowds ?? null;
      this.alone = this.movers.spare(this.needs) === 0;
      this.crowds = null;
    }
    if (n) {
      this.copies.begin();
      const left = this.movers.hold(this.copied, this.ahead), waited = this.copies.waiting;
      this.copies.step();
      if (waited) this.alone = left + this.movers.admit(this.admitted) === 0;
    }
    if (outside) {
      f.movers = join(m, this.alone ? this.moves : this.still);
      if (!this.alone) f.shared = join(b, this.both);
      else if (w!.shared < 1) f.shared = join(b, this.shares);
    } else if (n) {
      if (this.alone) f.movers = join(m, this.movers.has);
      else {
        f.movers = join(m, this.keptOut);
        f.shared = join(b, this.movers.twice);
      }
    } else return;
    this.easing = true;
    if (n) this.movers.stats.frames++;
  }

  private recheck(root: Any) {
    if (this.copies.still(root)) return false;
    this.movers.withdraw(root);
    return true;
  }

  private around(f: DoorFrame, draw: () => void) {
    const held = latecomers.held;
    const waits = (o: Any) => held?.(o) === true || (!!this.env.within && this.passer(o));
    latecomers.held = waits;
    try { this.mixed(f, draw); } finally { if (latecomers.held === waits) latecomers.held = held; }
  }

  private passer(o: Any) {
    const scene = this.ctx.scene;
    while (o.parent && o.parent !== scene) o = o.parent;
    return o.parent === scene && o.name === 'character' && o !== (this.ctx.services.player as Any)?.character?.object;
  }

  private mixed(f: DoorFrame, draw: () => void) {
    const s = f.view.spec;
    if (f === this.F) this.relief.give(f.inlight?.hook);
    if (f !== this.F || !this.want || s.mask) { draw(); return; }
    const ease = this.easing && !this.alone && this.movers.stats.roots > 0 && !!this.views.moved;
    if (f.split) {
      if (!ease) { draw(); return; }
      const off = this.movers.last(this.views.splitter, (e, z, b, m) => this.mixer.uncover(e, z, b, m));
      try { draw(); } finally { off(); }
      return;
    }
    const rig = this.env.indoor, pass = rig.rig.post.graph.pass, be = (this.ctx.renderer as Any).backend;
    const off = [
      ...(ease ? [this.movers.first(pass, (e) => { if (this.kept) this.mixer.relay(e); })] : []),
      wrap(rig, 'seed', (was) => (t: Any) => { const ok = was(t); if (ok) this.kept = this.mixer.keep(be.get(t.depthTexture).texture); return ok; }),
      wrap(pass, 'updateBefore', (was) => (fr: Any) => { const r = was.call(pass, fr); if (this.kept) { this.mask = this.mixer.cover(); this.kept = false; } return r; }),
    ];
    try { draw(); } finally { for (const u of off) u(); }
  }

  private cover(): Mask | null {
    const f = this.F;
    if (!f) return null;
    const given = f.view.spec.mask;
    if (given?.view) { this.own = false; return (this.mask = given); }
    const got = f.cover ?? (f.split ? this.views.splitter?.covered : null);
    if (got) { this.own = true; this.mask = got; }
    return this.mask;
  }

  private end(f: DoorFrame) {
    if (f !== this.F) return false;
    const s = f.view.spec, w = this.w;
    const mask = this.want || s.mask ? this.cover() : null;
    (f.view as Any).mask = mask;
    if (!w || !this.mixing) return false;
    if (whole(w) || !f.onto || !f.canvas) return true;
    this.mixer.mix(f.canvas, w, mask, this.own || s.sharedFade !== undefined, f.eye === 'inside' ? 1 : 0);
    return true;
  }
}

export const doorlight = {
  get usable() { return !!core && door.usable; },
  ready(): Promise<boolean> { return door.whenUsable().then((ok) => (ok && core ? core.ready() : false)); },
  meter(): Meter | null { return core?.meter ?? null; },
  placeOf(key: string | THREE.Object3D, at?: { x: number; y: number; z: number }, level?: number): Occupy | null {
    const ctx = cut.ctx, h = ctx && heroOf(ctx, key, at);
    return h ? placeOf(ctx!, h, at, level) : null;
  },
  get waiting() { return !!core?.copies.holds(); },
  get occupied() { return !!core?.occ.place; },
};
(globalThis as Any).__doorlight = doorlight;

export const doorlightLane = {
  tick(dt: number) { core?.tick(dt); },
  start(ctx: Ctx) {
    const p = ctx.config.params, env: Any = ctx.services.env;
    if (['doorlight', 'door', 'inlight', 'inside'].some((k) => p.get(k) === 'off') || !env?.movers || !cut.engine) return;
    jumps.watch(ctx, env);
    void door.whenUsable().then((ok) => {
      if (!ok || core) return;
      core = new Core(ctx, env);
      const off = (p.get('doorlight') ?? '').split(',');
      core.early = !off.includes('-ahead');
      core.eases = !off.includes('-movers');
      if (off.includes('-warm')) core.every = 0;
      core.spares = !off.includes('-spare');
      cut.notes.doorlight = core.stats;
    });
  },
};
