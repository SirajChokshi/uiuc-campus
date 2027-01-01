import type { AppIcon } from './api.ts';



type Stop = string | readonly [at: number, color: string, alpha?: number];
type Pt = readonly [number, number];

const n = (v: number) => String(+v.toFixed(2));
const pt = (p: Pt) => `${n(p[0])} ${n(p[1])}`;
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (cx: number, cy: number, r: number, deg: number): Pt => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];

const stops = (s: readonly Stop[]) => s.map((q, i) => {
  const [at, c, a = 1] = typeof q === 'string' ? [i / Math.max(1, s.length - 1), q] : q;
  return `<stop offset="${n(at)}" stop-color="${c}"${a < 1 ? ` stop-opacity="${n(a)}"` : ''}/>`;
}).join('');

function poly(p: readonly Pt[], r: number | readonly number[]) {
  let d = '';
  p.forEach((c, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
    const k = typeof r === 'number' ? r : r[i];
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const ka = Math.min(k, la / 2), kb = Math.min(k, lb / 2);
    const s: Pt = [c[0] + ((a[0] - c[0]) / la) * ka, c[1] + ((a[1] - c[1]) / la) * ka];
    const e: Pt = [c[0] + ((b[0] - c[0]) / lb) * kb, c[1] + ((b[1] - c[1]) / lb) * kb];
    d += `${i ? 'L' : 'M'}${pt(s)}Q${pt(c)} ${pt(e)}`;
  });
  return d + 'Z';
}

function star(cx: number, cy: number, R: number, r: number, round: number) {
  const p: Pt[] = [], q: number[] = [];
  for (let i = 0; i < 10; i++) { p.push(polar(cx, cy, i % 2 ? r : R, i * 36)); q.push(i % 2 ? round * 0.6 : round); }
  return poly(p, q);
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  return `M${pt(polar(cx, cy, r, from))}A${n(r)} ${n(r)} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(polar(cx, cy, r, to))}`;
}

function gear(cx: number, cy: number, R: number, r: number, teeth: number) {
  const step = 360 / teeth;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const p = (rr: number, t: number) => pt(polar(cx, cy, rr, a + t * step));
    d += `${i ? 'L' : 'M'}${p(r, -0.36)}C${p(r, -0.24)} ${p(R, -0.26)} ${p(R, -0.13)}A${R} ${R} 0 0 1 ${p(R, 0.13)}C${p(R, 0.26)} ${p(r, 0.24)} ${p(r, 0.36)}A${r} ${r} 0 0 1 ${p(r, 0.64)}`;
  }
  return d + 'Z';
}

