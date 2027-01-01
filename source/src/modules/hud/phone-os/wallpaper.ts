
type Look = 'light' | 'dark';
type Stop = readonly [number, string, number?];
const W = 390, H = 844;

const r1 = (n: number) => Math.round(n * 10) / 10;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

class Art {
  defs: string[] = [];
  body: string[] = [];
  private n = 0;
  private blurs = new Map<number, string>();
  private id() { return `a${(this.n++).toString(36)}`; }
  private stops(s: readonly Stop[]) { return s.map(([o, c, a]) => `<stop offset='${o}' stop-color='${c}'${a === undefined ? '' : ` stop-opacity='${a}'`}/>`).join(''); }
  lin(x1: number, y1: number, x2: number, y2: number, s: readonly Stop[]) {
    const id = this.id();
    this.defs.push(`<linearGradient id='${id}' gradientUnits='userSpaceOnUse' x1='${r1(x1)}' y1='${r1(y1)}' x2='${r1(x2)}' y2='${r1(y2)}'>${this.stops(s)}</linearGradient>`);
    return `url(#${id})`;
  }
  rad(x: number, y: number, r: number, s: readonly Stop[]) {
    const id = this.id();
    this.defs.push(`<radialGradient id='${id}' gradientUnits='userSpaceOnUse' cx='${r1(x)}' cy='${r1(y)}' r='${r1(r)}'>${this.stops(s)}</radialGradient>`);
    return `url(#${id})`;
  }
  blur(b: number) {
    let id = this.blurs.get(b);
    if (!id) {
      id = this.id(); this.blurs.set(b, id);
      this.defs.push(`<filter id='${id}' filterUnits='userSpaceOnUse' x='-300' y='-300' width='${W + 600}' height='${H + 600}' color-interpolation-filters='sRGB'><feGaussianBlur stdDeviation='${b}'/></filter>`);
    }
    return `filter='url(#${id})'`;
  }
  add(s: string) { this.body.push(s); }
  fill(f: string, o = 1) { this.add(`<rect x='-60' y='-60' width='${W + 120}' height='${H + 120}' fill='${f}'${o < 1 ? ` opacity='${o}'` : ''}/>`); }
  glow(x: number, y: number, r: number, c: string, a = 1) {
    this.add(`<circle cx='${r1(x)}' cy='${r1(y)}' r='${r1(r)}' fill='${this.rad(x, y, r, [[0, c, a], [0.35, c, r1(a * 70) / 100], [0.7, c, r1(a * 22) / 100], [1, c, 0]])}'/>`);
  }
  path(d: string, f: string, extra = '') { this.add(`<path d='${d}' fill='${f}' ${extra}/>`); }
  line(d: string, c: string, w: number, extra = '') { this.add(`<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' ${extra}/>`); }
  clip(d: string, draw: () => void) {
    const id = this.id();
    this.defs.push(`<clipPath id='${id}'><path d='${d}'/></clipPath>`);
    this.add(`<g clip-path='url(#${id})'>`); draw(); this.add('</g>');
  }
}

function curve(p: readonly (readonly [number, number])[]) {
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    d += `C${r1(b[0] + (c[0] - a[0]) / 6)} ${r1(b[1] + (c[1] - a[1]) / 6)} ${r1(c[0] - (e[0] - b[0]) / 6)} ${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])} ${r1(c[1])}`;
  }
  return d;
}
const wave = (f: (x: number) => number, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const x = -80 + ((W + 160) * i) / n; return [x, f(x)] as const; });
const below = (p: readonly (readonly [number, number])[]) => `${curve(p)}L${W + 80} ${H + 80}L-80 ${H + 80}Z`;

interface Scene { name: string; base: [string, string]; draw(a: Art, night: boolean): void }

type Pt = readonly [number, number];
const shift = (p: readonly Pt[], dx: number, dy: number): Pt[] => p.map(([x, y]) => [x + dx, y + dy]);

