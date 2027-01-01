import type { Light, Scene } from './model.ts';

type G = CanvasRenderingContext2D;
type RGB = [number, number, number];

const rgb = (c: string): RGB => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
const alpha = (c: string, a: number) => `rgba(${rgb(c).join(',')},${a})`;

function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

interface Sky { top: string; mid: string; low: string; tint: string; amount: number; shade: string; glow: string; lit: number }
const SKIES: Record<Light, Sky> = {
  day: { top: '#3f8fe0', mid: '#86bdf0', low: '#dcecf6', tint: '#fff4e0', amount: 0.06, shade: '#2c3a5a', glow: '#fff6dc', lit: 0 },
  dusk: { top: '#3b4a8c', mid: '#c4708a', low: '#ffbf7a', tint: '#e0805a', amount: 0.22, shade: '#3a2a55', glow: '#ffd08a', lit: 0.45 },
  night: { top: '#070d24', mid: '#14224a', low: '#34436e', tint: '#141c3c', amount: 0.58, shade: '#05081a', glow: '#cfdcff', lit: 0.6 },
};

class Painter {
  g: G; w: number; h: number; s: Scene; k: Sky; light: Light; r: () => number;
  ground: number;
  constructor(g: G, w: number, h: number, s: Scene, light: Light) {
    this.g = g; this.w = w; this.h = h; this.s = s; this.light = light; this.k = SKIES[light]; this.r = random(s.seed);
    this.ground = h * 0.8;
  }
  c(col: string, dark = 0) { const base = mix(col, this.k.tint, this.k.amount); const lit = this.light === 'dusk' ? mix(base, '#4a3a66', 0.22) : base; return dark ? mix(lit, this.k.shade, dark) : lit; }
  rect(x: number, y: number, w: number, h: number, f: string | CanvasGradient) { this.g.fillStyle = f; this.g.fillRect(x, y, w, h); }
  poly(p: number[], f: string | CanvasGradient) {
    const g = this.g; g.beginPath(); g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath(); g.fillStyle = f; g.fill();
  }
  circ(x: number, y: number, r: number, f: string | CanvasGradient) { const g = this.g; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = f; g.fill(); }
  oval(x: number, y: number, rx: number, ry: number, f: string | CanvasGradient) { const g = this.g; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = f; g.fill(); }
  vgrad(y0: number, y1: number, ...stops: string[]) { const q = this.g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q; }
  hgrad(x0: number, x1: number, ...stops: string[]) { const q = this.g.createLinearGradient(x0, 0, x1, 0); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q; }
  glow(x: number, y: number, r: number, col: string, a: number) {
    const q = this.g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, alpha(col, a)); q.addColorStop(0.4, alpha(col, a * 0.35)); q.addColorStop(1, alpha(col, 0));
    this.rect(x - r, y - r, r * 2, r * 2, q);
  }

  sky() {
    const { w, h, k, r, g } = this;
    this.rect(0, 0, w, h, this.vgrad(0, this.ground, k.top, k.mid, k.low));
    const sx = w * (this.s.seed % 2 ? 0.72 : 0.3);
    if (this.light === 'night') {
      for (let i = 0; i < 70; i++) this.circ(r() * w, r() * this.ground * 0.8, 0.3 + r() * 0.6, `rgba(255,255,255,${0.25 + r() * 0.6})`);
      const mx = w * 0.74, my = Math.max(h * 0.3, this.ground - 150);
      this.glow(mx, my, 46, k.glow, 0.35);
      this.circ(mx, my, 8, '#f4f1e4');
      this.circ(mx - 2.5, my - 1.5, 2, 'rgba(160,160,170,.35)'); this.circ(mx + 3, my + 2.5, 1.4, 'rgba(160,160,170,.35)');
    } else {
      const sy = this.light === 'dusk' ? this.ground - 70 : Math.max(h * 0.3, this.ground - 150);
      this.glow(sx, sy, this.light === 'dusk' ? 150 : 110, k.glow, this.light === 'dusk' ? 0.9 : 0.7);
      this.circ(sx, sy, this.light === 'dusk' ? 11 : 8, this.light === 'dusk' ? '#ffe2b0' : '#fffdf2');
    }
    const cloud = this.light === 'day' ? '#ffffff' : this.light === 'dusk' ? '#ffb59a' : '#5a6a9a', a = this.light === 'night' ? 0.18 : this.light === 'dusk' ? 0.5 : 0.85;
    for (let i = 0; i < 4; i++) {
      const cx = r() * w, cy = h * (0.1 + r() * 0.3), s = 0.7 + r() * 0.8;
      g.save(); g.globalAlpha = a * (0.6 + r() * 0.4);
      for (let j = 0; j < 14; j++) {
        const t = j / 13 - 0.5, ox = t * 64 * s + (r() - 0.5) * 6, rad = (5 + 8 * Math.cos(t * Math.PI) * (0.7 + r() * 0.5)) * s * 1.3, oy = cy - rad * 0.35;
        g.save(); g.translate(cx + ox, oy); g.scale(1.5, this.light === 'day' ? 0.9 : 0.45);
        const q = g.createRadialGradient(0, 0, 0, 0, 0, rad);
        q.addColorStop(0, alpha(cloud, 0.75)); q.addColorStop(0.6, alpha(cloud, 0.4)); q.addColorStop(1, alpha(cloud, 0));
        this.circ(0, 0, rad, q); g.restore();
      }
      g.restore();
    }
  }

  backdrop() {
    const { w, r, ground, k } = this, far = mix(k.low, k.top, this.light === 'night' ? 0.55 : 0.45);
    for (let x = -10; x < w;) {
      const bw = 18 + r() * 34, bh = 18 + r() * 46;
      this.rect(x, ground - bh - 8, bw, bh + 8, far);
      if (this.light !== 'day') for (let i = 0; i < 6; i++) if (r() < 0.5) this.rect(x + 3 + r() * (bw - 6), ground - bh - 4 + r() * bh * 0.7, 1.6, 2, 'rgba(255,214,150,.55)');
      x += bw + r() * 14;
    }
    this.rect(0, ground - 70, w, 70, this.vgrad(ground - 70, ground, alpha(k.low, 0), alpha(k.low, 0.55)));
    const leaf = mix(this.c('#4f7a45'), k.low, 0.35);
    for (let x = -10; x < w + 20; x += 9 + r() * 8) this.circ(x, ground - 10 - r() * 10, 10 + r() * 9, leaf);
    this.rect(0, ground - 12, w, 12, leaf);
  }

  lawn() {
    const { w, h, ground } = this;
    this.rect(0, ground - 1, w, h - ground + 1, this.vgrad(ground, h, this.c('#7da35a'), this.c('#5b8a43')));
    for (let i = 0; i < 90; i++) this.rect(this.r() * w, ground + this.r() * (h - ground), 3 + this.r() * 6, 0.8, `rgba(30,60,20,${0.05 + this.r() * 0.08})`);
  }
  walk(y: number) {
    this.rect(0, y, this.w, 7, this.c('#d6d0c4'));
    this.rect(0, y + 7, this.w, 1.5, this.c('#a9a397'));
    for (let x = 0; x < this.w; x += 22) this.rect(x, y, 0.7, 7, 'rgba(0,0,0,.08)');
  }
  path(x: number, y0: number, y1: number, wide = 12) {
    this.poly([x - wide / 2, y0, x + wide / 2, y0, x + wide, y1, x - wide, y1], this.c('#d9d3c7'));
  }

  tree(x: number, y: number, s: number, tone = '#4e7d3a') {
    const { r } = this, base = this.c(tone), dark = this.c(tone, 0.4), light = mix(this.c(tone), this.k.glow, this.light === 'night' ? 0.08 : 0.28);
    this.oval(x + 10 * s, y + 1, 26 * s, 4 * s, 'rgba(10,20,10,.22)');
    this.poly([x - 3 * s, y, x - 1.8 * s, y - 34 * s, x + 1.8 * s, y - 34 * s, x + 3 * s, y], this.c('#6a5040'));
    this.rect(x + 0.4 * s, y - 34 * s, 2 * s, 34 * s, this.c('#6a5040', 0.35));
    const blobs: [number, number, number][] = [];
    for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, d = r() * 15 * s; blobs.push([x + Math.cos(a) * d * 1.15, y - 46 * s + Math.sin(a) * d * 0.95, (9 + r() * 7) * s]); }
    for (const [bx, by, br] of blobs) this.circ(bx + 2 * s, by + 3 * s, br, dark);
    for (const [bx, by, br] of blobs) this.circ(bx, by, br * 0.9, base);
    for (const [bx, by, br] of blobs) if (bx < x + 6 * s && by < y - 40 * s) this.circ(bx - br * 0.25, by - br * 0.3, br * 0.55, light);
    for (let i = 0; i < 40; i++) { const [bx, by, br] = blobs[i % blobs.length]; this.circ(bx + (r() - 0.5) * br * 1.5, by + (r() - 0.5) * br * 1.5, (1 + r() * 1.8) * s, r() < 0.5 ? alpha(dark, 0.5) : alpha(light, 0.6)); }
  }
  shrub(x: number, y: number, s: number) {
    const base = this.c('#4a7538'), light = mix(base, this.k.glow, this.light === 'night' ? 0.06 : 0.22);
    this.oval(x, y - 4 * s, 10 * s, 6.5 * s, this.c('#4a7538', 0.3));
    this.oval(x - 1.5 * s, y - 5 * s, 8 * s, 5.5 * s, base);
    this.oval(x - 3.5 * s, y - 7 * s, 4 * s, 2.5 * s, light);
  }
  lamp(x: number, y: number, s = 1) {
    this.rect(x - 0.9 * s, y - 44 * s, 1.8 * s, 44 * s, this.c('#2f3338'));
    this.rect(x - 2 * s, y - 4 * s, 4 * s, 4 * s, this.c('#2f3338'));
    if (this.light !== 'day') { this.glow(x, y - 46 * s, 34 * s, '#ffcf8a', 0.75); this.oval(x, y + 1, 22 * s, 4 * s, 'rgba(255,200,130,.16)'); }
    this.circ(x, y - 46 * s, 3.4 * s, this.light === 'day' ? '#f1efe8' : '#fff1d0');
  }

  bricks(x: number, y: number, w: number, h: number, col: string, dark = 0) {
    this.rect(x, y, w, h, this.c(col, dark));
    if (!this.s.brick) return;
    const g = this.g; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < (w * h) / 14; i++) this.rect(x + this.r() * w, y + Math.floor((this.r() * h) / 3) * 3, 6, 2.6, this.r() < 0.5 ? 'rgba(0,0,0,.07)' : 'rgba(255,230,210,.07)');
    g.fillStyle = 'rgba(255,240,225,.07)';
    for (let yy = y; yy < y + h; yy += 3) g.fillRect(x, yy, w, 0.5);
    g.restore();
  }
  siding(x: number, y: number, w: number, h: number, col: string, dark = 0) {
    this.rect(x, y, w, h, this.c(col, dark));
    for (let yy = y + 2; yy < y + h; yy += 3) this.rect(x, yy, w, 0.6, 'rgba(0,0,0,.1)');
  }

  window(x: number, y: number, w: number, h: number, own = false, frame = '#efeae0', dark = 0) {
    const lit = this.light !== 'day' && (own || this.r() < this.k.lit * 0.7);
    this.rect(x - 1.2, y - 1.2, w + 2.4, h + 2.4, this.c(frame, dark));
    if (lit) {
      this.glow(x + w / 2, y + h / 2, Math.max(w, h) * 1.3, '#ffb860', own ? 0.4 : 0.22);
      this.rect(x, y, w, h, this.vgrad(y, y + h, own ? '#ffe2a6' : '#ffd28c', own ? '#f5a94e' : '#d98f45'));
      this.rect(x, y, w * 0.22, h, 'rgba(150,80,30,.25)'); this.rect(x + w * 0.78, y, w * 0.22, h, 'rgba(150,80,30,.25)');
      if (own) { this.rect(x + w * 0.2, y + h * 0.68, w * 0.6, h * 0.32, 'rgba(90,50,30,.45)'); this.circ(x + w * 0.7, y + h * 0.45, 1.6, '#fff6dc'); }
    } else {
      const top = this.light === 'day' ? '#5d7fa3' : this.light === 'dusk' ? '#6d6a96' : '#1d2744', low = this.light === 'day' ? '#2f4560' : this.light === 'dusk' ? '#3c3a5c' : '#10162b';
      this.rect(x, y, w, h, this.vgrad(y, y + h, mix(top, '#000000', dark), mix(low, '#000000', dark)));
      if (this.light !== 'night') this.poly([x + w * 0.15, y + h, x + w * 0.55, y, x + w * 0.8, y, x + w * 0.4, y + h], this.light === 'dusk' ? 'rgba(255,190,140,.28)' : 'rgba(255,255,255,.16)');
      if (this.r() < 0.5) this.rect(x, y, w, h * (0.2 + this.r() * 0.3), alpha(this.c('#e8e2d4', dark), 0.55));
    }
    this.rect(x + w / 2 - 0.5, y, 1, h, this.c(frame, dark));
    this.rect(x - 1.8, y + h + 1, w + 3.6, 1.6, this.c('#d8d2c6', dark));
    this.rect(x - 1.8, y + h + 2.6, w + 3.6, 1.5, 'rgba(0,0,0,.14)');
  }
  balcony(x: number, y: number, w: number, own: boolean, solid = false) {
    this.window(x + 3, y - 17, w - 6, 16, own, '#e6e0d4', 0.1);
    this.rect(x - 2, y, w + 4, 3, this.c('#d9d3c8'));
    this.rect(x - 2, y + 3, w + 4, 3, 'rgba(0,0,0,.2)');
    const rail = this.c('#2e2f33');
    if (solid) { this.siding(x - 2, y - 8, w + 4, 9, '#8a6a55'); this.rect(x - 2.5, y - 9, w + 5, 1.8, this.c('#e2dccf')); }
    else {
      this.rect(x - 2, y - 8, w + 4, 1.3, rail);
      for (let i = x - 2; i <= x + w + 2; i += 3) this.rect(i, y - 8, 0.7, 8, rail);
    }
    if (own) { this.circ(x + 5, y - 11, 3, this.c('#4f8a3c')); this.rect(x + 3.5, y - 10, 3, 2.5, this.c('#b5653f')); }
  }
  door(x: number, y: number, w = 12, h = 19) {
    this.rect(x - w / 2 - 2, y - h - 2, w + 4, h + 2, this.c('#e8e2d6'));
    if (this.light === 'day') this.rect(x - w / 2, y - h, w, h, this.vgrad(y - h, y, '#4a6178', '#2a3644'));
    else { this.glow(x, y - h / 2, 30, '#ffc070', 0.5); this.rect(x - w / 2, y - h, w, h, this.vgrad(y - h, y, '#ffe0a0', '#e9a050')); }
    this.rect(x - 0.5, y - h, 1, h, this.c('#e8e2d6'));
  }

  side(x: number, top: number, bottom: number, depth: number, col: string, floors: number) {
    const rise = depth * 0.28;
    this.poly([x, top, x + depth, top + rise * 0.6, x + depth, bottom - rise, x, bottom], this.c(col, 0.38));
    for (let f = 0; f < floors; f++) for (let i = 0; i < 2; i++) {
      const t0 = 0.18 + i * 0.42, t1 = t0 + 0.24;
      const at = (t: number, v: number) => { const a = top + rise * 0.6 * t, b = bottom - rise * t; return [x + depth * t, a + (b - a) * v]; };
      const v0 = 1 - (f + 0.75) / floors, v1 = 1 - (f + 0.3) / floors;
      const lit = this.light !== 'day' && this.r() < this.k.lit * 0.6;
      this.poly([...at(t0, v0), ...at(t1, v0), ...at(t1, v1), ...at(t0, v1)], lit ? '#d99a52' : this.light === 'night' ? '#0e1326' : this.c('#3b4f68', 0.3));
    }
    return rise;
  }

  block() {
    const { s, ground, w } = this, john = s.look === 'john', healey = s.look === 'healey';
    const fh = Math.min(28, 100 / s.floors), H = fh * s.floors, W = Math.min(w * 0.56, 210), depth = 34;
    const x = (w - W - depth) / 2 + (john ? -14 : 6), top = ground - H, bays = 5, bw = W / bays;
    this.oval(x + W / 2 + 20, ground + 2, W * 0.65, 7, 'rgba(10,15,10,.25)');
    const rise = this.side(x + W, top, ground, depth, s.wall, s.floors);
    this.bricks(x, top, W, H, s.wall);
    if (s.roofShape === 'gable') {
      this.poly([x - 5, top + 1, x + 16, top - 20, x + W - 10, top - 20, x + W + 5, top + 1], this.vgrad(top - 20, top, this.c(s.roof), this.c(s.roof, 0.25)));
      this.poly([x + W - 10, top - 20, x + W + depth - 8, top - 20 + rise * 0.5, x + W + depth + 3, top + rise * 0.6 + 1, x + W + 5, top + 1], this.c(s.roof, 0.45));
      for (let i = 4; i < 20; i += 4) this.rect(x + 16 - i, top - 20 + i, W - 26 + i * 1.7, 0.6, 'rgba(0,0,0,.12)');
    } else if (s.roofShape === 'shed') {
      const back = top + rise * 0.6;
      this.poly([x + W, top - 12, x + W + depth, back, x + W + depth, back + 4, x + W, top + 4], this.c(s.wall, 0.38));
      this.poly([x - 6, top - 16, x + W + 6, top - 16, x + W + depth + 5, back - 3, x + depth, back - 3], this.c(s.roof, 0.15));
      this.siding(x, top - 12, W, 14, s.trim);
      this.poly([x + W + 6, top - 16, x + W + depth + 5, back - 3, x + W + depth + 5, back + 1, x + W + 6, top - 11], this.c(s.roof, 0.45));
      this.rect(x - 6, top - 16, W + 12, 5, this.c(s.roof));
      this.rect(x - 6, top - 16, W + 12, 1.3, mix(this.c(s.roof), '#ffffff', 0.25));
      this.rect(x, top - 11, W, 12, this.vgrad(top - 11, top + 1, 'rgba(0,0,0,.3)', 'rgba(0,0,0,0)'));
    } else {
      this.rect(x - 2, top - 5, W + 4, 6, this.c(s.trim));
      this.poly([x + W + 2, top - 5, x + W + depth + 1, top - 5 + rise * 0.6, x + W + depth + 1, top + 1 + rise * 0.6, x + W + 2, top + 1], this.c(s.trim, 0.4));
    }
    const shed = s.roofShape === 'shed', wallTop = top + 1;
    if (!shed) this.rect(x, top + 1, W, 6, this.vgrad(top + 1, top + 7, 'rgba(0,0,0,.28)', 'rgba(0,0,0,0)'));
    const ownBay = john ? 3 : 1;
    for (let b = 0; b < bays; b++) {
      const bx = x + b * bw, mid = b === 2, stack = s.balconies && (b === 1 || b === 3);
      if (stack) { this.siding(bx + 2, wallTop, bw - 4, ground - wallTop, s.trim, 0.12); this.rect(bx + 2, wallTop, 3, ground - wallTop, 'rgba(0,0,0,.16)'); }
      if (shed && mid) {
        this.bricks(bx + 4, top - 22, bw - 8, H + 22, mix(s.wall, '#5a2a1a', 0.12));
        this.rect(bx + bw - 4, top - 11, 5, H + 11, 'rgba(0,0,0,.2)');
        this.poly([bx + bw - 4, top - 22, bx + bw + 3, top - 19, bx + bw + 3, top - 16, bx + bw - 4, top - 16], this.c(s.wall, 0.45));
        this.rect(bx + 2, top - 26, bw - 4, 4.5, this.c(s.roof, 0.2));
      } else if (mid) {
        this.siding(bx + 5, top + 1, bw - 10, H - 1, mix(s.trim, '#ffffff', 0.2));
        this.rect(bx + 5, top + 1, 2.5, H, 'rgba(0,0,0,.18)');
        if (s.roofShape === 'gable') {
          this.poly([bx + 1, top + 2, bx + bw / 2, top - 22, bx + bw - 1, top + 2], this.c(s.trim));
          this.g.strokeStyle = this.c('#f2ece0'); this.g.lineWidth = 2.2; this.g.beginPath(); this.g.moveTo(bx, top + 3); this.g.lineTo(bx + bw / 2, top - 23); this.g.lineTo(bx + bw, top + 3); this.g.stroke();
          this.circ(bx + bw / 2, top - 7, 3.5, this.c('#4a5a6a'));
        }
      }
      for (let f = 0; f < s.floors; f++) {
        const fy = ground - f * fh, own = f === s.mine && (b === ownBay || b === ownBay + (john ? 1 : -1));
        if (mid && f === 0) { this.door(bx + bw / 2, fy); this.rect(bx + 3, fy - 25, bw - 6, 3.5, this.c('#e8e2d6')); this.rect(bx + 3, fy - 21.5, bw - 6, 2.5, 'rgba(0,0,0,.2)'); }
        else if (stack && (f > 0 || shed)) this.balcony(bx + 7, fy - 3, bw - 14, own, shed);
        else if (stack) this.window(bx + 10, fy - fh * 0.78, bw - 20, fh * 0.66, own);
        else if (mid) this.window(bx + bw / 2 - 5, fy - fh * 0.8, 10, fh * 0.6);
        else this.window(bx + bw * (healey ? 0.2 : 0.3), fy - fh * 0.74, bw * (healey ? 0.6 : 0.4), fh * 0.46, own);
      }
    }
    if (john) for (const b of [0, 4]) {
      const bx = x + b * bw;
      this.poly([bx - 2, top + 3, bx + bw / 2, top - 24, bx + bw + 2, top + 3], this.c(s.trim));
      for (let i = 0; i < 20; i += 3.5) { const o = ((bw / 2 + 2) * (27 - i)) / 27; this.rect(bx + bw / 2 - o, top + 3 - i, o * 2, 0.6, 'rgba(0,0,0,.1)'); }
      this.g.strokeStyle = this.c('#f2ece0'); this.g.lineWidth = 2.4; this.g.lineJoin = 'round'; this.g.beginPath(); this.g.moveTo(bx - 4, top + 5); this.g.lineTo(bx + bw / 2, top - 25); this.g.lineTo(bx + bw + 4, top + 5); this.g.stroke();
      this.rect(bx + bw / 2 - 4, top - 11, 8, 9, this.c('#4a5a6a'));
      this.rect(bx + bw / 2 - 0.4, top - 11, 0.8, 9, this.c('#f2ece0'));
    }
    this.rect(x, top, W, H, this.hgrad(x, x + W, 'rgba(255,240,220,.08)', 'rgba(0,0,20,0)', 'rgba(0,0,20,.1)'));
    this.rect(x, ground - 3, W, 3, this.c('#8d877c'));
    const dx = x + 2.5 * bw;
    if (john) {
      this.poly([dx - 22, ground, dx + 22, ground, dx + 34, ground + 16, dx - 34, ground + 16], this.c('#d4cec2'));
      this.rect(dx + 12, ground - 13, 8, 9, this.c('#8a9098'));
      for (let i = 0; i < 3; i++) this.rect(dx + 13, ground - 12 + i * 3, 6, 0.6, 'rgba(0,0,0,.3)');
      this.patio(x + 3 * bw + 2, ground + 8, bw * 2 + 8);
      this.rect(x - 2, ground + 2, bw * 2 - 4, 6, this.c('#7a5a40'));
      for (let i = 0; i < 4; i++) this.shrub(x + 10 + i * 19, ground + 5, 1);
      this.tree(x - 26, ground + 10, 1.15);
      this.tree(x + W + depth + 34, ground + 6, 0.9, '#5a8440');
    } else {
      for (let i = 0; i < 9; i++) { const sx = x + 10 + i * ((W - 20) / 8); if (Math.abs(sx - dx) > 16) this.shrub(sx, ground + 5, 0.9 + this.r() * 0.3); }
      this.tree(x - 24, ground + 8, 1.45, '#4b7a3c');
      this.tree(x + W + depth + 26, ground + 14, 1.3, '#6b8a3a');
    }
    this.path(dx, ground + (john ? 15 : 0), ground + 17);
    this.walk(ground + 17);
    this.lamp(dx - (john ? 46 : 40), ground + 17, 0.9);
  }

  patio(x: number, y: number, w: number) {
    const g = this.g, wood = '#7a5236';
    this.rect(x + 6, y - 30, 2.5, 20, this.c(wood, 0.2)); this.rect(x + w - 8, y - 30, 2.5, 20, this.c(wood, 0.2));
    g.strokeStyle = this.c('#e8e0d0'); g.lineWidth = 0.8; g.beginPath(); g.moveTo(x + 7, y - 28); g.lineTo(x + 18, y - 22); g.moveTo(x + w - 7, y - 28); g.lineTo(x + w - 18, y - 22); g.stroke();
    g.beginPath(); g.moveTo(x + 17, y - 23); g.quadraticCurveTo(x + w / 2, y - 8, x + w - 17, y - 23); g.quadraticCurveTo(x + w / 2, y - 17, x + 17, y - 23);
    g.fillStyle = this.light === 'night' ? '#2f6fc0' : this.c('#1f8fff'); g.fill();
    if (this.light !== 'day') for (let i = 0; i < 8; i++) { const t = i / 7, lx = x + 8 + t * (w - 16), ly = y - 32 + Math.sin(t * Math.PI) * 4; this.glow(lx, ly, 5, '#ffd080', 0.7); this.circ(lx, ly, 0.9, '#fff0c0'); }
    this.rect(x, y - 15, w, 15, this.c(wood));
    for (let i = 0; i < w; i += 4.5) { this.rect(x + i, y - 15, 0.7, 15, 'rgba(0,0,0,.25)'); if ((i / 4.5) % 3 === 0) this.rect(x + i, y - 15, 4.5, 15, 'rgba(255,220,180,.06)'); }
    this.rect(x - 1, y - 16.5, w + 2, 2.2, this.c('#8f6444'));
    this.rect(x, y, w, 2.5, 'rgba(0,0,0,.2)');
  }

  slab() {
    const { s, ground, w } = this, fh = Math.min(24, (ground - 40) / s.floors), H = fh * s.floors, W = Math.min(w * 0.68, 250), depth = 26;
    const x = (w - W - depth) / 2 + 10, top = ground - H, bays = 10, bw = W / bays;
    this.oval(x + W / 2 + 14, ground + 2, W * 0.6, 7, 'rgba(10,15,10,.25)');
    const rise = this.side(x + W, top, ground, depth, s.trim, s.floors);
    this.rect(x + W * 0.62, top - 12, 46, 12, this.c('#c9c8c2')); this.rect(x + W * 0.62 + 46, top - 12, 8, 12, this.c('#c9c8c2', 0.35));
    this.rect(x, top, W, H, this.c(s.wall));
    const gy = ground - fh;
    const was = s.brick; this.s = { ...s, brick: true }; this.bricks(x, gy, W, fh, s.trim, 0.18); this.s = { ...s, brick: was };
    const way = x + bw * 6.5;
    this.rect(way - bw, gy + 3, bw * 2, fh - 3, this.light === 'day' ? this.vgrad(gy, ground, '#3a3a3c', '#8a8478') : this.vgrad(gy, ground, '#6a4a30', '#e0a860'));
    if (this.light !== 'day') this.glow(way, ground - 8, 40, '#ffc070', 0.45);
    this.rect(way - 12, gy + 9, 24, fh - 9, this.light === 'day' ? this.vgrad(gy + 9, ground, '#cfe3f2', '#8fae72') : '#3a4466');
    this.poly([way - bw, ground, way - 12, ground - 5, way + 12, ground - 5, way + bw, ground], this.light === 'day' ? '#b8b2a6' : '#c99a60');
    if (s.look === 'weston') {
      this.rect(way - bw - 2, gy - 1, bw * 2 + 4, 7, this.c('#f4f3ee'));
      this.g.fillStyle = this.c('#3a3d44'); this.g.font = '700 5px Helvetica, Arial, sans-serif'; this.g.textAlign = 'center'; this.g.fillText('W E S T O N', way, gy + 4.4);
    }
    for (let b = 0; b < bays; b++) if (b < 5 || b > 7) this.window(x + b * bw + 5, gy + 7, bw - 10, fh - 13, s.mine === 0 && b === 3, '#d8d6d0', 0.15);
    for (let b = 0; b <= bays; b += 1) if (b !== 6 && b !== 7) this.rect(x + b * bw - 1.8, gy, 3.6, fh, this.c(s.wall));
    this.rect(x, gy, W, 6, this.vgrad(gy, gy + 6, 'rgba(0,0,0,.35)', 'rgba(0,0,0,0)'));
    for (let f = 1; f < s.floors; f++) {
      const fy = ground - f * fh;
      for (let b = 0; b < bays; b++) {
        const own = f === s.mine && b === 3;
        this.window(x + b * bw + 1.6, fy - fh * 0.84, bw - 3.2, fh * 0.5, own, '#e2e3df');
        for (let q = 0; q < bw; q += 2.5) this.rect(x + b * bw + q, fy - fh * 0.28, 0.8, fh * 0.28, 'rgba(0,0,0,.07)');
        if (s.look === 'weston' && (b + f) % 2 === 0) { this.rect(x + b * bw + bw * 0.55, fy - fh * 0.3, 8, 4.5, this.c('#a7aaae')); this.rect(x + b * bw + bw * 0.55, fy - fh * 0.3 + 4.5, 8, 1.2, 'rgba(0,0,0,.2)'); }
        this.rect(x + b * bw, fy - fh, 0.7, fh, 'rgba(0,0,0,.1)');
      }
    }
    this.rect(x - 2, top - 5, W + 4, 6, this.c('#f2f1ec'));
    this.s = { ...s, brick: true }; this.bricks(x - 22, top - 10, 26, H + 10, s.trim); this.s = { ...s, brick: was };
    this.rect(x - 23, top - 12, 28, 3, this.c('#c9c4b8'));
    this.rect(x + 4, top - 5, 6, H + 5, this.hgrad(x + 4, x + 10, 'rgba(0,0,0,.25)', 'rgba(0,0,0,0)'));
    for (let f = 0; f < s.floors; f++) this.window(x - 12, ground - (f + 1) * fh + 5, 6, fh - 10, false, '#b9bcbc');
    this.poly([x + W + 2, top - 5, x + W + depth + 1, top - 5 + rise * 0.6, x + W + depth + 1, top + 1 + rise * 0.6, x + W + 2, top + 1], this.c('#f2f1ec', 0.4));
    this.rect(x, top + 1, W, H, this.hgrad(x, x + W, 'rgba(255,240,220,.1)', 'rgba(0,0,20,.08)'));
    this.path(way, ground, ground + 17, 22);
    this.walk(ground + 17);
    for (let i = 0; i < 6; i++) this.shrub(x + 6 + i * 22, ground + 6, 0.9);
    this.g.strokeStyle = this.c('#6d737a'); this.g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { this.g.beginPath(); this.g.arc(x + bw * 8.2 + i * 6, ground + 12, 3, Math.PI, 0); this.g.lineTo(x + bw * 8.2 + i * 6 + 3, ground + 16); this.g.stroke(); }
    this.tree(x - 40, ground + 14, 1.3);
    this.tree(x + W + depth + 18, ground + 10, 1.1, '#5f8a3e');
    this.lamp(way - 40, ground + 17, 0.9);
  }

  house() {
    const { s, ground, w } = this, fh = 30, H = fh * s.floors, W = 130, depth = 40, x = (w - W - depth) / 2, top = ground - H;
    this.oval(x + W / 2 + 20, ground + 2, W * 0.7, 7, 'rgba(10,15,10,.25)');
    const rise = this.side(x + W, top, ground, depth, s.wall, s.floors);
    if (s.brick) this.bricks(x, top, W, H, s.wall); else this.siding(x, top, W, H, s.wall);
    this.rect(x + W - 34, top - 44, 11, 30, this.c('#8a4a3a'));
    this.poly([x - 8, top + 2, x + 20, top - 34, x + W - 4, top - 34, x + W + 8, top + 2], this.vgrad(top - 34, top, this.c(s.roof), this.c(s.roof, 0.25)));
    this.poly([x + W - 4, top - 34, x + W + depth + 5, top + rise * 0.6 + 2, x + W + 8, top + 2], this.c(s.wall, 0.4));
    this.rect(x, top + 2, W, 6, this.vgrad(top + 2, top + 8, 'rgba(0,0,0,.3)', 'rgba(0,0,0,0)'));
    for (let f = 0; f < s.floors; f++) for (let b = 0; b < 3; b++) {
      const bx = x + 22 + b * 43, fy = ground - f * fh;
      if (f === 0 && b === 1) this.door(bx, fy, 13, 21);
      else { this.rect(bx - 15, fy - 23, 5, 16, this.c('#3f5a4a')); this.rect(bx + 10, fy - 23, 5, 16, this.c('#3f5a4a')); this.window(bx - 8, fy - 22, 16, 14, f === s.mine && b === 0); }
    }
    this.rect(x + 40, ground - 28, 50, 4, this.c(s.trim)); this.rect(x + 42, ground - 24, 3, 24, this.c(s.trim)); this.rect(x + 85, ground - 24, 3, 24, this.c(s.trim));
    this.path(x + 65, ground, ground + 17);
    this.walk(ground + 17);
    this.shrub(x + 18, ground + 5, 1.2); this.shrub(x + 110, ground + 5, 1.2);
    this.tree(x - 44, ground + 10, 1.4); this.tree(x + W + depth + 46, ground + 8, 1.1, '#6b8a3a');
    this.lamp(x + 20, ground + 17, 0.9);
  }

  paint() {
    this.sky(); this.backdrop(); this.lawn();
    if (this.s.form === 'slab') this.slab(); else if (this.s.form === 'house') this.house(); else this.block();
    const { w, h, g } = this;
    if (this.light === 'dusk') this.rect(0, 0, w, h, this.vgrad(0, h, 'rgba(60,40,120,.12)', 'rgba(255,140,80,.12)'));
    if (this.light === 'day') this.rect(0, 0, w, h, this.hgrad(0, w, 'rgba(255,245,220,.1)', 'rgba(255,245,220,0)'));
    const v = g.createRadialGradient(w / 2, h * 0.5, h * 0.4, w / 2, h * 0.5, w * 0.65);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,10,.22)');
    this.rect(0, 0, w, h, v);
  }
}

const cache = new Map<string, HTMLCanvasElement>();

export function homeArt(s: Scene, light: Light, w: number, h: number, above = 0, below = 0): HTMLCanvasElement {
  const key = `${s.look}|${s.seed}|${s.mine}|${s.wall}|${light}|${w}x${h}|${above}|${below}`, dpr = 2;
  let src = cache.get(key);
  if (!src) {
    src = document.createElement('canvas');
    src.width = w * dpr; src.height = h * dpr;
    const g = src.getContext('2d');
    if (g) {
      const k = Math.min((h - above - below) / 150, w / 330), dw = w / k, dh = h / k;
      g.scale(dpr * k, dpr * k);
      const p = new Painter(g, dw, dh, s, light);
      p.ground = dh - below / k - 26;
      p.paint();
    }
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    cache.set(key, src);
  }
  const out = document.createElement('canvas');
  out.width = src.width; out.height = src.height;
  out.getContext('2d')?.drawImage(src, 0, 0);
  out.setAttribute('aria-hidden', 'true');
  return out;
}
