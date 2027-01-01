import * as THREE from 'three/webgpu';
import { latecomers } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { ADAPT } from '../modules/render/features/grade/tuning.ts';
import type { Any } from './api.ts';
import { doorexpo, doorView, occupied } from './doorexpo.ts';




const EASING = ['roomsbounce', 'windowview', 'homesun-balance'];
const LONG = 10, SPENT = 12;

type Phase = 'idle' | 'enter' | 'in' | 'out';
const ease = (t: number) => t * t * (3 - 2 * t);

export class Crossing {
  phase: Phase = 'idle';
  share = 0;
  private ctx: Ctx;
  private env: Any;
  private rig: Any = null;
  private grade: { solve(s: Any): void; pre(f: Any): void } | null = null;
  private u: Any = null;
  private inside = 0;
  private calm = 0;
  private easing: ((f: Any) => void)[] = [];
  private view: { show(v: Any, s: number): number; asked: Any; scale: number } | null = null;
  private eye = new THREE.Vector3();
  private drawn = false;
  private outside = false;
  private jumped = 0;
  private away = 0;
  stale = false;
  private first = false;
  private dt = 0;
  fresh = false;
  follow: ((base: number, depth: number) => void) | null = null;
  mixes: () => boolean = () => true;

  constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env;
    ctx.events.on('player:teleport', () => { this.jumped = doorexpo.tune.arrived; });
    const show = env.showWindowView, render = env.render, cross = env.cross, self = this;
    if (typeof show === 'function') env.showWindowView = (v: Any, s = 1) => {
      if (v && env.offer) env.furnish();
      this.join();
      return show.call(env, v, s);
    };
    env.stays = () => this.stays();
    env.cross = function (within: boolean) {
      const was = env.within;
      cross.call(env, within);
      if (was !== env.within && self.free() && self.near()) self.keep(within);
    };
    env.render = function () {
      self.before();
      try { return render.call(env); } finally { self.after(); }
    };
  }

  private home: Any = null;
  private keep(within: boolean) {
    const scene = this.ctx.scene, held = latecomers.held;
    if (within) this.find();
    const home = this.home;
    if (!home || !held) return;
    latecomers.held = (o: Any) => {
      if (!held(o)) return false;
      while (o.parent && o.parent !== scene) o = o.parent;
      return o !== home;
    };
  }

  private find() {
    const id = (this.ctx.services.interiors as Any)?.inside?.building?.id;
    if (this.home?.detailOf.b.id !== id) this.home = (id && this.ctx.scene.children.find((o: Any) => o.detailOf?.b?.id === id)) || null;
  }

  private join() {
    const rig = this.env.indoor;
    if (!rig || rig === this.rig) return;
    this.rig = rig; this.grade = null; this.easing = []; this.view = null; this.u = null;
    const day = this.env.host.shared.daymeter, self = this;
    if (typeof day?.frame !== 'function') return;
    const frame = day.frame;
    day.frame = function (s: Any, inside: number, k: number, hurry: number, u: Any) {
      self.u = u; self.inside = inside;
      return frame.call(day, s, inside, k, hurry, u);
    };
    const { names, features } = rig.rig.fx;
    names.forEach((n: string, i: number) => {
      const f = features[i];
      if (!f?.preRender) return;
      if (n === 'grade' && f.solve) {
        const solve = f.solve, pre = f.preRender;
        this.grade = { solve: (s) => solve.call(f, s), pre: (q) => pre.call(f, q) };
        f.solve = function (s: Any) { return solve.call(this, self.first ? { ...s, indoors: false, shell: false } : s); };
        f.preRender = function (q: Any) {
          pre.call(this, q);
          const u = self.u;
          if (!u) return;
          if (self.first) { u.snap.value = 1; self.calm = ADAPT.settle; return; }
          if (self.calm > 0) {
            self.calm -= Math.max(0, q.dt);
            if (q.snap || self.jumped > 0) self.calm = 0; else u.snap.value = 0;
          }
          const on = (self.phase === 'enter' || self.phase === 'in') && !u.snap.value && self.jumped <= 0;
          self.follow?.(u.base?.value ?? 0, on ? self.inside : -1);
        };
      } else if (EASING.includes(n)) this.easing.push((q) => f.preRender(q));
      else if (n === 'volumetric') {

        const pre = f.preRender, st = this.env.host.state;
        f.preRender = function (q: Any) {
          if (self.phase !== 'out' || st.indoors) return pre.call(this, q);
          const was = st.adapted;
          st.adapted = 1;
          try { return pre.call(this, q); } finally { st.adapted = was; }
        };
      }
    });
    const W = this.env.host.shared.windowView;
    if (W?.show) {
      const show = W.show, v = (this.view = { show: (a: Any, s: number) => show.call(W, a, s), asked: null as Any, scale: 1 });
      W.show = (a: Any, s: number) => { v.asked = a; if (a) v.scale = s; return v.show(a, s); };
    }
  }

  private walked() {
    const I: Any = this.ctx.services.interiors, g = I?.floor?.group?.userData;
    return !!I?.inside && !I.hero && !!(g?.open || g?.walked) && !!this.env.shell;
  }
  private near() { return this.drawn && this.jumped <= 0 && this.eye.distanceTo(this.ctx.camera.position) < ADAPT.cut; }
  private free() { return doorexpo.on.door && !this.ctx.config.capture && !doorView() && !occupied() && !this.env.host.shared.walkinLight; }
  private set(p: Phase) { this.phase = p; doorexpo.stats.phase = p; }
  private drop() { this.calm = 0; this.follow?.(0, -1); if (this.phase !== 'idle') this.set('idle'); this.share = 0; }

  private before() {
    const env = this.env;
    this.dt = Math.max(0, env.frameDt || 0);
    this.first = this.fresh = false;
    this.join();
    if (!env.within || !this.grade || !this.free()) { this.drop(); return; }
    if (this.phase === 'idle') {
      if (!env.inside || !this.walked()) return;
      this.find();
      this.stale = true;
      if (!this.outside || !this.near()) { this.share = 1; this.set('in'); return; }
      this.prime(); this.stale = false;
      this.first = true; this.fresh = this.mixes(); this.share = this.fresh ? 0 : 1;
      doorexpo.stats.entered++;
      this.set(this.share < 1 ? 'enter' : 'in');
      return;
    }
    if (env.inside && !this.walked()) { this.drop(); return; }
    if (this.phase === 'in') this.stale = true;
    if (env.inside && this.phase === 'out') this.set(this.share < 1 ? 'enter' : 'in');
    else if (!env.inside && this.phase !== 'out') { this.away = 0; this.set('out'); doorexpo.stats.left++; }
    const T = doorexpo.tune, step = (s: number) => (this.mixes() && s > 0 ? this.dt / s : 1);
    if (this.phase === 'enter') { this.share = Math.min(1, this.share + step(T.fade)); if (this.share >= 1) this.set('in'); }
    else if (this.phase === 'out') {
      this.away += this.dt;
      if (this.inside <= (this.mixes() ? T.from : 0) || this.away > ADAPT.door + 0.5) this.share = Math.max(0, this.share - step(T.back));
    }
  }

  private prime() {
    const env = this.env, st = env.host.state, G = this.grade!;
    const was = { indoors: st.indoors, shell: st.shell, open: st.open, building: st.building };
    const out = { ...st, indoors: false, shell: false, open: false, building: null };
    const q = { ...env.frame, dt: LONG, snap: true };
    const v = this.view, asked = v?.asked;
    Object.assign(st, { indoors: false, shell: false, open: false, building: null });
    try {
      v?.show(null, 1);
      G.solve({ ...out, indoors: true }); G.pre(q);
      G.solve(out); G.pre(q);
      for (let i = 0; i < SPENT; i++) for (const pre of this.easing) pre(q);
    } finally {
      Object.assign(st, was);
      if (asked) v!.show(asked, v!.scale);
    }
  }

  private stays() { return this.phase === 'out' && this.share > 0 && this.free() && this.near(); }

  get base(): number | null { return this.u?.base?.value ?? null; }

  get depth(): number { return this.phase === 'idle' ? 1 : this.inside; }

  get over() { return this.phase === 'enter' || this.phase === 'out' ? 1 - ease(this.share) : 0; }

  private after() {
    this.first = false;
    if (!this.env.within) this.drop();
    if (this.dt > 0 && this.jumped > 0) this.jumped--;
    this.eye.copy(this.ctx.camera.position); this.drawn = true; this.outside = !this.env.within;
    doorexpo.stats.share = +this.share.toFixed(3);
  }
}
