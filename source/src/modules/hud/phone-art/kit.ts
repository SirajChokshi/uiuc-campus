import { al, dark, lite, mix, TAU, type Fill, type P, type Pts } from './paint.ts';

export const ORANGE = '#e8622a', NAVY = '#1d3358', BRICK = '#a35a40', STONE = '#e3d8c2';

export function sky(p: P, y: number, ...s: string[]) { p.band(p.t, y + 2, p.v(Math.min(0, p.t) - 10, y, ...s)); }

export function cloud(p: P, x: number, y: number, w: number, h: number, lit = '#fff8ee', shade = '#b9c3d6', a = 0.9) {
  const n = Math.round(10 + w / 8), ph = p.rnd(0, 6);
  const top = (u: number) => Math.max(0.1, Math.cos(u * 1.5) * (0.75 + 0.3 * Math.sin(u * 7 + ph) + 0.15 * Math.sin(u * 13 + ph * 2)));
  p.soft(x, y, w * 0.62, h * 0.4, shade, a * 0.7, 0.3);
  for (let i = 0; i < n; i++) {
    const u = p.rnd(-1, 1), b = top(u), r = h * p.rnd(0.3, 0.55) * (0.6 + b * 0.6);
    p.soft(x + u * w * 0.5, y - h * b * p.rnd(0.1, 0.7), r * 1.5, r, mix(shade, lit, 0.3), a * 0.7, 0.4);
  }
  for (let i = 0; i < n * 1.3; i++) {
    const u = p.rnd(-0.95, 0.95), b = top(u), r = h * p.rnd(0.18, 0.42) * (0.6 + b * 0.6), v = p.rnd(0.45, 1);
    p.soft(x + u * w * 0.5 - r * 0.2, y - h * b * v - r * 0.2, r * 1.35, r, lit, a * (0.5 + v * 0.5), 0.4);
  }
}

export function wisps(p: P, n: number, y0: number, y1: number, c: string, a = 0.5, len = 90) {
  for (let i = 0; i < n; i++) p.soft(p.rnd(p.l, p.r), p.rnd(y0, y1), len * p.rnd(0.5, 1.3), p.rnd(3, 9), c, a * p.rnd(0.5, 1), 0, p.rnd(-0.06, 0.03));
}

export const LEAF = ['#1c3022', '#2c4a2c', '#46683a', '#6c8a42', '#a3ad5c'];

export function foliage(p: P, x: number, y: number, rx: number, ry: number, pal: readonly string[] = LEAF, lx = -0.6, ly = -0.8, dens = 1) {
  const m = Math.min(rx, ry), size = Math.max(1.1, Math.min(4.2, m * 0.075));
  const clumps: number[][] = [];
  const nc = Math.round(Math.min(24, 7 + (rx * ry) / 150));
  for (let i = 0; i < nc; i++) {
    const a = p.rnd(0, TAU), d = Math.sqrt(p.R()) * 0.8;
    clumps.push([x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry, m * p.rnd(0.24, 0.4)]);
  }
  clumps.push([x, y, m * 0.62]);
  clumps.sort((a, b) => a[1] - b[1]);
  p.dots(clumps.length, pal[0], (i) => [clumps[i][0], clumps[i][1], clumps[i][2] * 0.92, clumps[i][2] * 0.82]);
  const per = Math.min(300, Math.max(8, Math.round(((rx * ry) / (size * size) / 1.5 / pal.length) * dens)));
  for (let k = 0; k < pal.length; k++) {
    const t = k / (pal.length - 1);
    if (k > 0 && m > 14) for (let i = k % 2; i < clumps.length; i += m > 40 ? 1 : 2) {
      const c = clumps[i];
      const side = ((c[0] - x) / rx) * lx + ((c[1] - y) / ry) * ly;
      if (side + 0.75 - t * 1.2 < 0) continue;
      p.soft(c[0] + lx * c[2] * t * 0.45, c[1] + ly * c[2] * t * 0.45, c[2] * (1.05 - t * 0.5), c[2] * (0.9 - t * 0.45), pal[k], k > 2 ? 0.5 : 0.7, 0.5);
    }
    p.dots(Math.round(per * (1.25 - t * 0.6)), pal[k], () => {
      let c = clumps[Math.floor(p.R() * clumps.length)];
      for (let tries = 0; tries < 3 && t > 0.3; tries++) {
        const side = ((c[0] - x) / rx) * lx + ((c[1] - y) / ry) * ly;
        if (side + 0.8 - t > p.R() * 0.5) break;
        c = clumps[Math.floor(p.R() * clumps.length)];
      }
      const a = p.rnd(0, TAU), d = Math.sqrt(p.R()) * (k === 0 ? 1.3 : 1.1);
      const ox = Math.cos(a) * d * (1 - t * 0.4) + lx * t * 0.55, oy = Math.sin(a) * d * (1 - t * 0.4) + ly * t * 0.55;
      const s = size * p.rnd(0.7, 1.7) * (1.2 - t * 0.4);
      return [c[0] + ox * c[2], c[1] + oy * c[2] * 0.9, s * 1.3, s * 0.75, p.rnd(0, 3)];
    });
  }
}

