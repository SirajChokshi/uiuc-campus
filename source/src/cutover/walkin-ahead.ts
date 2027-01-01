
import * as THREE from 'three/webgpu';
import { ahead, type AheadHost, type AheadOrder, type AheadPipe, type AheadView, type Approach, type Haste } from '../core/hillclimb/walkin-ahead-host.ts';
import { pacingOf } from '../core/pipelines.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { Binder } from './walkin-ahead-bind.ts';
import { bindsOf, instepOf, viewPasses, type Door, type DoorHold, type DoorRoom } from './walkin-ahead-door.ts';
import { Floors } from './walkin-ahead-floor.ts';
import { guardStore } from './walkin-ahead-guard.ts';
import { GRACE, Policy, type Want } from './walkin-ahead-hold.ts';
import { memoryOf, netOf, targetsFor } from './walkin-ahead-means.ts';
import { Run, type Stage } from './walkin-ahead-run.ts';
import { usualOf, type Usual } from './walkin-ahead-usual.ts';

const PATIENCE = 6;
const STRAY = 20;
const LOOK = 0.5;
const USUAL = 1_200_000;
const AWAY: Approach = { at: 'away', due: Infinity, far: Infinity };
const S = new THREE.Vector2();

interface Claim { hold: DoorHold; targets: boolean; up: boolean; failed: boolean; hurried: boolean; turn: number }

export class Host implements AheadHost {
  readonly binder: Binder;
  readonly memory;
  readonly net;
  readonly policy = new Policy();
  private ctx: Ctx;
  private r: Any;
  private door: Door;
  private stage: Stage;
  private runs: Run[] = [];
  private claims = new Set<object>();
  private at: Approach = AWAY;
  private claim: Claim | null = null;
  private prior: Claim | null = null;
  private broken = false;
  private off: () => void;
  private owedBinds = new Set<Promise<void>>();
  private waited = 0;
  private passes = false;
  private usual: Usual | null = null;
  private readonly shared = {};
  private sharedFor = 0;
  private sharedLook = 0;
  private fresh = false;
  private look = 0;
  private pressed = 0;
  private feel = 0;
  readonly floors: Floors;
  private ticked = false;
  private counts = { rooms: 0, targets: 0, released: 0, refused: 0, strays: 0, spared: 0, usualK: 0 };

  constructor(ctx: Ctx, door: Door) {
    this.ctx = ctx; this.r = ctx.renderer; this.door = door;
    this.binder = new Binder(this.r);
    this.policy.cold = true;
    this.stage = { r: this.r, scene: ctx.scene, camera: ctx.camera, binder: this.binder, flight: new Set(), stats: { draws: 0, pipes: 0, shadows: 0, ms: 0, worst: 0, failed: 0 }, pass: (o) => pacingOf(this.r)?.pass(o) };
    this.memory = memoryOf(() => this.owed(), () => ({ cpu: (performance as Any).memory?.usedJSHeapSize ?? 0, gpu: (this.r.info?.memory?.total ?? 0) + this.engineBytes() }));
    this.net = netOf(() => cut.engine, () => (ctx.assets as Any)?.packs);
    const off = door.onRoom((room) => this.join(room));
    const unview = door.onView?.((v) => { this.shown = v; this.veil(); });
    this.off = () => { off?.(); unview?.(); };
    this.floors = new Floors(this.r, this.binder, () => this.usable, () => this.view()?.state?.renderContext ?? null);
  }

  private shown: { spec: { waits?(o: Any): boolean } } | null = null;
  private withhold = (o: Any) => ahead.waits(o);
  private veil() {
    const s = (this.door.view ?? this.shown)?.spec;
    if (!s) return;
    const on = ahead.pending();
    if (on && !s.waits) s.waits = this.withhold;
    else if (!on && s.waits === this.withhold) s.waits = undefined;
  }

  private join(room: DoorRoom) {
    guardStore(this.r, room.post, () => { this.counts.spared++; });
    const b = bindsOf(room);
    if (b) this.binder.share(b);
    else this.binder.join((room.env ?? this.ctx.services.env)?.indoor?.ahead?.binds);
  }

  get usable() { return !this.broken && this.door.usable; }
  get housed() { return this.door.state === 'drawing'; }

