import type { Kit, Photo } from '../phone-os/api.ts';
import { anim, motion } from '../phone-os/motion.ts';
import { Lazy, type Images } from './images.ts';
import { swipe, type Walk } from './model.ts';

export interface StageHooks {
  moved(): void;
  tap?(): void;
  flick?(d: 1 | -1): void;
  panning?(): boolean;
  pan?(dx: number, dy: number): void;
}

export class Stage {
  readonly el: HTMLElement;
  private track: HTMLElement;
  private slides = new Map<string, HTMLElement>();
  private ui: Kit;
  private images: Images;
  private walk: Walk;
  private gap: number;
  private shown = '';

  constructor(ui: Kit, images: Images, walk: Walk, hooks: StageHooks, gap = 16) {
    this.ui = ui; this.images = images; this.walk = walk; this.gap = gap;
    this.track = ui.div('photos-track');
    this.el = ui.div('photos-stage', this.track);
    this.el.style.setProperty('--gap', `${gap}px`);
    this.drag(hooks);
  }

  get current() { return this.slides.get(this.walk.id) ?? null; }

  paint(from?: number) {
    const was = this.walk.ids.indexOf(this.shown), keep = new Set<string>();
    const shift = from ?? (was >= 0 && was !== this.walk.index ? Math.sign(this.walk.index - was) * (this.el.clientWidth + this.gap) : 0);
    for (const d of [-1, 0, 1]) {
      const p = this.walk.at(d);
      if (!p) continue;
      keep.add(p.id);
      let s = this.slides.get(p.id);
      if (!s) { s = this.slide(p); this.slides.set(p.id, s); this.track.append(s); }
      s.style.setProperty('--d', String(d));
      s.classList.toggle('cur', d === 0);
    }
    for (const [id, s] of this.slides) if (!keep.has(id)) { s.remove(); this.slides.delete(id); }
    this.shown = this.walk.id;
    this.settle(shift);
  }

  private settle(from: number) {
    this.track.getAnimations?.().forEach((a) => a.cancel());
    this.track.style.transform = '';
    if (from) anim(this.track, [{ transform: `translateX(${from}px)` }, { transform: 'none' }], 320);
  }

  bump(d: number) {
    anim(this.track, [{ transform: 'none' }, { transform: `translateX(${-d * 18}px)`, offset: 0.35 }, { transform: 'none' }], 260, 'ease-out');
  }

  private slide(p: Photo) {
    const img = this.images.img(p.id, 'full');
    return this.ui.div('photos-slide', img);
  }

  private drag(h: StageHooks) {
    let id = -1, x0 = 0, y0 = 0, lx = 0, ly = 0, lt = 0, v = 0, k = 1, mode: '' | 'x' | 'y' | 'pan' = '', off = 0;
    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || id >= 0) return;
      id = e.pointerId; x0 = lx = e.clientX; y0 = ly = e.clientY; lt = e.timeStamp; v = 0; off = 0;
      mode = h.panning?.() ? 'pan' : '';
      k = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;
      try { el.setPointerCapture(id); } catch {   }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = (e.clientX - x0) / k, dy = (e.clientY - y0) / k, mx = (e.clientX - lx) / k, my = (e.clientY - ly) / k;
      if (mode === 'pan') { h.pan?.(mx, my); lx = e.clientX; ly = e.clientY; return; }
      if (!mode && Math.hypot(dx, dy) > 7) { mode = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'; this.track.getAnimations?.().forEach((a) => a.cancel()); }
      if (mode === 'x') {
        const dt = Math.max(1, e.timeStamp - lt);
        v = v * 0.4 + (mx / dt) * 0.6;
        off = this.walk.at(dx < 0 ? 1 : -1) ? dx : dx * 0.3;
        this.track.style.transform = `translateX(${off}px)`;
      }
      lx = e.clientX; ly = e.clientY; lt = e.timeStamp;
    });
    const end = (e: PointerEvent, ok: boolean) => {
      if (e.pointerId !== id) return;
      id = -1;
      const dx = (e.clientX - x0) / k, dy = (e.clientY - y0) / k;
      if (e.timeStamp - lt > 90) v = 0;
      if (mode === 'x') {
        const d = ok ? swipe(dx, v, el.clientWidth) : 0;
        if (d && this.walk.step(d)) { this.paint(off + d * (el.clientWidth + this.gap)); h.moved(); } else this.settle(off);
      } else if (mode === 'y') { if (ok && Math.abs(dy) > 40) h.flick?.(dy < 0 ? 1 : -1); }
      else if (ok && Math.hypot(dx, dy) < 7) h.tap?.();
      mode = '';
    };
    el.addEventListener('pointerup', (e) => end(e, true));
    el.addEventListener('pointercancel', (e) => end(e, false));
    el.addEventListener('mousedown', (e) => e.preventDefault());
  }
}

export class Strip {
  readonly el: HTMLElement;
  private row: HTMLElement;
  private cells = new Map<string, HTMLElement>();
  private lazy: Lazy;
  private ui: Kit;
  private walk: Walk;
  private pick: (i: number) => void;
  private w: number;
  private h: number;
  private eased = false;

  constructor(ui: Kit, images: Images, walk: Walk, pick: (i: number) => void, w = 24, h = 36) {
    this.ui = ui; this.walk = walk; this.pick = pick; this.w = w; this.h = h;
    this.row = ui.div('photos-strip-row');
    this.el = ui.div('photos-strip', this.row);
    this.el.style.setProperty('--sh', `${h}px`);
    this.lazy = new Lazy(images, this.el, '0px 160px');
    let acc = 0;
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault();
      acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(acc) < 40) return;
      const d = Math.sign(acc); acc = 0;
      pick(walk.index + d);
    }, { passive: false });
  }

  paint() {
    const live = new Set(this.walk.ids);
    for (const [id, c] of this.cells) if (!live.has(id)) { this.lazy.drop(c.firstElementChild!); c.remove(); this.cells.delete(id); }
    let x = 0, mid = 0;
    this.walk.ids.forEach((id, i) => {
      let c = this.cells.get(id);
      if (!c) {
        c = this.ui.div('photos-strip-cell', this.lazy.img(id));
        c.addEventListener('mousedown', (e) => e.preventDefault());
        c.addEventListener('click', (e) => { e.stopPropagation(); this.pick(this.walk.ids.indexOf(id)); });
        this.cells.set(id, c); this.row.append(c);
      }
      const cur = i === this.walk.index, p = this.walk.at(i - this.walk.index);
      const w = cur ? Math.round(Math.max(this.w * 1.3, Math.min(this.h * 1.6, (this.h * (p?.w || 4)) / (p?.h || 3)))) : this.w;
      if (cur) { x += 6; mid = x + w / 2; }
      c.classList.toggle('cur', cur);
      c.style.width = `${w}px`;
      c.style.transform = `translateX(${x}px)`;
      x += w + (cur ? 8 : 2);
    });
    this.row.style.transform = `translateX(${-mid}px)`;
    if (!this.eased && !motion.still) { this.eased = true; requestAnimationFrame(() => requestAnimationFrame(() => this.row.classList.add('ease'))); }
  }

  end() { this.lazy.reset(); }
}
