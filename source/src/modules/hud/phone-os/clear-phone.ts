import './clear.css';
import { layout, overlap, type Rect } from './clear-layout.ts';
import { scan, type Obstacle } from './clear-scan.ts';

const EVERY = 0.4;
const AGAIN = [0.06, 0.2];

export class Clearance {
  private ui: HTMLElement;
  private wrap: HTMLElement;
  private device: HTMLElement;
  private foot: HTMLElement;
  private wait = 0;
  private yielded = new Set<Element>();
  private moved = new Map<HTMLElement, string>();
  private sig = '';
  private soon = AGAIN.length;

  constructor(ui: HTMLElement, wrap: HTMLElement, device: HTMLElement, foot: HTMLElement) {
    this.ui = ui; this.wrap = wrap; this.device = device; this.foot = foot;
  }

  tick(dt: number, now = false) {
    if (now) this.soon = 0;
    else if ((this.wait -= dt) > 0) return;
    this.wait = AGAIN[this.soon++] ?? EVERY;
    if (this.wrap.hidden || !this.wrap.isConnected || this.device.parentElement !== this.wrap) return;
    if (this.wrap.classList.contains('camera-framing')) { this.release(); return; }
    this.run();
  }

  private run() {
    const W = this.wrap.getBoundingClientRect(), U = this.ui.getBoundingClientRect(), d = this.device;
    const k = W.width / (this.wrap.offsetWidth || 1) || 1, ox = W.left - U.left, oy = W.top - U.top;
    const body: Rect = { left: ox + d.offsetLeft * k, top: oy + d.offsetTop * k, right: ox + (d.offsetLeft + d.offsetWidth) * k, bottom: oy + (d.offsetTop + d.offsetHeight) * k };
    if (body.right - body.left < 10) return;

    const sig = `${U.width}x${U.height}:${Math.round(body.left)}:${Math.round(body.top)}`;
    for (const [e, t] of this.moved) if (sig !== this.sig || !e.isConnected || e.hidden || (e.textContent ?? '') !== t) this.home(e);
    this.sig = sig;

    let v = scan(this.ui);
    let shifted = false;
    for (const o of v.taken) {
      if (!overlap(o, body) || !(o.el instanceof HTMLElement)) continue;
      const strip = o.el.closest<HTMLElement>('.gc-sub,.gc-menu-toasts');
      if (!strip || this.moved.has(strip)) continue;
      const band = layout.beside(v, body, o);
      if (!band) continue;
      const mid = (band.left + band.right) / 2, w = Math.min(band.right - band.left, v.em * 40);
      const r = strip.getBoundingClientRect();
      strip.style.setProperty('--clear-w', `${Math.floor(w)}px`);
      strip.style.setProperty('--clear-x', `${Math.round(strip.classList.contains('gc-sub') ? mid - (r.left + r.width / 2 - U.left) : mid)}px`);
      strip.setAttribute('data-clear-moved', '');
      this.moved.set(strip, strip.textContent ?? '');
      shifted = true;
    }
    if (shifted) v = scan(this.ui);

    const under = new Set<Element>(), rest: Obstacle[] = [];
    for (const o of v.taken) {
      if (overlap(o, body) > 16) under.add(o.el); else rest.push(o);
    }
    for (const e of this.yielded) if (!under.has(e)) { e.removeAttribute('data-clear-yield'); this.yielded.delete(e); }
    for (const e of under) if (!this.yielded.has(e)) { e.setAttribute('data-clear-yield', ''); this.yielded.add(e); }

    const f = this.foot;
    if (f.hidden || !f.offsetHeight) return;
    const cs = getComputedStyle(f), fw = f.offsetWidth * k, fh = f.offsetHeight * k;
    const dx = (parseFloat(cs.marginRight) || 0) * k, dy = (parseFloat(cs.marginBottom) || 0) * k;
    const at = layout.hints({ ...v, taken: rest }, body, { w: fw, h: fh, dx, dy });
    f.toggleAttribute('data-clear-off', !at);
    const lift = at ? Math.round((body.bottom - dy - at.bottom) / k) : 0;
    const t = lift > 0 ? `0 ${-lift}px` : '';
    if (f.style.translate !== t) f.style.translate = t;
  }

  private home(e: HTMLElement) {
    e.removeAttribute('data-clear-moved');
    e.style.removeProperty('--clear-w'); e.style.removeProperty('--clear-x');
    this.moved.delete(e);
  }

  release() {
    for (const e of this.yielded) e.removeAttribute('data-clear-yield');
    this.yielded.clear();
    for (const e of [...this.moved.keys()]) this.home(e);
    this.foot.removeAttribute('data-clear-off');
    this.foot.style.translate = '';
    this.wait = 0;
  }
}