  private engineBytes() { const G = (cut.engine as Any)?.app?.gpuMem; return G ? (G.buf ?? 0) + (G.tex ?? 0) : 0; }

  private owed() {
    if (!this.usable) return 0;
    const t = this.door.targets?.() ?? instepOf()?.targets();
    if (t?.bytes) return Math.max(0, t.bytes - t.held);
    if (this.housed || (this.claim?.targets && this.claim.up)) return 0;
    this.r.getDrawingBufferSize?.(S);
    return targetsFor(S.x, S.y);
  }

  view(): AheadView | null { return ahead.view?.() ?? this.door.room()?.view ?? null; }

  approach(a: Approach) { this.at = a; }

  wake(owner: object) {
    const c = { owner };
    this.claims.add(c);
    return () => { this.claims.delete(c); };
  }

  private get U() { const u = (this.usual ??= usualOf(this.ctx.config?.params?.get('inbind'))); return u?.on ? u : null; }
  get samples() { return !!this.U?.rooms; }
  people(meshes: readonly Any[]) { this.U?.people(meshes); }
  sample(meshes: readonly Any[]) { this.sampled = meshes; }
  private sampled: readonly Any[] | null = null;

  get awake() {
    if (!this.usable || this.housed) return true;
    const c = this.claim;
    return !!c && (c.failed || (c.targets && c.up && ((!this.owedBinds.size && !this.fresh && !this.binder.compiling) || this.waited > PATIENCE)));
  }
  get backlog() { return this.housed ? 0 : Math.max(this.binder.owedSeconds(), this.awake ? 0 : this.left); }
  get left() {
    if (this.awake) return 0;
    const c = this.claim;
    return (c?.up && c.targets ? 0 : Math.max(0.1, c?.hold.left ?? (this.view() ? 0.2 : 0.8))) + this.binder.seconds(this);
  }

  run(root: Any, o: AheadOrder) {
    if (!this.usable || !root) return null;
    const run = new Run(this.stage, root, o);
    this.runs.push(run);
    return run;
  }

  prepare(root: Any, meshes?: readonly Any[], o: { first?: boolean } = {}): Promise<void> {
    if (!root) return Promise.resolve();
    let list = meshes;
    if (!list) { const all: Any[] = []; root.updateMatrixWorld?.(true); root.traverseVisible((m: Any) => { if (m.isMesh) all.push(m); }); list = all; }
    const run = this.run(root, meshes ? { first: [], own: list } : { first: list });
    if (!run) return Promise.resolve();
    if (o.first) { run.haste = 'now'; this.runs.unshift(this.runs.pop()!); }
    void run.finished.then(() => setTimeout(() => run.release(), 10000));
    return run.finished;
  }

  bind(pipeline: Any, o: AheadPipe, haste: Haste = 'soon') { return this.binder.raw(pipeline, o, haste); }

  tick(dt: number) {
    this.ticked = true;
    if (this.broken) return;
    try { this.step(dt); } catch (e) { this.fail(e); }
  }

  idle(dt: number) {
    if (this.ticked) { this.ticked = false; return; }
    if (this.floors.busy || this.runs.length) { this.tick(dt); this.ticked = false; }
  }

  private fail(e: unknown) {
    console.warn('[walkin] preparing interiors for the indoor renderer is off', e);
    this.broken = true;
    try { this.rest(); this.off(); } catch {   }
  }

