import type { Box } from './layer.ts';

export const EVERY = 0.25;
const HOLD = 0.2, BACK = 0.5;
export const SOON = 0.1;
const FORGET = 0.4;

type Way = 'home' | 'up' | 'down' | 'left' | 'right' | 'upleft' | 'upright' | 'downleft' | 'downright' | 'stuck';
const WAYS: readonly Way[] = ['up', 'down', 'left', 'right', 'upleft', 'upright', 'downleft', 'downright'];
const NEARBY = [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [2, 0], [-2, 0]];
interface Kept { way: Way; dx: number; dy: number; gx: number; gy: number; held: number; free: number; seen: number; rush: boolean }

const clamp = (v: number, a: number, b: number) => (b < a ? a : v < a ? a : v > b ? b : v);

export function overlap(a: Box, b: Box, pad = 0) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad, h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad;
  return w > 0 && h > 0 ? w * h : 0;
}

export class Steer {
  w = 0; h = 0; em = 14;
  covered: Box[] = [];
  private taken: Box[] = [];
  private kept = new Map<string, Kept>();
  private now = 0;
  private at: Box = { x: 0, y: 0, w: 0, h: 0 };

  frame(dt: number) {
    this.now += dt; this.taken.length = 0;
    for (const [k, s] of this.kept) if (this.now - s.seen > FORGET) this.kept.delete(k);
  }
  claim(b: Box) { this.taken.push({ x: b.x, y: b.y, w: b.w, h: b.h }); }

  private get pad() { return this.em * 0.4; }
  private hit(b: Box, pad = this.pad): Box | null {
    for (const o of this.covered) if (overlap(b, o, pad) > 0) return o;
    for (const o of this.taken) if (overlap(b, o, pad) > 0) return o;
    return null;
  }
  private cost(b: Box) { let c = 0; for (const o of this.covered) c += overlap(b, o); for (const o of this.taken) c += overlap(b, o); return c; }
  private fit(b: Box) { const m = this.em * 0.5; b.x = clamp(b.x, m, this.w - b.w - m); b.y = clamp(b.y, m, this.h - b.h - m); return b; }

  private push(b: Box, way: string) {
    const pad = this.pad + 1, m = this.em * 0.5;
    for (let i = 0; i < 8; i++) {
      const o = this.hit(b);
      if (!o) return true;
      if (way === 'up') b.y = o.y - b.h - pad; else if (way === 'down') b.y = o.y + o.h + pad;
      else if (way === 'left') b.x = o.x - b.w - pad; else b.x = o.x + o.w + pad;
      if (b.x < m || b.y < m || b.x + b.w > this.w - m || b.y + b.h > this.h - m) return false;
    }
    return !this.hit(b);
  }
  private seek(from: Box, way: Way, out: Box) {
    out.x = from.x; out.y = from.y; out.w = from.w; out.h = from.h;
    if (way === 'stuck') return false;
    if (way === 'home') return !this.hit(out);
    const side = way.endsWith('left') ? 'left' : 'right', lift = way.startsWith('up') ? 'up' : 'down';
    if (way === side || way === lift) return this.push(out, way);
    const o = this.hit(out);
    if (!o) return true;
    out.y = lift === 'up' ? o.y - out.h - this.pad - 1 : o.y + o.h + this.pad + 1;
    this.fit(out);
    return this.push(out, side);
  }

  private far(b: Box, t: Box) {
    const dy = t.y - b.y;
    const k = dy >= 0 ? 1 : this.low && -dy > this.em * 2 ? 3 : 1.3;
    return Math.hypot(t.x - b.x, dy * k);
  }
  private low = false;

  private choose(b: Box, s: Kept, most = Infinity) {
    const t = this.at;
    let best: Way = 'stuck', least = most;
    for (const way of WAYS) {
      if (!this.seek(b, way, t)) continue;
      const d = this.far(b, t);
      if (d < least) { least = d; best = way; s.gx = t.x - b.x; s.gy = t.y - b.y; }
    }
    return best;
  }

  place(key: string, b: Box): Box {
    if (!this.w || !this.h) return b;
    this.low = key === 'head' || key === 'mark' || key === 'next';
    this.fit(b);
    let s = this.kept.get(key);
    const fresh = !s;
    if (!s) this.kept.set(key, (s = { way: 'home', dx: 0, dy: 0, gx: 0, gy: 0, held: 0, free: 0, seen: this.now, rush: false }));
    const dt = fresh ? 0 : this.now - s.seen; s.seen = this.now;
    s.held += dt;
    const t = this.at, was = s.way;
    if (!this.hit(b)) {
      s.free += dt;
      if (s.way !== 'home') {
        t.x = b.x + s.gx; t.y = b.y + s.gy; t.w = b.w; t.h = b.h;
        const across = this.crosses(b, t);
        if (across || s.free >= BACK) { s.way = 'home'; s.held = 0; s.gx = s.gy = 0; s.rush = across; }
      }
    } else {
      s.free = 0; s.rush = false;
      if (s.way !== 'home' && s.way !== 'stuck' && this.seek(b, s.way, t)) {
        s.gx = t.x - b.x; s.gy = t.y - b.y;
        const d = this.far(b, t);
        if (s.held >= HOLD && d > this.em * 6) { const w = this.choose(b, s, d * 0.4); if (w !== 'stuck') { s.way = w; s.held = 0; } }
      } else if (s.way !== 'stuck' || s.held >= HOLD) {
        s.way = this.choose(b, s); s.held = 0;
        if (s.way === 'stuck') {
          let low = this.cost(b); s.gx = s.gy = 0;
          for (const [ux, uy] of NEARBY) {
            t.x = b.x + ux * b.w * 0.5; t.y = b.y + uy * b.h * 0.5; t.w = b.w; t.h = b.h; this.fit(t);
            const c = this.cost(t) * 1.15;
            if (c < low) { low = c; s.gx = t.x - b.x; s.gy = t.y - b.y; }
          }
        }
      }
    }
    if (fresh) { s.dx = s.gx; s.dy = s.gy; }
    else {
      const k = 1 - Math.exp(-dt * (s.way === 'home' && !s.rush ? 7 : 22));
      s.dx += (s.gx - s.dx) * k; s.dy += (s.gy - s.dy) * k;
      if (Math.abs(s.gx - s.dx) < 0.3) s.dx = s.gx;
      if (Math.abs(s.gy - s.dy) < 0.3) s.dy = s.gy;
      if (was === s.way && s.way !== 'home' && s.way !== 'stuck' && s.held > 0.25 && Math.abs(s.gx - s.dx) + Math.abs(s.gy - s.dy) < this.em * 3) { s.dx = s.gx; s.dy = s.gy; }
    }
    b.x += s.dx; b.y += s.dy;
    return this.fit(b);
  }

  private crosses(a: Box, b: Box) {
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    for (const o of this.covered) {
      for (let i = 1; i < 8; i++) {
        const x = ax + ((bx - ax) * i) / 8, y = ay + ((by - ay) * i) / 8;
        if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true;
      }
    }
    return false;
  }
}
