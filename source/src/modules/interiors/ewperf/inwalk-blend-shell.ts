
import type * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import type { Ctx } from '../../../core/types.ts';
import { along, type Crossing, type Shell, type WalkIn } from '../hillclimb/walkin-api.ts';
import { Fade } from './inwalk-blend-pace.ts';
import { Kept, type Screen } from './inwalk-blend-screen.ts';
import { View } from './inwalk-blend-view.ts';
import { KeptApart, apart, missingIn } from './inwalk-engine.ts';
import type { Way } from './inwalk-way.ts';

const NEAR = 1.5, FAR = 2;
const STOP_IN = 0.25, STOP_OUT = 0.15;
const FREEZE = 0.4, PASSING = 1.5;
const DEPTH_IN = 3, DEPTH_OUT = 8;
const STALE = 0.25, IDLE = 1;
const BACK = 1;

export interface BlendOptions {
  view?: boolean;
}

export interface Overlay {
  frame(draw: () => void): void;
  under(f: () => void): void;
  carry(): boolean;
  opens?(): boolean;
  take?(draw: () => void): void;
  reveal?(share: number): void;
}

interface Backlog { deferred?: number; flight?: number; stats?: { pending: number } }

function missing(r: object) {
  const p = pacingOf(r) as Backlog | undefined;
  if (!p) return 0;
  return typeof p.deferred === 'number' ? p.deferred + (p.flight ?? 0) : p.stats?.pending ?? 0;
}

export class Blend implements Shell {
  readonly fade = new Fade();
  readonly stats = { fades: 0, skipped: 0, held: 0 };
  private ctx: Ctx;
  private w: WalkIn;
  private screen: Screen | null = null;
  private make: () => Screen;
  private view: View | null;
  private count: () => number;
  private c: Crossing | null = null;
  private side = false;
  private inner: (() => void) | null = null;
  private run: (() => void) | null = null;
  private kept = -1; private shown = -1; private last = 0;
  private way: Way | null = null;
  private passing = -1;
  private spent = false;
  private before = 0;
  private depth = DEPTH_IN;
  private broken = false;
  extra = 0;
  private keptX = 0; private keptZ = 0; private keptY = 0;
  overlay: Overlay | null = null;
  rooms: readonly THREE.Object3D[] = [];

  constructor(w: WalkIn, o: BlendOptions = {}, make: () => Screen = () => (apart(w.ctx) ? new KeptApart(w.ctx.camera) : new Kept(w.ctx.renderer, w.ctx.camera)),
    count: () => number = () => (apart(w.ctx) ? (this.fade.on && this.side ? missingIn(w.ctx.renderer, this.rooms) : 0) : missing(w.ctx.renderer))) {
    this.w = w; this.ctx = w.ctx; this.make = make; this.count = count;
    this.view = o.view === false ? null : View.of(w.ctx);
    w.ctx.events?.on('player:teleport', () => this.reset());
    w.ctx.events?.on('player:died', () => this.reset());
  }

  get on() { return this.inner !== null; }

  prepare() {
    this.ready();
    return Promise.resolve(!this.broken);
  }

  hides() { return true; }
  lift(y: number) { if (this.kept >= 0) this.screen?.lift?.(y); }
  follow(w: Way | null) { this.way = w; this.passing = -1; if (this.view) this.view.way = w?.guide ? null : w; }
  pass(by: { x: number; z: number }) {
    if (!this.c) return;
    this.passing = this.ctx.time;
    this.view?.pass(by);
  }
  shift(m: THREE.Matrix4) { if (this.kept >= 0) this.screen?.shift?.(m); }
  private again = false; private quick = false;
  awaits() {
    if (this.broken || !this.c || !this.screen) return false;
    const now = this.ctx.time, soon = this.stats.fades > 0 && now - this.last < BACK;
    this.quick = soon || this.again;
    if (!this.fade.on && this.inner && this.kept >= 0 && now - this.shown <= STALE) return false;
    if (this.again) { if (now - this.asked < 0.1) return true; this.again = this.quick = false; return false; }
    if (!soon) return false;
    this.again = this.quick = true; this.asked = now;
    this.fade.stop(); this.spent = false; this.hook();
    return true;
  }
  private asked = 0;
  wait(on: boolean) { if (this.view) this.view.waits = on; }

  private ready() {
    if (this.screen || this.broken) return;
    try { this.screen = this.make(); this.screen.warm(); } catch (e) { this.fail(e); }
  }

  open(c: Crossing) {
    if (this.c === c) return;
    this.c = c; this.side = c.inside; this.spent = false;
    this.ready();
    this.view?.open(c);
    this.arm(c);
  }

  update(c: Crossing) {
    if (this.c !== c) this.open(c);
    else if (c.inside !== this.side) this.crossed(c);
    else this.arm(c);
  }

  private arm(c: Crossing) {
    if (this.broken || this.fade.on) return;
    const d = Math.abs(c.depth);
    if (d < NEAR) this.hook();
    else if (d > FAR) { this.spent = false; if (this.inner) this.rest(); }
  }

