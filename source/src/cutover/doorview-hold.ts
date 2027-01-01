import type { Any } from './api.ts';


export interface HeldView { spec: { interior?: Any; withhold?: boolean }; state: string }

const GRACE = 600;

export const rootsOf = (i: Any): Any[] => (Array.isArray(i) ? i : i ? [i] : []);

export class Withheld {
  private left = new Map<Any, number>();
  private now: HeldView | null = null;
  private r: Any;
  private scene: Any;
  private indoors: () => boolean;
  private hid: Any[] = [];
  private unhook: (() => void) | null = null;
  count = 0;

  constructor(r: Any, scene: Any, indoors: () => boolean) { this.r = r; this.scene = scene; this.indoors = indoors; }

  get active() { return !!this.unhook; }

  follow(v: HeldView | null) {
    const was = this.now;
    if (was === v) return;
    this.now = v;
    if (was) this.keep(was, false);
    if (v) for (const o of rootsOf(v.spec.interior)) this.left.delete(o);
    this.tend();
  }

  refuse(v: HeldView) { this.keep(v, true); this.tend(); }

  private keep(v: HeldView, early: boolean) {
    if (v.spec.withhold === false) return;
    for (const o of rootsOf(v.spec.interior)) if (o) this.left.set(o, this.inScene(o) ? -1 : early ? GRACE : 0);
  }

  private inScene(o: Any) { while (o.parent) o = o.parent; return o === this.scene; }

  tend() {
    if (this.left.size) {
      if (this.indoors()) this.left.clear();
      else for (const [o, n] of this.left) {
        if (this.inScene(o)) { if (n >= 0) this.left.set(o, -1); } else if (n <= 0) this.left.delete(o); else this.left.set(o, n - 1);
      }
    }
    const want = this.left.size > 0 || (!!this.now && this.now.state !== 'drawing');
    if (want) this.hook(); else { this.unhook?.(); this.unhook = null; }
  }

  private hide(o: Any) { if (o && o.visible !== false && o !== this.scene) { o.visible = false; this.hid.push(o); } }

  private gather() {
    this.tend();
    const v = this.now;
    if (v && v.state !== 'drawing' && v.spec.withhold !== false && !this.indoors()) for (const o of rootsOf(v.spec.interior)) this.hide(o);
    for (const o of this.left.keys()) this.hide(o);
    this.count += this.hid.length;
  }

  private hook() {
    if (this.unhook) return;
    const r = this.r, pipe = r.drawingPipeline, self = this;
    if (typeof pipe?.project !== 'function') return;
    const own = Object.hasOwn(pipe, 'project'), was = pipe.project;
    let on = true;
    const hook = function (this: Any, o: Any, cam: Any, order: Any, L: Any, clip: Any) {
      if (!on || o !== self.scene || r._precompilationState != null) return was.call(this, o, cam, order, L, clip);
      self.gather();
      if (!self.hid.length) return was.call(this, o, cam, order, L, clip);
      const hid = self.hid.splice(0);
      try { return was.call(this, o, cam, order, L, clip); } finally { for (const q of hid) q.visible = true; }
    };
    pipe.project = hook;
    this.unhook = () => { on = false; if (pipe.project !== hook) return; if (own) pipe.project = was; else delete pipe.project; };
  }
}
