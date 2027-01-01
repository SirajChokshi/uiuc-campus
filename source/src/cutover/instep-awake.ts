import type { Any, Engine } from './api.ts';




export const REST = 1000;
export const BEHIND = 500;
const LONGEST = 15000;

export class Awake {
  readonly stats = { woken: 0, crossed: 0 };
  private E: Any;
  private I: Any;
  private now: () => number;
  private last: number;
  private draw: (t: Any) => void;
  private away: () => boolean;
  private since = -Infinity;
  private stale = false;
  private covered = false;
  private whole = false;
  private desc: Any = null;
  private own: Any;
  private onto: Any = null;
  private off = false;

  private rests: boolean;

  static of(E: Engine | null, I: Any, away: () => boolean = () => false, now = () => performance.now(), rests = false) {
    const app = E?.app;
    return E && app?.hooks && app.renderer && typeof I?.frame === 'function' && I.stats && typeof I.target === 'function' ? new Awake(E, I, away, now, rests) : null;
  }

  private constructor(E: Any, I: Any, away: () => boolean, now: () => number, rests: boolean) {
    this.E = E; this.I = I; this.away = away; this.now = now; this.last = now(); this.rests = rests;
    const app = E.app, draw = (this.draw = E.draw.bind(E));
    this.own = {
      instep: true,
      begin: (h: Any) => {
        const M = I.mask;
        this.covered = this.whole = false;
        if (typeof M?.fill === 'function') { M.fill(h); this.covered = !!M.filled; }
        if (this.covered || !h.depth) return;
        if (this.desc?.depthStencilAttachment.view !== h.depth) this.desc = { label: 'instep.awake', colorAttachments: [], depthStencilAttachment: { view: h.depth, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } };
        h.enc.beginRenderPass(this.desc).end();
        this.covered = this.whole = true;
      },
      covered: () => this.covered,
      opaque: (h: Any) => { if (this.covered && !this.whole) I.mask?.tag?.(h); },
      late: () => {},
    };
    E.draw = (t: Any) => {
      if (this.stale) { this.stale = false; if (app.roam) app.roam.cut = true; }
      this.last = this.now();
      return draw(t);
    };
    const frame = I.frame;
    I.frame = (y: number, post: () => void) => {
      const was = I.stats.sealed;
      frame.call(I, y, () => {
        if (I.stats.sealed > was && !(this.rests && this.since > -Infinity) && this.due()) this.wake(I.sight?.walls?.shell ?? null);
        post();
      });
    };
  }

  private crossing() { return this.now() - this.since < LONGEST; }
  private due() { return !this.off && this.now() - this.last >= (this.crossing() ? BEHIND : REST); }

  cover(on: boolean) { this.since = on ? this.now() : -Infinity; }

  tick() {
    if (!this.rests && this.crossing() && this.due() && !this.away() && this.wake(null)) this.stats.crossed++;
  }

  private target() {
    if (!this.onto) {
      const dev = this.E.app.device, format = this.E.format ?? this.E.app.format;
      this.onto = dev && format ? dev.createTexture({ label: 'instep.awake', size: [1, 1], format, usage: 0x10 }).createView() : this.I.target();
    }
    return this.onto;
  }

  private wake(shell: Any) {
    const app = this.E.app, M = this.I.mask, was = app.solo;
    if (was) return false;
    this.last = this.now();
    this.covered = this.whole = false;
    try {
      M?.use?.(shell, this.I.ctx?.camera);
      const onto = this.target();
      app.solo = this.own;
      this.draw(onto);
      this.stats.woken++;
      this.stale ||= this.whole;
      return true;
    } catch (e) {
      this.off = true;
      console.warn('[instep] could not keep the street awake', e);
      return false;
    } finally {
      app.solo = was;
      M?.sent?.();
    }
  }
}