  crossed(c: Crossing) {
    if (this.c !== c) { this.open(c); this.side = !c.inside; }
    if (this.side === c.inside) return;
    this.side = c.inside; this.spent = false; this.passing = -1;
    this.view?.crossed(c);
    if (this.broken) return;
    if (this.fade.on) { this.fade.stop(); this.kept = -1; return; }
    if (!this.inner || this.kept < 0 || this.ctx.time - this.shown > STALE) { this.stats.skipped++; return; }
    this.depth = c.inside ? DEPTH_IN : DEPTH_OUT;
    this.fade.start(this.before, this.quick); this.quick = this.again = false; this.last = this.ctx.time; this.stats.fades++;
  }

  close(c: Crossing) {
    if (this.c !== c) return;
    this.c = null; this.passing = -1;
    this.view?.close(this.w.now === c);
    if (!this.fade.on) this.rest();
  }

  reset() { this.c = null; this.passing = -1; this.view?.drop(); this.rest(); }

  private fail(e: unknown) { console.warn('[inwalk] blend', e); this.broken = true; this.rest(); }

  private hook() {
    if (this.inner) return;
    const inner = (this.inner = this.ctx.render);
    this.kept = -1;
    const run = (this.ctx.render = this.run = () => {
      if (this.run !== run) { inner(); return; }
      let drew = false, failed = false;
      const draw = () => { drew = true; try { inner(); } catch (e) { failed = true; throw e; } };
      try { if (this.overlay) this.overlay.under(() => this.frame(draw)); else this.frame(draw); } catch (e) {
        if (failed) throw e;
        this.fail(e);
        if (!drew) inner();
      }
    });
  }

  private rest() {
    this.again = false;
    if (this.inner && this.ctx.render === this.run) this.ctx.render = this.inner;
    this.inner = this.run = null; this.kept = -1; this.fade.stop();
    this.screen?.free();
  }

  private freezing(now: number) {
    const c = this.c;
    if (!c || this.kept < 0 || this.spent) return false;
    if (this.passing >= 0) return now - this.passing < PASSING;
    const d = c.door, e = this.ctx.camera.position, v = this.ctx.services.player.velocity, dir = c.inside ? 1 : -1;
    const left = -dir * along(d, e.x, e.z);
    if (this.way) return this.way.held && left < 0.05;
    if (left > (c.inside ? STOP_OUT : STOP_IN)) return false;
    if ((v.x * d.nx + v.z * d.nz) * dir < 0.5) return false;
    if (now - this.kept > FREEZE + this.extra) { this.spent = true; return false; }
    return true;
  }

  private frame(draw: () => void) {
    const S = this.screen!, now = this.ctx.time, F = this.fade;
    if (!F.on) {
      const sh = this.view?.drift;
      const O = this.overlay;
      if (this.again) { if (S.keep(O ? () => O.frame(draw) : draw) === false) { this.kept = -1; this.asked = -Infinity; return; } this.kept = this.shown = now; this.before = this.count(); this.keptX = this.keptY = this.keptZ = 0; return; }
      if (this.freezing(now)) {
        if (O?.carry()) { this.kept = this.shown = now; this.keptX = sh?.x ?? 0; this.keptZ = sh?.z ?? 0; this.keptY = sh?.y ?? 0; S.keep(() => { O.carry(); }); return; }
        if (sh) S.slide?.(sh.x - this.keptX, sh.z - this.keptZ, sh.y - this.keptY);
        if (S.over(1, this.c!.inside ? DEPTH_OUT : DEPTH_IN, true) !== false) { this.shown = now; return; }
        this.spent = true;
      }
      if (S.keep(O ? () => O.frame(draw) : draw) === false) { this.kept = -1; return; }
      this.kept = this.shown = now; this.before = this.count(); this.keptX = sh?.x ?? 0; this.keptZ = sh?.z ?? 0; this.keptY = sh?.y ?? 0;
      return;
    }
    const dt = now - this.last; this.last = now;
    const O = dt <= IDLE && this.overlay?.opens?.() ? this.overlay : null;
    if (O) O.take!(draw); else draw();
    if (dt > IDLE) F.stop();
    const share = F.step(dt, this.count());
    if (O) {
      O.reveal!(F.on ? share : 0);
      if (F.on) return;
      this.stats.held += F.held; this.kept = -1;
      if (!this.c || Math.abs(this.c.depth) >= FAR) this.rest();
      return;
    }
    if (F.on) { const sh = this.view?.drift; if (sh) S.slide?.(sh.x - this.keptX, sh.z - this.keptZ, sh.y - this.keptY); if (S.over(share, this.depth) !== false) return; F.stop(); }
    this.stats.held += F.held; this.kept = -1;
    if (!this.c || Math.abs(this.c.depth) >= FAR) this.rest();
  }
}

export function blendShell(w: WalkIn, o?: BlendOptions): Blend | null {
  const ctx = w.ctx;
  return ctx.renderer && ctx.camera && typeof ctx.render === 'function' ? new Blend(w, o) : null;
}