export function tree(p: P, x: number, y: number, h: number, pal: readonly string[] = LEAF, lx = -0.6, bark = '#4a3a30', dens = 1) {
  const w = h * 0.045, top = y - h * 0.55;
  p.poly([x - w * 1.5, y, x - w, y - h * 0.08, x - w * 0.6, top, x + w * 0.6, top, x + w, y - h * 0.08, x + w * 1.5, y], p.hz(x - w, x + w, lx < 0 ? lite(bark, 0.2) : dark(bark, 0.4), lx < 0 ? dark(bark, 0.4) : lite(bark, 0.2)));
  p.line([x, y - h * 0.38, x - h * 0.16, y - h * 0.62], dark(bark, 0.3), w * 0.8);
  p.line([x, y - h * 0.42, x + h * 0.17, y - h * 0.64], dark(bark, 0.3), w * 0.7);
  foliage(p, x, y - h * 0.68, h * 0.36, h * 0.32, pal, lx, -0.8, dens);
}

export function treeline(p: P, y: number, h: number, c: string, c2 = c, x0 = p.l - 10, x1 = p.r + 10) {
  const n = Math.ceil((x1 - x0) / (h * 0.45));
  p.dots(n, c, (i) => [x0 + (i / n) * (x1 - x0) + p.rnd(-3, 3), y - h * p.rnd(0.2, 0.6), h * p.rnd(0.4, 0.7), h * p.rnd(0.4, 0.6)]);
  p.rect(x0, y - h * 0.3, x1 - x0, h * 0.3 + 2, c);
  if (c2 !== c) p.dots(n * 2, c2, () => [p.rnd(x0, x1), y - h * p.rnd(0.5, 1), h * 0.18, h * 0.1]);
}

export function grass(p: P, y0: number, far: string, near: string, n = 260, lit = '#c8d27a') {
  p.band(y0, p.b, p.v(y0, Math.max(y0 + 40, 300), far, near));
  const H = p.b - y0;
  for (let i = 0; i < 14; i++) { const t = p.R(); p.soft(p.rnd(p.l, p.r), y0 + t * H, 30 + t * 80, 3 + t * 12, i % 2 ? lit : '#10201a', 0.16); }
  const cnt = Math.round(n * Math.min(2, p.w / 400));
  for (const [c, a] of [[dark(near, 0.35), 0.35], [lit, 0.28], [mix(near, far, 0.5), 0.5]] as const) {
    for (let band = 0; band < 2; band++) p.dabs(cnt / 4, al(c, a), band ? 1.5 : 0.8, () => {
      const t = band ? p.rnd(0.45, 1) : p.rnd(0.05, 0.5), x = p.rnd(p.l, p.r), y = y0 + t * H, L = 1.5 + t * 7;
      return [x, y, x + p.rnd(-0.5, 0.5) * L, y - L];
    });
  }
}

export function bricks(p: P, x: number, y: number, w: number, h: number, c = BRICK, s = 3) {
  p.rect(x, y, w, h, c);
  const x0 = Math.max(x, p.l), x1 = Math.min(x + w, p.r), y0 = Math.max(y, p.t), y1 = Math.min(y + h, p.b);
  if (x1 <= x0 || y1 <= y0) return;
  const g = p.g, bw = s * 2.6, rows = Math.floor((y1 - y0) / s);
  g.lineCap = 'butt';
  const n = Math.min(260, Math.round(((x1 - x0) * (y1 - y0)) / (bw * s) / 6));
  for (const t of [al(dark(c, 0.4), 0.35), al(lite(c, 0.3), 0.25), al(mix(c, '#d0783a', 0.5), 0.4)]) p.dabs(n, t, s * 0.8, () => {
    const r = Math.floor(p.R() * rows), bx = x0 + Math.floor(p.rnd(0, (x1 - x0) / bw - 1)) * bw + (r % 2) * bw * 0.5, by = y0 + r * s + s / 2;
    return [bx, by, Math.min(x1, bx + bw * 0.9), by];
  });
  p.dabs(rows, al(lite(c, 0.5), 0.13), s * 0.22, (i) => [x0, y0 + i * s, x1, y0 + i * s]);
  g.lineCap = 'round';
  p.tex('mottle', x0, y0, x1 - x0, y1 - y0, 0.16, 1.2);
}

