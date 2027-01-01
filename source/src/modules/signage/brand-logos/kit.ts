import type { FontKey } from '../style.ts';
import { contrast } from '../util.ts';

export type FontFn = (k: FontKey, size: number) => string;

const paths = new Map<string, Path2D>();
const path = (d: string) => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};

const CHALK = '#23272a';

export class Pen {
  c: CanvasRenderingContext2D; fg: string; bg: string; mono: boolean; private font: FontFn;
  constructor(c: CanvasRenderingContext2D, fg: string, bg: string, font: FontFn, mono = false) {
    this.c = c; this.fg = fg; this.bg = bg; this.font = font; this.mono = mono || bg === CHALK;
  }
  ink(col: string, fallback = this.fg, min = 1.5) { return this.mono || contrast(col, this.bg) < min ? fallback : col; }
  fill(col: string, d: string) { this.c.fillStyle = col; this.c.fill(path(d)); }
  stroke(col: string, w: number, d: string, cap: CanvasLineCap = 'round') {
    const c = this.c; c.strokeStyle = col; c.lineWidth = w; c.lineCap = cap; c.lineJoin = 'round'; c.stroke(path(d));
  }
  dot(col: string, x: number, y: number, r: number) { const c = this.c; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  ring(col: string, x: number, y: number, r: number, w: number, a0 = 0, a1 = Math.PI * 2) {
    const c = this.c; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke();
  }
  oval(col: string, x: number, y: number, rx: number, ry: number, rot = 0) { const c = this.c; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fill(); }
  rect(col: string, x: number, y: number, w: number, h: number, r = 0) { const c = this.c; c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
  clip(d: string, fn: () => void) { this.c.save(); this.c.clip(path(d)); fn(); this.c.restore(); }
  turn(a: number, fn: () => void, x = 50, y = 50) { const c = this.c; c.save(); c.translate(x, y); c.rotate(a); c.translate(-x, -y); fn(); c.restore(); }
  text(col: string, s: string, x: number, y: number, w: number, h: number, k: FontKey = 'geo') {
    const c = this.c;
    c.save(); c.font = this.font(k, 100); c.letterSpacing = '0px'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const m = c.measureText(s), up = m.actualBoundingBoxAscent || 70, down = m.actualBoundingBoxDescent || 0;
    const left = m.actualBoundingBoxLeft || 0, iw = (m.actualBoundingBoxRight || m.width) + left;
    const k2 = Math.min(w / Math.max(iw, 1), h / Math.max(up + down, 1));
    c.translate(x, y); c.scale(k2, k2); c.fillStyle = col;
    c.fillText(s, left - iw / 2, (up - down) / 2);
    c.restore();
  }
}

export type Mark = (p: Pen) => void;



const W = '#ffffff';

export const disc = (s: string, col: string, k: FontKey = 'geo', inner = W): Mark => (p) => {
  const a = p.ink(col); p.dot(a, 50, 50, 47); p.text(a === col ? inner : p.bg, s, 50, 50, s.length > 1 ? 66 : 50, s.length > 1 ? 40 : 50, k);
};
export const ringed = (s: string, col: string, k: FontKey = 'geo'): Mark => (p) => {
  const a = p.ink(col); p.ring(a, 50, 50, 42, 8); p.text(a, s, 50, 50, s.length > 1 ? 58 : 42, s.length > 1 ? 34 : 42, k);
};
export const tile = (s: string, col: string, k: FontKey = 'geo', inner = W): Mark => (p) => {
  const a = p.ink(col); p.rect(a, 4, 4, 92, 92, 14); p.text(a === col ? inner : p.bg, s, 50, 50, 70, 46, k);
};