function silk(a: Art, edge: readonly Pt[], t: readonly string[], rim: string, o: { shade?: number; glow?: number; reach?: number } = {}) {
  const [hem, mid, deep] = t, reach = o.reach ?? 260;
  const d = `${curve(edge)}L${W + 400} -200L${W + 400} ${H + 400}L-400 ${H + 400}Z`;
  const m = edge[Math.floor(edge.length / 2)];
  a.path(d, '#04061a', `${a.blur(24)} opacity='${o.shade ?? 0.45}' transform='translate(-14 -16)'`);
  a.path(d, a.lin(m[0] - 40, m[1] - 50, m[0] + reach * 0.6, m[1] + reach * 0.8, [[0, hem], [0.4, mid], [1, deep]]));
  a.clip(d, () => {
    a.line(curve(shift(edge, 14, 20)), hem, 50, `${a.blur(18)} opacity='${o.glow ?? 0.9}'`);
    a.line(curve(shift(edge, 80, 110)), deep, 100, `${a.blur(36)} opacity='.5'`);
  });
  a.line(curve(edge), a.lin(0, H * 0.8, W, H * 0.2, [[0, rim, 0.1], [0.55, rim, 0.75], [1, rim, 0.15]]), 1.3);
}

function campus(a: Art, n: boolean) {
  const c = n
    ? { sky: ['#050a1c', '#0c1a3d', '#13294b'], haze: '#24479a', b: ['#2c50a4', '#152c63', '#081230'], b2: ['#22428a', '#10224c', '#060d22'], o: ['#e0641c', '#b8400c', '#5c1a16'], o2: ['#d4561a', '#962f12', '#3a1220'], rim: '#7d9fe6', hot: '#ffb07a' }
    : { sky: ['#183a86', '#2756bc', '#326ad2'], haze: '#6294ee', b: ['#4f86e8', '#2a5ac2', '#16306e'], b2: ['#3c70d8', '#21479e', '#13294b'], o: ['#f8741f', '#ea560e', '#b0361a'], o2: ['#f4641c', '#cc461a', '#70243a'], rim: '#bcd2ff', hot: '#ffc8a0' };
  a.fill(a.lin(0, 0, W, H, [[0, c.sky[0]], [0.5, c.sky[1]], [1, c.sky[2]]]));
  a.glow(80, 120, 340, c.haze, 0.55);
  silk(a, [[-120, 420], [40, 380], [150, 270], [230, 130], [330, 20], [480, -40]], c.b, c.rim, { shade: 0.25, glow: 0.55, reach: 320 });
  silk(a, [[-120, 640], [30, 600], [140, 500], [220, 370], [320, 270], [480, 230]], c.o, c.hot, { shade: 0.5, reach: 240 });
  silk(a, [[-120, 780], [60, 740], [190, 650], [280, 520], [380, 430], [500, 400]], c.o2, c.hot, { shade: 0.4, reach: 220 });
  silk(a, [[-120, 760], [40, 800], [180, 790], [300, 700], [380, 590], [500, 540]], c.b, c.rim, { shade: 0.55, reach: 200 });
  silk(a, [[60, 960], [200, 900], [310, 820], [390, 730], [500, 690]], c.b2, c.rim, { shade: 0.4, reach: 160 });
}

