
import type * as THREE from 'three/webgpu';
import { Enclosed, hostEnclosure } from '../core/enclosure-view.ts';
import { wallsApply } from '../core/seamless/threshold.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { cullDraws } from './portsight-cull.ts';
import { attachFades, openFades, type Fades } from './portsight-fade.ts';
import { HomeShell } from './portsight-shell.ts';
import { bindOcclusion, Occlusion } from './portsight-walls.ts';

const crossing = () => !!(globalThis as Any).__door?.view;

const AGAIN = 6;

interface Closed { enabled: boolean; stay: unknown; judge(cam: THREE.Camera): boolean }

export class PortSight {
  readonly walls: Occlusion;
  readonly fades: Fades;
  readonly stats = { culled: 0, closed: 0, fades: null as Any };
  closes = true;
  private ctx: Ctx;
  private pipe: Any;
  private direct: Any = null;
  private hooked = false;
  private at = 0;
  private shell = new HomeShell();
  private mine = false;
  private other: Any = null;

  constructor(ctx: Ctx, shared?: Enclosed) {
    this.ctx = ctx;
    const r: Any = ctx.renderer, S: Any = ctx.services;
    this.pipe = r.drawingPipeline;
    const O = (this.walls = new Occlusion(shared ?? new Enclosed()));
    this.fades = attachFades(ctx);
    this.stats.fades = this.fades.stats;
    if (!this.pipe || this.pipe.occlusion || typeof this.pipe.project !== 'function' || typeof this.pipe.pushRenderItem !== 'function') return;
    if (!shared) hostEnclosure(ctx.scene, O.enclosed);
    O.allowed = () => !crossing() && wallsApply(ctx.camera, typeof this.pipe.floor === 'function' ? this.pipe.floor() : S.interiors?.inside ? S.interiors.floor : null);
    O.culledElsewhere = () => !!(this.other?.active || (globalThis as Any).__inlight?.sight?.walls?.occ?.active);
    bindOcclusion(ctx.camera, O);
    this.pipe.occlusion = O;
    this.mine = true;
    cullDraws(r, ctx.scene, ctx.camera, O);
  }

  private reclaim() {
    const w = this.pipe?.occlusion;
    if (!this.mine || !w || w === this.walls) return;
    this.other = w;
    this.pipe.occlusion = this.walls;
  }

  start() {
    const c = this.ctx, render = c.render;
    this.reclaim();
    this.direct = (c.renderer as Any)._renderObjectDirect;
    c.render = () => {
      this.reclaim();
      if (!this.hooked) this.hook();
      try { render.call(c); } finally { this.fades.drawn(); this.stats.culled = this.walls.stats.culled; }
    };
    c.events.on('game:ready', () => { this.hook(); openFades(c, this.fades, this.direct); });
  }

  step(dt: number) {
    const now = performance.now(), gap = (now - this.at) / 1000;
    this.at = now;
    if (this.of && this.of !== this.pipe?.closedView?.stay) this.of = null;
    if (!this.walls.beside) this.shell.drop();
    this.fades.step(dt <= 0 && this.ctx.state?.paused ? Math.min(Math.max(gap, 0), 0.05) : dt);
  }

  private shut = false;
  private since = 0;
  private view: Closed | null = null;
  private judge: Closed['judge'] | null = null;
  private now: boolean | null = null;
  private of: unknown = null;
  private from = new Float64Array(3);

  closed() {
    const v: Closed | undefined = this.pipe?.closedView;
    if (!this.closes || crossing() || !v || !v.enabled || !v.stay || typeof v.judge !== 'function') return (this.shut = false);
    if (v !== this.view) {
      const judge = (this.judge = v.judge.bind(v));
      this.view = v;
      v.judge = (cam) => this.now ?? judge(cam);
    }
    const e = this.ctx.camera.matrixWorld.elements, F = this.from;
    if (!this.shut && v.stay === this.of && this.since < AGAIN && (e[12] !== F[0] || e[13] !== F[1] || e[14] !== F[2]) && !this.walls.culledElsewhere()) { this.since++; return false; }
    this.since = 0; this.of = v.stay; F[0] = e[12]; F[1] = e[13]; F[2] = e[14];
    return (this.shut = this.judge!(this.ctx.camera));
  }

  private hook() {
    const I = (globalThis as Any).__inlight, sight = I?.sight;
    if (typeof sight?.look !== 'function') return;
    this.hooked = true;
    const look = sight.look, self = this, O = this.walls, W = sight.walls;
    if (W && typeof I.mask?.use === 'function' && 'held' in W) {
      const own = W.look;
      W.look = function () {
        const on = own.call(this);
        if (W.held || O.enclosed.occupied) return on;
        if (!O.beside) { self.shell.drop(); return on; }
        O.update(self.ctx.camera);
        if (O.extra) W.held = self.shell.get(O.extra);
        return on;
      };
    }
    const end = typeof sight.end === 'function' ? sight.end : null;
    sight.look = function (y: number) {
      if (look.call(this, y)) return true;
      const shut = self.closed();
      if (shut) self.stats.closed++;
      if (end) self.now = shut;
      return shut;
    };
    if (end) sight.end = function () { self.now = null; return end.call(this); };
  }
}

export function portSight(ctx: Ctx, shared?: Enclosed) {
  const P = new PortSight(ctx, shared);
  cut.notes.portsight = P.stats;
  (globalThis as Any).__portsight = P;
  return P;
}