  private step(dt: number) {
    if (this.at.at === 'away' && this.policy.want === 'none' && !this.claim && !this.claims.size && !this.runs.length && !this.floors.busy && !this.sharing && !this.unwatch && !this.unkeep && !this.binder.working && !ahead.keepAwake) return;
    const r = this.r;
    if (!this.door.usable || r._isDeviceLost || r._precompilationState || r._currentRenderContext) return;
    if ((this.feel -= dt) <= 0) { this.feel = 1; this.pressed = this.memory.pressure(); }
    const housed = this.housed;
    this.watch(housed && !this.binder.shares);
    this.keep(this.runs.some((q) => q.indoors));
    if (this.runs.length) this.runs = this.runs.filter((q) => !q.gone);
    let at = this.at;
    if (at.at === 'away' && !housed && this.runs.some((q) => !q.ready && !q.paused && q.haste !== 'later')) at = { at: 'maybe', due: Infinity, far: Infinity };
    let want = this.policy.step(at, this.pressed > 0, dt);
    if (this.claims.size || ahead.keepAwake?.()) want = 'targets';
    this.hold(want, this.policy.hurry);

    const c = this.claim;
    if (c && !housed) {
      if (c.targets && c.up && (at.at === 'wait' || at.at === 'open')) this.waited += dt;
      if ((this.look -= dt) <= 0 && this.view()) {
        this.look = LOOK; this.fresh = false;
        if (!this.binder.shares) { const room = this.door.room(), b = room && bindsOf(room); if (b) this.binder.share(b); }
        for (const b of [...this.binder.resume('soon', this), ...this.binder.adopt(1, 'soon', this)]) this.owe(b);
        if (!this.passes) { const p = viewPasses(); if (p) { this.passes = true; this.owe(p.then(() => {})); } }
      }
      this.binder.hurry(this, this.policy.hurry ? 'now' : 'soon');
    }

    let due = Infinity;
    const v = this.runs.length ? this.view() : null;
    if (v) {
      let pick: Run | null = null;
      for (const q of this.runs) {
        if (!q.ready && !q.paused) due = Math.min(due, q.due);
        if (!q.idle && (!pick || weight(q) < weight(pick))) pick = q;
      }
      for (const q of this.runs) if (q !== pick) q.settle();
      pick?.step(v);
      const sh = this.door.room()?.shadow, caster = sh && this.runs.find((q) => q.casts && !q.paused);
      if (sh && caster) caster.shade(sh);
    }
    this.floors.step(dt);
    this.veil();
    this.share(housed ? AWAY : at, dt);
    this.binder.due = at.still ? this.floors.soonest : Math.min(due, this.floors.soonest, at.at === 'come' || (at.at === 'maybe' && this.sharing) ? at.due : Infinity);
    this.binder.hush((!!c && at.at !== 'away') || this.floors.busy || (this.sharing && !this.binder.paid(this.shared)));
    this.binder.tick();
  }

  private sharing = false;
  private share(at: Approach, dt: number) {
    if (at.at === 'away' || at.at === 'inside') {
      if (this.sharing) { this.sharing = false; this.usual?.forget(); this.binder.rawFor = null; this.binder.drop(this.shared); this.sharedFor = this.sharedLook = 0; }
      return;
    }
    const U = this.U;
    if (!U) return;
    if (!this.sharing) {
      this.binder.owner = (g) => U.find(g, this.r.backend); this.binder.rawFor = this.shared;
      const me = (this.ctx.services.player as Any)?.character, list: Any[] = [];
      const add = (o: Any) => o?.traverse?.((m: Any) => { if (m.isMesh && m.material?.visible !== false && !(m.castShadow && !m.receiveShadow) && m.layers.test(this.ctx.camera.layers)) list.push(m); });
      add(me?.object); for (const g of me?.groups?.values?.() ?? []) add(g);
      U.people(list);
      U.idle(this.ctx.scene, this.ctx.camera);
    }
    this.sharing = true;
    if (this.sampled) { U.sample(this.sampled); this.sampled = null; }
    U.look();
    const haste: Haste = 'soon';
    this.binder.spare.add(this.shared);
    if ((this.sharedLook -= dt) > 0) return;
    this.sharedLook = LOOK;
    for (const { p, chars } of U.pick(at.of ?? null)) {
      if (this.binder.has(p)) continue;
      if (this.sharedFor + chars > USUAL) break;
      if (this.binder.pipe(p, haste, this.shared)) { this.sharedFor += chars; this.counts.usualK += Math.round(chars / 1000); }
    }
  }

  private owe(b: Promise<void>) { this.owedBinds.add(b); void b.then(() => this.owedBinds.delete(b)); }

  private hold(want: Want, hurry: boolean) {
    const c = this.claim;
    if (want === 'none') { if (c) this.let(); return; }
    const targets = want === 'targets';
    if (c && c.targets === targets) { if (hurry && !c.hurried && !c.up) { c.hurried = true; c.hold.hurry(); } return; }
    this.counts[targets ? 'targets' : 'rooms']++;
    this.waited = 0; this.look = 0;
    if (c && typeof c.hold.targets === 'function') {
      c.targets = targets; c.up = false; c.failed = false;
      if (hurry) { c.hurried = true; c.hold.hurry(); }
      this.await(c, c.hold.targets(targets) ?? c.hold.ready);
      return;
    }
    const next: Claim = { hold: this.door.prepare({ hurry, targets, grace: GRACE }), targets, up: false, failed: false, hurried: hurry, turn: 0 };
    this.prior?.hold.release();
    this.prior = c; this.claim = next;
    this.await(next, next.hold.ready);
  }