export function sash(p: P, x: number, y: number, w: number, h: number, o: { trim?: string; glass?: string; lit?: boolean; arch?: boolean; cols?: number; rows?: number } = {}) {
  const trim = o.trim ?? '#f1ebe0', gl = o.glass ?? '#34404e', t = Math.max(0.8, w * 0.1);
  const outline = (e: number) => {
    const g = p.g; g.beginPath();
    if (o.arch) { g.moveTo(x - e, y + h + e); g.lineTo(x - e, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + e, Math.PI, 0); g.lineTo(x + w + e, y + h + e); g.closePath(); }
    else g.rect(x - e, y - e, w + e * 2, h + e * 2);
  };
  outline(t); p.fill(trim);
  outline(0);
  p.fill(o.lit ? p.v(y, y + h, '#ffe2a0', '#e89a48') : p.lin(x, y, x + w, y + h, lite(gl, 0.35), gl, dark(gl, 0.3)));
  p.rect(x, o.arch ? y + w / 2 : y, w, Math.max(1, h * 0.08), 'rgba(10,10,20,0.35)');
  const cols = o.cols ?? 3, rows = o.rows ?? 4, top = o.arch ? y + w / 2 : y;
  p.dabs(cols - 1 + rows - 1, al(trim, o.lit ? 0.5 : 0.75), Math.max(0.4, w * 0.045), (i) => {
    if (i < cols - 1) { const cx = x + (w * (i + 1)) / cols; return [cx, top, cx, y + h]; }
    const cy = top + ((y + h - top) * (i - cols + 2)) / rows; return [x, cy, x + w, cy];
  });
  if (o.arch) p.dabs(3, al(trim, 0.7), Math.max(0.4, w * 0.045), (i) => { const a = Math.PI * (1.25 + i * 0.25); return [x + w / 2, top, x + w / 2 + Math.cos(a) * w / 2, top + Math.sin(a) * w / 2]; });
  p.rect(x - t * 1.6, y + h + t * 0.5, w + t * 3.2, t * 1.2, trim);
  p.rect(x - t * 1.4, y + h + t * 1.7, w + t * 2.8, t, 'rgba(30,15,10,0.3)');
}

export function column(p: P, x: number, y0: number, y1: number, w: number, c = STONE, right = false) {
  const a = lite(c, 0.35), b = c, d = mix(dark(c, 0.45), '#4a5470', 0.25);
  p.rect(x - w / 2, y0, w, y1 - y0, right ? p.hz(x - w / 2, x + w / 2, 0, d, 0.3, mix(b, d, 0.6), 0.72, a, 1, b) : p.hz(x - w / 2, x + w / 2, 0, b, 0.28, a, 0.7, mix(b, d, 0.6), 1, d));
  const cap = w * 0.32;
  p.rect(x - w * 0.68, y0, w * 1.36, cap, right ? p.hz(x - w, x + w, d, a) : p.hz(x - w, x + w, a, d));
  p.rect(x - w * 0.58, y0 + cap, w * 1.16, cap * 0.6, mix(b, d, 0.3));
  p.rect(x - w / 2, y0 + cap * 1.6, w, cap * 1.5, p.v(y0 + cap * 1.6, y0 + cap * 3.1, 'rgba(20,15,25,0.4)', 'rgba(20,15,25,0)'));
  p.rect(x - w * 0.6, y1 - cap * 1.3, w * 1.2, cap * 0.6, mix(b, d, 0.25));
  p.rect(x - w * 0.7, y1 - cap * 0.8, w * 1.4, cap * 0.8, right ? p.hz(x - w, x + w, d, b) : p.hz(x - w, x + w, b, d));
}

const SKIN = ['#e8b894', '#c68c64', '#8d5a3c', '#f0c8a8', '#a8704a'];
const HAIR = ['#2a1d16', '#4a3020', '#17120f', '#8a6238', '#c49a5a', '#3a2618'];
const TOPS = ['#d9622b', '#27406e', '#e8e2d6', '#7d8a5a', '#8c3b3b', '#3c3f48', '#d8a848', '#5d7f9e', '#b7b2c4'];
const LEGS = ['#2e3b55', '#3a3a40', '#6b6258', '#4b5d78', '#23252c'];