function prairie(a: Art, n: boolean) {
  const c = n
    ? { sky: ['#060c1e', '#11213f', '#2c3558', '#6e4c4c'], sun: '#f0dcc0', halo: '#a8705a', hills: [['#3a3f58', '#252a40'], ['#3a3a40', '#23262e'], ['#2a3830', '#18221f'], ['#1f2e25', '#101a16'], ['#15211b', '#080f0c']], rim: '#d8b08a' }
    : { sky: ['#22569c', '#3a78b4', '#7f98b4', '#d8965e'], sun: '#ffe2b0', halo: '#eea060', hills: [['#7f8098', '#666c84'], ['#9a7e4c', '#74643e'], ['#76803e', '#52602f'], ['#56753a', '#36552c'], ['#3b5e30', '#1f3a22']], rim: '#ffd9a0' };
  a.fill(a.lin(0, 0, 0, 480, [[0, c.sky[0]], [0.42, c.sky[1]], [0.74, c.sky[2]], [1, c.sky[3]]]));
  if (n) {
    const r = rng(7);
    for (let i = 0; i < 50; i++) a.add(`<circle cx='${r1(r() * W)}' cy='${r1(r() * 360)}' r='${r1(0.4 + r() * 0.8)}' fill='#fff' opacity='${r1(0.15 + r() * 0.5)}'/>`);
  }
  a.glow(255, 440, 300, c.halo, n ? 0.5 : 0.55);
  const sy = n ? 250 : 418;
  a.glow(255, sy, 130, c.sun, n ? 0.22 : 0.4);
  a.add(`<circle cx='255' cy='${sy}' r='${n ? 24 : 50}' fill='${c.sun}' opacity='${n ? 0.8 : 0.62}' ${a.blur(n ? 0.8 : 4)}/>`);
  for (const [x, y, w] of [[90, 270, 240], [310, 330, 200], [150, 350, 220]]) a.add(`<ellipse cx='${x}' cy='${y}' rx='${w / 2}' ry='7' fill='${c.sun}' opacity='${n ? 0.07 : 0.16}' ${a.blur(9)}/>`);
  const rows: [number, number, number, number][] = [[440, 14, 0.011, 1], [488, 22, 0.009, 3.2], [550, 30, 0.008, 5], [628, 36, 0.007, 0.4], [720, 32, 0.008, 2.4]];
  rows.forEach(([y, amp, f, ph], i) => {
    const at = (x: number) => y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.1 + ph * 2) * amp * 0.25 - (i % 2 ? x : W - x) * 0.09;
    const p = wave(at, 12), d = below(p), [t, b] = c.hills[i];
    a.path(d, '#000', `${a.blur(16)} opacity='.25' transform='translate(0 -8)'`);
    a.path(d, a.lin(0, y - amp - 20, 0, y + 140, [[0, t], [1, b]]));
    a.clip(d, () => {
      a.line(curve(wave((x) => at(x) + 10, 12)), c.rim, 18, `${a.blur(10)} opacity='${n ? 0.08 : 0.14}'`);
      a.glow(255, y, 220, c.halo, n ? 0.1 : 0.18);
    });
    a.line(curve(p), a.lin(0, 0, W, 0, [[0, c.rim, 0], [0.62, c.rim, 0.6], [1, c.rim, 0.05]]), 1.3);
    if (i < 2) a.add(`<rect x='-60' y='${y - 10}' width='${W + 120}' height='50' fill='${c.halo}' opacity='${n ? 0.07 : 0.14}' ${a.blur(20)}/>`);
  });
}

