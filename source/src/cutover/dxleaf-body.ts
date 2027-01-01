
import { doorway } from '../core/hillclimb/walkin-view-hooks.ts';
import type { Any } from './api.ts';
import { doorExt, type DoorFrame } from './door-ext.ts';
import { under } from './dxleaf-mask.ts';

export const CLEAR = 0.75, EASE = 1.2;
const PACE = 3;

export function bodyShare(a: number) {
  const t = Math.min(1, Math.max(0, 1 - (a - CLEAR) / EASE));
  return t * t * (3 - 2 * t);
}

export class Body {
  private k = -1;
  private at = -1;
  private view: WeakRef<object> | null = null;
  private was: { s: Any; v: number; put: number; fade?: number; whole?: number } | null = null;
  private on: () => boolean;
  private ctx: Any;
  private stats: { bodies: number };
  private hook = { begin: (f: DoorFrame) => this.begin(f) };
  private last = { begin: (f: DoorFrame) => this.keep(f) };
  reach: () => number = () => 0;
  before: () => void = () => {};
  share = 0;

  constructor(ctx: Any, on: () => boolean, stats: { bodies: number }) { this.ctx = ctx; this.on = on; this.stats = stats; }

  install(views: Any) {
    doorExt.hooks.unshift(this.hook);
    doorExt.hooks.push(this.last);
    const draw = views.draw;
    views.draw = (...a: Any[]) => {
      const h = doorExt.hooks, i = h.indexOf(this.hook);
      if (i > 0) { h.splice(i, 1); h.unshift(this.hook); }
      const j = h.indexOf(this.last);
      if (j < h.length - 1) { h.splice(j, 1); h.push(this.last); }
      if (this.on()) this.before();
      try { return draw.apply(views, a); } finally { this.back(); }
    };
  }

  private begin(f: DoorFrame) {
    this.back();
    const s = f.view.spec as Any, o = s.openings?.[0], v = f.view;
    if (!this.on() || !o || doorway.view !== v || s.sharedFade === undefined || s.insideFade === undefined) return;
    if (!doorway.live && (this.view?.deref() !== v || this.k <= 0)) return;
    const p = this.ctx.services.player.position;
    const a = (p.x - o.x) * o.nx + (p.z - o.z) * o.nz - Math.max(0, o.cut ?? 0, this.reach());
    const want = !doorway.live ? 0 : f.eye === 'inside' || this.ctx.services.interiors?.inside ? 1 : bodyShare(a);
    const now = this.ctx.time ?? 0, dt = Math.min(0.1, Math.max(0, now - this.at));
    if (this.view?.deref() !== v || this.k < 0 || want >= 1 || now - this.at > 1) this.k = want;
    else this.k += Math.max(-PACE * dt, Math.min(PACE * dt, want - this.k));
    if (this.view?.deref() !== v) this.view = new WeakRef(v);
    this.at = now;
    const put = Math.max(s.sharedFade, s.sharedFade + (s.insideFade - s.sharedFade) * this.k);
    this.share = put;
    if (this.k > 0.98) this.stats.bodies++;
    this.was = { s, v: s.sharedFade, put };
    s.sharedFade = put;
  }

  private keep(f: DoorFrame) {
    const w = this.was, body = this.ctx.services.player.character?.object, m = f.movers;
    if (!w || this.k < 0.98) return;
    if (!f.onto && (w.s.fade ?? 1) < 1) { w.fade = w.s.fade; w.whole = w.s.fade = w.s.insideFade; }
    if (body && m) f.movers = (r) => !under(r, body) && m(r);
  }

  private back() {
    const w = this.was;
    if (w && w.s.sharedFade === w.put) w.s.sharedFade = w.v;
    if (w && w.whole !== undefined && w.s.fade === w.whole) w.s.fade = w.fade;
    this.was = null;
  }
}
