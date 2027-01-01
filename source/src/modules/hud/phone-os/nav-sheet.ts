import { detents, landOn, stretch } from './nav-layout.ts';
import { flourish } from './nav-motion.ts';
import { scaleOf } from './nav-scroll.ts';

export interface SheetParts {
  el: HTMLElement;
  body: HTMLElement;
  handles: HTMLElement[];
  full: boolean;
  fit(): number;
  dismiss(): void;
}

export class Sheet {
  stops: number[] = [];
  at = 0;
  drop = 0;
  private p: SheetParts;
  private touched = false;
  private drag: { id: number; y: number; h: number; k: number; on: boolean; trail: [number, number][] } | null = null;
  private swallow = false;

  constructor(p: SheetParts) {
    this.p = p;
    for (const h of p.handles) {
      h.addEventListener('pointerdown', (e) => this.down(e));
      h.addEventListener('click', (e) => { if (this.swallow) { e.stopPropagation(); e.preventDefault(); this.swallow = false; } }, true);
    }
    p.body.addEventListener('wheel', (e) => { if (e.deltaY > 0 && this.lowered) { e.preventDefault(); this.expand(); } }, { passive: false });
  }

  get lowered() { return this.at < this.stops.length - 1; }
  get height() { return this.stops[this.at] ?? 0; }
  get tall() { return this.stops.length > 1; }

  measure(room: number, top: number) {
    if (this.drag?.on || room <= 0) return;
    const was = this.lowered;
    const d = detents(this.p.full ? room : this.p.fit(), room, top, this.p.full);
    this.stops = d.stops;
    this.at = this.touched && was ? 0 : d.start;
    this.apply();
  }
  private apply() {
    const el = this.p.el;
    el.style.height = `${this.height}px`;
    el.dataset.detent = !this.tall ? 'fit' : this.lowered ? 'medium' : 'large';
  }
  private to(i: number, fromH = this.height, fromDrop = 0) {
    this.at = i; this.drop = 0;
    this.p.el.style.transform = '';
    this.apply();
    const h = this.height;
    if (fromH !== h) flourish(this.p.el, [{ height: `${fromH}px` }, { height: `${h}px` }], 340, undefined, false);
    if (fromDrop) flourish(this.p.el, [{ transform: `translateY(${fromDrop}px)` }, { transform: 'translateY(0)' }], 320);
  }
  expand() { if (this.lowered) { this.touched = true; this.to(this.stops.length - 1); return true; } return false; }
  toggle() { if (this.tall) { this.touched = true; this.to(this.lowered ? this.stops.length - 1 : 0); } }

  private down(e: PointerEvent) {
    this.swallow = false;
    if (e.button !== 0 || !this.stops.length) return;
    this.drag = { id: e.pointerId, y: e.clientY, h: this.height, k: scaleOf(this.p.el), on: false, trail: [[e.timeStamp, this.height]] };
    addEventListener('pointermove', this.onMove);
    addEventListener('pointerup', this.onUp);
    addEventListener('pointercancel', this.onCancel);
  }
  private onMove = (e: PointerEvent) => this.move(e);
  private onUp = (e: PointerEvent) => this.up(e, false);
  private onCancel = (e: PointerEvent) => this.up(e, true);
  release() {
    removeEventListener('pointermove', this.onMove);
    removeEventListener('pointerup', this.onUp);
    removeEventListener('pointercancel', this.onCancel);
    this.drag = null;
  }
  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!(e.buttons & 1)) { this.up(e, true); return; }
    const dy = (e.clientY - d.y) / d.k;
    if (!d.on) {
      if (Math.abs(dy) < 5) return;
      d.on = true;
      this.p.el.classList.add('ph-dragging');
    }
    const raw = d.h - dy, h = stretch(this.stops, raw), low = this.stops[0];
    d.trail.push([e.timeStamp, raw]);
    while (d.trail.length > 2 && e.timeStamp - d.trail[0][0] > 100) d.trail.shift();
    this.drop = Math.max(0, low - h);
    this.p.el.style.height = `${Math.max(low, h)}px`;
    this.p.el.style.transform = this.drop ? `translateY(${this.drop}px)` : '';
  }
  private up(e: PointerEvent, cancel: boolean) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.release();
    if (!d.on) return;
    this.p.el.classList.remove('ph-dragging');
    this.swallow = !cancel;
    const raw = d.h - (e.clientY - d.y) / d.k;
    const [t0, h0] = d.trail[0], dt = (e.timeStamp - t0) / 1000;
    const v = dt > 0.005 && dt < 0.25 ? (raw - h0) / dt : 0;
    const shown = Math.max(this.stops[0], stretch(this.stops, raw)), drop = this.drop;
    const i = cancel ? this.at : landOn(this.stops, raw, v);
    if (i < 0) {
      this.p.dismiss();
      if (this.p.el.isConnected && !this.p.el.closest('.out')) this.to(this.at, shown, drop);
      return;
    }
    this.touched = true;
    this.to(i, shown, drop);
  }
}