function dusk(a: Art, n: boolean) {
  const c = n
    ? { bg: ['#0c0822', '#1c0c36', '#090a26'], p: ['#a02aa8', '#d8346e', '#3a44d0', '#0e8aa8', '#6a30c8'], rim: '#ffb3e0', k: 0.85 }
    : { bg: ['#4638b0', '#7c3cb4', '#3a3ea8'], p: ['#d04cc0', '#f0588a', '#5468f0', '#22a4c8', '#9a58f0'], rim: '#ffd6f0', k: 0.9 };
  a.fill(a.lin(0, 0, W * 0.6, H, [[0, c.bg[0]], [0.55, c.bg[1]], [1, c.bg[2]]]));
  a.glow(30, 150, 320, c.p[0], c.k);
  a.glow(380, 360, 300, c.p[1], c.k);
  a.glow(40, 560, 320, c.p[2], c.k);
  a.glow(340, 780, 300, c.p[3], c.k);
  const lens = (x: number, y: number, r: number, hi: string, lo: string, ang: number) => {
    const ux = Math.cos(ang) * r, uy = Math.sin(ang) * r;
    a.add(`<circle cx='${x + 10}' cy='${y + 24}' r='${r}' fill='#0a0420' opacity='.3' ${a.blur(30)}/>`);
    a.add(`<circle cx='${x}' cy='${y}' r='${r}' fill='${a.lin(x + ux, y + uy, x - ux, y - uy, [[0, hi, 0.85], [0.55, lo, 0.4], [1, lo, 0]])}' ${a.blur(2)}/>`);
    a.add(`<circle cx='${x}' cy='${y}' r='${r - 14}' fill='none' stroke='${a.lin(x + ux, y + uy, x, y, [[0, c.rim, 0.3], [1, c.rim, 0]])}' stroke-width='28' ${a.blur(14)}/>`);
    a.add(`<circle cx='${x}' cy='${y}' r='${r}' fill='none' stroke='${a.lin(x + ux, y + uy, x - ux * 0.2, y - uy * 0.2, [[0, c.rim, 0.6], [1, c.rim, 0]])}' stroke-width='1.3'/>`);
  };
  lens(330, 250, 210, c.p[1], c.p[0], 2.6);
  lens(40, 520, 230, c.p[4], c.p[2], -0.6);
  lens(320, 760, 200, c.p[3], c.p[2], -2.2);
  a.glow(200, 420, 160, c.p[0], 0.35);
  a.fill(a.rad(195, 420, 560, [[0.55, '#000', 0], [1, '#000', n ? 0.4 : 0.2]]));
}

function aurora(a: Art, n: boolean) {
  const c = n
    ? { bg: ['#030912', '#061824', '#0b1a30'], g: ['#22c896', '#1c94b8', '#7050d8', '#40d8a8'], k: 0.7 }
    : { bg: ['#0e3854', '#135a6c', '#26407e'], g: ['#3ccc9c', '#3aaae0', '#9480f0', '#62d8b4'], k: 0.66 };
  a.fill(a.lin(0, 0, W, H, [[0, c.bg[0]], [0.5, c.bg[1]], [1, c.bg[2]]]));
  a.glow(330, 720, 360, c.g[2], 0.5);
  a.glow(30, 180, 300, c.g[1], 0.4);
  if (n) {
    const r = rng(3);
    for (let i = 0; i < 60; i++) a.add(`<circle cx='${r1(r() * W)}' cy='${r1(r() * H)}' r='${r1(0.4 + r() * 0.7)}' fill='#fff' opacity='${r1(0.1 + r() * 0.45)}'/>`);
  }
  const curtain = (y0: number, tilt: number, amp: number, ph: number, len: number, col: string, top: string, k: number) => {
    const f = (x: number) => y0 + (x - 195) * tilt + Math.sin(x * 0.013 + ph) * amp + Math.sin(x * 0.03 + ph * 1.7) * amp * 0.2;
    const p = wave(f, 18);
    a.add(`<g ${a.blur(18)}>`);
    for (let i = 5; i >= 0; i--) {
      const t = i / 5, up = t * len * 0.8;
      a.line(curve(wave((x) => f(x) - up - 20, 12)), i > 2 ? top : col, 70, `opacity='${(k * (0.75 - t * 0.6)).toFixed(2)}'`);
    }
    a.add('</g>');
    const r = rng(Math.round(y0));
    a.add(`<g ${a.blur(7)}>`);
    for (let x = -20; x < W + 20; x += 12 + r() * 16) {
      const y = f(x), l = len * (0.5 + r() * 0.7);
      a.line(`M${r1(x)} ${r1(y)}L${r1(x + 18)} ${r1(y - l)}`, col, r1(6 + r() * 10), `opacity='${(k * (0.1 + r() * 0.22)).toFixed(2)}'`);
    }
    a.add('</g>');
    a.line(curve(p), col, 8, `${a.blur(6)} opacity='${(k * 0.7).toFixed(2)}'`);
  };
  curtain(320, -0.5, 46, 0.5, 240, c.g[1], c.g[2], c.k * 0.75);
  curtain(520, -0.4, 60, 2.2, 280, c.g[0], c.g[1], c.k);
  curtain(710, -0.25, 40, 4, 200, c.g[3], c.g[2], c.k * 0.6);
}