export function person(p: P, x: number, y: number, h: number, o: { top?: string; legs?: string; skin?: string; hair?: string; stride?: number; pack?: string; arms?: number; sil?: string; rim?: string; long?: boolean } = {}) {
  const top = o.sil ?? o.top ?? p.pick(TOPS), legs = o.sil ?? o.legs ?? p.pick(LEGS), skin = o.sil ?? o.skin ?? p.pick(SKIN), hair = o.sil ?? o.hair ?? p.pick(HAIR);
  const st = o.stride ?? p.rnd(-1, 1), long = o.long ?? p.R() < 0.4;
  p.at(x, y, 0, h / 100, () => {
    if (!o.sil) p.shadow(4, 0, 22, 5, 0.45);
    const g = p.g;
    const lift = Math.max(0, st) * 4;
    limb(p, [-5, -50, -6 - st * 2, -26, -6 - st * 5, -4], 12, 7, dark(legs, 0.2));
    limb(p, [5, -50, 6 + st * 2, -26, 6 + st * 5, -4 - lift], 12, 7, legs);
    if (!o.sil) { p.ell(-6 - st * 5, -2.5, 4.6, 2.8, '#d8d4cc'); p.ell(6 + st * 5, -2.5 - lift, 4.6, 2.8, '#c8c4bc'); }
    const up = o.arms ?? 0;
    for (const s of [-1, 1]) {
      const ex = s * (14 + up * 9), ey = -63 - up * 22, hx = s * (14.5 + up * 10 + st * s * 1.5), hy = -47 - up * 58 + (s > 0 ? st * 2 : -st * 2);
      p.dot(hx, hy + (up > 0.5 ? -3 : 3), 3.2, dark(skin, 0.1));
      limb(p, [s * 10, -77, ex, ey, hx, hy], 9, 6, s < 0 ? top : dark(top, 0.22));
    }
    p.shape('M-12 -80 Q0 -84 12 -80 Q15 -78 14 -70 L11 -46 Q0 -43 -11 -46 L-14 -70 Q-15 -78 -12 -80Z', o.sil ?? p.hz(-14, 14, lite(top, 0.18), top, dark(top, 0.35)));
    if (o.pack && !o.sil) { p.box(-8.5, -76, 17, 24, 7, p.hz(-9, 9, lite(o.pack, 0.15), dark(o.pack, 0.35))); p.box(-6, -64, 12, 9, 3, dark(o.pack, 0.25)); }
    p.rect(-3, -87, 6, 7, dark(skin, 0.25));
    p.ell(0, -90.5, 6.6, 8.4, dark(skin, 0.1));
    if (long) p.shape('M-7.5 -91 Q-8 -100.5 0 -100.5 Q8 -100.5 7.5 -91 Q8 -82 9.5 -75 Q0 -71 -9.5 -75 Q-8 -82 -7.5 -91Z', hair);
    else p.shape('M-7 -89 Q-8.5 -100.5 0 -100.5 Q8.5 -100.5 7 -89 Q5 -84.5 0 -84.5 Q-5 -84.5 -7 -89Z', hair);
    if (!o.sil) p.soft(-3, -97, 5, 3, '#fff0d8', 0.25);
    if (o.rim) { g.beginPath(); g.arc(0, -92, 8.5, Math.PI * 0.9, Math.PI * 1.6); p.stroke(o.rim, 2); p.line([-13, -79, -14.5, -68], o.rim, 2); }
  });
}

export function sitter(p: P, x: number, y: number, h: number, top?: string) {
  const c = top ?? p.pick(TOPS), hair = p.pick(HAIR);
  p.at(x, y, 0, h / 50, () => {
    p.shadow(6, 0, 34, 7, 0.4);
    p.ell(0, -5, 22, 8, p.pick(LEGS));
    p.shape('M-13 -4 Q-15 -30 -8 -34 Q0 -37 8 -34 Q15 -30 13 -4Z', p.hz(-14, 14, lite(c, 0.15), dark(c, 0.35)));
    p.dot(0, -42, 8, p.pick(SKIN));
    p.ell(0, -44, 8.6, 8, hair);
  });
}