const path = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}"${more && ' ' + more}/>`;
const rect = (x: number, y: number, w: number, h: number, r: number, fill: string, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}"${more && ' ' + more}/>`;
const circ = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${more && ' ' + more}/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, more = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${more && ' ' + more}/>`;
const line = (d: string, c: string, w: number, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${more && ' ' + more}/>`;
const ring = (x: number, y: number, r: number, c: string, w: number, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${c}" stroke-width="${w}"${more && ' ' + more}/>`;
const g = (attrs: string, ...kids: string[]) => `<g ${attrs}>${kids.join('')}</g>`;
const op = (a: number) => `opacity="${a}"`;
const turn = (deg: number, x = 30, y = 30) => `transform="rotate(${deg} ${x} ${y})"`;

interface Depth {
  shade?: string; a?: number; dy?: number; blur?: number;
  hi?: number; lo?: number; loColor?: string; edge?: number;
}

const MARK = '~';

class Art {
  private defs: string[] = [];
  private count = 0;
  private app: string;
  constructor(app: string) { this.app = app; }
  private id() { return `${this.app}-${MARK}-${++this.count}`; }

  lin(s: readonly Stop[], v?: readonly [number, number, number, number]) {
    const id = this.id();
    const at = v ? `gradientUnits="userSpaceOnUse" x1="${v[0]}" y1="${v[1]}" x2="${v[2]}" y2="${v[3]}"` : 'x1="0" y1="0" x2="0" y2="1"';
    this.defs.push(`<linearGradient id="${id}" ${at}>${stops(s)}</linearGradient>`);
    return `url(#${id})`;
  }
  glow(cx: number, cy: number, r: number, s: readonly Stop[]) {
    const id = this.id();
    this.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}">${stops(s)}</radialGradient>`);
    return `url(#${id})`;
  }
  halo(cx: number, cy: number, r: number, c: string, a: number) {
    return circ(cx, cy, r, this.glow(cx, cy, r, [[0, c, a], [0.5, c, a * 0.45], [1, c, 0]]));
  }
  pool(cx: number, cy: number, rx: number, ry: number, c: string, a: number) {
    const id = this.id();
    this.defs.push(`<radialGradient id="${id}">${stops([[0, c, a], [0.55, c, a * 0.5], [1, c, 0]])}</radialGradient>`);
    return oval(cx, cy, rx, ry, `url(#${id})`);
  }
  clip(shape: string, ...kids: string[]) {
    const id = this.id();
    this.defs.push(`<clipPath id="${id}">${shape}</clipPath>`);
    return g(`clip-path="url(#${id})"`, ...kids);
  }
  cut(hole: string, ...kids: string[]) {
    const id = this.id();
    this.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-10" y="-10" width="80" height="80"><rect x="-10" y="-10" width="80" height="80" fill="#fff"/>${hole}</mask>`);
    return g(`mask="url(#${id})"`, ...kids);
  }
  private filter(body: string) {
    const id = this.id();
    this.defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="-10" y="-10" width="80" height="80" color-interpolation-filters="sRGB">${body}</filter>`);
    return `filter="url(#${id})"`;
  }
  blur(sd: number, ...kids: string[]) { return g(this.filter(`<feGaussianBlur stdDeviation="${sd}"/>`), ...kids); }

  lift(o: Depth, ...kids: string[]) {
    const { shade = '#000', a = 0.28, dy = 1.8, blur = 1.8, hi = 0.5, lo = 0.16, loColor = shade, edge = 0.8 } = o;
    const inner = (k: string, off: number, c: string, alpha: number) => alpha <= 0 ? '' :
      `<feOffset in="SourceAlpha" dy="${n(off)}"/><feGaussianBlur stdDeviation="${n(edge * 0.7)}" result="${k}b"/>` +
      `<feComposite in="SourceAlpha" in2="${k}b" operator="arithmetic" k2="1" k3="-1" result="${k}m"/>` +
      `<feFlood flood-color="${c}" flood-opacity="${alpha}"/><feComposite in2="${k}m" operator="in" result="${k}"/>`;
    const cast = a <= 0 ? '' :
      `<feOffset in="SourceAlpha" dy="${dy}"/><feGaussianBlur stdDeviation="${blur}" result="sm"/>` +
      `<feFlood flood-color="${shade}" flood-opacity="${a}"/><feComposite in2="sm" operator="in" result="s"/>`;
    const layers = [a > 0 && 's', 'SourceGraphic', lo > 0 && 'l', hi > 0 && 'h'].filter(Boolean).map((k) => `<feMergeNode in="${k}"/>`).join('');
    return g(this.filter(cast + inner('l', -edge * 1.2, loColor, +(lo * 0.75).toFixed(2)) + inner('h', edge, '#fff', hi) + `<feMerge>${layers}</feMerge>`), ...kids);
  }

  sink(c: string, a: number, ...kids: string[]) {
    return g(this.filter(
      `<feOffset in="SourceAlpha" dy="1"/><feGaussianBlur stdDeviation="0.7" result="b"/><feComposite in="SourceAlpha" in2="b" operator="arithmetic" k2="1" k3="-1" result="m"/>` +
      `<feFlood flood-color="${c}" flood-opacity="${a}"/><feComposite in2="m" operator="in" result="i"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="i"/></feMerge>`), ...kids);
  }

  done(body: string) { return `<defs>${this.defs.join('')}</defs>${body}`; }
}

interface Spec {
  bg: readonly [string, string];
  shade: string;
  sheen?: number;
  draw(a: Art, lift: (o?: Depth) => Depth): string;
}

function paint(app: string, s: Spec) {
  const a = new Art(app);
  const tile = rect(0, 0, 60, 60, 0, a.lin(s.bg, [0, 0, 0, 60])) +
    rect(0, 0, 60, 60, 0, a.glow(22, -6, 52, [[0, '#fff', s.sheen ?? 0.22], [1, '#fff', 0]]));
  const body = s.draw(a, (o) => ({ shade: s.shade, ...o }));
  const rim = a.lin([[0, '#fff', 0.32], [0.3, '#fff', 0], [0.72, s.shade, 0], [1, s.shade, 0.16]], [0, 0, 0, 60]);
  return a.done(tile + body + rect(0.4, 0.4, 59.2, 59.2, 13.1, 'none', `stroke="${rim}" stroke-width=".8"`));
}


function bubble(cx: number, cy: number, rx: number, ry: number, flip = false) {
  const s = flip ? -1 : 1;
  const P = (x: number, y: number) => `${n(cx + s * x * rx)} ${n(cy + y * ry)}`;
  const E = (deg: number, t = 0) => { const c = Math.cos(rad(deg)), d = Math.sin(rad(deg)); return P(c + d * t, d - c * t); };
  return `M${E(112)}A${n(rx)} ${n(ry)} 0 1 ${flip ? 1 : 0} ${E(150)}` +
    `C${E(150, 0.22)} ${P(-0.78, 0.9)} ${P(-0.9, 1.04)}C${P(-0.95, 1.1)} ${P(-0.91, 1.17)} ${P(-0.83, 1.16)}` +
    `C${P(-0.68, 1.14)} ${E(112, -0.16)} ${E(112)}Z`;
}

const SET: Record<string, Spec> = {
  messages: {
    bg: ['#62e07c', '#12ad48'], shade: '#035a27',
    draw: (a, L) => {
      const dot = a.lin(['#34cf62', '#0f9f43'], [0, 31, 0, 37]);
      return a.lift(L({ a: 0.16, hi: 0.45, lo: 0 }), path(bubble(36, 22.5, 15, 12, true), a.lin([[0, '#f2fff5', 0.72], [1, '#c4f5d3', 0.48]]))) +
        a.lift(L({ a: 0.34, dy: 2, blur: 2.4, hi: 0.9, lo: 0.16, edge: 1 }), path(bubble(26.5, 34, 17, 13.6), a.lin(['#ffffff', '#e4f5e9']))) +
        a.sink('#035a27', 0.3, ...[19.2, 26.5, 33.8].map((x) => circ(x, 34, 2.6, dot)));
    },
  },

  camera: {
    bg: ['#fbfbfc', '#dfe2e8'], shade: '#1a1f2c', sheen: 0.6,
    draw: (a, L) => {
      const cx = 30, cy = 33.5;
      const body = (f: string) => rect(8, 15.5, 44, 32, 7.5, f);
      return a.lift(L({ a: 0.3, dy: 1, blur: 1, hi: 0.4, lo: 0 }), rect(13, 12.3, 8, 6, 1.6, a.lin(['#ff7a59', '#e5402a'])), rect(38.5, 13, 8, 5, 1.4, a.lin(['#8b919d', '#5b606b']))) +
        a.lift(L({ a: 0.36, dy: 2.4, blur: 2.6, hi: 0.5, lo: 0.4 }), body(a.lin(['#3d414b', '#24272e', '#1b1d22']))) +
        a.clip(body('#000'),
          rect(8, 15.5, 44, 11, 0, a.lin(['#c9ced8', '#9ba1ad', '#b4bac5'], [8, 15, 52, 27])),
          rect(8, 26.5, 44, 0.9, 0, '#000', op(0.4))) +
        rect(8.25, 15.75, 43.5, 31.5, 7.25, 'none', 'stroke="#1a1f2c" stroke-opacity=".35" stroke-width=".5"') +
        a.sink('#000', 0.6, rect(11.8, 19, 6, 4, 1.5, a.lin(['#1a2238', '#41528a']))) +
        circ(45.3, 21, 1.7, a.lin(['#ff8a5c', '#e5402a'])) +
        a.lift({ a: 0.6, dy: 1.4, blur: 1.6, hi: 0.6, lo: 0.3 }, circ(cx, cy, 12, a.lin(['#5a5f6b', '#2a2d35', '#3a3e48'], [22, 22, 38, 45]))) +
        circ(cx, cy, 11, a.lin(['#f4f6fa', '#9aa0ad', '#d9dde5', '#7d838f'], [22, 23, 38, 44])) +
        circ(cx, cy, 9.4, a.lin(['#0b0c10', '#30333c'])) +
        circ(cx, cy, 8, a.glow(cx + 1.5, cy + 2.8, 9.6, [[0, '#4568f0'], [0.42, '#1d2c74'], [1, '#060918']])) +
        ring(cx, cy, 5.7, '#8fb0ff', 0.6, op(0.35)) +
        circ(cx, cy, 3.2, '#05070f', op(0.75)) +
        a.halo(cx + 3.2, cy + 3.6, 3.8, '#c86bff', 0.65) +
        a.halo(cx - 3.8, cy + 3, 2.7, '#2ee6c5', 0.45) +
        line(arc(cx, cy, 6.4, -72, -18), '#fff', 1.5, op(0.8)) +
        circ(cx - 2.3, cy - 2.1, 1.25, '#fff', op(0.9));
    },
  },

  photos: {
    bg: ['#fff7ef', '#f1e6ee'], shade: '#4a2350', sheen: 0.6,
    draw: (a, L) => {
      const print = (x: number, y: number, w: number, sky: Stop[], sun: [number, number, string], far: Stop[], near: Stop[]) => {
        const i = 2.5, ix = x + i, iy = y + i, iw = w - 2 * i;
        const X = (t: number) => n(ix + iw * t), Y = (t: number) => n(iy + iw * t);
        const sx = ix + iw * sun[0], sy = iy + iw * sun[1];
        const win = rect(ix, iy, iw, iw, 2.6, '#000');
        return a.lift(L({ a: 0.32, dy: 1.8, blur: 2, hi: 0, lo: 0.1 }), rect(x, y, w, w, 5, a.lin(['#ffffff', '#f7f5fa']))) +
          rect(x, y, w, w, 5, 'none', 'stroke="#3a2050" stroke-opacity=".08" stroke-width=".5"') +
          a.clip(win,
            rect(ix, iy, iw, iw, 0, a.lin(sky, [0, iy, 0, iy + iw * 0.8])),
            a.halo(sx, sy, iw * 0.42, '#fff4c8', 0.75),
            circ(sx, sy, iw * 0.15, sun[2]),
            path(`M${X(-0.1)} ${Y(0.85)}L${X(0.28)} ${Y(0.47)}Q${X(0.35)} ${Y(0.4)} ${X(0.42)} ${Y(0.47)}L${X(0.85)} ${Y(0.9)}V${Y(1.1)}H${X(-0.1)}Z`, a.lin(far, [0, iy + iw * 0.42, 0, iy + iw])),
            path(`M${X(-0.1)} ${Y(0.92)}Q${X(0.38)} ${Y(0.84)} ${X(0.66)} ${Y(0.63)}Q${X(0.75)} ${Y(0.56)} ${X(0.84)} ${Y(0.63)}L${X(1.1)} ${Y(0.82)}V${Y(1.1)}H${X(-0.1)}Z`, a.lin(near, [0, iy + iw * 0.58, 0, iy + iw])),
            a.blur(0.8, rect(ix - 1, iy - 1, iw + 2, iw + 2, 3, 'none', 'stroke="#2a1040" stroke-opacity=".3" stroke-width="2"')));
      };
      return g(turn(-14, 24, 25), print(9, 10, 30, ['#2b74ff', '#6fc3ff', '#c4ecff'], [0.27, 0.27, '#fffbe0'], ['#4f7dff', '#3346c9'], ['#1fc8b8', '#0a7fa3'])) +
        g(turn(8, 35, 35), print(19, 19, 32, ['#ff4f7b', '#ff8f55', '#ffd56b'], [0.7, 0.33, '#fff8dc'], ['#c04a9e', '#6d2c96'], ['#5140e0', '#2a1f8f']));
    },
  },

  maps: {
    bg: ['#f7f3ea', '#ece6d9'], shade: '#3b3320', sheen: 0.3,
    draw: (a) => {
      const quad = (f: string) => rect(20, 29, 26, 22, 4, f);
      const roads = 'M-20 25H80M-20 55H80M16 25V80M50 -20V80';
      const route = 'M16 45V33a8 8 0 0 1 8-8H36';
      const pin = 'M0 0C-1.4-3-8.8-8.8-8.8-15.6a8.8 8.8 0 0 1 17.6 0C8.8-8.8 1.4-3 0 0Z';
      const shore = 'C56 16 46 8 32 12S12 20-20 12';
      const trees = [[26, 44, 3], [31, 47.4, 2], [41, 37.5, 2.8]].map(([x, y, r]) => circ(x, y, r, '#4fb05e', op(0.8))).join('');
      return g(turn(-12),
        rect(-20, 29, 32, 22, 3, '#e8e1d2'), rect(54, 29, 30, 22, 3, '#e8e1d2'), rect(20, 59, 26, 20, 3, '#e8e1d2'),
        path(`M-20 -20H80V14${shore}Z`, a.lin(['#8fd0ff', '#5ab2f6'], [0, 0, 0, 18])),
        path(`M80 14${shore}`, 'none', 'stroke="#d2ecff" stroke-width="1.4"'),
        line(roads, '#ded6c6', 6.6), line(roads, '#fff', 5.2),
        quad(a.lin(['#aae896', '#74cb77'])),
        a.clip(quad('#000'), line('M19 30C30 34 36 46 47 50', '#fbf8ee', 2, op(0.95))),
        trees,
        a.lift({ shade: '#0a3a90', a: 0.3, dy: 0.8, blur: 1, hi: 0, lo: 0 }, line(route, '#fff', 7.2)),
        line(route, a.lin(['#0a5cf0', '#3a96ff'], [16, 45, 36, 25]), 4.6),
        a.lift({ shade: '#0a3a90', a: 0.35, dy: 0.8, blur: 1, hi: 0, lo: 0 }, circ(16, 45, 5.2, '#fff')),
        circ(16, 45, 3.4, a.lin(['#3d9bff', '#0a5cf0']))) +
        a.pool(36, 30, 8, 2.6, '#3b1a10', 0.5) +
        a.lift({ shade: '#6a0f0a', a: 0.32, dy: 1.6, blur: 1.8, hi: 0.6, lo: 0.25 },
          g('transform="translate(36 30)"', path(pin, a.lin(['#ff7466', '#f0302e', '#d81b24'])))) +
        a.sink('#7a0a0a', 0.4, circ(36, 14.4, 3.5, '#fff'));
    },
  },

  contacts: {
    bg: ['#fcfcfd', '#e3e7ef'], shade: '#2a3350', sheen: 0.6,
    draw: (a) => {
      const bust = (x: number, y: number, k: number, f: string, o = '') => g(`transform="translate(${x} ${y}) scale(${k})"`,
        circ(0, -8.6, 7.3, f, o),
        path('M-13.2 13.4C-13.2 6.4-7.4 1.9 0 1.9S13.2 6.4 13.2 13.4c0 2.3-1.5 3.6-3.8 3.6h-18.8c-2.3 0-3.8-1.3-3.8-3.6Z', f, o));
      return a.lift({ shade: '#8a3a00', a: 0.22, dy: 1.4, blur: 1.8, hi: 0.45, lo: 0.18 },
        a.cut(bust(23.5, 31.5, 1.12, '#000', 'stroke="#000" stroke-width="4" stroke-linejoin="round"'),
          bust(39, 28.5, 0.92, a.lin(['#ffc65e', '#ff8a26'], [0, -16, 0, 17])))) +
        a.lift({ shade: '#0b2a80', a: 0.3, dy: 1.8, blur: 2.2, hi: 0.45, lo: 0.2 }, bust(23.5, 31.5, 1.12, a.lin(['#5cb2ff', '#1f63f0'], [0, -16, 0, 17])));
    },
  },

  settings: {
    bg: ['#e8ebf0', '#aab0bb'], shade: '#1c2029', sheen: 0.5,
    draw: (a, L) => {
      const steel = a.lin(['#7a808c', '#50555f', '#383c45'], [0, 9, 0, 51]);
      const metal = a.lin(['#ffffff', '#c3c8d1', '#eef0f4', '#a3a9b4'], [24, 24, 36, 36]);
      const web = [0, 90, 180, 270].map((d) => line(arc(30, 30, 10.4, d + 16, d + 74), a.lin(['#1e2127', '#3a3e47'], [0, 17, 0, 43]), 4.2)).join('');
      return a.lift(L({ a: 0.42, dy: 2, blur: 2.2, hi: 0.5, lo: 0.4, edge: 0.8 }), path(gear(30, 30, 21.5, 17.4, 10), steel)) +
        ring(30, 30, 14.8, a.lin([[0, '#000', 0.25], [1, '#fff', 0.25]], [0, 15, 0, 45]), 0.8) +
        a.sink('#000', 0.8, web) +
        a.lift({ a: 0.55, dy: 1, blur: 1, hi: 0.8, lo: 0.3, edge: 0.6 }, circ(30, 30, 6, metal)) +
        circ(30, 30, 2.6, a.lin(['#23262c', '#4b505a']));
    },
  },

  activities: {
    bg: ['#ffae3d', '#ff5a1f'], shade: '#862200',
    draw: (a, L) => {
      const t = 'M14 16h32a5 5 0 0 1 5 5v4.4a4.6 4.6 0 0 0 0 9.2V39a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5v-4.4a4.6 4.6 0 0 0 0-9.2V21a5 5 0 0 1 5-5Z';
      return g(turn(-16),
        a.lift(L({ a: 0.4, dy: 2.4, blur: 2.6, hi: 0.9, lo: 0.2, edge: 1.1 }), path(t, a.lin(['#ffffff', '#ffeedd']))),
        a.sink('#9a3200', 0.35, path(star(30, 30.8, 11, 5.4, 2.1), a.lin(['#ffa524', '#ff5612']))));
    },
  },

  transit: {
    bg: ['#4d8cff', '#2338d0'], shade: '#0a1266',
    draw: (a, L) => {
      const body = 'M23 10h14c6.4 0 10 3.4 10 10v21.5c0 2.8-2 4.5-4.8 4.5H17.8c-2.8 0-4.8-1.7-4.8-4.5V20c0-6.6 3.6-10 10-10Z';
      const glass = (f: string) => rect(16.5, 20.5, 27, 13.5, 3.4, f);
      const lamp = a.lin(['#ffd866', '#ff9a1a']);
      return rect(9.4, 22, 5, 8, 2, '#cfdbff') + rect(45.6, 22, 5, 8, 2, '#cfdbff') +
        a.lift(L({ a: 0.4, hi: 0.25, lo: 0 }), rect(16, 42, 7.5, 9, 2.4, '#18204f'), rect(36.5, 42, 7.5, 9, 2.4, '#18204f')) +
        a.lift(L({ a: 0.4, dy: 2, blur: 2.4, hi: 0.9, lo: 0.2, edge: 1 }), path(body, a.lin(['#ffffff', '#e1e9ff']))) +
        rect(21, 13.6, 18, 4.4, 2.2, '#1a2250') + rect(24.5, 15, 11, 1.6, 0.8, '#ffc23d') +
        a.sink('#000', 0.55, glass(a.lin(['#33448c', '#131a42']))) +
        a.clip(glass('#000'), path('M25 20h8l-9 15h-8Z', '#fff', op(0.13)), path('M36 20h3l-9 15h-3Z', '#fff', op(0.08))) +
        a.clip(path(body, '#000'), rect(13, 43.6, 34, 3, 0, '#2f55e6', op(0.85))) +
        circ(20.6, 39.2, 2.6, lamp) + circ(39.4, 39.2, 2.6, lamp) +
        rect(26, 38.2, 8, 2, 1, '#a9b8ec');
    },
  },

  homes: {
    bg: ['#ffe27a', '#ffb52e'], shade: '#7a3a00', sheen: 0.35,
    draw: (a, L) => {
      const walls = poly([[30, 15], [44.5, 27], [44.5, 49], [15.5, 49], [15.5, 27]], [2, 1, 4, 4, 1]);
      const roof = 'M10.5 29.5L30 12.5l19.5 17';
      return a.lift(L({ a: 0.3, hi: 0.3, lo: 0.2 }), rect(38, 13, 6, 12, 1.6, a.lin(['#d9603a', '#a83a1e']))) +
        a.lift(L({ a: 0.35, dy: 2.2, blur: 2.4, hi: 0.9, lo: 0.16, edge: 1 }), path(walls, a.lin(['#ffffff', '#fff0d6']))) +
        a.clip(path(walls, '#000'), a.blur(1.4, line('M10.5 32.5L30 15.5l19.5 17', '#8a3a00', 5, op(0.3)))) +
        a.sink('#5a2000', 0.4, path('M25.5 49V39a4.5 4.5 0 0 1 9 0v10Z', a.lin(['#f08a3c', '#d2541c']))) +
        circ(32.2, 42.5, 0.9, '#ffe2a8') +
        a.sink('#5a2000', 0.35, circ(30, 26.5, 3.3, a.lin(['#7cc8ff', '#3a8ef0']))) +
        a.lift({ shade: '#6a2000', a: 0.35, dy: 1.4, blur: 1.4, hi: 0.45, lo: 0.25 }, line(roof, a.lin(['#ff7a4d', '#d9431f'], [0, 10, 0, 32]), 5.6));
    },
  },

  journal: {
    bg: ['#9a78ff', '#5530d0'], shade: '#1f0868',
    draw: (a, L) => {
      const leaf = (s: number, dy: number, o: number) => {
        const P = (x: number, y: number) => `${n(30 + s * x)} ${n(y + dy)}`;
        return `M${P(0, 28)}C${P(5, 24)} ${P(12, 23)} ${P(19 + o, 24.5)}Q${P(20.5 + o, 24.8)} ${P(20.5 + o, 26.5)}V${n(45 + dy)}Q${P(20.5 + o, 46.8)} ${P(18.8 + o, 46.6)}C${P(12, 45.8)} ${P(5, 46.5)} ${P(0, 50)}Z`;
      };
      const lines = (s: number) => [0, 5, 10].map((d) => {
        const P = (x: number, y: number) => `${n(30 + s * x)} ${n(y + d)}`;
        return line(`M${P(5, 32.5)}C${P(8, 30.8)} ${P(10, 30.4)} ${d > 5 ? P(11.5, 30.3) : P(15.5, 30.4)}`, '#c9bcf7', 1.8);
      }).join('');
      return a.halo(30, 16, 16, '#ffe9a8', 0.45) +
        a.lift(L({ a: 0.42, dy: 2.2, blur: 2.4, hi: 0.3, lo: 0.2 }), path(leaf(-1, 2.6, 1.4) + leaf(1, 2.6, 1.4), '#b9a8f5')) +
        a.lift(L({ a: 0.25, dy: 1, blur: 1, hi: 0.9, lo: 0.12 }),
          path(leaf(-1, 0, 0), a.lin(['#ffffff', '#e6deff'], [10, 0, 30, 0])),
          path(leaf(1, 0, 0), a.lin(['#e2d9ff', '#fbfaff'], [30, 0, 50, 0]))) +
        lines(-1) + lines(1) +
        a.lift({ shade: '#5a2a00', a: 0.3, dy: 1.2, blur: 1.4, hi: 0.7, lo: 0.2 }, path(star(30, 16, 9.5, 4.6, 1.8), a.lin(['#fff09a', '#ffc21a', '#ff9a1a'])));
    },
  },

  pack: {
    bg: ['#3ed4c4', '#0a8a99'], shade: '#02424c',
    draw: (a, L) => {
      const body = 'M30 12.5c10.4 0 15.5 6.6 15.5 16.5v15c0 3.8-2.4 6-6.2 6H20.7c-3.8 0-6.2-2.2-6.2-6V29c0-9.9 5.1-16.5 15.5-16.5Z';
      const accent = a.lin(['#2cc2b8', '#0b8c99'], [0, 18, 0, 47]);
      return line('M25 14.5v-2.3a5 4 0 0 1 10 0v2.3', '#f0fffd', 3) +
        a.lift(L({ a: 0.35, hi: 0.4, lo: 0.15 }), rect(10.5, 31, 8, 15, 3.5, '#b5ebe5'), rect(41.5, 31, 8, 15, 3.5, '#b5ebe5')) +
        a.lift(L({ a: 0.4, dy: 2, blur: 2.4, hi: 0.9, lo: 0.18, edge: 1 }), path(body, a.lin(['#ffffff', '#d9f3f0']))) +
        a.sink('#02424c', 0.3, path(poly([[30, 19.5], [34.2, 23.7], [30, 27.9], [25.8, 23.7]], 1.2), a.lin(['#ffc94a', '#ff9418']))) +
        a.lift(L({ a: 0.3, dy: 1, blur: 1.2, hi: 0.45, lo: 0.2 }), rect(19.5, 32.5, 21, 13.5, 4.6, accent)) +
        line('M23.5 37h13', '#eafffc', 1.8) + rect(32.6, 36.4, 2.6, 5, 1.3, '#ffd25a');
    },
  },

  stats: {
    bg: ['#2d3039', '#0d0e12'], shade: '#000000', sheen: 0.12,
    draw: (a) => {
      const r = 20.5, end = 285, w = 5.6;
      const bars: [number, number, string, string][] = [[20.2, 9, '#ffd84a', '#ff8a1a'], [27.3, 14, '#7dffb8', '#00c27a'], [34.4, 19, '#6fe3ff', '#3d7bff']];
      const mix = (t: number) => `rgb(${[[0, 141], [180, 255], [110, 196]].map(([p, q]) => Math.round(p + (q - p) * t)).join()})`;
      let sweep = circ(30, 30 - r, w / 2, mix(0));
      for (let i = 0; i < 24; i++) sweep += `<path d="${arc(30, 30, r, (i * end) / 24, Math.min(end, ((i + 1.3) * end) / 24))}" fill="none" stroke="${mix((i + 0.5) / 24)}" stroke-width="${w}"/>`;
      const [ex, ey] = polar(30, 30, r, end);
      return ring(30, 30, r, '#00c27a', w, op(0.2)) +
        a.lift({ shade: '#3dffa0', a: 0.28, dy: 0, blur: 2.2, hi: 0.3, lo: 0.2, loColor: '#000', edge: 0.6 }, sweep, circ(ex, ey, w / 2, mix(1))) +
        a.lift({ a: 0.4, dy: 1, blur: 1, hi: 0.4, lo: 0.15, edge: 0.6 }, ...bars.map(([x, h, c0, c1]) => rect(x, 39.5 - h, 5.4, h, 2.7, a.lin([c0, c1]))));
    },
  },

  wallet: {
    bg: ['#fdf4e3', '#efd9b4'], shade: '#4a2608', sheen: 0.5,
    draw: (a, L) => {
      const leather = a.lin(['#c98a52', '#9a5a2a', '#7a431c']);
      return a.lift(L({ a: 0.35, hi: 0.3, lo: 0.2 }), rect(11, 18, 37, 29, 6.5, '#5c3214')) +
        g(turn(-9, 28, 22), a.lift({ shade: '#2a1200', a: 0.35, dy: 1, blur: 1, hi: 0.6, lo: 0 },
          rect(14.5, 11.5, 27, 18, 3.5, a.lin(['#4be08f', '#14a85c'])), rect(18.5, 15, 6, 4.4, 1.2, '#eaffd0', op(0.8)))) +
        g(turn(5, 30, 24), a.lift({ shade: '#2a1200', a: 0.35, dy: 1, blur: 1, hi: 0.6, lo: 0 },
          rect(17.5, 15.5, 27, 16, 3.5, a.lin(['#5aa9ff', '#2563eb'])), rect(17.5, 19.5, 27, 3, 0, '#173a8a', op(0.55)))) +
        a.lift(L({ a: 0.45, dy: 2.2, blur: 2.4, hi: 0.45, lo: 0.3, loColor: '#2a1200' }), rect(10, 23.5, 39, 25, 6.5, leather)) +
        rect(12.7, 26.2, 33.6, 19.6, 4.2, 'none', 'stroke="#ffd9ae" stroke-width=".7" stroke-dasharray="1.5 1.7" stroke-linecap="round" opacity=".5"') +
        a.lift({ shade: '#2a1200', a: 0.5, dy: 1, blur: 1.2, hi: 0.45, lo: 0.25 }, path('M39.5 31h9.5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-9.5a5 5 0 0 1 0-10Z', a.lin(['#d99a60', '#a3622f']))) +
        circ(40, 36, 2.4, a.lin(['#fff3c4', '#e0a93a']));
    },
  },

  weather: {
    bg: ['#2a84ff', '#86cfff'], shade: '#0a3a8c', sheen: 0.12,
    draw: (a, L) => {
      const f = a.lin(['#ffffff', '#f5faff', '#d3e6fb'], [0, 23, 0, 48]);
      return a.halo(21.5, 21, 24, '#fff2a0', 0.6) +
        a.lift({ shade: '#c86400', a: 0.25, dy: 1, blur: 2.2, hi: 0.7, lo: 0.18 }, circ(21.5, 21, 11.5, a.lin(['#fff27e', '#ffc61f', '#ffa20d']))) +
        a.lift(L({ a: 0.3, dy: 2.4, blur: 2.8, hi: 0.9, lo: 0.18, edge: 1.2 }),
          circ(21, 40, 8, f), circ(32.5, 34, 11, f), circ(42.5, 39.5, 8.5, f), rect(21, 36, 21.5, 12, 0, f));
    },
  },

  music: {
    bg: ['#ff6f8e', '#ee1f5a'], shade: '#760026',
    draw: (a, L) => {
      const f = a.lin(['#ffffff', '#ffe3ec'], [0, 10, 0, 49]);
      const head = (x: number, y: number) => oval(x - 7.04, y, 7.2, 5.7, f, turn(-20, +n(x - 7.04), y));
      const frame = poly([[23.8, 16.4], [45.6, 11.4], [45.6, 37.6], [41.8, 39], [41.8, 20.6], [27.6, 23.9], [27.6, 41.6], [23.8, 43]], [2.2, 2.2, 0, 0, 0.8, 0.8, 0, 0]);
      return a.lift(L({ a: 0.36, dy: 2, blur: 2.4, hi: 0.9, lo: 0.16, edge: 1 }), path(frame, f), head(27.6, 42.4), head(45.6, 38.4));
    },
  },

  garage: {
    bg: ['#ff6152', '#c40f2c'], shade: '#58000e',
    draw: (a, L) => {
      const car = 'M20.2 25c1.2-3 3.2-4.5 6.4-4.5h6.8c3.2 0 5.2 1.5 6.4 4.5l2.4 5.4c4.4.6 7.3 3 7.3 7.2v5.2c0 1.8-1.4 3.2-3.2 3.2H13.7c-1.8 0-3.2-1.4-3.2-3.2v-5.2c0-4.2 2.9-6.6 7.3-7.2Z';
      const glass = poly([[23.3, 23.8], [36.7, 23.8], [39.6, 31], [20.4, 31]], [2.6, 2.6, 1.2, 1.2]);
      const lamp = a.lin(['#ffd466', '#ff8f1a']);
      return line('M12 20.5L27.4 11a5 5 0 0 1 5.2 0L48 20.5', a.lin([[0, '#fff', 0.75], [1, '#fff', 0.4]], [0, 10, 0, 22]), 3.6) +
        a.lift(L({ a: 0.4, hi: 0.2, lo: 0 }), rect(13.5, 42, 8, 9, 2.8, '#3a0a14'), rect(38.5, 42, 8, 9, 2.8, '#3a0a14')) +
        a.lift(L({ a: 0.42, dy: 2, blur: 2.2, hi: 0.9, lo: 0.2, edge: 1 }), path(car, a.lin(['#ffffff', '#ffe2df'], [0, 20, 0, 46]))) +
        a.sink('#000', 0.5, path(glass, a.lin(['#5a2a3a', '#24101a']))) +
        a.clip(path(glass, '#000'), path('M27 23h6l-5 9h-6Z', '#fff', op(0.14))) +
        rect(14.5, 35.4, 8, 4, 2, lamp) + rect(37.5, 35.4, 8, 4, 2, lamp) +
        rect(25, 40.6, 10, 2.4, 1.2, '#3a0a14', op(0.75));
    },
  },
};


let copies = 0;
function icon(app: string, s: Spec): AppIcon {
  let art: string | undefined, own: string | undefined;
  return {
    bg: s.bg,
    get svg() {
      if (own !== undefined) return own;
      art ??= paint(app, s);
      return art.replaceAll(`${app}-${MARK}-`, `${app}-${(++copies).toString(36)}-`);
    },
    set svg(v) { own = v; },
  };
}

export const icons: Record<string, AppIcon> = Object.fromEntries(Object.entries(SET).map(([id, s]) => [id, icon(id, s)]));