function tide(a: Art, n: boolean) {
  const cols = n ? ['#0c2246', '#0f3060', '#114070', '#12507e', '#115c84', '#0e5070', '#0a3c58', '#072a44']
    : ['#1e56a8', '#1e6ab8', '#1c7ec2', '#1a90c4', '#1a9cc0', '#1c92b4', '#1c7ea4', '#1a6890'];
  const rim = n ? '#7ccdf0' : '#c4eeff', deep = n ? '#040c1e' : '#123f84';
  a.fill(a.lin(0, 0, W, 300, [[0, n ? '#050d20' : '#18449a'], [1, cols[0]]]));
  a.glow(300, 80, 300, n ? '#1f4e94' : '#4f90e4', 0.65);
  cols.forEach((col, i) => {
    const y = 160 + i * 90, ph = i * 0.7;
    const f = (x: number) => y + Math.sin(x * 0.011 + ph) * (38 + i * 3) + Math.cos(x * 0.019 - ph) * 9 - x * 0.24 + 45;
    const p = wave(f, 12), d = below(p);
    a.path(d, '#020a1c', `${a.blur(16)} opacity='${n ? 0.6 : 0.36}' transform='translate(0 -12)'`);
    a.path(d, a.lin(0, y - 50, 120, y + 180, [[0, col], [1, deep]]));
    a.clip(d, () => a.line(curve(wave((x) => f(x) + 14, 12)), rim, 24, `${a.blur(12)} opacity='${n ? 0.18 : 0.2}'`));
    a.line(curve(p), a.lin(0, 0, W, 0, [[0, rim, 0.08], [r1(((i * 0.37) % 0.6) + 0.2), rim, 0.6], [1, rim, 0.06]]), 1.3);
  });
}