export function lamp(p: P, x: number, y: number, h: number, on = false, c = '#23282a') {
  const w = Math.max(0.8, h * 0.028);
  p.rect(x - w / 2, y - h, w, h, c);
  p.rect(x - w, y - h * 0.14, w * 2, h * 0.14, c);
  p.rect(x - w * 1.3, y - h * 0.9, w * 2.6, w, c);
  p.ell(x, y - h * 0.96, h * 0.04, h * 0.06, on ? '#fff3d0' : p.hz(x - h * 0.04, x + h * 0.04, '#fbf6ea', '#b8b4aa'));
  p.dot(x, y - h * 1.025, w * 0.7, c);
  if (on) { p.glow(x, y - h * 0.96, h * 0.35, '#ffb860', 0.55); p.glow(x, y - h * 0.96, h * 0.1, '#fff0c8', 0.8); }
}

export function cam(vx: number, vy: number, f: number, eye = 1.6) {
  const pr = (x: number, y: number, z: number): [number, number] => [vx + (x * f) / z, vy - ((y - eye) * f) / z];
  const q = (...a: number[]) => { const o: number[] = []; for (let i = 0; i < a.length; i += 3) o.push(...pr(a[i], a[i + 1], a[i + 2])); return o; };
  return { pr, q, s: (z: number) => f / z };
}

export function wood(p: P, c: string, plank = 60, vertical = false, x = p.l, y = p.t, w = p.w, h = p.h) {
  p.rect(x, y, w, h, c);
  const len = vertical ? w : h;
  for (let i = 0, o = -p.rnd(0, plank); o < len; i++, o += plank) {
    const t = mix(c, i % 2 ? dark(c, 0.3) : lite(c, 0.2), p.rnd(0.1, 0.6));
    const a = Math.max(0, o), b = Math.min(len, o + plank);
    if (vertical) { p.rect(x + a, y, b - a, h, t); p.rect(x + a, y, 1.2, h, al(dark(c, 0.6), 0.6)); }
    else { p.rect(x, y + a, w, b - a, t); p.rect(x, y + a, w, 1.2, al(dark(c, 0.6), 0.6)); }
  }
  p.tex('streak', x, y, w, h, 0.26, 1.3, vertical ? Math.PI / 2 : 0);
  p.tex('mottle', x, y, w, h, 0.12, 2);
}

export function bokeh(p: P, n: number, x0: number, y0: number, x1: number, y1: number, cols: readonly string[], r0 = 4, r1 = 14, a = 0.5) {
  p.add(1, () => { for (let i = 0; i < n; i++) { const r = p.rnd(r0, r1); p.soft(p.rnd(x0, x1), p.rnd(y0, y1), r, r, p.pick(cols), a * p.rnd(0.4, 1), 0.72); } });
}

export function rays(p: P, x: number, y: number, ang: number, spread: number, len: number, c: string, a = 0.12, n = 6) {
  p.add(1, () => {
    for (let i = 0; i < n; i++) {
      const t = ang + p.rnd(-spread, spread), w = p.rnd(0.02, 0.07), L = len * p.rnd(0.7, 1.1);
      const ex = x + Math.cos(t) * L, ey = y + Math.sin(t) * L;
      p.poly([x, y, x + Math.cos(t - w) * L, y + Math.sin(t - w) * L, x + Math.cos(t + w) * L, y + Math.sin(t + w) * L], p.lin(x, y, ex, ey, al(c, a * p.rnd(0.5, 1.2)), al(c, 0)));
    }
  });
}

export function blockI(p: P, x: number, y: number, h: number, f: Fill, edge?: string) {
  const u = h / 10, pts = [-3, -5, 3, -5, 3, -3, 1.5, -3, 1.5, 3, 3, 3, 3, 5, -3, 5, -3, 3, -1.5, 3, -1.5, -3, -3, -3].map((v, i) => (i % 2 ? y : x) + v * u);
  p.path(pts);
  if (edge) p.stroke(edge, u * 0.9);
  p.fill(f);
}

export function limb(p: P, pts: Pts, w0: number, w1: number, f: Fill) {
  const n = pts.length / 2, L: number[] = [], Rr: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = pts[b * 2] - pts[a * 2], dy = pts[b * 2 + 1] - pts[a * 2 + 1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const w = (w0 + ((w1 - w0) * i) / (n - 1)) / 2;
    L.push(pts[i * 2] - dy * w, pts[i * 2 + 1] + dx * w);
    Rr.unshift(pts[i * 2] + dy * w, pts[i * 2 + 1] - dx * w);
  }
  p.blob([...L, ...Rr], f);
}
