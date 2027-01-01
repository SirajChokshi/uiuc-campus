import { makeRng } from '../../../core/load.ts';
import { CELL_PAD, FAMILIES, LAYOUT, type Family } from './stock-atlas.ts';

type G = CanvasRenderingContext2D;
export const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
export const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((o, s) => o | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
export const dk = (c: number, t = 0.3) => mix(c, 0x000000, t), lt = (c: number, t = 0.3) => mix(c, 0xffffff, t);
export const luma = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
export const on = (c: number) => (luma(c) > 0.56 ? 0x1e1c1a : 0xf6f2ea);
export const SANS = '700 {s}px Helvetica, Arial, sans-serif', BOLD = '900 {s}px "Arial Black", Impact, Arial, sans-serif', SERIF = '700 {s}px Georgia, "Times New Roman", serif', SCRIPT = 'italic 600 {s}px Georgia, serif', THIN = '500 {s}px Helvetica, Arial, sans-serif';

export class Art {
  g: G; w: number; h: number; i: number; R: () => number;
  constructor(g: G, w: number, h: number, i: number, R: () => number) { this.g = g; this.w = w; this.h = h; this.i = i; this.R = R; }
  r(a = 0, b = 1) { return a + this.R() * (b - a); }
  of<T>(l: readonly T[]) { return l[Math.floor(this.R() * l.length)]; }
  at<T>(l: readonly T[], k = 0) { return l[(this.i + k) % l.length]; }
  rect(c: number | string, x: number, y: number, w: number, h: number) { this.g.fillStyle = typeof c === 'number' ? css(c) : c; this.g.fillRect(x, y, w, h); }
  fill(c: number | string) { this.rect(c, -6, -6, this.w + 12, this.h + 12); }
  round(c: number | string, x: number, y: number, w: number, h: number, r: number) { const g = this.g; g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); g.fill(); }
  dot(c: number | string | CanvasGradient, x: number, y: number, rx: number, ry = rx, a = 0) { const g = this.g; g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), a, 0, 7); g.fill(); }
  ring(c: number | string, x: number, y: number, rx: number, lw: number, ry = rx, a0 = 0, a1 = 7) { const g = this.g; g.strokeStyle = typeof c === 'number' ? css(c) : c; g.lineWidth = lw; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, a0, a1); g.stroke(); }
  poly(c: number | string | CanvasGradient, p: number[]) { const g = this.g; g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); for (let k = 0; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]); g.closePath(); g.fill(); }
  line(c: number | string, lw: number, ...p: number[]) { const g = this.g; g.strokeStyle = typeof c === 'number' ? css(c) : c; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); for (let k = 0; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]); g.stroke(); }
  grad(x0: number, y0: number, x1: number, y1: number, ...stops: (number | string)[]) {
    const q = this.g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, k) => q.addColorStop(k / (stops.length - 1), typeof c === 'number' ? css(c) : c));
    return q;
  }
  fade(x: number, y: number, w: number, h: number, across: boolean, ...stops: (number | string)[]) { this.g.fillStyle = across ? this.grad(x, 0, x + w, 0, ...stops) : this.grad(0, y, 0, y + h, ...stops); this.g.fillRect(x, y, w, h); }
  ball(c: number, x: number, y: number, rx: number, ry = rx) {
    const q = this.g.createRadialGradient(x - rx * 0.35, y - ry * 0.4, rx * 0.05, x, y, Math.max(rx, ry) * 1.05);
    q.addColorStop(0, css(lt(c, 0.45))); q.addColorStop(0.45, css(c)); q.addColorStop(1, css(dk(c, 0.5)));
    this.dot(q, x, y, rx, ry);
  }
  cyl(x: number, y: number, w: number, h: number, k = 1) { this.fade(x, y, w, h, true, `rgba(0,0,0,${0.45 * k})`, 'rgba(0,0,0,0)', `rgba(255,255,255,${0.35 * k})`, 'rgba(255,255,255,0)', `rgba(0,0,0,${0.15 * k})`, `rgba(0,0,0,${0.5 * k})`); }
  say(s: string, x: number, y: number, max: number, size: number, c: number | string, font = SANS) {
    const g = this.g;
    g.font = font.replace('{s}', '20');
    const k = Math.min(size, (max / Math.max(1, g.measureText(s).width)) * 20);
    g.font = font.replace('{s}', k.toFixed(1)); g.fillStyle = typeof c === 'number' ? css(c) : c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
  }
  print(c: number, x: number, y: number, w: number, n: number, gap = 4, a = 0.55) {
    this.g.globalAlpha = a;
    for (let k = 0; k < n; k++) this.rect(c, x, y + k * gap, w * this.r(0.55, 1), Math.max(1.2, gap * 0.4));
    this.g.globalAlpha = 1;
  }
  grain(n: number, a = 0.08, s = 2) { for (let k = 0; k < n; k++) this.rect(k % 2 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`, this.r(0, this.w), this.r(0, this.h), s * this.r(0.6, 1.6), s * this.r(0.6, 1.6)); }
  finish(k = 1) {
    const { w, h } = this;
    this.fade(0, 0, w, h, true, `rgba(0,0,0,${0.22 * k})`, 'rgba(0,0,0,0)', `rgba(255,255,255,${0.1 * k})`, 'rgba(0,0,0,0)', `rgba(0,0,0,${0.25 * k})`);
    this.fade(0, h * 0.7, w, h * 0.3, false, 'rgba(0,0,0,0)', `rgba(0,0,0,${0.25 * k})`);
    this.g.strokeStyle = 'rgba(0,0,0,.35)'; this.g.lineWidth = 3; this.g.strokeRect(0, 0, w, h);
  }
  clip(x: number, y: number, w: number, h: number, f: () => void) { this.g.save(); this.g.beginPath(); this.g.rect(x, y, w, h); this.g.clip(); f(); this.g.restore(); }
  turn(x: number, y: number, a: number, f: () => void) { this.g.save(); this.g.translate(x, y); this.g.rotate(a); f(); this.g.restore(); }
}

const SKIES: [number, number, number][] = [[0x2a5a9a, 0xa8c8e0, 0x4a6a3a], [0x3a3a6a, 0xe89a5a, 0x4a2e2a], [0x1a2a4a, 0x6a7aa0, 0x1e2a30], [0x5a9ac8, 0xe0ecf0, 0x2a6a8a], [0x8a4a3a, 0xe8c080, 0x7a4a2a], [0x2a4a4a, 0x9ab8a0, 0x24382a]];
function scene(a: Art, x: number, y: number, w: number, h: number, k: number) {
  const [s0, s1, land] = SKIES[k % SKIES.length], hz = y + h * 0.58;
  a.clip(x, y, w, h, () => {
    a.fade(x, y, w, hz - y + 2, false, s0, s1);
    const sx = x + w * a.r(0.25, 0.75), sy = y + h * a.r(0.25, 0.45), q = a.g.createRadialGradient(sx, sy, 1, sx, sy, h * 0.4);
    q.addColorStop(0, 'rgba(255,245,220,.95)'); q.addColorStop(0.15, 'rgba(255,235,200,.5)'); q.addColorStop(1, 'rgba(255,230,200,0)');
    a.g.fillStyle = q; a.g.fillRect(x, y, w, h);
    for (let c = 0; c < 6; c++) a.dot('rgba(255,255,255,.18)', x + a.r(0, w), y + a.r(0.08, 0.4) * h, w * a.r(0.08, 0.2), h * 0.03);
    for (let l = 0; l < 3; l++) {
      const p = [x - 2, y + h + 2], base = hz - h * (0.12 - l * 0.08), amp = h * (0.22 - l * 0.06), ph = a.r(0, 9);
      for (let t = 0; t <= 16; t++) p.push(x + (w * t) / 16, base - amp * (0.5 + 0.3 * Math.sin(t * 0.7 + ph) + 0.2 * Math.sin(t * 1.9 + ph * 2)));
      p.push(x + w + 2, y + h + 2);
      a.poly(mix(s1, land, 0.35 + l * 0.3), p);
    }
    if (k % 3 === 0) { a.fade(x, hz + h * 0.06, w, h * 0.4, false, mix(s1, land, 0.4), dk(land, 0.3)); for (let t = 0; t < 14; t++) a.rect('rgba(255,240,220,.25)', sx - w * 0.1 + a.r(-8, 8), hz + h * 0.1 + t * h * 0.022, w * a.r(0.05, 0.2), 1.5); }
    else for (let t = 0; t < 9; t++) { const tx = x + a.r(0, w), th = h * a.r(0.1, 0.25), ty = y + h * 0.9; a.poly(dk(land, 0.4), [tx - th * 0.25, ty, tx, ty - th, tx + th * 0.25, ty]); }
  });
}
function abstract(a: Art, x: number, y: number, w: number, h: number, k: number, c0: number, c1: number, c2: number) {
  a.clip(x, y, w, h, () => {
    a.fade(x, y, w, h, k % 2 === 0, c0, dk(c0, 0.35));
    const cx = x + w / 2, cy = y + h / 2, m = Math.min(w, h);
    switch (k % 6) {
      case 0: for (let t = 6; t > 0; t--) a.dot(t % 2 ? c1 : c2, cx, cy, (m * t) / 13); break;
      case 1: a.turn(cx, cy, 0.6, () => { for (let t = -8; t < 8; t++) a.rect(t % 2 ? c1 : c2, t * m * 0.12, -m, m * 0.06, m * 2); }); break;
      case 2: for (let t = 0; t < 7; t++) { a.g.globalAlpha = 0.75; a.dot(t % 2 ? c1 : c2, x + a.r(0.1, 0.9) * w, y + a.r(0.1, 0.9) * h, m * a.r(0.12, 0.3)); } a.g.globalAlpha = 1; break;
      case 3: for (let t = 0; t < 16; t++) { const an = (t / 16) * 6.283; a.poly(t % 2 ? c1 : c2, [cx, cy, cx + Math.cos(an) * m, cy + Math.sin(an) * m, cx + Math.cos(an + 0.2) * m, cy + Math.sin(an + 0.2) * m]); } a.ball(c2, cx, cy, m * 0.18); break;
      case 4: for (let t = 0; t < 9; t++) { const p: number[] = []; for (let s = 0; s <= 12; s++) p.push(x + (w * s) / 12, y + h * (0.15 + t * 0.09) + Math.sin(s * 0.8 + t * 0.5) * h * 0.06); a.line(t % 3 ? c1 : c2, m * 0.03, ...p); } break;
      default: for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) { const px = x + (u * w) / 4, py = y + (v * h) / 4; a.poly(a.of([c1, c2, dk(c0, 0.4), lt(c0, 0.3)]), [px, py, px + w / 4, py, (u + v) % 2 ? px : px + w / 4, py + h / 4]); }
    }
  });
}
function figure(a: Art, x: number, y: number, s: number, skin: number, cloth: number, hair: number) {
  a.dot(cloth, x, y + s * 1.5, s * 1.05, s * 0.9); a.rect(dk(skin, 0.2), x - s * 0.18, y + s * 0.3, s * 0.36, s * 0.5);
  a.dot(hair, x, y - s * 0.08, s * 0.5, s * 0.6); a.ball(skin, x, y + s * 0.08, s * 0.38, s * 0.48);
  a.rect('rgba(30,20,15,.6)', x - s * 0.2, y, s * 0.12, s * 0.06); a.rect('rgba(30,20,15,.6)', x + s * 0.08, y, s * 0.12, s * 0.06);
}
function leafShape(a: Art, x: number, y: number, len: number, wid: number, ang: number, c: number) {
  a.turn(x, y, ang, () => {
    const g = a.g;
    g.fillStyle = a.grad(-wid, 0, wid, 0, lt(c, 0.18), c, dk(c, 0.35));
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wid * 1.3, -len * 0.25, wid, -len * 0.75, 0, -len); g.bezierCurveTo(-wid, -len * 0.75, -wid * 1.3, -len * 0.25, 0, 0); g.fill();
    a.line(lt(c, 0.3), Math.max(1, wid * 0.12), 0, 0, 0, -len * 0.92);
  });
}

type Look = 'band' | 'split' | 'badge' | 'diag' | 'frame' | 'plain';
function pack(a: Art, bg: number, ac: number, name: string, sub: string, look: Look, art?: (x: number, y: number, w: number, h: number) => void, font = BOLD) {
  const { w, h } = a, ink = on(bg);
  a.fill(bg);
  let ty = h * 0.2, tc = ink, ax = w * 0.14, ay = h * 0.36, aw = w * 0.72, ah = h * 0.42;
  switch (look) {
    case 'band': a.rect(ac, -6, h * 0.08, w + 12, h * 0.24); tc = on(ac); break;
    case 'split': a.rect(ac, -6, h * 0.55, w + 12, h); break;
    case 'badge': a.dot(ac, w / 2, h * 0.22, w * 0.46, h * 0.17); tc = on(ac); ty = h * 0.22; ay = h * 0.42; ah = h * 0.38; break;
    case 'diag': a.poly(ac, [-6, h * 0.3, w + 6, h * 0.02, w + 6, -6, -6, -6]); a.poly(ac, [-6, h + 6, w + 6, h * 0.72, w + 6, h + 6]); ty = h * 0.34; ay = h * 0.46; ah = h * 0.32; break;
    case 'frame': a.g.strokeStyle = css(ac); a.g.lineWidth = Math.max(2, w * 0.04); a.g.strokeRect(w * 0.07, h * 0.06, w * 0.86, h * 0.88); tc = ac; break;
    case 'plain': a.rect(ac, w * 0.3, h * 0.3, w * 0.4, Math.max(2, h * 0.025)); break;
  }
  if (art) art(ax, ay, aw, ah);
  else { a.dot(look === 'split' ? lt(ac, 0.4) : ac, w / 2, ay + ah / 2, Math.min(aw, ah) * 0.4); a.print(ink, w * 0.2, h * 0.82, w * 0.6, 2); }
  a.say(name, w / 2, ty, w * 0.8, Math.min(h * 0.2, w * 0.3), tc, font);
  if (sub) a.say(sub, w / 2, h * 0.9, w * 0.8, Math.min(h * 0.1, w * 0.16), look === 'split' || look === 'diag' ? on(ac) : ink, THIN);
  a.finish();
}
function blister(a: Art, bg: number, ac: number, name: string, art: (x: number, y: number, w: number, h: number) => void) {
  const { w, h } = a;
  a.fill(bg); a.rect(ac, -6, -6, w + 12, h * 0.3 + 6);
  a.round(0x1a1a1a, w * 0.38, h * 0.05, w * 0.24, h * 0.05, 3);
  a.say(name, w / 2, h * 0.2, w * 0.84, h * 0.12, on(ac), BOLD);
  a.round('rgba(255,255,255,.28)', w * 0.12, h * 0.36, w * 0.76, h * 0.5, 8);
  art(w * 0.18, h * 0.4, w * 0.64, h * 0.42);
  a.line('rgba(255,255,255,.5)', 2, w * 0.2, h * 0.42, w * 0.3, h * 0.39);
  a.print(on(bg), w * 0.15, h * 0.9, w * 0.7, 2);
  a.finish();
}

type Pic = (a: Art, x: number, y: number, w: number, h: number, c: number) => void;
const PICS: Record<string, Pic> = {
  phone: (a, x, y, w, h, c) => { const pw = Math.min(w, h * 0.5), px = x + (w - pw) / 2; a.round(0x18181c, px, y, pw, h, pw * 0.18); a.g.fillStyle = a.grad(px, y, px + pw, y + h, lt(c, 0.3), dk(c, 0.4)); a.g.beginPath(); a.g.roundRect(px + 2, y + 3, pw - 4, h - 6, pw * 0.12); a.g.fill(); },
  phones: (a, x, y, w, h, c) => { const s = Math.min(w, h), cx = x + w / 2, cy = y + h * 0.6; a.ring(c, cx, cy, s * 0.38, s * 0.1, s * 0.45, Math.PI, 0); for (const d of [-1, 1]) a.round(dk(c, 0.2), cx + d * s * 0.38 - s * 0.1, cy - s * 0.1, s * 0.2, s * 0.4, s * 0.08); },
  cable: (a, x, y, w, h, c) => { const s = Math.min(w, h); for (let k = 0; k < 3; k++) a.ring(c, x + w / 2, y + h / 2, s * (0.25 + k * 0.08), s * 0.06); a.rect(0x9a9ca0, x + w / 2 + s * 0.3, y, s * 0.14, s * 0.2); },
  speaker: (a, x, y, w, h, c) => { a.round(c, x + w * 0.15, y, w * 0.7, h, w * 0.15); for (let k = 0; k < 8; k++) a.rect('rgba(0,0,0,.25)', x + w * 0.22, y + h * (0.15 + k * 0.09), w * 0.56, 2); },
  buds: (a, x, y, w, h, c) => { const s = Math.min(w, h); a.round(c, x + w / 2 - s * 0.4, y + h * 0.2, s * 0.8, s * 0.65, s * 0.25); a.rect('rgba(0,0,0,.3)', x + w / 2 - s * 0.4, y + h * 0.2 + s * 0.22, s * 0.8, 1.5); },
  laptop: (a, x, y, w, h, c) => { a.rect(0x202024, x + w * 0.1, y, w * 0.8, h * 0.82); a.fade(x + w * 0.13, y + 2, w * 0.74, h * 0.82 - 4, false, lt(c, 0.3), dk(c, 0.3)); a.rect(0xa8acb0, x, y + h * 0.82, w, h * 0.12); },
  camera: (a, x, y, w, h, c) => { a.round(0x26262a, x, y + h * 0.2, w, h * 0.7, 4); a.rect(0x26262a, x + w * 0.3, y + h * 0.08, w * 0.3, h * 0.2); a.ball(0x3a3e48, x + w / 2, y + h * 0.55, h * 0.3); a.dot(c, x + w / 2, y + h * 0.55, h * 0.12); },
  padlock: (a, x, y, w, h, c) => { const s = Math.min(w, h), cx = x + w / 2; a.ring(0xb8bcc0, cx, y + h * 0.42, s * 0.22, s * 0.1, s * 0.3, Math.PI, 0); a.round(c, cx - s * 0.34, y + h * 0.4, s * 0.68, h * 0.55, 4); a.cyl(cx - s * 0.34, y + h * 0.4, s * 0.68, h * 0.55, 0.6); a.dot(0x1a1a1a, cx, y + h * 0.65, s * 0.07); },
  knob: (a, x, y, w, h, c) => { const s = Math.min(w, h); a.ball(dk(c, 0.2), x + w / 2, y + h / 2, s * 0.48); a.ball(c, x + w / 2, y + h / 2, s * 0.34); a.rect(0x1a1a1a, x + w / 2 - 1.5, y + h / 2 - 5, 3, 10); },
  lever: (a, x, y, w, h, c) => { const s = Math.min(w, h); a.ball(c, x + w * 0.3, y + h / 2, s * 0.3); a.round(c, x + w * 0.3, y + h / 2 - s * 0.1, w * 0.65, s * 0.2, s * 0.1); a.rect('rgba(255,255,255,.4)', x + w * 0.35, y + h / 2 - s * 0.07, w * 0.5, 2); },
  hammer: (a, x, y, w, h, c) => { a.rect(c, x + w * 0.44, y + h * 0.2, w * 0.14, h * 0.8); a.round(0x8a8e94, x + w * 0.15, y + h * 0.05, w * 0.7, h * 0.2, 3); },
  driver: (a, x, y, w, h, c) => { for (let k = 0; k < 3; k++) { const px = x + w * (0.2 + k * 0.3); a.round(c, px - w * 0.08, y, w * 0.16, h * 0.45, 4); a.rect(0xa8acb0, px - 1.5, y + h * 0.45, 3, h * 0.55); } },
  wrench: (a, x, y, w, h) => { a.line(0xa8acb2, w * 0.14, x + w * 0.3, y + h * 0.85, x + w * 0.7, y + h * 0.2); a.ring(0xa8acb2, x + w * 0.72, y + h * 0.18, w * 0.14, w * 0.09); a.ring(0xa8acb2, x + w * 0.28, y + h * 0.86, w * 0.12, w * 0.09); },
  screws: (a, x, y, w, h, c) => { for (let k = 0; k < 10; k++) a.turn(x + a.r(0.15, 0.85) * w, y + a.r(0.15, 0.85) * h, a.r(0, 3), () => { a.rect(c, -1.5, -7, 3, 14); a.rect(c, -4, -8, 8, 3); }); },
  drill: (a, x, y, w, h, c) => { a.round(c, x + w * 0.15, y + h * 0.1, w * 0.6, h * 0.3, 6); a.rect(0x2a2a2a, x + w * 0.75, y + h * 0.18, w * 0.2, h * 0.14); a.poly(c, [x + w * 0.3, y + h * 0.35, x + w * 0.5, y + h * 0.35, x + w * 0.45, y + h * 0.8, x + w * 0.25, y + h * 0.8]); a.round(0x2a2a2a, x + w * 0.15, y + h * 0.78, w * 0.4, h * 0.2, 3); },
  bulb: (a, x, y, w, h, c) => { const s = Math.min(w, h); a.ball(c, x + w / 2, y + h * 0.38, s * 0.34); a.rect(0x9a9a9a, x + w / 2 - s * 0.14, y + h * 0.38 + s * 0.28, s * 0.28, s * 0.25); },
  pill: (a, x, y, w, h, c) => { a.turn(x + w / 2, y + h / 2, -0.6, () => { const s = Math.min(w, h); a.round(c, -s * 0.5, -s * 0.2, s, s * 0.4, s * 0.2); a.round(0xf4f4f0, 0, -s * 0.2, s * 0.5, s * 0.4, s * 0.2); }); },
  cross: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.8, cx = x + w / 2, cy = y + h / 2; a.rect(c, cx - s / 2, cy - s / 6, s, s / 3); a.rect(c, cx - s / 6, cy - s / 2, s / 3, s); },
  pen: (a, x, y, w, h, c) => { const pw = Math.min(w * 0.5, h * 0.3), px = x + (w - pw) / 2; a.round(0x1c1c20, px + pw * 0.2, y, pw * 0.6, h * 0.25, 3); a.round(c, px, y + h * 0.18, pw, h * 0.82, pw * 0.4); a.cyl(px, y + h * 0.2, pw, h * 0.78, 0.8); },
  fruit: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.32; a.ball(c, x + w / 2 - s * 0.5, y + h * 0.6, s); a.ball(lt(c, 0.15), x + w / 2 + s * 0.5, y + h * 0.5, s); leafShape(a, x + w / 2, y + h * 0.35, s * 1.2, s * 0.5, 0.6, 0x4a8a3a); },
  drop: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.35, cx = x + w / 2, cy = y + h * 0.6; a.poly(c, [cx - s * 0.9, cy - s * 0.3, cx, cy - s * 1.6, cx + s * 0.9, cy - s * 0.3]); a.ball(c, cx, cy, s); },
  leaf: (a, x, y, w, h, c) => { for (const t of [-0.7, 0, 0.7]) leafShape(a, x + w / 2, y + h, h * 0.95, Math.min(w, h) * 0.25, t, c); },
  gear: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.4, cx = x + w / 2, cy = y + h / 2; for (let k = 0; k < 10; k++) a.turn(cx, cy, k * 0.628, () => a.rect(c, -s * 0.15, -s * 1.15, s * 0.3, s * 0.4)); a.ring(c, cx, cy, s * 0.7, s * 0.4); },
  wheel: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.45, cx = x + w / 2, cy = y + h / 2; for (let k = 0; k < 8; k++) a.line(0x8a8a8a, 1, cx, cy, cx + Math.cos(k * 0.785) * s, cy + Math.sin(k * 0.785) * s); a.ring(c, cx, cy, s, s * 0.22); },
  vac: (a, x, y, w, h, c) => { a.line(0x8a8e94, 4, x + w * 0.55, y, x + w * 0.45, y + h * 0.9); a.round(c, x + w * 0.38, y + h * 0.3, w * 0.24, h * 0.5, 6); a.round(0x2a2a2e, x + w * 0.25, y + h * 0.85, w * 0.45, h * 0.15, 3); },
  sew: (a, x, y, w, h, c) => { a.round(c, x, y + h * 0.8, w, h * 0.2, 3); a.round(c, x + w * 0.68, y + h * 0.1, w * 0.28, h * 0.8, 4); a.round(c, x + w * 0.05, y + h * 0.1, w * 0.9, h * 0.3, 5); a.rect(c, x + w * 0.08, y + h * 0.3, w * 0.18, h * 0.3); },
  kettle: (a, x, y, w, h, c) => { a.ring(0x2a2a2a, x + w * 0.75, y + h * 0.5, h * 0.25, 4); a.poly(c, [x + w * 0.3, y + h * 0.1, x + w * 0.65, y + h * 0.1, x + w * 0.75, y + h, x + w * 0.2, y + h]); a.cyl(x + w * 0.25, y + h * 0.1, w * 0.45, h * 0.9, 0.6); },
  coil: (a, x, y, w, h, c) => { const s = Math.min(w, h); for (let k = 0; k < 5; k++) a.ring(k % 2 ? c : lt(c, 0.3), x + w / 2, y + h / 2, s * (0.22 + k * 0.06), 2); },
  cup: (a, x, y, w, h, c) => { const s = Math.min(w, h); a.ring(c, x + w / 2 + s * 0.3, y + h * 0.5, s * 0.15, 3); a.round(c, x + w / 2 - s * 0.35, y + h * 0.25, s * 0.65, s * 0.55, 8); a.rect(dk(c, 0.3), x + w / 2 - s * 0.45, y + h * 0.25 + s * 0.55, s * 0.9, 3); },
  bowl: (a, x, y, w, h, c) => { a.ball(0xf0ece4, x + w / 2, y + h / 2, w * 0.48, h * 0.48); for (let k = 0; k < 9; k++) a.ball(k % 3 ? c : 0x5a8a3a, x + w / 2 + a.r(-0.28, 0.28) * w, y + h / 2 + a.r(-0.25, 0.25) * h, h * 0.13); },
  choc: (a, x, y, w, h, c) => { for (let u = 0; u < 3; u++) for (let v = 0; v < 2; v++) a.ball(c, x + w * (0.2 + u * 0.3), y + h * (0.28 + v * 0.46), Math.min(w / 7, h / 4.5)); },
  battery: (a, x, y, w, h, c) => { for (let k = 0; k < 4; k++) { const px = x + (k * w) / 4; a.rect(0x202020, px + 2, y, w / 4 - 4, h); a.rect(c, px + 2, y, w / 4 - 4, h * 0.35); a.cyl(px + 2, y, w / 4 - 4, h, 0.8); } },
  filter: (a, x, y, w, h, c) => { a.round(c, x + w * 0.25, y, w * 0.5, h, 6); a.cyl(x + w * 0.25, y, w * 0.5, h); a.rect(0x2a2a2a, x + w * 0.25, y, w * 0.5, h * 0.12); },
  crest: (a, x, y, w, h, c) => { const s = Math.min(w, h) * 0.45, cx = x + w / 2, cy = y + h / 2; a.poly(c, [cx - s, cy - s, cx + s, cy - s, cx + s * 0.8, cy + s * 0.4, cx, cy + s, cx - s * 0.8, cy + s * 0.4]); a.dot(dk(c, 0.5), cx, cy - s * 0.1, s * 0.4); },
};
const pic = (a: Art, k: string, c: number) => (x: number, y: number, w: number, h: number) => PICS[k](a, x, y, w, h, c);

 
function bottleShape(a: Art, x: number, y: number, w: number, h: number, body: number, label: number, cap: number, kind: number, ink = on(label)) {
  const neck = kind === 1 ? 0.42 : kind === 2 ? 0.5 : 0.3, sh = kind === 0 ? 0.62 : kind === 1 ? 0.72 : kind === 2 ? 0.8 : 0.55, top = y - h, by = y - h * sh, g = a.g;
  g.fillStyle = css(body); g.beginPath();
  g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, by + h * 0.08); g.quadraticCurveTo(x - w / 2, by, x - (w * neck) / 2, by - h * 0.1);
  g.lineTo(x - (w * neck) / 2, top + h * 0.04); g.lineTo(x + (w * neck) / 2, top + h * 0.04); g.lineTo(x + (w * neck) / 2, by - h * 0.1);
  g.quadraticCurveTo(x + w / 2, by, x + w / 2, by + h * 0.08); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
  g.save(); g.clip();
  a.rect(label, x - w / 2, y - h * 0.44, w, h * 0.34); a.rect(ink, x - w / 2, y - h * 0.44, w, h * 0.03); a.dot(ink, x, y - h * 0.35, w * 0.13); a.say(a.at(['OAK', 'RYE', 'No. 7', 'VINO', 'OLIO', 'ORO', 'GLEN', 'GIN', 'ROSSO', 'VOLNA', 'MALT', 'COTE']), x, y - h * 0.26, w * 0.8, h * 0.1, ink, SERIF); a.print(ink, x - w * 0.28, y - h * 0.19, w * 0.56, 2, 4);
  a.cyl(x - w / 2, top, w, h);
  g.restore();
  a.rect(cap, x - (w * neck) / 2 - 1, top, w * neck + 2, h * 0.12); a.cyl(x - (w * neck) / 2 - 1, top, w * neck + 2, h * 0.12, 0.8);
}
function rowOf(a: Art, n: number, f: (x: number, w: number, k: number) => void) { const w = a.w / n; for (let k = 0; k < n; k++) f((k + 0.5) * w, w, k); }

const SPIRITS: [number, number, number][] = [[0x9a5418, 0x1e1c1a, 0x1a1a1a], [0xb8742a, 0xe8dcc0, 0x8a1e1a], [0xc8d4d4, 0x2a4a8a, 0xa8acb0], [0x3e1420, 0xeee6d2, 0x6a1420], [0x3a4a22, 0xe8e0c0, 0xc8a850],
  [0xc8b868, 0xf4f0e4, 0x3a3a2a], [0x6a2a14, 0xd8b060, 0x2a1a14], [0xb8c8b0, 0x1e4a3a, 0x1e4a3a], [0x4a1420, 0x1e1c1e, 0x1e1c1e], [0xd0d0c8, 0xb83a2a, 0xb83a2a], [0x8a4a1a, 0xf0e8d8, 0xc8a040], [0x2e3a1e, 0xd8c8a0, 0x7a1a24]];
const CANS: [number, number, string][] = [[0xb8242a, 0xf4f4f0, 'COLA'], [0x1e4a9a, 0xf0f0f0, 'FIZZ'], [0x2e7a44, 0xf4e060, 'LIME'], [0xd8dce0, 0x1e3a7a, 'LAGER'], [0xd8a830, 0x6a1a14, 'GOLD'], [0x24262a, 0x8ac83a, 'VOLT'], [0xe07a2a, 0xffffff, 'ZEST'], [0xe8e4d8, 0x2a6a8a, 'FIZZY'], [0x6a3a7a, 0xf0d8f0, 'BERRY'], [0x3a8ab8, 0xffffff, 'AQUA']];
const DRINKS: [number, number, number][] = [[0x3a1a10, 0xb8242a, 0xb8242a], [0xb8d4e4, 0x2a6ab0, 0x2a6ab0], [0xe88a20, 0xf4f0e0, 0x3a8a3a], [0x8ac040, 0x2a2a2a, 0xe86a20], [0x5a2e14, 0xd8b040, 0xc8a040], [0x3e5a22, 0xe8e0c8, 0xc8a040], [0xc83a3a, 0xf0f0f0, 0x2a2a2a], [0xc8a060, 0x4a2e1e, 0x2a2a2a]];

const BLOOMS = [0xb8243a, 0xe88aa0, 0xf2eee4, 0xe8b830, 0x8a5aa8, 0xe87a3a, 0xd85a6a, 0x5a6ab8];
function bloom(a: Art, x: number, y: number, r: number, k: number) {
  const c = BLOOMS[k % 8];
  if (k % 4 === 0 || k % 4 === 1) {
    a.ball(dk(c, 0.15), x, y, r);
    for (let t = 0; t < 9; t++) { const an = t * 2.4, d = r * (0.62 - t * 0.065); a.dot(t % 2 ? lt(c, 0.15) : c, x + Math.cos(an) * d, y + Math.sin(an) * d, r * (0.5 - t * 0.035), r * (0.36 - t * 0.025), an + 1.57); a.ring(dk(c, 0.35), x + Math.cos(an) * d, y + Math.sin(an) * d, r * (0.5 - t * 0.035), Math.max(0.8, r * 0.05), r * (0.36 - t * 0.025), 0, 3); }
  } else if (k % 4 === 2 || k === 7) {
    for (let t = 0; t < 12; t++) { const an = (t / 12) * 6.283; a.dot(t % 2 ? c : dk(c, 0.12), x + Math.cos(an) * r * 0.55, y + Math.sin(an) * r * 0.55, r * 0.45, r * 0.17, an); }
    a.ball(0xd8a020, x, y, r * 0.28);
  } else {
    for (let t = 0; t < 6; t++) { const an = (t / 6) * 6.283 + 0.3; a.dot(dk(c, 0.2), x + Math.cos(an) * r * 0.5, y + Math.sin(an) * r * 0.5, r * 0.52, r * 0.34, an); a.dot(lt(c, 0.12), x + Math.cos(an) * r * 0.48, y + Math.sin(an) * r * 0.48, r * 0.42, r * 0.24, an); }
    a.ball(0x5a3a1a, x, y, r * 0.24);
  }
}
const GREENS = [0x3e6a2e, 0x4e7a34, 0x2e5a2a, 0x5e8a3e, 0x46704a];

function tray(a: Art, c: number, rim = dk(c, 0.4)) { a.fill(rim); a.rect(c, 6, 6, a.w - 12, a.h - 12); a.fade(6, 6, a.w - 12, 14, false, 'rgba(0,0,0,.35)', 'rgba(0,0,0,0)'); a.grain(120, 0.06); }
const grid = (a: Art, nx: number, ny: number, f: (x: number, y: number, w: number, h: number, k: number) => void) => {
  const w = (a.w - 16) / nx, h = (a.h - 16) / ny;
  for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) f(8 + (u + 0.5) * w, 8 + (v + 0.5) * h, w, h, u + v * nx);
};
const GEMS = [0xe8f4ff, 0x2a6ac8, 0xc82a3a, 0x2aa86a, 0xe8f4ff];

function cardFace(a: Art, x: number, y: number, w: number, h: number, k: number) {
  const c = [0xc8a040, 0x3a6ab0, 0xb83a2a, 0x3a8a4a, 0x7a4a9a, 0x2a2a2e, 0xd8d0c0, 0xd87a2a][k % 8];
  a.round(0x1a1a1a, x, y, w, h, w * 0.08); a.rect(c, x + w * 0.07, y + w * 0.07, w * 0.86, h - w * 0.14);
  if (k % 2) scene(a, x + w * 0.14, y + h * 0.18, w * 0.72, h * 0.42, k); else abstract(a, x + w * 0.14, y + h * 0.18, w * 0.72, h * 0.42, k, dk(c, 0.4), lt(c, 0.4), 0xf0e0b0);
  a.rect(0xece4cc, x + w * 0.14, y + h * 0.65, w * 0.72, h * 0.24); a.rect(0xece4cc, x + w * 0.14, y + h * 0.08, w * 0.72, h * 0.07);
  a.print(0x3a3a3a, x + w * 0.2, y + h * 0.7, w * 0.6, 3, h * 0.06);
}

const TITLES = ['HARBOR', 'EMPIRES', 'GROVES', 'ORBIT', 'KINGDOM', 'CARAVAN', 'FROST', 'LANTERN', 'TIDES', 'QUEST'];
const BANDS = ['LOW TIDE', 'MARLOWE', 'NEON HOURS', 'THE ELMS', 'JUNO', 'STATIC', 'BLUE ROOM', 'HALCYON', 'DRIFT', 'VESPER', 'OKRA', 'NORTHLINE'];
const INKS: [number, number, number][] = [[0x1e2a44, 0xe0a040, 0xc84a3a], [0xe8dcc0, 0x2a4a6a, 0xc8603a], [0x8a2a2a, 0xf0d8a0, 0x2a2a2a], [0x2a5a5a, 0xe8c860, 0xe88a6a], [0x1c1c20, 0xd8d8d8, 0xc83a5a], [0xd8a030, 0x2a3a6a, 0xf4ecd8], [0x5a3a6a, 0xe8a8c0, 0x60b0a0], [0x3a6a9a, 0xf0f0e8, 0xe8b040]];

type Painter = (a: Art) => void;
const PAINT: Record<Family, Painter> = {
  vape: (a) => { const c = a.at([0x3a8a9a, 0xb84a6a, 0x6a8a3a, 0xd88a3a, 0x6a5a9a, 0x2a2a30, 0xc8a040, 0x3a5a9a, 0xa83a3a, 0x5aa88a]), bg = a.i % 3 ? 0x1e1e24 : 0xeceae6; a.fill(bg); a.fade(-6, a.h * 0.45, a.w + 12, a.h, false, bg, c); a.say(a.at(['MIST', 'AERO', 'CLOUD', 'NOVA', 'DRIFT', 'VAPOR', 'HAZE', 'LUX']), a.w / 2, 16, a.w - 8, 13, on(bg), BOLD); PICS.pen(a, 8, 28, a.w - 16, 58, a.i % 3 ? c : 0x3a3a40); a.rect(0xf0f0f0, 4, 94, a.w - 8, 13); a.print(0x222222, 7, 97, a.w - 14, 2); a.finish(); },
  juice: (a) => { const c = a.at([0xc84a5a, 0x4a9a6a, 0xe0a030, 0x5a6ab8, 0x9a5aa8, 0xe07a4a]); pack(a, a.i % 2 ? 0xf0ece4 : 0x26262c, c, a.at(['ORCHARD', 'MINT', 'MANGO', 'FROST', 'GRAPE', 'PEACH']), '30 ML', 'split', pic(a, 'fruit', c)); },
  smokes: (a) => { const c = a.at([0xa8242a, 0x2a6a4a, 0xc8a040, 0x2a4a8a, 0x1e1e22, 0x5a8ab8, 0x7a4a2a, 0x8a8e94]); a.fill(a.i % 4 === 2 ? c : 0xf2f0ea); if (a.i % 2) a.poly(c, [-6, -6, a.w + 6, -6, a.w + 6, 40, a.w / 2, 22, -6, 40]); else a.rect(c, -6, -6, a.w + 12, 40); a.say(a.at(['CREST', 'REGAL', 'VALOR', 'UNION', 'ONYX', 'BREEZE', 'RANCH', 'STERLING']), a.w / 2, 54, a.w - 10, 14, a.i % 4 === 2 ? 0x1e1e1e : c, SERIF); a.rect(0x111111, 5, 70, a.w - 10, 20); a.rect(0xffffff, 6.5, 71.5, a.w - 13, 17); a.print(0x111111, 10, 75, a.w - 20, 3, 4, 0.8); a.finish(); },
  cigar: (a) => { const c = a.at([0x8a5a32, 0x6a1e1e, 0xa8783e, 0x2a3a2e, 0x5a3420, 0xc8a878]); a.fill(c); for (let k = 0; k < 14; k++) a.rect('rgba(40,20,5,.15)', 0, a.r(0, a.h), a.w, 1.5); a.g.strokeStyle = '#d8b45a'; a.g.lineWidth = 3; a.g.strokeRect(8, 8, a.w - 16, a.h - 16); a.dot(0xe8dcc0, a.w / 2, a.h / 2, 40, 24); a.ring(0xb8903a, a.w / 2, a.h / 2, 37, 2, 21); a.say(a.at(['Habana', 'Reserva', 'Corona', 'Maduro', 'Robusto', 'Clásico']), a.w / 2, a.h / 2, 60, 18, 0x5a1e1a, SCRIPT); a.finish(); },
  papers: (a) => { const c = a.at([0xb89a6a, 0x2a5a8a, 0x3a3a3a, 0xc87a3a, 0x5a7a4a, 0xe8e0cc]); a.fill(c); a.rect(dk(c, 0.3), -6, 30, a.w + 12, 8); a.say(a.at(['HEMP', 'CLASSIC', 'SLIM', 'NATURAL', 'FIELD', 'RICE']), a.w / 2, 17, a.w - 16, 18, on(c), SERIF); a.finish(); },
  incense: (a) => { const c = a.at([0x7a2a3a, 0x3a4a7a, 0xb87a2a, 0x3a6a5a, 0x6a3a6a, 0x8a5a3a]); a.fill(c); for (let k = 0; k < 6; k++) a.ring(0xd8b060, a.w / 2, 12 + k * 21, 7, 1.5); a.rect(dk(c, 0.4), 10, 24, 20, 80); a.turn(a.w / 2, 64, -1.5708, () => a.say(a.at(['SANDALWOOD', 'LAVENDER', 'AMBER', 'JASMINE', 'LOTUS', 'CEDAR']), 0, 0, 74, 13, 0xf0d8a0, SERIF)); a.finish(); },

  tech: (a) => { const k = a.at(['phones', 'phone', 'cable', 'buds', 'speaker', 'battery', 'phone', 'phones', 'cable', 'camera', 'buds', 'speaker']), bg = a.at([0xf2f2f0, 0x24262c, 0xf2f2f0, 0x2a5a9a, 0xe8e8e4, 0x2a2a2a, 0xd8dce4, 0xf0f0f0, 0x3a3e48, 0xeeeeea, 0xc85a3a, 0x1e3a5a]), c = a.at([0x2a2c30, 0x5a8ad8, 0x3a3a3a, 0xf4f4f4, 0xb83a3a, 0xc88a3a, 0x8a6ac8, 0x6a8aa8, 0xe8e8e8, 0x5a7aa8, 0xf4f0ea, 0x8a9098]); pack(a, bg, a.at([0x3a7ac8, 0x8a8e98, 0x2a2a2a, 0x8ac0f0, 0xb83a3a, 0xc88a3a]), a.at(['SONA', 'ARC', 'LINK', 'PODS', 'BOOM', 'CELL', 'SHIELD', 'AURA', 'USB-C', 'OPTIX', 'AIR', 'PULSE']), a.at(['WIRELESS', 'PRO CASE', '2M CABLE', 'EARBUDS', 'SPEAKER', 'AA x8', 'GLASS', 'STUDIO', 'FAST CHARGE', 'HD CAM', 'BUDS 2', 'MINI']), a.i % 3 === 2 ? 'band' : 'plain', pic(a, k, c), SANS); },
  techwide: (a) => { const bg = a.at([0xf0f0ee, 0x26282e, 0x2a4a7a, 0xe4e4e0, 0x3a3a3e, 0xc8b090]); pack(a, bg, a.at([0x2a7ac8, 0x6ab04a, 0xf0f0f0, 0xc83a3a, 0x8a8ae0, 0x3a3a3a]), a.at(['ROUTER', 'KEYPRO', 'DISPLAY', 'DOCK', 'MESH', 'DESK']), '', 'band', pic(a, a.at(['laptop', 'speaker', 'laptop', 'camera', 'speaker', 'laptop']), a.at([0x3a6aa8, 0x4a4a50, 0x6a8ac8, 0x3a5a8a, 0x8a8aa8, 0x5a6a7a])), SANS); },
  remedy: (a) => { const c = a.at([0x2a6ab0, 0xc83a3a, 0x3a9a5a, 0x8a50a0, 0xe89020, 0x1e8a9a, 0xb83a6a, 0x3a4a8a]); pack(a, a.i % 5 === 4 ? c : 0xf4f4f2, a.i % 5 === 4 ? 0xf4f4f2 : c, a.at(['RELIEF', 'CALMEX', 'VITA-C', 'SOOTHE', 'ALLDAY', 'CLEAR', 'BANDIT', 'OMEGA', 'NITE', 'ZINC', 'FIRST AID', 'MULTI']), a.at(['200 MG', '50 CT', 'GUMMIES', '24 TABS']), a.at<Look>(['band', 'split', 'diag', 'badge']), pic(a, a.i % 3 ? 'pill' : 'cross', a.i % 5 === 4 ? 0xffffff : c), SANS); },
  cosmetic: (a) => { const c = a.at([0xc86a8a, 0x2a2428, 0xd8b090, 0x8a5aa0, 0x5a9a98, 0xe8d8c8, 0xa83a4a, 0x6a8ab8, 0xb88a4a, 0x7a9a6a, 0xe8a8b0, 0x3a3a5a]), bg = a.i % 3 === 0 ? c : a.i % 3 === 1 ? 0xf4eee8 : 0x2a2426; pack(a, bg, bg === c ? 0xf8f0e8 : c === 0x2a2428 ? 0xc8a060 : c, a.at(['Lumière', 'VELA', 'Rose', 'AURA', 'Silk', 'NUDE', 'Rouge', 'DEW', 'Ambre', 'FERN', 'Blush', 'NOIR']), a.at(['SERUM', '50 ML', 'PARFUM', 'CREAM']), a.i % 2 ? 'frame' : 'plain', pic(a, a.at(['drop', 'leaf', 'pen', 'fruit']), bg === c ? 0xf8f0e8 : c), a.i % 2 ? SCRIPT : THIN); },
  soap: (a) => { const c = a.at([0xc8b8d8, 0xb8c8a8, 0xe8c8b0, 0xd8c8a0, 0xa8c0c8, 0xe0b0b0]); a.fill(c); a.grain(80, 0.1); a.rect(0xc8a878, a.w * 0.25, -6, a.w * 0.5, a.h + 12); a.say(a.at(['Lavender', 'Sage', 'Oat', 'Honey', 'Sea', 'Rose']), a.w / 2, a.h / 2, a.w * 0.44, 13, 0x3a2a1a, SCRIPT); a.finish(0.7); },

  tool: (a) => { const [bg, ac] = a.at([[0xe8b820, 0x222222], [0xb82a24, 0x222222], [0x2a5a9a, 0xe8e8e8], [0x2a6a6a, 0xe8e8e8], [0xd86a20, 0x2a2a2a], [0xe8e4d8, 0xb82a24]]), k = a.at(['hammer', 'driver', 'wrench', 'screws', 'gear', 'driver', 'screws', 'wrench', 'battery', 'hammer']); blister(a, bg, ac, a.at(['FORGE', 'TORQ', 'GRIP', 'FASTEN', 'PRO', 'DRIVE', 'ANCHOR', 'SPAN', 'VOLT', 'STEEL']), pic(a, k, a.at([0x3a3a3a, 0xc83a2a, 0x888888, 0xb8a060, 0x6a6e74, 0x2a5a9a, 0xa8acb0, 0x888888, 0xc88a3a, 0x8a5a3a]))); },
  locks: (a) => { const [bg, ac] = a.at([[0x1e3a6a, 0xe8c040], [0xe8e8e4, 0xb82a24], [0x2a2a2e, 0xc8a040], [0x8a1e24, 0xf0f0f0], [0x3a5a4a, 0xe8e0c8], [0xd8d8d4, 0x2a5a9a], [0x4a3a2a, 0xd8b060], [0x2a4a5a, 0xe8e8e8]]); pack(a, bg, ac, a.at(['GUARD', 'SECURE', 'BOLT', 'KEEPER', 'ENTRY', 'VAULT', 'HOMESAFE', 'LATCH']), a.at(['PADLOCK', 'ENTRY SET', 'DEADBOLT', 'LEVER']), a.i % 2 ? 'band' : 'badge', pic(a, a.at(['padlock', 'knob', 'knob', 'lever']), a.at([0xc8a048, 0xb8bcc0, 0x8a6a48, 0xb0b4b8, 0xc8a048, 0x4a4a4e, 0xc8a048, 0xb8bcc0]))); },
  parts: (a) => { const [bg, ac] = a.at([[0xe07a20, 0x1e1e1e], [0x2a4a8a, 0xf0f0f0], [0xf0f0ec, 0xc82a2a], [0x2a2a2e, 0xe8b820], [0x3a7a4a, 0xf0f0f0], [0xb8a080, 0x3a2a1a], [0xc82a2a, 0xf0f0f0], [0x5a6a7a, 0xe8e8e8]]); pack(a, bg, ac, a.at(['FILTREX', 'BRAKEPRO', 'SPARK', 'TORQ', 'BELTCO', 'GASKET', 'MOTORX', 'ROTOR']), a.at(['HEAVY DUTY', 'OEM FIT', '4 PACK']), a.at<Look>(['band', 'diag', 'split']), pic(a, a.at(['filter', 'gear', 'wheel', 'drill']), a.at([0x2a4a8a, 0xb8bcc0, 0x3a3a3a, 0xe8b820, 0x2a2a2a, 0x5a4a3a]))); },
  carton: (a) => { const c = a.at([0xb8905e, 0xa8804e, 0xc4a070, 0xae8a5a]); a.fill(c); a.grain(200, 0.07, 3); a.rect('rgba(230,210,170,.55)', a.w * 0.42, -6, a.w * 0.16, 30); a.rect(0xf2f0ea, 16, 40, 44, 30); a.print(0x222222, 20, 45, 36, 4); for (let k = 0; k < 12; k++) a.rect(0x111111, 20 + k * 3, 61, a.r(1, 2.2), 6); for (const x of [90, 106]) { a.rect(0x3a2a1a, x, 50, 4, 18); a.poly(0x3a2a1a, [x - 5, 52, x + 2, 42, x + 9, 52]); } if (a.i % 2) a.say('FRAGILE', 64, 84, 70, 11, 0x8a2a1a); a.finish(); },
  paper: (a) => { const c = a.at([0x2a5aa8, 0x3a8a4a, 0xc83a3a, 0x5a5a60]); a.fill(0xf2f2ee); a.rect(c, -6, 18, a.w + 12, 26); a.say(a.at(['COPY PLUS', 'BRIGHT 98', 'MATTE PRO', 'PHOTO GLOSS']), a.w / 2, 31, a.w - 20, 16, 0xffffff, BOLD); a.say('500 SHEETS', a.w / 2, 54, 80, 9, c); a.finish(0.7); },
  bulb: (a) => { const c = a.at([0x2a5aa8, 0xe8a020, 0x3a8a5a, 0x2a2a2e, 0xc84a2a, 0x5a8ab8]); pack(a, 0xf2f2ee, c, a.at(['LUMEN', 'GLOW', 'ECO', 'HALO', 'BRIGHT', 'LED']), a.at(['60W', '4 PACK', '2700K']), 'band', pic(a, 'bulb', 0xf4e8c0)); },

  game: (a) => { const [c0, c1, c2] = INKS[a.i % 8]; if (a.i % 2) scene(a, -6, -6, a.w + 12, a.h + 12, a.i); else abstract(a, -6, -6, a.w + 12, a.h + 12, a.i, c0, c1, c2); if (a.i % 3 === 1) figure(a, a.w / 2, 70, 22, 0xc89878, c0, 0x2a1a10); a.rect('rgba(10,10,15,.55)', -6, 10, a.w + 12, 30); a.say(TITLES[a.i], a.w / 2, 26, a.w - 16, 24, 0xf8e8c0, a.i % 2 ? SERIF : BOLD); a.dot(c2, a.w - 18, a.h - 18, 10); a.finish(); },
  spine: (a) => { const [c0, c1] = INKS[a.i % 8]; a.fill(c0); a.rect(c1, 6, -6, 10, a.h + 12); a.say(TITLES[a.i], a.w / 2, a.h / 2 + 1, a.w - 50, 16, on(c0), SERIF); a.finish(0.8); },
  cover: (a) => { const [c0, c1, c2] = INKS[(a.i * 3) % 8]; if (a.i % 4 === 0) { scene(a, -6, -6, a.w + 12, a.h + 12, a.i / 4 + 1); } else if (a.i % 4 === 1) { a.fill(c0); figure(a, a.w / 2, 52, 26, a.of([0xc89878, 0x8a5a3a, 0xe0b898]), c2, 0x1e140e); } else if (a.i % 4 === 2) abstract(a, -6, -6, a.w + 12, a.h + 12, a.i, c0, c1, c2); else { a.fill(c0); a.rect(c1, 14, 40, a.w - 28, 50); a.ball(c2, a.w / 2, 65, 18); } a.say(BANDS[a.i], a.w / 2 + 1, 17, a.w - 16, 16, 'rgba(0,0,0,.6)', a.i % 2 ? SERIF : BOLD); a.say(BANDS[a.i], a.w / 2, 16, a.w - 16, 16, 0xf8f4ea, a.i % 2 ? SERIF : BOLD); a.finish(0.6); },
  comic: (a) => { const [c0, c1, c2] = INKS[(a.i * 5) % 8]; abstract(a, -6, -6, a.w + 12, a.h + 12, a.i < 8 ? 3 : a.i, c0, c1, mix(c0, c1, 0.4)); figure(a, a.w / 2, 62, 20, 0xd8a080, c2, a.i % 2 ? 0x1a1a1a : 0xd8a030); a.rect(0xffffff, 4, 4, 14, 16); a.say(a.at(['TITAN', 'NOVA', 'SHADE', 'BOLT', 'REX', 'ECHO', 'FLUX', 'ONYX', 'VOLT', 'HEX', 'ATOM', 'JADE']), a.w / 2 + 8, 16, a.w - 28, 20, 0xfff0a0, BOLD); a.finish(0.6); },
  card: (a) => { a.fill(0x1a1a1a); cardFace(a, 0, 0, a.w, a.h, a.i); },
  disc: (a) => { const [c0, c1, c2] = INKS[(a.i + 2) % 8]; if (a.i % 2) scene(a, -6, -6, a.w + 12, a.h + 12, a.i); else abstract(a, -6, -6, a.w + 12, a.h + 12, a.i + 2, c0, c1, c2); figure(a, a.w / 2, 58, 14, 0xc89878, c2, 0x1a1a1a); a.rect(a.at([0x1e4a9a, 0xc82a2a, 0x2a8a3a]), -6, -6, a.w + 12, 20); a.say(a.at(['RIFT', 'APEX', 'RALLY', 'MYTH', 'STRIKE', 'DUNE', 'KART', 'SIEGE', 'BLADE']), a.w / 2, 30, a.w - 12, 16, 0xffffff, BOLD); a.rect(0xffffff, 5, a.h - 18, 10, 13); a.finish(0.7); },

  strings: (a) => { const [bg, ac] = a.at([[0x1e1e22, 0xd8a030], [0xe8e4d8, 0x2a5a9a], [0x8a2a24, 0xf0e0c0], [0x2a4a6a, 0xe8e8e8], [0xc8b088, 0x3a2a1a], [0x3a3a40, 0x6ab08a]]); pack(a, bg, ac, a.at(['TONE', 'BRONZE', 'NICKEL', 'STAGE', 'NYLON', 'CABLE']), a.at(['10-46', '12-53', '9-42', 'PICKS', 'CLASSIC', '15 FT']), a.i % 2 ? 'band' : 'frame', pic(a, 'coil', ac)); },
  cycle: (a) => { const [bg, ac] = a.at([[0x2a2c30, 0xe86a20], [0xe8e8e4, 0x2a6ab0], [0xc82a2a, 0x1e1e1e], [0x3a3e44, 0xa8c830], [0x2a5a8a, 0xf0f0f0], [0xe8c020, 0x222222]]); blister(a, bg, ac, a.at(['VELO', 'TUBE', 'CHAIN', 'BEAM', 'GRIP', 'ROTOR', 'LUBE', 'PEDAL']), pic(a, a.at(['wheel', 'coil', 'gear', 'bulb', 'driver', 'gear', 'drop', 'wheel']), a.at([0x1a1a1a, 0x2a2a2a, 0xc8ccd0, 0xf0e0a0, 0x2a2a2a, 0x6a6e74, 0xd8a030, 0x1a1a1a]))); },
  appliance: (a) => { const [bg, ac] = a.at([[0xf0f0ee, 0x6a3a8a], [0x2a2e36, 0xc83a3a], [0xe8eef4, 0x2a6ab0], [0xf4f0e8, 0x3a3a3a], [0xc8a878, 0x2a2a2a], [0x3a6a5a, 0xf0f0f0]]); pack(a, bg, ac, a.at(['CYCLONE', 'STITCH', 'BREW', 'SWEEP', 'SEAMLY', 'STEAM']), a.at(['CORDLESS', 'DELUXE', '1.7 L']), 'band', pic(a, a.at(['vac', 'sew', 'kettle']), a.at([0x8a5aa8, 0xe8e8e8, 0xa8acb0, 0x5a5e66, 0xf0f0f0, 0x2a2a2e])), SANS); },
  tea: (a) => { const c = a.at([0x3a5a3a, 0x7a2a2a, 0x2a3a5a, 0xb88a3a, 0x5a3a5a, 0xe8e0cc, 0x2a2a2a, 0x6a8a7a]); pack(a, c, luma(c) > 0.5 ? 0x3a4a2a : 0xe0c890, a.at(['Sencha', 'Assam', 'Earl Grey', 'Chai', 'Oolong', 'Jasmine', 'Breakfast', 'Mint']), a.at(['LOOSE LEAF', '20 BAGS', 'ORGANIC']), 'frame', pic(a, a.i % 2 ? 'cup' : 'leaf', luma(c) > 0.5 ? 0x5a7a3a : 0xe0c890), SCRIPT); },
  pantry: (a) => { const [bg, ac] = a.at([[0xc8a878, 0x4a2e1a], [0xe8dcc0, 0x6a7a2a], [0x8a3a24, 0xf0d8a0], [0x2e4a6a, 0xf0e8d0], [0xd8a040, 0x5a2a14], [0xf0ece0, 0xa83a2a], [0x4a3a2a, 0xd8b070], [0x7a8a5a, 0xf4ecd8]]); pack(a, bg, ac, a.at(['ROAST', 'OLIVA', 'PAPRIKA', 'SEA SALT', 'HONEY', 'PASTA', 'COCOA', 'HERBS']), a.at(['SMALL BATCH', '250 G', 'ARTISAN']), a.at<Look>(['frame', 'badge', 'plain', 'band']), pic(a, a.at(['cup', 'leaf', 'fruit', 'crest', 'drop', 'bowl', 'choc', 'leaf']), ac), SERIF); },
  gift: (a) => { const c = a.at([0x8a3a4a, 0x3a5a6a, 0xc8a878, 0x5a6a4a, 0xe8dcd0, 0x2e2e36]), r = a.at([0xe0c080, 0xf0f0f0, 0x8a2a2a, 0xe8dcc0, 0xb86a7a, 0xc8a040]); a.fill(c); if (a.i % 2) for (let k = 0; k < 30; k++) a.dot('rgba(255,255,255,.18)', a.r(0, a.w), a.r(0, a.h), 3); a.rect(r, a.w * 0.44, -6, a.w * 0.12, a.h + 12); a.rect(r, -6, a.h * 0.44, a.w + 12, a.h * 0.12); a.dot(r, a.w * 0.4, a.h * 0.45, 12, 7, 0.5); a.dot(r, a.w * 0.6, a.h * 0.45, 12, 7, -0.5); a.finish(0.7); },
  greet: (a) => { const c = a.at([0xf4ece0, 0xe8c8c8, 0xc8dce4, 0xf0e0a8, 0xd0e0c8, 0x2e3a5a, 0xf8f4f0, 0xe8b898]); a.fill(c); if (a.i % 2) bloom(a, a.w / 2, 36, 18, a.i); else { for (let k = 0; k < 5; k++) a.ball(BLOOMS[(a.i + k) % 8], 14 + k * 9, 30 + (k % 2) * 10, 7); } a.say(a.at(['Thanks', 'Hello', 'Cheers', 'Congrats', 'Birthday', 'Love', 'Hooray', 'Welcome']), a.w / 2, 70, a.w - 10, 14, on(c), SCRIPT); a.finish(0.5); },
  choco: (a) => { const c = a.at([0x6a1e2a, 0x3a2418, 0xc8a060, 0x2a3a5a, 0xe8d0c8, 0x4a2a4a]); pack(a, c, luma(c) > 0.5 ? 0x5a2a1a : 0xe0c080, a.at(['Truffles', 'Praline', 'Caramels', 'Assorted', 'Mints', 'Noir']), 'FINE CHOCOLATE', 'frame', pic(a, 'choc', 0x5a3020), SCRIPT); },
  frozen: (a) => { const [bg, ac] = a.at([[0x2a5a9a, 0xf0f0f0], [0xc83a2a, 0xf8d040], [0x3a8a4a, 0xf0f0f0], [0x6a3a2a, 0xf0d8b0], [0xe8e8f0, 0x3a6ab8], [0xe88a2a, 0x5a1a10], [0x5a3a7a, 0xf0e0f0], [0x1e6a7a, 0xf0f0f0]]); pack(a, bg, ac, a.at(['PEAS', 'PIZZA', 'GARDEN', 'FUDGE', 'VANILLA', 'WAFFLES', 'BERRY', 'COD']), '', 'band', pic(a, a.i % 3 ? 'bowl' : 'fruit', a.at([0x5aa03a, 0xc84a2a, 0xe88a2a, 0x6a3a20, 0xf0e0b0, 0xd8a050, 0x8a2a6a, 0xd8b080]))); },
  bakery: (a) => { a.fill(a.at([0xf4f0ea, 0xe8c8c8, 0xc8a878, 0xf4f4f0])); a.round(0x8a5a30, 20, 22, a.w - 40, 36, 6); for (let k = 0; k < 4; k++) a.ball(a.at([0xc8883a, 0xe8a0b0, 0xb8783a, 0x6a3a20]), 32 + k * 16, 42, 9); a.rect(0xb83a3a, a.w / 2 - 2, -6, 4, a.h + 12); a.say('FRESH BAKED', a.w / 2, 12, 80, 10, 0x6a3a20, SERIF); a.finish(0.6); },
  beercase: (a) => { const [bg, ac] = a.at([[0x1e3a7a, 0xf0f0f0], [0xd8dce0, 0x1e3a7a], [0xb8242a, 0xf4f0e0], [0xd8a830, 0x3a1a10], [0x2a5a3a, 0xf0e0b0], [0x24262c, 0xe8a040], [0xe8e0c8, 0x8a2a1a], [0x3a8aa8, 0xffffff]]); a.fill(bg); a.poly(ac, [-6, 50, a.w * 0.3, 30, a.w * 0.45, 46, a.w * 0.6, 26, a.w + 6, 52, a.w + 6, 58, -6, 58]); a.rect(bg, 24, 18, a.w - 48, 34); a.say(a.at(['PRAIRIE', 'SILVER', 'CROWN', 'HARVEST', 'PINES', 'MIDNIGHT', 'ORIGINAL', 'COAST']), a.w / 2, 35, a.w - 56, 26, ac, a.i % 2 ? SERIF : BOLD); a.say(a.at(['LAGER · 24 CANS', 'LIGHT · 12 PACK', 'IPA · 12 BOTTLES']), a.w / 2, 69, a.w - 40, 10, ac); a.finish(); },

  spirit: (a) => { const [bg, ac] = a.at([[0xece2c8, 0x2a1a10], [0x1c1a18, 0xe8dcc0], [0x8a1e1a, 0xf0d890], [0xd8b060, 0x2a1a10], [0xf4f4f0, 0x2a4a8a], [0x1e3a2e, 0xe0c080], [0xe0c8a0, 0x6a1a14], [0xf0f0f0, 0xb82a2a], [0x2a2a3a, 0xc8ccd0], [0xc8d8c0, 0x1e3a2a]]); a.fill(bg); a.g.strokeStyle = css(ac); a.g.lineWidth = 2; a.g.strokeRect(6, 6, a.w - 12, a.h - 12); PICS.crest(a, 28, 10, 24, 20, ac); a.say(a.at(['OAK', 'No. 7', 'RESERVE', 'BARREL', 'NORD', 'GLEN', 'RYE', 'VOLNA', 'AGAVE', 'JUNIPER']), a.w / 2, 44, a.w - 20, 18, ac, SERIF); a.print(ac, 20, 60, 40, 2, 5); },
  wine: (a) => { const [bg, ac] = a.at([[0xf0e8d4, 0x5a1420], [0xf4f2ec, 0x2a2a2a], [0x1e1c1e, 0xd8b870], [0xe8dcc0, 0x3a4a2a], [0xf0e0d8, 0xa84a5a], [0x6a1420, 0xf0e0c0], [0xe8e4d8, 0x2a4a6a], [0xd8c8a0, 0x3a2a1a]]); a.fill(bg); if (a.i % 2) { a.rect(ac, 26, 18, 28, 14); a.poly(ac, [22, 18, 40, 8, 58, 18]); } else PICS.leaf(a, 28, 8, 24, 24, ac); a.say(a.at(['Château', 'Valle', 'Noir', 'Domaine', 'Rosé', 'Riserva', 'Côte', 'Finca']), a.w / 2, 46, a.w - 16, 17, ac, SCRIPT); a.say('2019', a.w / 2, 64, 40, 10, ac, SERIF); },
  can: (a) => { const [bg, ac, s] = CANS[a.i]; a.fill(bg); a.poly(mix(bg, ac, 0.35), [-6, 80, a.w + 6, 40, a.w + 6, 60, -6, 100]); a.turn(a.w / 2, a.h / 2, -1.5708, () => a.say(s, 0, 0, a.h - 30, 26, ac, a.i % 2 ? SCRIPT : BOLD)); a.rect(0xc8ccd0, -6, -6, a.w + 12, 12); a.rect(0xa8acb0, -6, a.h - 6, a.w + 12, 12); },
  jar: (a) => { const c = a.at([0x8a2a2a, 0x4a6a2a, 0xb87a20, 0x5a2a5a, 0x2a4a6a, 0x6a3a1a, 0xa84a2a, 0x3a3a3a]); a.fill(0xf0e8d4); a.rect(c, -6, -6, a.w + 12, 14); a.say(a.at(['Jam', 'Pesto', 'Honey', 'Plum', 'Pickles', 'Cocoa', 'Salsa', 'Tapenade']), a.w / 2, 28, a.w - 14, 18, c, SCRIPT); a.print(c, 22, 42, 36, 1); },
  tin: (a) => { const c = a.at([0x2a4a3a, 0x7a2424, 0x1e2e4a, 0xb8903a, 0x2a2a2a, 0x5a3a5a, 0xc8c0b0, 0x3a6a7a]), ac = luma(c) > 0.5 ? 0x3a2a1a : 0xe0c080; a.fill(c); a.rect(ac, -6, 8, a.w + 12, 3); a.rect(ac, -6, a.h - 11, a.w + 12, 3); a.ring(ac, a.w / 2, a.h / 2, 28, 2); a.say(a.at(['TEA', 'BLEND', 'NAVY', 'GOLD', 'CAFE', 'FIG', 'OATS', 'MINT']), a.w / 2, a.h / 2, 46, 16, ac, SERIF); },
  candle: (a) => { a.fill(0xf2ece0); a.say(a.at(['Cedar', 'Fig', 'Amber', 'Linen', 'Sage', 'Vanilla']), a.w / 2, 28, a.w - 16, 18, 0x3a3028, SCRIPT); a.say('SOY CANDLE', a.w / 2, 46, a.w - 20, 8, 0x6a5a4a, THIN); },
  paintcan: (a) => {
    const c = a.at([0x2a4a7a, 0x9a3a2e, 0x3e6a54, 0xc8962e, 0x5e4a78, 0x34383e]), name = a.at(['HARBOR', 'BRICK', 'FERN', 'OCHRE', 'HEARTH', 'SLATE']);
    a.fill(0xeeeeea);
    for (const x of [48, 144]) {
      a.poly(c, [x - 50, 40, x + 50, 30, x + 50, 100, x - 50, 100]);
      a.say(name, x, 19, 70, 20, c, BOLD);
      a.rect(0xf6f4ee, x - 22, 46, 44, 22); a.rect(lt(c, 0.35), x - 19, 49, 38, 16);
      a.say(a.at(['SATIN', 'EGGSHELL', 'MATTE']), x, 79, 60, 10, 0xffffff);
    }
    a.rect(0xb0b4b8, -6, -6, a.w + 12, 11); a.rect(0xa0a4a8, -6, a.h - 5, a.w + 12, 11);
  },
  lid: (a) => { a.fill(0xa8acb0); a.ring(0x7a7e84, 24, 24, 20, 3); a.ring(0xd0d4d8, 24, 24, 17, 2); a.dot(0x8a8e94, 24, 24, 12); },
  label: (a) => {
    const [bg, ac] = a.at([[0xe8dcc0, 0x4a5a2a], [0xf2eee4, 0x6a2a24], [0xd8c098, 0x3a2a1a], [0xf0ece0, 0x2e4a5a], [0xe4dcc8, 0x8a5a1a], [0x2e3a30, 0xe0d0a8], [0xf4f0e8, 0x5a6a5a], [0xdcc8a4, 0x5a3a4a]]);
    a.fill(bg);
    for (const x of [32, 96]) {
      PICS[a.i % 2 ? 'drop' : 'leaf'](a, x - 9, 10, 18, 20, ac);
      a.say(a.at(['Oliva', 'Aceto', 'Pure', 'Fresh', 'Miel', 'Grove', 'Sage', 'Lavender']), x, 46, 54, 18, ac, SERIF);
      a.rect(ac, x - 16, 60, 32, 2); a.print(ac, x - 18, 68, 36, 3, 6);
    }
  },
  oils: (a) => {
    const [b, l, c, s] = a.at([[0x3e4a1e, 0xe8dcc0, 0xc8a850, 'OLIO'], [0x4a1a1a, 0xf0e8d8, 0x2a2a2a, 'ACETO'], [0xb8a040, 0x2e3a2a, 0x2a2a2a, 'GROVE'], [0xc87a1e, 0xf4ecd8, 0xb89a50, 'MIEL'], [0x6a2a3a, 0xe8d8c0, 0x8a6a40, 'VINO'], [0x8a9a50, 0xf4f0e4, 0x6a4a2a, 'VERDE']]);
    rowOf(a, 4, (x, w) => { bottleShape(a, x, a.h, w * 0.78, a.h - 4 - (a.i % 2) * 12, b, l, c, a.i % 3 === 0 ? 3 : 0); a.rect(l, x - w * 0.39, a.h * 0.69, w * 0.78, 14); a.say(s, x, a.h * 0.69 + 7, w * 0.66, 12, on(l), SERIF); });
  },
  refills: (a) => {
    const [b, s] = a.at([[0x7a4418, 'SOAP'], [0x3a5a3a, 'WASH'], [0xc8d0c8, 'CLEAN'], [0x8a5420, 'SHAMPOO'], [0x4a5a6a, 'RINSE'], [0xd8c8a8, 'LOTION']]);
    rowOf(a, 4, (x, w) => {
      a.round(b, x - w * 0.38, 38, w * 0.76, a.h, 10); a.rect(0x26262a, x - w * 0.16, 26, w * 0.32, 14); a.rect(0x26262a, x - 3, 12, 6, 16); a.rect(0x26262a, x - 6, 8, w * 0.45, 7);
      a.rect(0xe6d8bc, x - w * 0.38, 62, w * 0.76, 36); a.dot(0x5a7a4a, x, 71, 5); a.say(s, x, 86, w * 0.66, 11, 0x3a2a1a, SERIF);
      a.cyl(x - w * 0.38, 40, w * 0.76, a.h, 0.8);
    });
  },

  bottles: (a) => { const [b, l, c] = SPIRITS[a.i], k = [1, 1, 2, 0, 3, 3, 1, 2, 0, 2, 1, 0][a.i]; rowOf(a, 4, (x, w) => bottleShape(a, x, a.h, w * 0.8, a.h - 3 - (k === 1 ? 14 : 0), b, l, c, k)); },
  cans: (a) => { const [b, c] = CANS[(a.i * 3) % 10]; rowOf(a, 5, (x, w) => { a.round(b, x - w * 0.45, 3, w * 0.9, a.h, 4); a.rect(c, x - w * 0.3, 24, w * 0.6, 12); a.rect(0xc8ccd0, x - w * 0.4, 2, w * 0.8, 5); a.cyl(x - w * 0.45, 3, w * 0.9, a.h); }); },
  drinks: (a) => { const [b, l, c] = DRINKS[a.i]; rowOf(a, 5, (x, w) => bottleShape(a, x, a.h, w * 0.82, a.h - 3, b, l, c, a.i === 4 || a.i === 5 ? 0 : 1)); },
  pumps: (a) => { const [b, l, c] = a.at([[0xf0ece8, 0xc86a8a, 0x2a2a2a], [0x2a2428, 0xc8a060, 0xc8a060], [0x6aa8a8, 0xf4f4f0, 0xf4f4f0], [0xd8a8b8, 0xf8f0f0, 0xa85a7a], [0x8a5a2a, 0xf0e8d8, 0x1a1a1a], [0x3a5a8a, 0xe8e8e8, 0xe8e8e8], [0x8aa878, 0xf4f0e4, 0x3a4a2a], [0xe8c8a0, 0x6a3a2a, 0xf4f4f4]]); rowOf(a, 4, (x, w) => { a.round(b, x - w * 0.4, 30, w * 0.8, a.h, 8); a.rect(l, x - w * 0.4, 56, w * 0.8, 34); a.rect(on(l), x - w * 0.22, 68, w * 0.44, 5); a.cyl(x - w * 0.4, 32, w * 0.8, a.h, 0.8); if (a.i % 2) a.round(c, x - w * 0.22, 14, w * 0.44, 18, 3); else { a.rect(c, x - 5, 16, 10, 16); a.rect(c, x - 6, 8, 18, 9); } }); },
  jars: (a) => { const [b, c] = a.at([[0x8a1e2a, 0xc8a040], [0x5a7a2a, 0x2a2a2a], [0xd8901e, 0x6a3a1a], [0x4a1e4a, 0xc8a040], [0xb84a1e, 0x2a2a2a], [0xe8d8c0, 0x8a8a8a]]); rowOf(a, 4, (x, w) => { a.round(b, x - w * 0.42, 14, w * 0.84, a.h, 6); a.rect(0xf0e8d4, x - w * 0.42, 30, w * 0.84, 22); a.rect(b, x - w * 0.25, 38, w * 0.5, 5); a.cyl(x - w * 0.42, 14, w * 0.84, a.h, 0.8); a.rect(c, x - w * 0.38, 4, w * 0.76, 12); a.cyl(x - w * 0.38, 4, w * 0.76, 12, 0.7); }); },
  dairy: (a) => { const c = a.at([0x2a6ab8, 0xc83a3a, 0x3a9a4a, 0xe8902a, 0x6a3a2a, 0xd86a9a]); rowOf(a, a.i < 4 ? 4 : 6, (x, w) => { if (a.i < 4) { a.rect(0xf4f4f0, x - w * 0.42, 26, w * 0.84, a.h); a.poly(0xe4e4e0, [x - w * 0.42, 27, x - w * 0.2, 10, x + w * 0.2, 10, x + w * 0.42, 27]); a.rect(0xd8d8d4, x - w * 0.2, 4, w * 0.4, 8); a.rect(c, x - w * 0.42, 50, w * 0.84, 40); a.dot(0xffffff, x, 70, 10); a.cyl(x - w * 0.42, 26, w * 0.84, a.h, 0.5); } else for (let k = 0; k < 3; k++) { const y = a.h - (k + 1) * 34; a.poly(0xf4f0ec, [x - w * 0.44, y + 4, x + w * 0.44, y + 4, x + w * 0.34, y + 34, x - w * 0.34, y + 34]); a.rect(c, x - w * 0.36, y + 14, w * 0.72, 10); a.rect(lt(c, 0.3), x - w * 0.46, y + 2, w * 0.92, 5); } }); },
  vials: (a) => { const [b, l, c] = a.at([[0xd87a20, 0xf4f4f0, 0xf4f4f4], [0x5a2e14, 0x2a6a4a, 0xc8a040], [0xf0f0ee, 0x2a6ab0, 0x2a6ab0], [0x3a2a1a, 0xe8c040, 0x1a1a1a], [0xe8e8f0, 0x8a50a0, 0xf4f4f4], [0x6a8a3a, 0xf0f0e8, 0xf0f0f0]]); rowOf(a, 5, (x, w) => { a.round(b, x - w * 0.4, 20, w * 0.8, a.h, 6); a.rect(l, x - w * 0.4, 38, w * 0.8, 28); a.rect(on(l), x - w * 0.22, 48, w * 0.44, 5); a.cyl(x - w * 0.4, 20, w * 0.8, a.h, 0.8); a.rect(c, x - w * 0.32, 6, w * 0.64, 16); a.cyl(x - w * 0.32, 6, w * 0.64, 16, 0.7); }); },

  jewels: (a) => { tray(a, a.at([0x1e2236, 0xe8e0d4, 0x2a2a2e, 0x4a1a24])); const m = a.i % 2 ? 0xd8dce4 : 0xd8b050; if (a.i < 3) grid(a, 5, 3, (x, y, w, h, k) => { a.rect('rgba(0,0,0,.3)', x - w * 0.4, y + 4, w * 0.8, 3); a.ring(m, x, y, 7, 2.5, 5); a.ball(GEMS[k % 5], x, y - 5, 3.5); }); else if (a.i < 5) grid(a, 3, 1, (x, y, w, h, k) => { a.ring(m, x, y - 20, w * 0.36, 2, h * 0.6, 0.2, 2.94); a.ball(GEMS[k + 1], x, y - 20 + h * 0.6, 5); }); else grid(a, 4, 3, (x, y, w, h, k) => { a.ball(GEMS[(k + 2) % 5], x - 4, y, 3); a.ball(GEMS[(k + 2) % 5], x + 4, y, 3); }); },
  coins: (a) => { tray(a, a.at([0x5a1420, 0x1e2a44, 0x2a2a2a])); grid(a, 5, 3, (x, y, w, h, k) => { if (a.i === 2) { a.rect(0xf0ece0, x - 9, y - 10, 18, 20); a.rect([0xa83a3a, 0x3a6a9a, 0x4a7a4a, 0x8a5a8a][k % 4], x - 7, y - 8, 14, 16); a.dot(0xe8dcc0, x, y, 4); } else { const m = [0xd8b050, 0xc8ccd4, 0xb87a4a][(k + a.i) % 3]; a.ball(m, x, y, 9); a.ring(dk(m, 0.3), x, y, 6.5, 1.2); } }); },
  watches: (a) => { tray(a, a.i ? 0x3a2e26 : 0x24262c); grid(a, 4, 2, (x, y, w, h, k) => { const m = k % 2 ? 0xc8ccd4 : 0xd0a850; a.rect(k % 3 ? m : 0x4a2a1a, x - 5, y - h * 0.45, 10, h * 0.9); a.ball(m, x, y, 11); a.dot(k % 2 ? 0x1e2a44 : 0xf0ece0, x, y, 8.5); a.line(0x888888, 1.5, x, y - 6, x, y, x + 4, y + 2); }); },
  cigars: (a) => { tray(a, 0xd8b888, 0x7a4a2a); for (let k = 0; k < 8; k++) { const x = 10 + k * 13.5, c = a.at([0x5a3018, 0x3a1e10, 0x7a4a28]); a.round(c, x, 10, 12, a.h - 20, 5); a.cyl(x, 12, 12, a.h - 24, 0.8); a.rect(a.at([0xc8a040, 0xa82a2a, 0xe8e0c8]), x, 26, 12, 8); } },
  lighters: (a) => { tray(a, 0x2a2a2e); grid(a, a.i === 2 ? 4 : 7, 2, (x, y, w, h, k) => { const c = [0xb83a3a, 0x3a6ab8, 0x3a8a5a, 0xd8a030, 0x7a4a9a, 0xd8d8d8, 0x2a2a2a][(k + a.i * 2) % 7]; if (a.i === 2) { a.round([0xc8ccd0, 0xc8a860, 0x4a4a50][k % 3], x - 10, y - 14, 20, 28, 3); a.rect('rgba(0,0,0,.4)', x - 10, y - 4, 20, 1.5); a.cyl(x - 10, y - 14, 20, 28, 0.6); } else { a.round(c, x - 5, y - 12, 10, 28, 2); a.rect(0xb8bcc0, x - 5, y - 17, 10, 7); a.cyl(x - 5, y - 16, 10, 32, 0.7); } }); },
  handpipes: (a) => { tray(a, 0x1e1e24); grid(a, 2, 3, (x, y, w, h, k) => { const c = a.i === 2 ? 0x6a3a20 : [0x4a8aa8, 0x8a6aa8, 0x5a9a6a, 0xc8a050, 0xa85a6a, 0xa8c0c8][(k + a.i) % 6]; a.line(dk(c, 0.2), 7, x - w * 0.35, y + 3, x + w * 0.15, y); a.ball(c, x + w * 0.22, y, 10); a.dot(0x141414, x + w * 0.22, y, 5); a.line('rgba(255,255,255,.5)', 1.5, x - w * 0.3, y + 1, x + w * 0.1, y - 2); }); },
  cards: (a) => { tray(a, 0x1e1e26); grid(a, 4, 2, (x, y, w, h, k) => { a.rect('rgba(220,230,240,.35)', x - 13, y - 19, 26, 38); cardFace(a, x - 11, y - 13, 22, 30, k + a.i * 3); a.rect(0xc83a3a, x - 11, y - 18, 22, 4); }); },
  meat: (a) => {
    tray(a, 0xe8e4dc, 0x2a2a2c);
    const c = a.at([0x8e2a28, 0xd8a48e, 0xd87a50, 0xa85a4c]);
    const cut = (x: number, y: number, rx: number, ry: number, t: number) => a.turn(x, y, t, () => {
      const pts: number[] = [], ph = a.r(0, 6);
      for (let k = 0; k < 16; k++) { const q = (k / 16) * 6.283, m = 1 + 0.12 * Math.sin(q * 2 + ph) + 0.06 * Math.sin(q * 3 + ph * 2); pts.push(Math.cos(q) * rx * m, Math.sin(q) * ry * m); }
      a.poly('rgba(0,0,0,.25)', pts.map((v, k) => v + (k % 2 ? 3 : 1.5)));
      a.poly(a.i === 0 ? 0xe6d2c0 : dk(c, 0.12), pts);
      const inner = pts.map((v, k) => v * (a.i === 0 ? 0.9 : 0.97) + (k % 2 ? 1.5 : 0));
      a.poly(a.grad(-rx, -ry, rx, ry, lt(c, 0.12), c, dk(c, 0.25)), inner);
      for (let k = 0; k < (a.i === 2 ? 7 : 12); k++) {
        const u = a.i === 2 ? -rx * 0.7 + (k * rx * 1.4) / 6 : a.r(-rx * 0.6, rx * 0.6), v = a.i === 2 ? 0 : a.r(-ry * 0.5, ry * 0.5), l = a.i === 2 ? ry * 0.7 : 5;
        a.line(a.i === 1 ? 'rgba(160,90,70,.25)' : 'rgba(255,225,210,.4)', 1.3, u - 3, v - l, u + 1, v, u + 3, v + l);
      }
    });
    if (a.i === 3) for (let k = 0; k < 6; k++) { const x = 14 + k * 17; a.round(c, x, 14, 15, 68, 7); a.cyl(x, 20, 15, 56, 0.6); }
    else if (a.i === 2) { cut(64, 32, 46, 15, -0.05); cut(64, 64, 46, 15, 0.05); }
    else { cut(38, 48, 22, 32, 0.15); cut(90, 48, 22, 32, -0.2); }
    a.fade(6, 6, a.w - 12, a.h - 12, true, 'rgba(255,255,255,0)', 'rgba(255,255,255,.14)', 'rgba(255,255,255,0)');
    a.rect(0xf8f8f4, a.w - 40, a.h - 28, 28, 17); a.rect(0xb82a2a, a.w - 40, a.h - 28, 28, 4); a.print(0x111111, a.w - 37, a.h - 22, 22, 2);
  },
  deli: (a) => { tray(a, 0x3a3a3e, 0xa8acb0); if (a.i === 0) for (let k = 0; k < 10; k++) { a.dot(0xc87a78, 22 + (k % 5) * 20, 32 + Math.floor(k / 5) * 32, 14); a.ring(0xa85a58, 22 + (k % 5) * 20, 32 + Math.floor(k / 5) * 32, 13, 1.5); } else if (a.i === 1) grid(a, 3, 2, (x, y, w, h, k) => a.poly(k % 2 ? 0xe8c060 : 0xf0dca0, [x - w * 0.4, y + h * 0.35, x + w * 0.4, y + h * 0.35, x, y - h * 0.4])); else for (let k = 0; k < 160; k++) a.ball(a.of(a.i === 2 ? [0xe8d8a0, 0xd8c890, 0x6a9a3a, 0xd86a3a] : [0x5a8a3a, 0x7aa84a, 0xc83a2a, 0xe8e0c0]), a.r(12, a.w - 12), a.r(12, a.h - 12), 5); },
  pastry: (a) => { tray(a, 0xd8c8a8, 0x8a8a8a); grid(a, 4, 3, (x, y, w, h, k) => { if (a.i === 0) { a.ball(0xc88a48, x, y, 11); a.ball([0xe8a0b0, 0x5a3020, 0xf0e8d8][k % 3], x, y, 9); a.dot(0x8a5a30, x, y, 3); } else if (a.i === 1) { a.ball(0xc89858, x, y, 11); for (let t = 0; t < 5; t++) a.dot(0x3a2010, x + a.r(-6, 6), y + a.r(-6, 6), 2); } else if (a.i === 2) { a.ring(0xb8742a, x, y + 4, 9, 9, 8, 3.3, 6.1); a.ring(0xd89a48, x, y + 3, 9, 4, 8, 3.5, 5.9); } else { a.ball(0x8a5a30, x, y, 11); a.ball([0xf0e0e8, 0x6a3a2a][k % 2], x, y, 8); a.dot(0xb81e2a, x, y, 3); } }); },
  chocolates: (a) => { tray(a, a.i ? 0xc8a050 : 0x3a1a1a, 0x6a1e2a); grid(a, 5, 3, (x, y, w, h, k) => { a.ball([0x4a2a1a, 0x7a4a2a, 0xe8d8c0][(k + a.i) % 3], x, y, 9); a.line('rgba(255,240,220,.5)', 1.5, x - 5, y, x, y - 3, x + 5, y); }); },

  folds: (a) => { a.fill(0xe8e8e8); for (let k = 0; k < 4; k++) { const y = k * 20; a.fade(-6, y, a.w + 12, 20, false, 0xfafafa, 0xe0e0e0, 0x9a9a9a); a.rect(0x707070, -6, y + 18.5, a.w + 12, 1.5); } for (let k = 0; k < a.w; k += 3) a.rect('rgba(0,0,0,.05)', k, 0, 1, a.h); a.finish(0.8); },
  knit: (a) => { a.fill(0xe4e4e4); for (let x = 0; x < a.w; x += 6) for (let y = 0; y < a.h; y += 6) { a.line('rgba(0,0,0,.13)', 1.5, x, y, x + 3, y + 5, x + 6, y); } },
  tee: (a) => { a.fill(0xe8e8e8); a.grain(200, 0.05); a.ring(0x8a8a8a, a.w / 2, 4, 22, 5, 16, 0, 3.15); a.line('rgba(0,0,0,.12)', 2, 14, 0, 14, a.h); a.line('rgba(0,0,0,.12)', 2, a.w - 14, 0, a.w - 14, a.h); if (a.i === 1) { a.say('CAMPUS', a.w / 2, 50, 70, 18, 0x6a6a6a, BOLD); a.say('EST. 1867', a.w / 2, 68, 50, 9, 0x6a6a6a); } if (a.i === 2) { a.ring(0x707070, a.w / 2, 58, 18, 4); a.poly(0x707070, [a.w / 2 - 10, 66, a.w / 2, 46, a.w / 2 + 10, 66]); } a.finish(0.6); },
  garment: (a) => {
    const w = a.w, h = a.h, L = a.i === 2 ? h - 4 : h * 0.78;
    a.ring(0x9a9a9a, w / 2, 8, 5, 2.5, 5, 2.5, 7.5); a.line(0x8a6a48, 4, w * 0.3, 24, w / 2, 14, w * 0.7, 24);
    const sl = a.i === 0 ? 0.42 : 0.7;
    a.poly(0xe8e8e8, [w * 0.38, 18, w * 0.2, 26, w * 0.03, h * sl, w * 0.17, h * (sl + 0.05), w * 0.24, h * 0.36, w * 0.23, L, w * 0.77, L, w * 0.76, h * 0.36, w * 0.83, h * (sl + 0.05), w * 0.97, h * sl, w * 0.8, 26, w * 0.62, 18, w / 2, 30]);
    a.g.save(); a.g.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 6; k++) a.fade(k * 22, 0, 22, h, true, 'rgba(0,0,0,.12)', 'rgba(255,255,255,.1)', 'rgba(0,0,0,.12)');
    if (a.i === 1) { a.line('rgba(0,0,0,.3)', 2, w / 2, 30, w / 2, L); for (let k = 0; k < 5; k++) a.dot(0x555555, w / 2, 42 + k * 16, 2); }
    a.g.restore();
  },
  yarn: (a) => { a.fill(0xd8d8d8); for (let k = -20; k < 40; k++) { a.line(k % 2 ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.4)', 2, k * 5, -4, k * 5 + 50, a.h + 4); } for (let k = 0; k < 10; k++) a.line('rgba(0,0,0,.15)', 2, -4, 30 + k * 4, a.w + 4, 20 + k * 4); },
  rug: (a) => { const [c0, c1, c2] = a.at([[0x7a2420, 0x26304e, 0xd8c098], [0x26304e, 0x8a3a2a, 0xc8b088], [0xa05a2a, 0x4a3a2a, 0xe0c8a0], [0x5a2a3a, 0x3a5a5a, 0xd8b878], [0xcbb894, 0x7a4a34, 0x3a4a6a], [0x8a8478, 0x4a4640, 0xd8d0c0]]), w = a.w, h = a.h; a.fill(c1); a.rect(c2, 5, 5, w - 10, h - 10); a.rect(c1, 8, 8, w - 16, h - 16); for (let k = 0; k < 40; k++) { const t = k / 40, per = 2 * (w + h - 48); let d = t * per; const W = w - 24, H = h - 24; const [x, y] = d < W ? [12 + d, 12] : (d -= W) < H ? [12 + W, 12 + d] : (d -= H) < W ? [12 + W - d, 12 + H] : [12, 12 + H - (d - W)]; a.dot(k % 2 ? c0 : c2, x, y, 2.5); } a.rect(c2, 17, 17, w - 34, h - 34); a.rect(c0, 19, 19, w - 38, h - 38); for (let u = 0; u < 7; u++) for (let v = 0; v < 12; v++) a.dot(mix(c0, (u + v) % 2 ? c1 : c2, 0.5), 26 + u * 12.6, 27 + v * 12.5, 2.5); const dia = (s: number, c: number) => a.poly(c, [w / 2, h / 2 - 60 * s, w / 2 + 38 * s, h / 2, w / 2, h / 2 + 60 * s, w / 2 - 38 * s, h / 2]); dia(1, c2); dia(0.9, c1); dia(0.6, c0); dia(0.35, c2); dia(0.2, c1); for (const [x, y] of [[19, 19], [w - 19, 19], [19, h - 19], [w - 19, h - 19]]) a.poly(c1, [x, y, x + (x < 60 ? 26 : -26), y, x, y + (y < 90 ? 30 : -30)]); a.grain(500, 0.1); },
  plank: (a) => { const c = a.at([0xa87a4a, 0x6a4630, 0xc8a878, 0x8a8078]); a.fill(c); for (let u = 0; u < 4; u++) { const o = a.r(0, 90); for (let v = -1; v < 3; v++) { a.rect(mix(c, a.R() < 0.5 ? 0x000000 : 0xffffff, a.r(0, 0.15)), u * 24, o + v * 96, 24, 96); a.rect('rgba(0,0,0,.35)', u * 24, o + v * 96, 24, 1.5); } a.rect('rgba(0,0,0,.3)', u * 24, 0, 1.2, a.h); for (let k = 0; k < 8; k++) a.rect('rgba(40,20,0,.12)', u * 24 + a.r(2, 22), a.r(0, a.h), 1, a.r(20, 70)); } },
  tile: (a) => { const c = a.at([0xd8d4cc, 0x8a8e94, 0xb8a890, 0x4a5a66]); a.fill(c); if (a.i === 0) for (let k = 0; k < 8; k++) a.line('rgba(120,120,125,.35)', 1.5, a.r(0, 128), 0, a.r(0, 128), 60, a.r(0, 128), 128); if (a.i === 3) for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) { a.poly(0xd8d0c0, [u * 32 + 16, v * 32 + 4, u * 32 + 28, v * 32 + 16, u * 32 + 16, v * 32 + 28, u * 32 + 4, v * 32 + 16]); a.dot(0xb87a4a, u * 32 + 16, v * 32 + 16, 4); } a.grain(300, 0.08, 3); const s = a.i === 1 ? 64 : 32; for (let k = 0; k <= 128; k += s) { a.rect('rgba(60,60,60,.5)', k, 0, 1.5, 128); a.rect('rgba(60,60,60,.5)', 0, k, 128, 1.5); } },
  carpet: (a) => { a.fill(a.i ? 0x8a8478 : 0xa89a84); a.grain(1500, 0.14, 2); },
  drape: (a) => { a.fill(0xe8e8e8); for (let k = 0; k < 6; k++) a.fade(k * 16, 0, 16, a.h, true, 0x9a9a9a, 0xffffff, 0x9a9a9a); if (a.i === 1) for (let y = 0; y < a.h; y += 24) a.rect('rgba(0,0,0,.18)', 0, y, a.w, 6); if (a.i === 2) for (let k = 0; k < 40; k++) a.dot('rgba(0,0,0,.18)', (k % 4) * 24 + 12 + (Math.floor(k / 4) % 2) * 10, Math.floor(k / 4) * 20 + 8, 4); if (a.i === 3) for (let y = 0; y < a.h; y += 4) a.rect('rgba(0,0,0,.08)', 0, y, a.w, 1.5); },
  crust: (a) => { a.fill(0xb8783a); a.grain(400, 0.15, 3); for (let k = 0; k < 4; k++) { a.line(0xe8c890, 6, 10, 20 + k * 22, 86, 8 + k * 22); } for (let k = 0; k < 60; k++) a.dot('rgba(255,250,240,.3)', a.r(0, 96), a.r(0, 96), 2); },
  wicker: (a) => { a.fill(0x8a6438); for (let y = 0; y < a.h; y += 8) for (let x = (y / 8) % 2 ? -6 : 0; x < a.w; x += 12) a.round(0xc09860, x + 1, y + 1, 10, 6, 3); },
  glaze: (a) => { const [c0, c1] = a.at([[0x3a5a7a, 0xe8e4d8], [0xb8683e, 0xe0c8a0], [0xe8e4dc, 0x2a4a8a], [0x5a7a6a, 0xc8b890], [0x3a3a3e, 0xa88a60], [0xc8a040, 0x7a3a2a], [0xa85a6a, 0xf0e0d8], [0x2a7a7a, 0xe8c070], [0xe0d8c8, 0x8a4a3a], [0x6a5a8a, 0xd8c8e0]]); a.fade(-6, -6, a.w + 12, a.h + 12, false, c0, c0, c1); if (a.i % 2 === 0) for (let k = 0; k < 4; k++) a.ring(c1 === 0xe8e4d8 ? 0xe8e4d8 : c1, 8 + k * 16, 40, 6, 2); a.grain(80, 0.1); },
  grille: (a) => { a.fill(a.at([0x1e1e20, 0x8a7048, 0x1e1e20])); a.rect(a.at([0x8a8070, 0x4a3a2a, 0x3a3a3e]), 8, 26, a.w - 16, a.h - 34); for (let k = 8; k < a.w - 8; k += 3) a.rect('rgba(0,0,0,.25)', k, 26, 1, a.h - 34); for (let k = 26; k < a.h - 8; k += 3) a.rect('rgba(255,255,255,.08)', 8, k, a.w - 16, 1); a.rect(0xb8a070, 8, 6, a.w - 16, 14); for (let k = 0; k < 7; k++) a.dot(0x111111, 20 + k * 13, 13, 4); a.say('Amp', 30, 40, 30, 12, 0xe8e8e8, SCRIPT); },

  leaf: (a) => { const c = a.at([0x3e6e2e, 0x5a8a3a, 0x2e5a34]); if (a.i === 2) { a.poly(a.grad(0, 0, a.w, 0, 0xc8c060, c, dk(c, 0.3), 0xc8c060), [a.w / 2 - 14, a.h, a.w / 2 - 18, 60, a.w / 2, 3, a.w / 2 + 18, 60, a.w / 2 + 14, a.h]); for (let y = 20; y < a.h; y += 12) a.rect('rgba(160,190,120,.35)', a.w / 2 - 12, y, 24, 4); } else { leafShape(a, a.w / 2, a.h - 2, a.h - 6, a.w * 0.44, 0, c); for (let k = 1; k < 6; k++) for (const s of [-1, 1]) a.line('rgba(200,230,160,.3)', 1.5, a.w / 2, a.h - k * 20, a.w / 2 + s * 18, a.h - k * 20 - 14); } },
  sprig: (a) => { const n = a.at([14, 22, 9, 18]); for (let k = 0; k < n; k++) { const an = a.r(-1.25, 1.25), d = a.r(10, 50), x = a.w / 2 + Math.sin(an) * d, y = a.h - 8 - Math.cos(an) * d * 1.1; a.line(0x3a5a2a, 2.5, a.w / 2, a.h, x, y); leafShape(a, x, y, a.at([44, 30, 62, 36]) * a.r(0.8, 1.1), a.at([15, 12, 24, 8]), an * 1.1, a.i === 3 ? a.of([0x6a8a6a, 0x7a9a80]) : a.of(GREENS)); } },
  fern: (a) => { for (const an of [-0.5, 0, 0.45]) a.turn(a.w / 2, a.h, an, () => { a.line(0x3a5a2a, 2.5, 0, 0, 0, -140); for (let k = 1; k < 14; k++) for (const s of [-1, 1]) leafShape(a, 0, -k * 10, 26 - k * 1.3, 5, s * 1.1, a.of(GREENS)); }); },
  bloom: (a) => bloom(a, a.w / 2, a.h / 2, a.w * 0.46, a.i),
  bunch: (a) => { for (let k = 0; k < 16; k++) { const an = a.r(-1.2, 1.2); leafShape(a, a.w / 2 + Math.sin(an) * 20, a.h - 20 - Math.cos(an) * 30, a.r(60, 95), 13, an, a.of(GREENS)); } const ks = a.at([[0, 0, 1], [3, 5, 2], [2, 1, 2], [4, 7, 2], [5, 3, 6], [6, 1, 0]]); for (let k = 0; k < 11; k++) { const an = -1.1 + (k / 10) * 2.2, d = k % 2 ? 62 : 40; bloom(a, a.w / 2 + Math.sin(an) * d, a.h - 40 - Math.cos(an) * d, a.r(15, 21), ks[k % 3]); } },
  specs: (a) => { const c = a.at([0x1a1a1a, 0x6a3a1e, 0x8a2a2a, 0x2a4a7a, 0xb8964a, 0x3a3a3a]); for (const s of [-1, 1]) { const x = a.w / 2 + s * 30; if (a.i === 5) a.dot(0x2a2a30, x, 26, 22, 16); a.g.strokeStyle = css(c); a.g.lineWidth = a.i === 4 ? 3.5 : 6; a.g.beginPath(); a.g.roundRect(x - 23, 9, 46, 32, a.i % 2 ? 16 : 9); a.g.stroke(); } a.line(c, 5, a.w / 2 - 8, 18, a.w / 2, 14, a.w / 2 + 8, 18); },
  keys: (a) => { for (let u = 0; u < 10; u++) for (let v = 0; v < 2; v++) { const x = 10 + u * 19, y = 12 + v * 48, c = [0xc8a048, 0xc8a048, 0xc0c4c8, 0xc88a50, 0x3a6aa8, 0xa83a3a][(Math.floor(u / 3) + v * 2 + a.i) % 6], m = c === 0x3a6aa8 || c === 0xa83a3a ? 0xc0c4c8 : c; a.rect(m, x - 2.5, y + 4, 5, 28); for (let t = 0; t < 4; t++) a.rect(m, x + 2, y + 12 + t * 5, 3, 3); a.dot(c, x, y + 2, 7.5, 7); a.dot(0x222222, x, y - 1, 2); } },
  pegs: (a) => { rowOf(a, 4, (x, w, k) => { const c = [0xc83a2a, 0xe8b820, 0x2a5a9a, 0x2a2a2a][(k + a.i) % 4]; a.line(0x888888, 3, x, 2, x, 16); if (a.i === 0) PICS.hammer(a, x - w * 0.45, 16, w * 0.9, 100, c); else if (a.i === 1) { if (k % 2) PICS.wrench(a, x - w * 0.4, 16, w * 0.8, 100, c); else { a.line(c, 7, x - 10, 116, x, 60, x + 10, 116); a.poly(0x9a9ea4, [x - 7, 62, x, 18, x + 7, 62]); } } else { a.round(c, x - w * 0.4, 16, w * 0.8, 100, 4); a.rect(0xf0f0f0, x - w * 0.3, 40, w * 0.6, 50); PICS.screws(a, x - w * 0.3, 40, w * 0.6, 50, 0x7a7a7a); } }); },
  bust: (a) => { const c = a.at([0xe8e0d4, 0x2a2a30, 0x6a5a50]), m = a.i === 1 ? 0xd8dce4 : 0xd8b050; a.poly(a.grad(0, 0, a.w, 0, dk(c, 0.3), lt(c, 0.15), dk(c, 0.4)), [36, 6, 60, 6, 62, 40, 90, 62, 84, 100, 60, 112, 64, 126, 32, 126, 36, 112, 12, 100, 6, 62, 34, 40]); a.ring(m, 48, 44, 20, 3, 36, 0.1, 3.04); a.ball(GEMS[a.i + 1], 48, 84, 6); },
  deck: (a) => { const [c0, c1, c2] = INKS[a.i]; a.g.save(); a.g.beginPath(); a.g.roundRect(3, 3, a.w - 6, a.h - 6, 20); a.g.clip(); abstract(a, 0, 0, a.w, a.h, a.i, c0, c1, c2); a.turn(a.w / 2, a.h / 2, -1.5708, () => { a.rect('rgba(0,0,0,.5)', -50, -11, 100, 22); a.say(a.at(['GRIND', 'OLLIE', 'FLIP', 'RAIL', 'KICK', 'DROP', 'SLIDE', 'CURB']), 0, 1, 96, 20, 0xffffff, BOLD); }); a.g.restore(); },
  spines: (a) => { for (let x = 0; x < a.w;) { const w = a.r(3, 7), c = a.of([0x2a2a2e, 0xd8d0c0, 0x8a3a2a, 0x3a4a6a, 0xc8a050, 0x5a6a4a, 0x1a1a1a, 0xa8a090]); a.rect(c, x, a.r(2, 8), w, a.h); a.rect('rgba(0,0,0,.3)', x, 0, 1, a.h); x += w; } },
  books: (a) => { for (let x = 0; x < a.w;) { const w = Math.min(a.w - x, a.r(9, 18)), t = a.r(4, 26), c = a.of([0x7a2a24, 0x2a4a6a, 0x3a5a4a, 0xb89050, 0x5a3e30, 0xd8d0c0, 0x4a3a5a, 0x2a2a2e, 0x8a8a80]); a.rect(c, x, t, w, a.h); a.rect(luma(c) > 0.5 ? 0x3a3a3a : 0xd8c090, x + 2, t + 10, w - 4, 3); a.rect(luma(c) > 0.5 ? 0x3a3a3a : 0xd8c090, x + w / 2 - 1, t + 20, 2, 30); a.cyl(x, t, w, a.h, 0.5); x += w; } },

  tv: (a) => {
    const { w, h } = a;
    if (a.i < 3) scene(a, -6, -6, w + 12, h + 12, [0, 1, 3][a.i]);
    else if (a.i === 3) { a.fade(-6, -6, w + 12, h + 12, false, 0x2a6a30, 0x3a8a3a); for (let k = 0; k < 10; k++) a.line('rgba(255,255,255,.7)', 2, k * 30 - 20, h, 40 + k * 20, 30); a.rect(0x30343e, -6, -6, w + 12, 36); for (let k = 0; k < 60; k++) a.dot(a.of([0xc8a080, 0xe86a2a, 0x2a3a6a, 0xdddddd]), a.r(0, w), a.r(0, 28), 3); for (let k = 0; k < 12; k++) { const x = a.r(40, 216), y = a.r(60, 110); a.rect(k % 2 ? 0xe86a2a : 0xf0f0f0, x, y, 5, 10); a.dot(0x2a3a6a, x + 2.5, y - 2, 3); } a.rect(0x13294b, 60, h - 20, 136, 14); a.say('ILL 21    17 OPP', 128, h - 13, 120, 10, 0xffffff); }
    else if (a.i === 4) { a.fade(-6, -6, w + 12, h + 12, false, 0x0e1430, 0x4a3a6a); for (let x = 0; x < w; x += 18) { const t = a.r(30, 90); a.rect(0x141828, x, h - t - 20, 16, t + 30); for (let y = h - t - 14; y < h - 20; y += 8) for (let u = 3; u < 14; u += 6) if (a.R() < 0.5) a.rect(0xf0c870, x + u, y, 3, 4); } a.rect(0x0a0c18, -6, h - 22, w + 12, 30); }
    else { a.fill(0x12141c); scene(a, 0, 0, w, 90, 4); a.say('Featured', 44, 70, 70, 16, 0xffffff); for (let k = 0; k < 5; k++) scene(a, 10 + k * 49, 98, 44, 34, k); }
  },
  phone: (a) => { const [c0, c1] = a.at([[0x3a6ad8, 0x8a4ac8], [0xe87a5a, 0x8a3a7a], [0x2aa8a0, 0x2a4a8a], [0x1e2a44, 0x5a8ac8], [0xe8b040, 0xd85a4a], [0x4a8a5a, 0x1e3a4a]]); a.fill(0x0a0a0c); a.fade(4, 5, a.w - 8, a.h - 10, false, c0, c1); if (a.i % 2) { a.say('9:41', a.w / 2, 34, 44, 20, 0xffffff, THIN); } else for (let u = 0; u < 4; u++) for (let v = 0; v < 5; v++) a.round(a.of([0xf4f4f4, 0x5ac85a, 0xe84a4a, 0xf0c030, 0x3a8ae8, 0x2a2a2a]), 9 + u * 12.5, 18 + v * 15, 9, 9, 2.5); a.round('rgba(255,255,255,.35)', 8, 104, a.w - 16, 14, 5); },
  laptop: (a) => { scene(a, -6, -6, a.w + 12, a.h + 12, a.i * 2); a.rect('rgba(255,255,255,.6)', 0, 0, a.w, 6); a.round(0xf4f4f4, 24, 18, 90, 62, 3); a.rect(0xd8dce4, 24, 18, 22, 62); a.print(0x4a5a7a, 52, 28, 54, 6, 7); a.round('rgba(255,255,255,.4)', 40, 88, 80, 9, 3); },
  tags: (a) => { a.fill(0xd8d8d4); for (let k = 0; k < 4; k++) { const x = 8 + k * 64; a.rect(a.i && k % 2 ? 0xf0d040 : 0xffffff, x, 3, 36, 18); a.say(`$${Math.floor(a.r(2, 60))}.99`, x + 18, 12, 32, 11, 0x111111); } },
  chips: (a) => { a.fill(0xf0f0ec); for (let u = 0; u < 16; u++) for (let v = 0; v < 8; v++) { a.rect(`hsl(${u * 22},${45 + (u % 2) * 20}%,${88 - v * 8}%)`, 4 + u * 15.5, 4 + v * 15, 13, 13); } },
  poster: (a) => { if (a.i === 0) { a.fill(0xe8eef4); a.g.strokeStyle = '#3a6aa8'; a.g.lineWidth = 1.5; for (let k = 0; k < 8; k++) a.g.strokeRect(a.r(10, 120), a.r(10, 70), a.r(20, 60), a.r(15, 45)); } else { scene(a, -6, -6, a.w + 12, a.h + 12, a.i); a.say(a.i === 1 ? 'EXPLORE' : 'GRAND OPENING', a.w / 2, 30, 160, 24, 0xffffff, BOLD); } },
  snack: (a) => { const [bg, ac] = a.at([[0xd83a2a, 0xf8d040], [0x2a5ab0, 0xf8f0d0], [0xf0b020, 0x8a2a1a], [0x3a8a3a, 0xf8f0d0], [0x6a2a8a, 0xf8c040], [0xe87a20, 0x3a1a10], [0x5a2a1a, 0xf0c080], [0x1e8aa8, 0xffffff], [0xe85a8a, 0xffffff], [0xf4ecd8, 0xc83a2a]]); pack(a, bg, ac, a.at(['CRUNCH', 'FLAKES', 'CHEDDAR', 'SOUR', 'GRAPE', 'PUFFS', 'FUDGE', 'MINTS', 'BERRY', 'OATS']), a.at(['FAMILY SIZE', 'NEW', '12 OZ']), a.at(['badge', 'band', 'diag', 'split'] as Look[]), pic(a, a.at(['bowl', 'bowl', 'choc', 'fruit']), a.at([0xe8b040, 0xd8a050, 0xe8a020, 0x8ac040, 0x7a3a8a])), BOLD); },
  household: (a) => { const c = a.at([0x2a6ab8, 0x3a9a5a, 0xe87a20, 0x8a5ab0, 0x1e9aa8, 0xd83a4a, 0xe8b020, 0x4a5a8a]); if (a.i % 4 === 0) { a.fill(lt(c, 0.6)); for (let k = 0; k < 3; k++) { a.rect(0xf8f8f6, 4 + k * 36, 4, 33, a.h - 8); a.cyl(4 + k * 36, 4, 33, a.h - 8, 0.5); } a.rect(c, -6, 34, a.w + 12, 30); a.say(a.i ? 'SOFT' : 'TOWELS', a.w / 2, 49, 90, 22, 0xffffff, BOLD); a.finish(0.6); } else pack(a, a.i % 2 ? c : 0xf4f4f0, a.i % 2 ? 0xf4f4f0 : c, a.at(['', 'PODS', 'FRESH', 'SUDS', 'FOIL', 'TISSUE', 'BAGS', 'WIPES']), a.at(['', '40 CT', 'VALUE']), a.at(['band', 'diag', 'split'] as Look[]), pic(a, a.at(['drop', 'leaf', 'drop']), a.i % 2 ? 0xf8f8f8 : c)); },
  stationery: (a) => { const c = a.at([0x2a4a8a, 0xc83a3a, 0x3a8a5a, 0x2a2a2e, 0xe8a020, 0x7a4a9a]); if (a.i % 2) blister(a, 0xf0f0ec, c, a.at(['PENS', 'MARKERS', 'GEL']), pic(a, 'driver', c)); else { a.fill(c); for (let y = 6; y < a.h; y += 9) a.ring(0xc8c8c8, 5, y, 4, 2); a.rect(0xf8f8f4, 22, 24, 44, 26); a.print(0x333333, 27, 31, 34, 3, 6); a.finish(); } },
  hardware: (a) => { const [bg, ac] = a.at([[0xe8b820, 0x222222], [0xb82a24, 0x222222], [0x2a6a7a, 0x1e1e1e], [0x3a7a3a, 0xf0f0f0], [0x2a4a8a, 0xf0f0f0], [0xc8a878, 0x3a2a1a], [0xd86a20, 0x222222], [0xe8e8e4, 0x2a5a9a]]); pack(a, bg, ac, a.at(['TORQMAX', 'REDLINE', 'AQUA', 'VOLT', 'PLUMB', 'ANCHOR', 'CORD', 'SEAL']), a.at(['20V', 'KIT', 'PRO']), 'band', pic(a, a.at(['drill', 'drill', 'wrench', 'coil', 'knob', 'screws', 'coil', 'gear']), a.i % 2 ? 0x2a2a2a : 0x3a3a3e), BOLD); },
  garden: (a) => { const c = a.at([0x3a6a2a, 0x6a4a2a, 0x2a5a4a, 0x8a6a2a]); pack(a, c, 0xe8d8a0, a.at(['SOIL', 'MULCH', 'SEED', 'FEED']), 'GARDEN', 'badge', pic(a, a.i % 2 ? 'fruit' : 'leaf', a.i % 2 ? 0xd83a2a : 0x8ac060)); },
  pet: (a) => {
    const [c, ac] = a.at([[0x8a3a2e, 0xf0e4cc], [0x2e4a6a, 0xe8c070], [0x5a4a6a, 0xf0e4cc], [0xb88a3a, 0x3a2a1a], [0xc8ae84, 0x4a6a3a], [0x3a3a3c, 0xd8a050], [0xe6dcc8, 0x8a4a2a], [0x4a6a54, 0xf0e8d0]]);
    pack(a, c, ac, a.at(['PAWS', 'KIBBLE', 'Whisker', 'REEF', 'Prairie', 'ALPHA', 'Biscuit', 'FIELD']), a.at(['ADULT DOG', 'PUPPY', 'CAT', 'FISH FOOD', 'GRAIN FREE', 'PROTEIN', 'TREATS', 'BIRD SEED']), a.at<Look>(['band', 'split', 'frame', 'badge', 'plain', 'diag', 'band', 'split']), (x, y, w, h) => {
      const cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h) * 0.42, fur = a.at([0xb8844a, 0x6a4a30, 0x8a8a90, 0xe88a2a, 0xd8b888, 0x5a4030, 0xe8e0d0, 0x5a9a4a]);
      if (a.i === 3 || a.i === 7) { a.ball(fur, cx, cy, s * 1.1, s * 0.7); a.poly(fur, [cx + s * 0.8, cy, cx + s * 1.6, cy - s * 0.6, cx + s * 1.6, cy + s * 0.6]); a.dot(0x111111, cx - s * 0.6, cy - s * 0.15, 2.5); return; }
      const cat = a.i === 2 || a.i === 6;
      for (const e of [-1, 1]) if (cat) a.poly(dk(fur, 0.15), [cx + e * s, cy - s * 0.2, cx + e * s * 0.9, cy - s * 1.3, cx + e * s * 0.2, cy - s * 0.8]); else a.dot(dk(fur, 0.25), cx + e * s, cy, s * 0.4, s * 0.8, e * -0.3);
      a.ball(fur, cx, cy, s, s * 0.95); a.dot(lt(fur, 0.4), cx, cy + s * 0.4, s * 0.5, s * 0.38);
      for (const e of [-1, 1]) a.dot(0x1a1410, cx + e * s * 0.4, cy - s * 0.15, 2.6);
      a.dot(0x1a1410, cx, cy + s * 0.28, 3.4, 2.6);
    }, a.i % 3 === 2 ? SCRIPT : BOLD);
  },
  aqua: (a) => { const c = a.at([0x1e5a8a, 0x2a7a7a, 0x2a3a6a, 0x3a6a4a, 0x6a4a8a, 0xc86a2a]); pack(a, a.i % 2 ? 0xeef2f0 : c, a.i % 2 ? c : 0xf0e0a0, a.at(['REEF', 'FILTER', 'FLAKES', 'GRAVEL', 'CORAL', 'HEATER']), a.at(['WATER CARE', '20 GAL', 'TROPICAL']), a.at<Look>(['band', 'split', 'plain']), (x, y, w, h) => { const cx = x + w / 2, cy = y + h / 2, k = a.at([0xe88a2a, 0x2a6aa8, 0xe8c030, 0x6ab0a0, 0xd86a8a, 0x3a4a6a]); if (a.i === 1 || a.i === 5) { PICS.filter(a, x, y, w, h, k); return; } a.ball(k, cx - 4, cy, 16, 11); a.poly(k, [cx + 8, cy, cx + 22, cy - 11, cx + 22, cy + 11]); a.rect('rgba(255,255,255,.6)', cx - 6, cy - 10, 4, 20); a.dot(0x111111, cx - 13, cy - 2, 2.4); }); },
  kibble: (a) => { const [b, l] = a.at([[0x8a3a2e, 0xf0e4cc], [0x2e4a6a, 0xe8c070], [0x4a6a54, 0xf0e8d0], [0xc8a050, 0x4a2a1a]]); rowOf(a, 4, (x, w) => { for (let k = 0; k < 2; k++) { const y = 4 + k * 30; a.rect(b, x - w * 0.46, y + 2, w * 0.92, 28); a.rect(l, x - w * 0.46, y + 9, w * 0.92, 13); a.dot(b, x, y + 16, 6, 5); a.rect(0xb8bcc0, x - w * 0.46, y + 2, w * 0.92, 3); a.cyl(x - w * 0.46, y + 2, w * 0.92, 28, 0.8); } }); },
  leashes: (a) => { rowOf(a, 5, (x, w, k) => { const c = [0xa83a34, 0x2e5a8a, 0x4a7a4a, 0xd8a030, 0x7a4a8a, 0x3a3a3c, 0x8a5a3a][(k + a.i * 3) % 7]; a.line(0x888888, 3, x, 2, x, 14); if (a.i) { a.ring(c, x, 50, 13, 7, 30); a.rect(0xc8ccd0, x - 5, 76, 10, 9); a.dot(0xd8b050, x, 92, 6); } else { a.ring(c, x, 30, 9, 6, 16); a.line(c, 6, x - 4, 44, x - 5, 112); a.line(dk(c, 0.2), 6, x + 4, 44, x + 6, 104); a.rect(0xc8ccd0, x - 8, 110, 7, 12); } }); },
  beans: (a) => { const [c, l] = a.at([[0xb8946a, 0xf2ecdc], [0x2a2624, 0xd8b070], [0xe8e2d4, 0x8a3a2a], [0x3a4a3a, 0xe8dcc0], [0x7a3a2a, 0xf0e4cc], [0x2e3e54, 0xe8e0d0]]); a.fill(c); a.rect(dk(c, 0.25), -6, -6, a.w + 12, 22); a.rect(0x8a7a60, 8, 18, a.w - 16, 3); a.dot(dk(c, 0.35), a.w / 2, 34, 5); a.rect(l, 10, 48, a.w - 20, 56); a.dot(dk(l, 0.7), a.w / 2, 62, 6, 8, 0.4); a.line(l, 1.5, a.w / 2 + 2, 55, a.w / 2 - 2, 69); a.say(a.at(['Ethiopia', 'Espresso', 'Colombia', 'House', 'Sumatra', 'Decaf']), a.w / 2, 82, a.w - 26, 13, dk(l, 0.75), SERIF); a.say('WHOLE BEAN', a.w / 2, 96, a.w - 28, 7, dk(l, 0.6), THIN); a.cyl(0, 0, a.w, a.h, 0.6); },
  novel: (a) => { const [c0, c1, c2] = INKS[(a.i * 3 + 1) % 8], t = a.at(['The Orchard', 'Salt Road', 'MIDNIGHT', 'A Quiet Year', 'The Liar', 'Home Fires', 'NORTH', 'Small Hours', 'The Garden', 'Ember', 'Last Light', 'Wildwood']); if (a.i % 3 === 0) { scene(a, -6, -6, a.w + 12, a.h + 12, a.i); a.say(t, a.w / 2, 26, a.w - 12, 17, 0xffffff, SERIF); a.say('A. MARSH', a.w / 2, 106, 50, 9, 0xffffff); } else if (a.i % 3 === 1) { a.fill(c0); a.say(t, a.w / 2, 40, a.w - 14, 22, c1, SERIF); a.rect(c2, 24, 58, 32, 3); a.ball(c2, 40, 80, 10); a.say('J. HALE', 40, 106, 50, 9, on(c0)); } else { a.fill(c0); abstract(a, 12, 44, 56, 48, a.i, c1, c0, c2); a.say(t, a.w / 2, 24, a.w - 12, 20, on(c0), BOLD); a.say('R. OKAFOR', 40, 106, 56, 9, on(c0)); } a.finish(0.5); },
  stones: (a) => { tray(a, a.at([0x2a2430, 0x6a4a32, 0x3a2a40])); if (a.i === 2) { grid(a, 4, 2, (x, y, w, h, k) => cardFace(a, x - 11, y - 17, 22, 34, k + 3)); return; } grid(a, 3, 2, (x, y, w, h, k) => { a.rect('rgba(0,0,0,.35)', x - w / 2, y - h / 2, w, 2); a.rect('rgba(0,0,0,.35)', x - w / 2, y - h / 2, 2, h); const c = [0x8a6ab0, 0xd8a0b0, 0x5a8a70, 0xd8dce8, 0xc89040, 0x3a4a8a][(k + a.i * 2) % 6]; for (let t = 0; t < 9; t++) a.ball(mix(c, t % 2 ? 0 : 0xffffff, a.r(0, 0.2)), x + a.r(-0.32, 0.32) * w, y + a.r(-0.3, 0.3) * h, a.r(5, 8), a.r(4, 6)); }); },
  tank: (a) => {
    const [top, low, bed] = a.at([[0x5ab0d8, 0x1a4a7a, 0xd8c8a0], [0x7ac0a0, 0x1e4a3a, 0x6a5a48], [0x4a7ae0, 0x1a1e6a, 0xe8e0d0], [0x8ac8d8, 0x2a6a80, 0xb8a888], [0xc8b080, 0x6a4a2a, 0xa8885a], [0x6aa8c8, 0x14304a, 0x3a3a40]]);
    a.fade(-6, -6, a.w + 12, a.h + 12, false, top, mix(top, low, 0.6), low);
    for (let k = 0; k < 5; k++) { const x = a.r(0, a.w); a.poly('rgba(255,255,255,.08)', [x, 0, x + 14, 0, x + 40, a.h, x + 10, a.h]); }
    for (let k = 0; k < 4; k++) a.ball(a.i === 4 ? 0x8a6a4a : 0x5a5e62, a.r(20, 170), a.h - 18, a.r(14, 28), a.r(10, 22));
    if (a.i === 2) for (let k = 0; k < 9; k++) { const x = a.r(15, 177), c = a.of([0xe87a9a, 0xf0a040, 0xa87ae0, 0x60d0b0]); for (let t = -2; t <= 2; t++) a.line(c, 5, x, a.h - 14, x + t * 7, a.h - a.r(30, 50)); }
    else for (let k = 0; k < (a.i === 1 ? 26 : 12); k++) leafShape(a, a.r(8, 184), a.h - 10, a.r(30, 80), a.r(4, 8), a.r(-0.4, 0.4), a.of(GREENS));
    a.rect(bed, -6, a.h - 14, a.w + 12, 20); for (let k = 0; k < 90; k++) a.dot(mix(bed, k % 2 ? 0 : 0xffffff, 0.2), a.r(0, a.w), a.r(a.h - 14, a.h), 2);
    if (a.i === 4) { a.line(0x4a3020, 8, 20, 90, 90, 50, 150, 44); a.line(0x6a8a3a, 9, 70, 60, 110, 44); a.line(0x6a8a3a, 4, 70, 60, 50, 76); a.dot(0x6a8a3a, 114, 42, 8, 6); }
    else {
      const n = a.i === 1 || a.i === 5 ? 16 : 7, s = n > 10 ? 5 : 10;
      for (let k = 0; k < n; k++) {
        const x = a.r(18, 174), y = a.r(18, 80), d = a.R() < 0.5 ? -1 : 1, c = a.of(a.at([[0xf08030, 0xf0c030], [0x40a0f0, 0xe04040], [0xf0d020, 0x3060e0, 0xf07020], [0xe8e0c0, 0x303030], [0], [0xe05040, 0xf0a040]]));
        a.poly(c, [x - d * s * 0.7, y, x - d * s * 1.7, y - s * 0.6, x - d * s * 1.7, y + s * 0.6]); a.ball(c, x, y, s, s * (a.i === 3 ? 0.9 : 0.55));
        if (s > 6) a.rect(a.i === 3 ? 0x202020 : 'rgba(255,255,255,.7)', x - 1.5, y - s * 0.5, 3, s);
        a.dot(0x101010, x + d * s * 0.55, y - 1, 1.4);
      }
      for (let k = 0; k < 8; k++) a.ring('rgba(255,255,255,.5)', 160 + a.r(-4, 4), 10 + k * 11, 2.5, 1);
    }
    a.rect('rgba(230,250,255,.5)', -6, -6, a.w + 12, 12);
  },
  herb: (a) => { const c = a.at([0x5a7a4a, 0xc87a3a, 0x6a5a8a, 0x3a6a6a, 0xa85a4a, 0x8a8a4a]); pack(a, a.i % 2 ? 0xf2eee4 : 0x2e3230, c, a.at(['Grove', 'Ember', 'Dusk', 'Calm', 'Bloom', 'Field']), a.at(['FLOWER', 'GUMMIES', 'PRE-ROLL']), 'plain', pic(a, 'leaf', c), SERIF); },
  jugs: (a) => { const [b, l, c] = a.at([[0xe87a20, 0x2a4a9a, 0x2a4a9a], [0x2a6ac8, 0xf0f0f0, 0xe8e8e8], [0x3a3a40, 0xe8b020, 0x1a1a1a], [0xc8a040, 0x1e2e5a, 0x1a1a1a], [0x4aa85a, 0xf8f8f0, 0xf8f8f8], [0xf0f0ec, 0x2a6ab8, 0xc83a3a]]); rowOf(a, 4, (x, w) => { a.round(b, x - w * 0.42, 30, w * 0.84, a.h - 30, 10); a.round(b, x - w * 0.3, 14, w * 0.36, 30, 6); a.rect(c, x - w * 0.26, 4, w * 0.28, 12); a.round(dk(b, 0.6), x + w * 0.12, 38, w * 0.18, 22, 4); a.rect(l, x - w * 0.36, 64, w * 0.72, 36); a.rect(on(l), x - w * 0.26, 74, w * 0.52, 7); a.rect(on(l), x - w * 0.2, 87, w * 0.4, 4); a.cyl(x - w * 0.42, 30, w * 0.84, a.h - 30, 0.7); }); },
  tins: (a) => { const c = a.at([0x2a4a7a, 0x9a3a2e, 0x3e6a54, 0xc8962e]); rowOf(a, 4, (x, w) => { a.rect(0xeeeeea, x - w * 0.46, 6, w * 0.92, a.h); a.poly(c, [x - w * 0.46, 42, x + w * 0.46, 34, x + w * 0.46, a.h, x - w * 0.46, a.h]); a.say(a.at(['HARBOR', 'BRICK', 'FERN', 'OCHRE']), x, 22, w * 0.8, 13, c, BOLD); a.rect(0xf6f4ee, x - w * 0.26, 48, w * 0.52, 20); a.rect(lt(c, 0.35), x - w * 0.22, 51, w * 0.44, 14); a.say('SATIN', x, 79, w * 0.6, 9, 0xffffff); a.rect(0xa8acb0, x - w * 0.48, 3, w * 0.96, 6); a.cyl(x - w * 0.46, 3, w * 0.92, a.h); }); },
  care: (a) => { const [b, l, c] = a.at([[0x2a8a6a, 0xf4f4f0, 0x2a2a2a], [0xe8a0b8, 0xffffff, 0xa84a6a], [0xf4f4f0, 0x2a6ab8, 0x2a6ab8], [0x6a4a9a, 0xf0e8f8, 0x2a2a2a], [0xe8a030, 0x5a2a1a, 0xf4f4f4], [0x3a8ac8, 0xf4f4f4, 0xf4f4f4]]); rowOf(a, 5, (x, w) => { if (a.i % 2) { a.poly(b, [x - w * 0.44, 4, x + w * 0.44, 4, x + w * 0.3, a.h - 14, x - w * 0.3, a.h - 14]); a.rect(l, x - w * 0.3, 36, w * 0.6, 30); a.rect(c, x - w * 0.3, a.h - 16, w * 0.6, 16); a.cyl(x - w * 0.3, 4, w * 0.6, a.h, 0.6); } else bottleShape(a, x, a.h, w * 0.84, a.h - 3, b, l, c, 2); }); },
  fruit: (a) => { const c = a.at([0xb82a24, 0xe88a20, 0x7aa83a, 0xe8c840, 0x9a7a50, 0x4a2a4a]); tray(a, dk(c, 0.6), 0x8a6a40); for (let k = 0; k < 60; k++) a.ball(mix(c, a.R() < 0.5 ? 0x000000 : 0xffffff, a.r(0, 0.15)), 14 + (k % 10) * 11 + (Math.floor(k / 10) % 2) * 4, 14 + Math.floor(k / 10) * 13.5, 8, 7.5); },
  brush: (a) => {
    const c = a.at([0x2a4a7a, 0x9a3a2e, 0x3e6a54, 0xc8962e, 0x5e4a78, 0x34383e]);
    blister(a, 0xeeeae0, c, a.at(['PRO EDGE', 'ROLLER', 'TRIM', 'TAPE', 'SASH', 'COVER']), (x, y, w, h) => {
      const cx = x + w / 2;
      if (a.i === 1 || a.i === 5) { a.round(0xf4f0e4, x + 2, y + 2, w - 4, 14, 6); a.cyl(x + 2, y + 2, w - 4, 14, 0.5); a.line(0x8a8e94, 3, x + w - 2, y + 9, x + w, y + 24, cx, y + 28, cx, y + 36); a.round(c, cx - 5, y + 34, 10, h - 34, 4); }
      else if (a.i === 3) { a.ring(0x3a7ac8, cx, y + h / 2, 15, 12); a.ring(0xc8a878, cx, y + h / 2, 9, 3); }
      else for (const e of a.i === 2 ? [-1, 1] : [0]) { const px = cx + e * 12, bw = e ? 16 : 26; a.poly(0x4a3a2a, [px - bw / 2, y + 4, px + bw / 2, y, px + bw / 2, y + 20, px - bw / 2, y + 20]); a.rect(0xb8bcc0, px - bw / 2, y + 20, bw, 9); a.round(0xc89a5a, px - 4, y + 28, 8, h - 28, 4); }
    });
  },
  garage: (a) => {
    const [c, t] = a.at([[0xe8e6e0, 0xc8c4bc], [0x8a5a36, 0x5a3a22], [0x3a3c40, 0x22242a], [0xc8b898, 0xa89878], [0x5a6a5a, 0xe8e6e0], [0x6a4a34, 0x3a2a1e]]);
    a.fill(0xd8d4cc); a.rect(c, 8, 8, a.w - 16, a.h - 8);
    for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
      const x = 14 + u * 42, y = 14 + v * 36;
      if (v === 0 && a.i % 2) { a.rect(t, x, y, 38, 30); a.fade(x + 4, y + 4, 30, 22, false, 0x8aa0b0, 0x3a4a58); a.rect(t, x + 18, y, 2, 30); continue; }
      a.rect(dk(c, 0.22), x, y, 38, 30); a.rect(lt(c, 0.08), x + 3, y + 3, 32, 24);
      if (a.i === 1 || a.i === 5) a.line(t, 3, x + 4, y + 26, x + 34, y + 4);
    }
    for (let v = 1; v < 4; v++) a.rect('rgba(0,0,0,.3)', 8, 11 + v * 36, a.w - 16, 2);
    a.rect(0x2a2a2a, a.w / 2 - 10, a.h - 24, 20, 4);
  },
  siding: (a) => { const c = a.at([0x8a9aa4, 0xd8ccb0, 0x7a8470, 0x9a4a3a]); a.fill(c); if (a.i === 3) { for (let v = 0; v < 8; v++) for (let u = -1; u < 6; u++) a.rect(mix(c, a.R() < 0.5 ? 0 : 0xffffff, a.r(0, 0.2)), u * 26 + (v % 2) * 13 + 1, v * 12 + 1, 24, 10); } else for (let y = 0; y < a.h; y += 12) a.fade(0, y, a.w, 12, false, dk(c, 0.3), c, lt(c, 0.1)); a.grain(100, 0.06); },
  guitar: (a) => {
    const g = a.g, cx = 48, ac = a.i < 4, c = a.at([0xd8a860, 0x8a3a1a, 0x2a2422, 0xb8783a, 0xa8242a, 0xe8e0c8, 0x2a4a8a, 0xc88a2a]);
    a.rect(0x6a4428, cx - 6, 30, 12, 130); a.round(ac ? 0x3a2418 : c, cx - 9, 4, 18, 34, 5);
    for (let k = 0; k < 3; k++) for (const e of [-1, 1]) a.dot(0xc8ccd0, cx + e * 12, 12 + k * 9, 3);
    g.beginPath();
    if (ac) { g.moveTo(cx, 132); g.bezierCurveTo(cx + 40, 128, cx + 36, 168, cx + 24, 182); g.bezierCurveTo(cx + 52, 196, cx + 50, 252, cx, 252); g.bezierCurveTo(cx - 50, 252, cx - 52, 196, cx - 24, 182); g.bezierCurveTo(cx - 36, 168, cx - 40, 128, cx, 132); }
    else { g.moveTo(cx, 156); g.bezierCurveTo(cx + 14, 160, cx + 26, 136, cx + 28, 150); g.bezierCurveTo(cx + 34, 170, cx + 22, 180, cx + 26, 192); g.bezierCurveTo(cx + 48, 210, cx + 40, 250, cx, 250); g.bezierCurveTo(cx - 40, 250, cx - 48, 210, cx - 26, 192); g.bezierCurveTo(cx - 22, 178, cx - 38, 160, cx - 26, 138); g.bezierCurveTo(cx - 18, 140, cx - 14, 162, cx, 156); }
    const q = g.createRadialGradient(cx - 8, 200, 4, cx, 200, 60); q.addColorStop(0, css(lt(c, 0.3))); q.addColorStop(0.6, css(c)); q.addColorStop(1, css(dk(c, 0.6)));
    g.fillStyle = q; g.fill(); g.strokeStyle = css(ac ? 0xe8dcc0 : dk(c, 0.4)); g.lineWidth = 2; g.stroke();
    if (ac) { a.dot(0x1a120c, cx, 180, 11); a.ring(0x3a2418, cx, 180, 13, 2); a.dot('rgba(40,20,10,.7)', cx + 14, 196, 7, 11); a.rect(0x2a1a10, cx - 14, 220, 28, 7); }
    else { a.dot(a.i === 5 ? 0x1e1e1e : 0xf0ece0, cx + 4, 196, 17, 26); for (const y of [184, 200, 214]) a.rect(0x2a2a2a, cx - 9, y, 18, 5); a.rect(0xb8bcc0, cx - 10, 224, 20, 8); a.dot(0xd8b050, cx + 20, 228, 3.5); a.dot(0xd8b050, cx + 14, 238, 3.5); }
    a.rect(0x2e1e16, cx - 6, 36, 12, ac ? 134 : 142); for (let y = 44; y < 168; y += 9) a.rect(0xa8a8a0, cx - 6, y, 12, 1.2);
    for (let k = -2; k <= 2; k += 2) a.line('rgba(230,230,220,.55)', 1, cx + k * 1.6, 36, cx + k * 2.4, 224);
  },
  piano: (a) => { a.fill(0x1c1c20); for (let k = 0; k < 36; k++) { a.rect(0xf2f0ea, 8 + k * 6.67, 26, 6, 36); if (![2, 6].includes(k % 7)) a.rect(0x111111, 8 + k * 6.67 + 4.5, 26, 4, 22); } a.rect(0x3a8ac8, 110, 7, 36, 12); for (let k = 0; k < 10; k++) a.dot(k % 3 ? 0x8a8e94 : 0xc83a3a, 20 + k * 8, 13, 2.5); for (let k = 0; k < 6; k++) a.dot(0x8a8e94, 170 + k * 12, 13, 3.5); },
  frame: (a) => { const [c0, c1, c2] = INKS[a.i]; a.fill(a.at([0x2a2420, 0xb89060, 0xe8e4dc])); a.rect(0xf4f0e8, 8, 8, a.w - 16, a.h - 16); if (a.i % 3 === 0) scene(a, 18, 20, a.w - 36, a.h - 40, a.i + 1); else if (a.i % 3 === 1) { for (let k = -1; k <= 1; k++) leafShape(a, a.w / 2, 96, 60 - Math.abs(k) * 14, 12, k * 0.5, 0x4a6a44); bloom(a, a.w / 2, 42, 14, a.i); } else abstract(a, 18, 20, a.w - 36, a.h - 40, a.i, c0, c1, c2); },
  woven: (a) => { const [c0, c1, c2] = a.at([[0xa8442e, 0xe8c890, 0x2a3a5a], [0x2a6a6a, 0xe8a040, 0xc84a3a], [0xd8a030, 0x3a2a4a, 0x8a2a3a], [0x3a4a7a, 0xe8e0d0, 0x5a9a8a]]); a.fill(c0); for (let y = 0; y < a.h; y += 24) { a.rect(c1, -6, y, a.w + 12, 5); a.rect(c2, -6, y + 18, a.w + 12, 3); for (let x = 0; x < a.w; x += 16) a.poly(c1, [x + 8, y + 7, x + 14, y + 12, x + 8, y + 17, x + 2, y + 12]); } a.grain(200, 0.12); a.finish(0.8); },
  ramen: (a) => {
    const [bg, ac] = a.at([[0xc8281e, 0xf8d040], [0x1e1c1e, 0xe8a030], [0xe87a1e, 0x5a1a10], [0xf0c030, 0xb82a1e], [0x2a6a3a, 0xf8f0d8], [0xe8e0d0, 0x1e3a7a], [0x8a1e2a, 0xf8e0b0], [0x2a5aa0, 0xffffff]]);
    a.fill(bg); for (let x = 0; x < a.w; x += 6) { a.rect('rgba(0,0,0,.18)', x, 0, 2, 6); a.rect('rgba(0,0,0,.18)', x, a.h - 6, 2, 6); }
    a.say(a.at(['RAMEN', 'FIRE', 'UDON', 'MISO', 'SOBA', 'PHO', 'SPICY', 'SHOYU']), a.w / 2, 19, a.w * 0.84, 22, ac, BOLD);
    a.dot(0x1a1410, a.w / 2, 54, 34, 20); a.dot(0xc8702a, a.w / 2, 53, 30, 17);
    for (let k = 0; k < 14; k++) { const y = 42 + k * 1.7; a.line(0xf0d088, 1.6, 34, y, 46, y + 3, 58, y - 2, 70, y + 2, 78, y); }
    a.dot(0xf8f4e8, 66, 50, 8, 6); a.dot(0xf0a020, 66, 50, 4, 3.5); a.ball(0x8a4a2a, 44, 56, 8, 5); for (let k = 0; k < 8; k++) a.dot(0x4a9a3a, a.r(40, 72), a.r(44, 64), 1.8);
    a.finish();
  },
  cups: (a) => { const [b, c] = a.at([[0xf4f0e8, 0xc8281e], [0xc8281e, 0xf8d040], [0x1e1c1e, 0xe8502a], [0xf0b020, 0x8a2a1a]]); rowOf(a, 4, (x, w) => { a.poly(b, [x - w * 0.47, 8, x + w * 0.47, 8, x + w * 0.34, a.h, x - w * 0.34, a.h]); a.rect(c, x - w * 0.4, 20, w * 0.8, 14); a.dot(c === 0xf8d040 ? 0x3a1a10 : c, x, 46, 9, 7); a.cyl(x - w * 0.42, 8, w * 0.84, a.h - 8, 0.7); a.rect(lt(c, 0.2), x - w * 0.49, 3, w * 0.98, 6); }); },
  sauces: (a) => {
    const [b, l, c, s] = a.at([[0x2a140c, 0xe8d8a0, 0xc8281e, 'SOY'], [0xc8281e, 0xf4f4f0, 0x3a9a3a, 'CHILI'], [0x8a3a14, 0xf0d060, 0xc8281e, 'FISH'], [0xd8a830, 0x2a6a3a, 0xd83a2a, 'OIL'], [0x3a1a10, 0xd8b040, 0x1a1a1a, 'OYSTER'], [0xe8e0c0, 0x2a5aa0, 0x2a5aa0, 'MIRIN'], [0xa83a1a, 0xf4e8c8, 0x3a7a3a, 'SALSA'], [0xd8b040, 0x8a1e1e, 0x2a6a3a, 'GHEE']]);
    rowOf(a, 4, (x, w) => { bottleShape(a, x, a.h, w * 0.84, a.h - 4 - (a.i % 3) * 8, b, l, c, a.i === 1 || a.i === 7 ? 2 : a.i === 3 ? 1 : 0); a.rect(l, x - w * 0.42, a.h * 0.66, w * 0.84, 18); a.say(s, x, a.h * 0.66 + 9, w * 0.76, 13, on(l), BOLD); });
  },
  sack: (a) => {
    const [bg, ac, s, sub] = a.at([[0xf0ece0, 0x2a7a4a, 'JASMINE', 'RICE 10 KG'], [0xe8dcc0, 0xb82a24, 'SUSHI', 'RICE 10 KG'], [0xd8c090, 0x2a4a8a, 'BASMATI', 'AGED RICE'], [0xe8e4d8, 0xd87a1a, 'ATTA', 'FLOUR 9 KG'], [0xc8a878, 0x7a2a1a, 'SONA', 'MASOORI'], [0xf0e8d0, 0x3a6a2a, 'MASA', 'HARINA 5 KG'], [0xd8d0b8, 0x8a2a2a, 'FRIJOL', 'NEGRO'], [0xeeeae0, 0x5a3a8a, 'STICKY', 'RICE 5 KG']]);
    a.fill(bg); a.grain(300, 0.08); a.rect(ac, -6, 14, a.w + 12, 8); a.rect(ac, -6, a.h - 22, a.w + 12, 8);
    a.say(s, a.w / 2, 42, a.w * 0.82, 24, ac, BOLD);
    a.dot(lt(ac, 0.75), a.w / 2, 84, 32, 26); a.ring(ac, a.w / 2, 84, 32, 3, 26);
    for (let k = -2; k <= 2; k++) { a.line(0xb89040, 2, a.w / 2, 106, a.w / 2 + k * 9, 66); for (let j = 0; j < 4; j++) a.dot(0xc8a040, a.w / 2 + k * (5 + j), 84 - j * 6, 3, 5, k * 0.3); }
    a.say(sub, a.w / 2, a.h - 32, a.w * 0.8, 12, ac, SANS);
    a.finish(1.3);
  },
  sackside: (a) => { const [bg, ac] = a.at([[0xf0ece0, 0x2a7a4a], [0xe8dcc0, 0xb82a24], [0xd8c090, 0x2a4a8a], [0xe8e4d8, 0xd87a1a]]); a.fill(bg); a.rect(ac, -6, 16, a.w + 12, 16); a.say(a.at(['JASMINE RICE', 'PREMIUM RICE', 'BASMATI RICE', 'CHAKKI ATTA']), a.w / 2, 24, a.w * 0.8, 13, on(ac), BOLD); a.fade(0, 0, a.w, a.h, false, 'rgba(0,0,0,.35)', 'rgba(255,255,255,.1)', 'rgba(0,0,0,.45)'); a.finish(); },
  spice: (a) => {
    const [bg, c, s] = a.at([[0xb82a1e, 0xc83a1a, 'CHILLI'], [0xe8a820, 0xe8b020, 'HALDI'], [0x6a2a1a, 0x8a4a24, 'MASALA'], [0x3a6a2a, 0x9a8a50, 'JEERA'], [0xd86a1a, 0xe87a2a, 'DAL'], [0x2a4a7a, 0xd8b860, 'CHANA'], [0x7a1e3a, 0x7a2a24, 'RAJMA'], [0xe8dcc0, 0x7a8a3a, 'MOONG'], [0x1e5a5a, 0xc8a050, 'DHANIA'], [0x8a5a1a, 0xe0c080, 'BESAN']]);
    a.fill(bg); a.rect(0xf4e0a0, -6, 8, a.w + 12, 4); a.say(s, a.w / 2, 26, a.w * 0.86, 18, on(bg), BOLD);
    a.round(c, 10, 42, a.w - 20, 44, 12); for (let k = 0; k < 70; k++) a.dot(k % 2 ? dk(c, 0.25) : lt(c, 0.25), a.r(14, a.w - 14), a.r(46, 82), a.i >= 4 && a.i < 8 ? 3 : 1.5, a.i >= 4 && a.i < 8 ? 2.2 : 1.2, a.r(0, 3));
    a.line('rgba(255,255,255,.35)', 3, 16, 50, 26, 46); a.say('500 G', a.w / 2, 95, 40, 9, on(bg), SANS); a.finish();
  },
  latino: (a) => { const [bg, ac] = a.at([[0xc82a24, 0xf8d040], [0x2a7a3a, 0xf8f0d8], [0xf0b020, 0xb82a1e], [0x1e4a9a, 0xffffff], [0xe86a1a, 0x3a1a10], [0xf4ecd8, 0xc82a24], [0x6a3a1e, 0xf0c060], [0x8a1e4a, 0xf8d8a0], [0x2a8aa0, 0xf8e060], [0xe8c890, 0x5a2a14]]); pack(a, bg, ac, a.at(['CHILE', 'ARROZ', 'MAIZ', 'GALLETAS', 'MANGO', 'ATOLE', 'CAFE', 'FRIJOL', 'HORCHATA', 'PANELA']), a.at(['PICANTE', '1 KG', 'CLASICO']), a.at<Look>(['badge', 'band', 'split', 'frame']), pic(a, a.at(['fruit', 'bowl', 'bowl', 'choc', 'fruit', 'cup', 'cup', 'bowl', 'cup', 'choc']), a.at([0xc82a1a, 0xe8e0c8, 0xe8b020, 0xc89050, 0xf0a020, 0xd8b080, 0x5a2a14, 0x4a1a14, 0xf0e8d8, 0x8a4a1a])), BOLD); },
  bites: (a) => { const [bg, ac] = a.at([[0xe85a7a, 0xffffff], [0x1e3a2a, 0xe8c860], [0xf08a3a, 0xffffff], [0x6aa83a, 0xf8f4e0], [0x5a3a8a, 0xf8d860], [0xf4e8d0, 0xc83a2a], [0x3a8ac8, 0xffffff], [0xd8a020, 0x7a1a14]]); pack(a, bg, ac, a.at(['MOCHI', 'NORI', 'PRAWN', 'MATCHA', 'TARO', 'SENBEI', 'LYCHEE', 'BHAJI']), a.at(['CRISPS', 'SWEET', '200 G']), a.at<Look>(['badge', 'frame', 'split', 'band']), pic(a, a.at(['fruit', 'leaf', 'bowl', 'leaf', 'fruit', 'choc', 'fruit', 'bowl']), a.at([0xf0a0b0, 0x3a6a3a, 0xf0a060, 0x8ac050, 0xa88ac8, 0xc88a40, 0xe85a5a, 0xd8902a])), BOLD); },
  veg: (a) => {
    const c = [0x4a8a34, 0xc8d8a0, 0x4a2a5a, 0xc82a1e, 0xe8a030, 0xb08a5a][a.i];
    tray(a, dk(c, 0.65), 0x7a5a38);
    a.clip(6, 6, a.w - 12, a.h - 12, () => {
      if (a.i < 2) for (let k = 0; k < 12; k++) a.turn(18 + (k % 6) * 19, 30 + Math.floor(k / 6) * 40, a.r(-0.3, 0.3), () => { a.ball(a.i ? 0xd8e4b0 : 0x3e7a2e, 0, -6, 11, 18); a.round(a.i ? 0xeef0d8 : 0xc8dca8, -6, 4, 12, 16, 5); a.line('rgba(255,255,255,.4)', 1.5, 0, 16, 0, -16); });
      else if (a.i < 4) for (let k = 0; k < (a.i === 2 ? 10 : 40); k++) a.turn(a.r(14, a.w - 14), a.r(14, a.h - 14), a.r(-1, 1), () => { const s = a.i === 2 ? 1 : 0.45; a.ball(c, 0, 0, 7 * s + 1, 20 * s); a.dot(0x4a7a2a, 0, -19 * s, 5 * s + 1, 4 * s + 1); });
      else for (let k = 0; k < 30; k++) { const x = 16 + (k % 6) * 19 + (Math.floor(k / 6) % 2) * 6, y = 16 + Math.floor(k / 6) * 16; a.ball(mix(c, a.i === 4 ? 0xb83a1a : 0x6a4a2a, a.r(0, 0.4)), x, y, 11, 9); }
    });
  },
  chill: (a) => { const [bg, ac] = a.at([[0xc82a24, 0xffffff], [0x2a6a3a, 0xf8e8b0], [0xe88a1a, 0x5a1a10], [0x2a5aa0, 0xffffff], [0xf0e4c8, 0xa82a2a], [0x6a2a6a, 0xf8d8a0]]); pack(a, bg, ac, a.at(['GYOZA', 'PARATHA', 'SAMOSA', 'SHRIMP', 'BAO', 'TAMALES']), '', 'band', pic(a, a.i % 2 ? 'choc' : 'bowl', a.at([0xe0c090, 0xd8a050, 0xc88a30, 0xf08a60, 0xf4ecd8, 0xd8c080]))); },
  briars: (a) => {
    rowOf(a, 3, (x, w, k) => {
      const c = [0x7a3a18, 0x9a5226, 0x5a2a16, 0xb07038][(k + a.i) % 4], bx = x - 16, by = a.h - 30, bent = (k + a.i) % 2;
      a.line(0x16120f, 7, bx + 26, by + 8, bx + 36, by + (bent ? -6 : 2), bx + 44, by + (bent ? -34 : -10));
      a.line(c, 13, bx + 4, by + 10, bx + 26, by + 8);
      a.round(c, bx - 14, by - 26, 28, 46, 12); a.cyl(bx - 14, by - 22, 28, 38, 0.9); a.dot(0x1a100a, bx, by - 23, 12, 4);
      a.rect(0xd0b060, bx + 24, by + 2, 4, 12);
    });
    a.rect(0x4a2e1c, 0, a.h - 10, a.w, 10);
  },
  pipebox: (a) => {
    tray(a, a.at([0xe0d4bc, 0x34503e, 0xd4c4a4]), 0x5a3a22);
    for (let k = 0; k < 2; k++) a.turn(64, 30 + k * 38, k ? Math.PI : 0, () => {
      const c = [0x8a4420, 0x6a3018, 0xa86430][(k + a.i) % 3];
      a.line(0x141210, 6, 8, 6, 34, 6, 48, 2); a.line(c, 11, -30, 6, 10, 6); a.rect(0xd0b060, 8, 0, 4, 12);
      a.round(c, -46, -16, 24, 30, 9); a.cyl(-46, -13, 24, 24, 0.9); a.dot(0x1a100a, -34, -14, 10, 3);
    });
  },
  leafjar: (a) => rowOf(a, 4, (x, w, k) => {
    const c = [0x7a4a22, 0x4a2a16, 0xa06a30, 0x5e3a1e][(k + a.i) % 4];
    a.round(0xb8c0b8, x - w * 0.42, 18, w * 0.84, a.h - 18, 7); a.round(c, x - w * 0.38, 30, w * 0.76, a.h - 32, 5);
    for (let j = 0; j < 40; j++) a.line(j % 2 ? dk(c, 0.4) : lt(c, 0.3), 1.5, x + a.r(-12, 8), a.r(34, 92), x + a.r(-8, 12), a.r(34, 92));
    a.rect(0xece0c4, x - w * 0.36, 52, w * 0.72, 22); a.say(['BLEND', 'VA', 'LATAKIA', 'CAVENDISH'][(k + a.i) % 4], x, 63, w * 0.66, 10, 0x4a2414, SERIF);
    a.cyl(x - w * 0.42, 20, w * 0.84, a.h - 20, 0.7); a.rect(0x6a4428, x - w * 0.36, 8, w * 0.72, 12); a.dot(0x6a4428, x, 7, 6, 5);
  }),
  makeup: (a) => {
    const c = a.at([0xc82a4a, 0xe87a90, 0x8a2a4a, 0xd86a5a, 0xb86a9a, 0xa87a5a]);
    if (a.i % 3 === 2) rowOf(a, 3, (x, w) => { a.round(0x2a2226, x - w * 0.46, 30, w * 0.92, 50, 4); a.rect(0x2a2226, x - w * 0.46, 4, w * 0.92, 26); a.rect(0xc8d0d8, x - w * 0.4, 8, w * 0.8, 18); for (let k = 0; k < 8; k++) a.dot(mix(c, k % 2 ? 0xf4dcc8 : 0x3a1e1a, (k % 4) * 0.2), x - w * 0.3 + (k % 4) * w * 0.2, 44 + Math.floor(k / 4) * 20, 5); });
    else rowOf(a, 8, (x, w, k) => {
      const s = mix(c, k % 2 ? 0xf0b0a0 : 0x4a0a1a, (k % 4) * 0.15);
      a.rect(a.i % 2 ? 0x1e1a1c : 0xc8a458, x - 7, 44, 14, 36); a.rect(0xd8b868, x - 6, 34, 12, 11); a.poly(s, [x - 5, 35, x - 5, 16, x + 5, 8, x + 5, 35]);
      a.cyl(x - 7, 34, 14, 46, 0.8);
    });
    a.rect(0xf0e4e4, 0, a.h - 8, a.w, 8);
  },
  perfume: (a) => rowOf(a, 4, (x, w) => {
    const [c, cap] = a.at([[0xf0b8c8, 0xd8b868], [0xe8c890, 0x2a2226], [0xc8b8e8, 0xc8ccd4], [0xf4dcd0, 0xd8b868]]);
    if (a.i % 2) a.ball(c, x, 66, w * 0.42, 28); else { a.round(c, x - w * 0.4, 40, w * 0.8, 56, 5); a.cyl(x - w * 0.4, 42, w * 0.8, 52, 0.7); }
    a.rect(0xfaf4f0, x - w * 0.22, 60, w * 0.44, 14); a.rect(0x6a4a50, x - w * 0.14, 66, w * 0.28, 2);
    a.rect(cap, x - 5, 30, 10, 12); a.round(cap, x - 10, 10, 20, 22, 3); a.cyl(x - 10, 10, 20, 22, 0.7);
  }),
  mask: (a) => {
    const [bg, c] = a.at([[0xf8e4e8, 0xe88aa0], [0xe4f0e4, 0x6aa87a], [0xfbf0dc, 0xe8a850], [0xece4f4, 0x9a7ac8], [0xe0eef6, 0x5a9ac8], [0xf8e8e0, 0xe87a6a], [0xf4f0e8, 0x8a6a5a], [0xfbe0d8, 0xf09a70]]);
    a.fill(bg); a.rect(c, -6, -6, a.w + 12, 16); a.say(a.at(['ROSE', 'ALOE', 'HONEY', 'LAVENDER', 'AQUA', 'PEACH', 'RICE', 'BERRY']), a.w / 2, 26, a.w * 0.84, 17, dk(c, 0.35), SANS);
    a.dot(lt(c, 0.55), a.w / 2, 64, 26, 26); PICS[a.i % 3 === 0 ? 'fruit' : a.i % 3 === 1 ? 'leaf' : 'drop'](a, a.w / 2 - 18, 46, 36, 36, c); a.say('SHEET MASK', a.w / 2, 101, a.w * 0.8, 10, dk(c, 0.35), SANS); a.finish(0.6);
  },
  creams: (a) => rowOf(a, 4, (x, w) => {
    const [b, c] = a.at([[0xf8e8ec, 0xd8a0b0], [0xf4f4f0, 0xc8a868], [0xe4eef4, 0xf8f8f8], [0x3a2a30, 0xc8a868]]);
    for (let k = 0; k < 2; k++) { const y = 6 + k * 29; a.round(b, x - w * 0.42, y + 10, w * 0.84, 19, 5); a.rect(c, x - w * 0.44, y + 2, w * 0.88, 9); a.rect(on(b), x - w * 0.18, y + 18, w * 0.36, 3); a.cyl(x - w * 0.44, y + 2, w * 0.88, 27, 0.6); }
  }),
  swatch: (a) => {
    const [c0, c1] = a.at([[0xd8ccb4, 0xa89878], [0x5a6e84, 0xc8d0d4], [0x8a4a40, 0xd8b890], [0x7a8468, 0xd8dcc4], [0xc0a070, 0x7a5a3a], [0xe8e4dc, 0x9aa8b4], [0x6a5a6a, 0xc8b8c0], [0x3e5a5a, 0xb8a878]]);
    a.fill(c0);
    if (a.i % 4 === 0) for (let x = 0; x < a.w; x += 16) a.rect(c1, x, 0, 5, a.h);
    else if (a.i % 4 === 1) for (let y = 0; y < a.h + 20; y += 32) for (let x = 0; x <= a.w; x += 32) { const o = (y / 32) % 2 ? 16 : 0; a.poly(c1, [x + o, y - 14, x + o + 9, y, x + o, y + 14, x + o - 9, y]); }
    else if (a.i % 4 === 2) { a.g.globalAlpha = 0.5; for (let k = 0; k < a.h; k += 32) { a.rect(c1, k, 0, 8, a.h); a.rect(c1, 0, k, a.w, 8); } a.g.globalAlpha = 1; }
    else for (let y = 0; y < a.h; y += 8) for (let x = 0; x < a.w; x += 12) a.line(c1, 2, x, y + 6, x + 6, y, x + 12, y + 6);
    a.grain(300, 0.12); a.rect(0x2a2a2e, -6, -6, a.w + 12, 20); a.rect(0xf4f0e8, 30, 3, 36, 8);
    a.fade(0, 14, a.w, a.h, true, 'rgba(0,0,0,.2)', 'rgba(0,0,0,0)', 'rgba(0,0,0,.2)');
  },
  door: (a) => {
    const c = a.at([0x7a4e2e, 0x5a7a6a, 0xd8d0bc, 0x5a3420, 0x8a3a30, 0x4a5a70]);
    a.fill(c); for (let k = 0; k < 40; k++) a.rect(k % 3 ? 'rgba(40,20,10,.18)' : 'rgba(255,255,255,.15)', a.r(0, a.w), a.r(0, a.h), 1.5, a.r(10, 60));
    const panel = (x: number, y: number, w: number, h: number) => { a.rect(dk(c, 0.35), x, y, w, h); a.rect(lt(c, 0.12), x + 4, y + 4, w - 6, h - 6); a.rect(c, x + 7, y + 7, w - 12, h - 12); };
    if (a.i % 3 === 1) { a.rect(dk(c, 0.4), 14, 16, 68, 96); for (let u = 0; u < 2; u++) for (let v = 0; v < 3; v++) a.fade(18 + u * 31, 20 + v * 30, 28, 27, false, 0x8aa0a8, 0x4a5a60); panel(14, 128, 30, 80); panel(52, 128, 30, 80); }
    else if (a.i % 3 === 2) for (let v = 0; v < 5; v++) panel(14, 14 + v * 41, 68, 32);
    else { panel(14, 16, 30, 90); panel(52, 16, 30, 90); panel(14, 122, 30, 86); panel(52, 122, 30, 86); }
    for (let k = 0; k < 18; k++) a.dot('rgba(120,90,60,.45)', a.r(0, a.w), a.r(0, a.h), a.r(2, 7), a.r(1, 4));
    a.rect(0x8a7040, 80, 106, 7, 18); a.ball(0xc8a050, 84, 114, 5); a.finish();
  },
  sash: (a) => {
    const c = a.at([0xd8d0bc, 0x6a4a30, 0x4a6a5a, 0x3a3a3a]);
    a.fill(c);
    const nx = a.i === 3 ? 3 : 2, ny = a.i === 0 ? 3 : 2, gw = (a.w - 16) / nx, gh = (a.h - 16) / ny;
    for (let u = 0; u < nx; u++) for (let v = 0; v < ny; v++) {
      const x = 8 + u * gw + 3, y = 8 + v * gh + 3;
      if (a.i === 2) { a.rect([0xa8844a, 0x4a6a60, 0x7a4a44, 0x4a5a7a][(u + v * 2) % 4], x, y, gw - 6, gh - 6); a.poly(0xc8b080, [x + gw / 2 - 3, y + 8, x + gw - 14, y + gh / 2 - 3, x + gw / 2 - 3, y + gh - 14, x + 8, y + gh / 2 - 3]); a.dot(0x7a4a44, x + gw / 2 - 3, y + gh / 2 - 3, 7); }
      else { a.fade(x, y, gw - 6, gh - 6, false, 0x9ab0b8, 0x56666c); a.line('rgba(255,255,255,.25)', 5, x + 8, y + gh - 16, x + gw - 16, y + 10); }
    }
    a.grain(150, 0.2, 3); a.finish();
  },
  bench: (a) => {
    a.fill(0x9a8a70); for (let x = 6; x < a.w; x += 10) for (let y = 6; y < a.h; y += 10) a.dot(0x6a5a44, x, y, 1.3);
    for (let k = 0; k < 6; k++) { const x = 14 + k * 11; a.round([0x8a3a30, 0xb89a40, 0x3a4a6a][(k + a.i) % 3], x - 4, 14, 8, 26, 3); a.rect(0x8a8e94, x - 1, 40, 2.5, 26); }
    for (let k = 0; k < 3; k++) { const x = 92 + k * 22; a.line([0x8a3a30, 0x3a5a4a, 0x2a2a2a][k], 5, x - 6, 64, x, 36, x + 6, 64); a.poly(0x8a8e94, [x - 5, 38, x, 14, x + 5, 38]); }
    for (let k = 0; k < 3; k++) a.ring([0x7a3a30, 0x1e1e1e, 0x3a4a6a][(k + a.i) % 3], 30 + k * 44, 96, 16 - k * 2, 5);
    for (let k = 0; k < 4; k++) a.rect([0x4a5a70, 0x8a7a50][k % 2], 150, 14 + k * 26, 32, 20);
  },
  circuit: (a) => {
    a.fill(a.at([0x1e6a3a, 0x1e4a7a, 0x8a6a3a]));
    for (let k = 0; k < 30; k++) { const x = a.r(0, a.w), y = a.r(0, a.h); a.line('rgba(220,220,160,.35)', 1.5, x, y, x + 20, y, x + 30, y + 10); }
    for (let k = 0; k < 7; k++) a.rect(0x1a1a1c, a.r(8, 100), a.r(8, 76), a.r(10, 22), a.r(8, 14));
    for (let k = 0; k < 10; k++) a.ball(a.of([0x2a4a8a, 0xc8a040, 0x1a1a1a, 0xb8bcc0]), a.r(10, 118), a.r(10, 86), 5);
  },
  scope: (a) => { a.fill(0xc8c4b8); a.rect(0x0e2a1e, 8, 10, 76, 58); const p: number[] = []; for (let x = 0; x <= 70; x += 3) p.push(11 + x, 39 + (a.i ? (x % 24 < 12 ? -14 : 14) : Math.sin(x / 6) * 16)); a.line(0x6af08a, 2.5, ...p); for (let k = 0; k < 6; k++) a.ball(0x3a3a3e, 98 + (k % 2) * 16, 20 + Math.floor(k / 2) * 20, 6); },
  knobs: (a) => { tray(a, 0x6a4a30, 0x4a3020); grid(a, 5, 3, (x, y, w, h, k) => { const c = [0xc8a050, 0xe8e4dc, 0x8ab0c0, 0x8a5a3a, 0x3a3a3a][(k + a.i) % 5]; if ((k + a.i) % 4 === 3) { a.rect(c, x - 7, y - 11, 14, 22); a.dot(0x1a1a1a, x, y, 3); } else { a.ball(dk(c, 0.3), x, y, 10); a.ball(c, x, y, 7.5); } }); },
  white: (a) => a.fill(0xffffff),
};

export function paintGoods(g: G): void { const it = paintGoodsSteps(g); for (;;) { const s = it.next(); if (s.done) return s.value; } }
export function* paintGoodsSteps(g: G): Generator<void, void> {
  for (const c of LAYOUT.all) {
    const [w, h] = FAMILIES[c.f];
    g.save();
    g.beginPath(); g.rect(c.x - CELL_PAD, c.y - CELL_PAD, c.w + CELL_PAD * 2, c.h + CELL_PAD * 2); g.clip();
    g.translate(c.x, c.y); g.scale(c.w / w, c.h / h);
    PAINT[c.f](new Art(g, w, h, c.i, makeRng(c.i + 3, c.f)));
    g.restore();
    yield;
  }
}