function bloom(a: Art, n: boolean) {
  const c = n
    ? { bg: ['#1c0814', '#2c0c22', '#14070f'], p: [['#d0486a', '#5a1438'], ['#d0583a', '#561a22'], ['#b83c84', '#400f40'], ['#d8744a', '#62222a'], ['#9a3c9c', '#30103c']], rim: '#ffc0b0', k: 0.78 }
    : { bg: ['#7c2c62', '#a83c64', '#6c2e78'], p: [['#f06a84', '#a8346a'], ['#f4845e', '#bc4258'], ['#e064a4', '#92388a'], ['#f49470', '#c44e60'], ['#c06ccc', '#7e3ea0']], rim: '#ffe0d4', k: 0.72 };
  a.fill(a.lin(W, 0, 0, H, [[0, c.bg[0]], [0.5, c.bg[1]], [1, c.bg[2]]]));
  a.glow(340, 120, 320, c.p[1][0], n ? 0.35 : 0.45);
  a.glow(40, 300, 260, c.p[4][0], 0.45);
  const ox = 20, oy = 800;
  const petal = (deg: number, len: number, wid: number, i: number, k: number) => {
    const t = (deg * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
    const at = (u: number, v: number) => `${r1(ox + ux * u - uy * v)} ${r1(oy + uy * u + ux * v)}`;
    const d = `M${at(0, 0)}C${at(len * 0.1, -wid * 0.9)} ${at(len * 0.75, -wid * 1.25)} ${at(len * 0.97, -wid * 0.35)}C${at(len * 1.04, -wid * 0.1)} ${at(len * 1.04, wid * 0.1)} ${at(len * 0.97, wid * 0.35)}C${at(len * 0.75, wid * 1.25)} ${at(len * 0.1, wid * 0.9)} ${at(0, 0)}Z`;
    const [hi, lo] = c.p[i % c.p.length], tx = ox + ux * len, ty = oy + uy * len;
    a.path(d, '#1a0410', `${a.blur(20)} opacity='.28' transform='translate(8 14)'`);
    a.path(d, a.lin(tx - uy * wid * 0.6, ty + ux * wid * 0.6, ox, oy, [[0, hi, k], [0.65, lo, k * 0.85], [1, lo, k * 0.6]]), a.blur(1.2));
    a.clip(d, () => a.path(d, 'none', `stroke='${c.rim}' stroke-width='30' opacity='.16' ${a.blur(14)}`));
    a.path(d, 'none', `stroke='${a.lin(tx, ty, ox, oy, [[0, c.rim, 0.55], [0.55, c.rim, 0.04], [1, c.rim, 0]])}' stroke-width='1.2'`);
  };
  const fan: [number, number, number][] = [[-92, 640, 150], [-66, 660, 160], [-40, 600, 160], [-14, 500, 150], [-80, 450, 120], [-52, 460, 125], [-24, 400, 115], [-66, 270, 85], [-36, 260, 85]];
  fan.forEach(([deg, len, wid], i) => petal(deg, len, wid, i, i < 4 ? c.k * 0.9 : c.k));
  a.glow(ox, oy, 220, c.bg[2], 0.6);
}

const SCENES: Record<string, Scene> = {
  campus: { name: 'Quad', base: ['#1d3f8f', '#0b1a40'], draw: campus },
  prairie: { name: 'Prairie', base: ['#4a6a5a', '#142544'], draw: prairie },
  dusk: { name: 'Green Street', base: ['#6a3fae', '#1a0b33'], draw: dusk },
  aurora: { name: 'Aurora', base: ['#14586a', '#061a24'], draw: aurora },
  tide: { name: 'Tide', base: ['#1c6aae', '#0c2a50'], draw: tide },
  bloom: { name: 'Bloom', base: ['#a33a5e', '#2a0a1e'], draw: bloom },
};

const uri = (svg: string) => `url("data:image/svg+xml,${svg.replace(/[<>#%"{}|^`\\]/g, (ch) => encodeURIComponent(ch))}")`;

export function wallpaperSvg(id: string, look: Look, soft = false) {
  const s = SCENES[known(id)], n = look === 'dark', a = new Art();
  s.draw(a, n);
  a.fill(a.lin(0, 0, 0, H, n ? [[0, '#000', 0.12], [0.5, '#000', 0.04], [1, '#000', 0.18]] : [[0, '#0a0c1e', 0.14], [0.45, '#0a0c1e', 0.08], [1, '#0a0c1e', 0.14]]));
  const body = soft ? `<g ${a.blur(26)}>${a.body.join('')}</g>` : a.body.join('');
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' width='${W}' height='${H}' preserveAspectRatio='xMidYMid slice'><defs>${a.defs.join('')}</defs>${body}</svg>`;
}

const known = (id: string) => (Object.hasOwn(SCENES, id) ? id : 'campus');
const paint = (id: string, look: Look, soft = false) => `${uri(wallpaperSvg(id, look, soft))} center / cover no-repeat, ${SCENES[id].base[look === 'dark' ? 1 : 0]}`;

export const WALLPAPERS: Record<string, { name: string; light: string; dark: string }> = Object.fromEntries(
  Object.entries(SCENES).map(([id, s]) => [id, { name: s.name, light: paint(id, 'light'), dark: paint(id, 'dark') }]),
);

export const wallpaper = (id: string, look: 'light' | 'dark') => WALLPAPERS[known(id)][look === 'dark' ? 'dark' : 'light'];

const frosted = new Map<string, string>();
export function frost(id: string, look: 'light' | 'dark') {
  const k = `${known(id)}:${look}`;
  let v = frosted.get(k);
  if (!v) frosted.set(k, (v = paint(known(id), look === 'dark' ? 'dark' : 'light', true)));
  return v;
}