  private await(c: Claim, p: Promise<boolean>) {
    const turn = ++c.turn;
    const done = (ok: boolean) => {
      if (this.claim !== c || c.turn !== turn) return;
      c.up = ok; c.failed = !ok; this.look = 0; this.fresh = ok && c.targets;
      if (!ok) this.counts.refused++;
      this.prior?.hold.release(); this.prior = null;
    };
    Promise.resolve(p).then(done, () => done(false));
  }

  private let() {
    this.claim?.hold.release(); this.prior?.hold.release();
    if (this.claim) this.counts.released++;
    this.claim = this.prior = null; this.waited = 0; this.fresh = false;
    this.binder.drop(this); this.owedBinds.clear();
  }

  private unkeep: (() => void) | null = null;
  private strays = 0;
  private keep(on: boolean) {
    if (on === !!this.unkeep) return;
    if (!on) { this.unkeep!(); this.unkeep = null; this.strays = 0; return; }
    const pipe = this.r.drawingPipeline, project = pipe?.project, scene = this.ctx.scene, self = this;
    if (typeof project !== 'function') return;
    const own = Object.hasOwn(pipe, 'project');
    let live = true;
    const mine = function (this: Any, o: Any, ...a: Any[]) {
      if (live && o.parent === scene && self.stray(o)) return;
      return project.call(this, o, ...a);
    };
    pipe.project = mine;
    this.unkeep = () => { live = false; if (pipe.project === mine) { if (own) pipe.project = project; else delete pipe.project; } };
  }
  private stray(o: Any) {
    if (this.housed || this.strays >= STRAY || !this.runs.some((q) => q.indoors && q.root === o)) return false;
    this.strays++; this.counts.strays++;
    return true;
  }

  private unwatch: (() => void) | null = null;
  private seen = new WeakSet<object>();
  private watch(on: boolean) {
    if (on === !!this.unwatch) return;
    if (!on) { this.unwatch!(); this.unwatch = null; return; }
    const be = this.r.backend, draw = be.draw, own = Object.hasOwn(be, 'draw'), self = this;
    let live = true;
    const mine = function (this: Any, ro: Any, info: Any) {
      const p = ro.pipeline;
      if (live && p && !self.seen.has(p)) { self.seen.add(p); self.binder.drew(p); }
      return draw.call(this, ro, info);
    };
    be.draw = mine;
    this.unwatch = () => { live = false; if (be.draw === mine) { if (own) be.draw = draw; else delete be.draw; } };
  }

  rest() {
    for (const q of this.runs) q.release();
    this.runs = [];
    this.claims.clear(); this.at = AWAY; this.watch(false); this.keep(false);
    this.let(); this.policy.clear(); this.share(AWAY, 0);
    this.floors.clear();
    this.binder.clear();
  }

  stats() {
    const b = this.binder.stats, s = this.stage.stats, m = this.memory.read(), mb = (n: number) => Math.round(n / 1048576);
    return {
      usable: this.usable, door: this.door.state, at: this.at.at, want: this.policy.want, awake: this.awake, runs: this.runs.length, ...this.counts, shared: this.binder.shares, floors: { ...this.floors.stats },
      draw: { ...s, ms: Math.round(s.ms), worst: Math.round(s.worst) },
      bind: { ...b, k: Math.round(b.k), ms: Math.round(b.ms), worst: Math.round(b.worst), owedK: Math.round(this.binder.chars() / 1000), msPerK: +(this.binder.rate * 1000).toFixed(2) },
      mem: { cpu: mb(m.cpu), gpu: mb(m.gpu), owed: mb(this.memory.owed()), pressure: +this.memory.pressure().toFixed(2) },
      net: { busy: this.net.busy(), requests: this.net.requests() },
    };
  }
}

const weight = (q: Run) => (q.ready ? 3 : q.haste === 'now' ? 0 : q.haste === 'soon' ? 1 : 2);
