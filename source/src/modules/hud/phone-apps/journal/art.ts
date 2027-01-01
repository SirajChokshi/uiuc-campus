
export type Scene = 'tradition' | 'places' | 'history' | 'sports' | 'events' | 'food' | 'night' | 'sound' | 'talk' | 'seasons' | 'daily' | 'other';

const SCENES: [RegExp, Scene][] = [
  [/tradition|ritual|custom|legend/, 'tradition'], [/spot|place|landmark/, 'places'], [/histor/, 'history'], [/sport|spirit/, 'sports'],
  [/event|festival/, 'events'], [/food|eat|drink/, 'food'], [/dark|night/, 'night'], [/sound|music|song/, 'sound'],
  [/talk|slang|saying|lingo/, 'talk'], [/season|weather|year/, 'seasons'], [/daily|life|habit/, 'daily'],
];
export const sceneOf = (group: string | undefined): Scene => { const g = (group ?? '').toLowerCase(); return SCENES.find(([re]) => re.test(g))?.[1] ?? 'other'; };

export const INK: Record<Scene, string> = {
  tradition: '#e2622b', places: '#3f7fc4', history: '#a8743a', sports: '#e8590c', events: '#d98a00', food: '#d9483b',
  night: '#8a4fd0', sound: '#14918a', talk: '#6a5ae0', seasons: '#4c9a4a', daily: '#4f7a94', other: '#5e5ce6',
};

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const W = 360, H = 240;
const n = (v: number) => Math.round(v * 10) / 10;

class Brush {
  r: () => number;
  id: string;
  v: number;
  defs: string[] = [];
  out: string[] = [];
  private k = 0;
  constructor(seed: number, id: string, v: number) { this.r = rng(seed); this.id = id; this.v = v; }
  between(a: number, b: number) { return a + (b - a) * this.r(); }
  pick<T>(l: readonly T[]) { return l[Math.floor(this.r() * l.length) % l.length]; }
  private stops(s: (string | [string, number])[]) { return s.map((q, i) => { const [c, o] = typeof q === 'string' ? [q, 1] : q; return `<stop offset="${n((i / (s.length - 1)) * 100) / 100}" stop-color="${c}"${o < 1 ? ` stop-opacity="${o}"` : ''}/>`; }).join(''); }
  lin(s: (string | [string, number])[], x2 = 0, y2 = 1) { const i = `${this.id}${this.k++}`; this.defs.push(`<linearGradient id="${i}" x1="0" y1="0" x2="${x2}" y2="${y2}">${this.stops(s)}</linearGradient>`); return `url(#${i})`; }
  rad(s: (string | [string, number])[]) { const i = `${this.id}${this.k++}`; this.defs.push(`<radialGradient id="${i}">${this.stops(s)}</radialGradient>`); return `url(#${i})`; }
  add(s: string) { this.out.push(s); }
  rect(x: number, y: number, w: number, h: number, f: string, rx = 0, o = 1) { this.add(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${rx ? ` rx="${rx}"` : ''} fill="${f}"${o < 1 ? ` opacity="${o}"` : ''}/>`); }
  circ(x: number, y: number, r: number, f: string, o = 1) { this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"${o < 1 ? ` opacity="${o}"` : ''}/>`); }
  ell(x: number, y: number, rx: number, ry: number, f: string, o = 1) { this.add(`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${f}"${o < 1 ? ` opacity="${o}"` : ''}/>`); }
  path(d: string, f: string, o = 1) { this.add(`<path d="${d}" fill="${f}"${o < 1 ? ` opacity="${o}"` : ''}/>`); }
  line(d: string, c: string, w: number, o = 1) { this.add(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ''}/>`); }
  sky(...s: string[]) { this.rect(0, 0, W, H, this.lin(s)); }
  glow(x: number, y: number, r: number, c: string, o = 0.6) { this.circ(x, y, r, this.rad([[c, o], [c, 0]])); }
  group(t: string, f: () => void) { this.add(`<g transform="${t}">`); f(); this.add('</g>'); }
  cloud(x: number, y: number, s: number, c = '#fff', o = 0.8) {
    this.add(`<g transform="translate(${n(x)} ${n(y)}) scale(${s})" fill="${c}" opacity="${o}"><rect x="-40" y="-6" width="80" height="18" rx="9"/><circle cx="-12" cy="-8" r="15"/><circle cx="10" cy="-14" r="19"/></g>`);
  }
  tree(x: number, y: number, s: number, a: string, b: string, trunk = '#6b4a35') {
    this.group(`translate(${n(x)} ${n(y)}) scale(${n(s)})`, () => {
      this.rect(-3, -40, 6, 42, trunk, 2);
      this.circ(0, -58, 26, a); this.circ(-17, -44, 17, a); this.circ(17, -45, 18, a);
      this.circ(-8, -64, 15, b, 0.75); this.circ(-18, -48, 9, b, 0.6);
    });
  }
  stars(k: number, maxY = 130) { for (let i = 0; i < k; i++) this.circ(this.between(0, W), this.between(4, maxY), this.between(0.6, 1.7), '#fff', n(this.between(0.35, 0.95))); }
  spark(x: number, y: number, s: number, c = '#fff', o = 1) { this.path(`M${n(x)} ${n(y - s)}Q${n(x)} ${n(y)} ${n(x + s)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + s)}Q${n(x)} ${n(y)} ${n(x - s)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y - s)}Z`, c, o); }
  svg() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${this.defs.join('')}</defs>${this.out.join('')}</svg>`; }
}

function tower(b: Brush, x: number, y: number, s: number, wall: string, shade: string, roof: string, win: string) {
  b.group(`translate(${n(x)} ${n(y)}) scale(${s})`, () => {
    b.rect(-70, -62, 140, 62, wall); b.path('M-76 -60L-52 -92H52L76 -60Z', roof);
    for (let i = 0; i < 5; i++) if (i !== 2) b.path(`M${-58 + i * 26} -22v-16a6 6 0 0 1 12 0v16Z`, win);
    b.rect(-22, -128, 44, 128, wall); b.rect(8, -128, 14, 128, shade);
    b.rect(-26, -134, 52, 8, shade, 1);
    b.path('M-30 -133L0 -186L30 -133Z', roof); b.path('M0 -186L30 -133H12Z', '#000', 0.16);
    b.rect(-1.2, -198, 2.4, 14, roof);
    b.path('M-12 -98v-14a5 5 0 0 1 10 0v14ZM3 -98v-14a5 5 0 0 1 10 0v14Z', win);
    b.circ(0, -76, 9, '#fff6e2'); b.line('M0 -82v6l4 3', '#5a4030', 1.8);
    b.path('M-10 0v-22a10 10 0 0 1 20 0V0Z', win);
  });
}

function dome(b: Brush, x: number, y: number, s: number, wall: string, shade: string, roof: string, win: string) {
  b.group(`translate(${n(x)} ${n(y)}) scale(${s})`, () => {
    b.path('M-46 -78A46 40 0 0 1 46 -78Z', roof);
    b.line('M-32 -86A36 30 0 0 1 -10 -110', '#fff', 4, 0.3);
    b.rect(-6, -128, 12, 14, wall); b.path('M-8 -127L0 -140L8 -127Z', roof);
    b.rect(-52, -82, 104, 12, shade);
    b.rect(-84, -66, 168, 66, wall); b.rect(-88, -72, 176, 9, shade, 1);
    b.path('M-50 -70L0 -96L50 -70Z', wall); b.path('M-34 -74L0 -90L34 -74Z', shade, 0.7);
    b.rect(-44, -66, 88, 60, win, 0, 0.85);
    for (let i = 0; i < 6; i++) b.rect(-46 + i * 17, -64, 7, 58, wall);
    for (const k of [-72, -62, 56, 66]) b.rect(k, -50, 6, 26, win, 3, 0.8);
    b.rect(-92, -8, 184, 8, shade); b.rect(-100, -3, 200, 6, wall);
  });
}

const DRAW: Record<Scene, (b: Brush) => void> = {
  tradition(b) {
    const skies = [['#f2703a', '#f99a4b', '#ffd58a'], ['#c9485b', '#f0805a', '#ffc98a'], ['#e8642c', '#f7b04a', '#ffe7a8']];
    b.sky(...skies[b.v % skies.length]);
    const sx = b.v ? b.between(110, 250) : 180;
    b.glow(sx, 150, 150, '#fff1c2', 0.8); b.circ(sx, 150, 52, '#fff0c4', 0.9);
    b.path('M0 176Q90 150 180 170T360 160V240H0Z', '#c9582f', 0.55);
    tower(b, sx, 196, 0.72, '#8e3b2a', '#6f2b22', '#4f2230', '#ffcf7a');
    b.path('M0 190Q180 176 360 192V240H0Z', b.lin(['#7a2f2c', '#4a1c2a']));
    b.tree(sx - 92, 198, 0.9, '#6a2830', '#8a3a34', '#4f2230'); b.tree(sx + 96, 200, 1.05, '#6a2830', '#8a3a34', '#4f2230');
    b.tree(sx - 140, 204, 1.3, '#55202c', '#7a3032', '#4f2230'); b.tree(sx + 150, 206, 1.2, '#55202c', '#7a3032', '#4f2230');
    for (const [y0, y1, sag] of [[58, 40, 46], [30, 62, 30]]) {
      const at = (t: number): [number, number] => [-10 + t * 380, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag];
      let d = ''; for (let i = 0; i <= 20; i++) { const [x, y] = at(i / 20); d += `${i ? 'L' : 'M'}${n(x)} ${n(y)}`; }
      b.line(d, '#5a2230', 1.5, 0.7);
      for (let i = 0; i < 16; i++) { const [x, y] = at(i / 16 + 0.01), [x2, y2] = at(i / 16 + 0.055); b.path(`M${n(x)} ${n(y)}L${n(x2)} ${n(y2)}L${n((x + x2) / 2)} ${n((y + y2) / 2 + 17)}Z`, ['#1f3a68', '#fff3dc', '#ff7a1a'][i % 3]); }
    }
  },
  places(b) {
    const skies = [['#3f86d8', '#7fb8ec', '#d9eefb'], ['#5a7fd6', '#a9b8ef', '#fbe0d0'], ['#2f93c9', '#86cde6', '#e6f6ee']];
    b.sky(...skies[b.v % skies.length]);
    b.glow(270, 60, 90, '#fff', 0.6);
    b.cloud(b.between(70, 120), 78, 0.8); b.cloud(b.between(240, 290), 96, 0.6, '#fff', 0.7);
    b.path('M0 150Q60 128 120 146T240 144T360 140V170H0Z', '#6fa58a');
    b.rect(0, 156, W, 84, b.lin(['#7cc06a', '#3f8f4e']));
    if (b.v % 2) tower(b, 180, 162, 0.62, '#d9a878', '#b98458', '#6a4a48', '#5a3a30');
    else dome(b, 180, 162, 0.78, '#f4e6cf', '#d9bf9c', '#5f9c8c', '#7a4a3a');
    b.path('M168 162H192L250 240H110Z', '#efe3cc');
    b.path('M150 190L40 240H70L165 186Z', '#efe3cc', 0.9); b.path('M210 190L320 240H290L195 186Z', '#efe3cc', 0.9);
    for (const [x, y, s] of [[96, 170, 0.55], [264, 170, 0.55], [62, 190, 0.85], [300, 192, 0.85], [18, 224, 1.35], [344, 226, 1.35]]) b.tree(x, y, s, '#2f7d4a', '#5fae5c');
  },
  history(b) {
    const bgs = [['#e9d3a8', '#c99a5e'], ['#e6cba6', '#b98a62'], ['#dfd2b0', '#a99a6a']];
    b.sky(...bgs[b.v % bgs.length]);
    b.glow(180, 110, 170, '#fff6dc', 0.8);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.path(`M180 130L${n(180 + Math.cos(a) * 300)} ${n(130 + Math.sin(a) * 300)}L${n(180 + Math.cos(a + 0.2) * 300)} ${n(130 + Math.sin(a + 0.2) * 300)}Z`, '#fff4d6', 0.18); }
    b.path('M96 240V120A84 84 0 0 1 264 120V240Z', '#8a5a34', 0.28);
    b.path('M112 240V122A68 68 0 0 1 248 122V240Z', '#f6e6c4', 0.5);
    for (const x of [70, 274]) { b.rect(x, 110, 16, 130, '#9a6a40', 0, 0.45); b.rect(x - 5, 104, 26, 9, '#9a6a40', 2, 0.5); }
    b.rect(0, 196, W, 44, b.lin(['#7a4a2c', '#4e2c1c']));
    b.ell(180, 200, 110, 10, '#2a160c', 0.35);
    const cols = ['#8c2f2a', '#2f5d50', '#b5762a', '#34476e'];
    const off = b.v % 4;
    [[112, 176, 136, 22], [124, 156, 116, 20], [116, 138, 122, 18]].forEach(([x, y, w, h], i) => {
      const c = cols[(i + off) % 4], dx = b.v ? b.between(-8, 8) : 0;
      b.rect(x + dx, y, w, h, c, 4); b.rect(x + dx + w - 16, y + 3, 14, h - 6, '#f7ecd2', 2);
      b.rect(x + dx + 14, y, 5, h, '#e8c27a'); b.rect(x + dx + 24, y, 2, h, '#e8c27a'); b.rect(x + dx + 44, y + h / 2 - 2, 40, 4, '#e8c27a', 2, 0.8);
      b.rect(x + dx, y, w, 4, '#fff', 2, 0.12);
    });
    b.group('translate(272 198)', () => {
      b.path('M-16 0V-18Q-16 -24 -8 -26V-32H8V-26Q16 -24 16 -18V0Z', '#2c2433'); b.rect(-10, -18, 5, 14, '#fff', 2, 0.2);
      b.path('M0 -30C4 -70 20 -104 52 -124C50 -92 34 -60 6 -38Z', '#fffaf0'); b.line('M0 -28C10 -66 26 -96 48 -120', '#b08a5a', 1.8);
    });
    b.group('translate(88 198)', () => {
      b.glow(0, -62, 46, '#ffcf6a', 0.7); b.rect(-14, -6, 28, 6, '#c99a3e', 3); b.rect(-7, -50, 14, 46, '#fbf1dc', 2);
      b.path('M0 -74C8 -62 8 -54 0 -52C-8 -54 -8 -62 0 -74Z', '#ffb43a'); b.path('M0 -64C3 -59 3 -55 0 -54C-3 -55 -3 -59 0 -64Z', '#fff3c4');
    });
  },
  sports(b) {
    const skies = [['#0f2a55', '#1d4a8a', '#4a7fc0'], ['#16264f', '#3b4f9a', '#e08a5a'], ['#0d3350', '#1f6a8f', '#7fb6c9']];
    b.sky(...skies[b.v % skies.length]);
    for (const x of [78, 282]) {
      b.path(`M${x} 70L${x - 90} 220H${x + 90}Z`, b.lin([['#fff6d8', 0.35], ['#fff6d8', 0]]));
      b.rect(x - 2, 70, 4, 80, '#0b1a36'); b.glow(x, 66, 40, '#fff6d8', 0.7);
      b.rect(x - 20, 56, 40, 20, '#0b1a36', 3);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) b.circ(x - 13.5 + i * 9, 62 + j * 8, 3, '#fffbe8');
    }
    b.path('M0 150Q180 112 360 150V200H0Z', '#132a52');
    for (let i = 0; i < 150; i++) { const x = b.between(0, W), top = 150 - 19 * (1 - ((x - 180) / 180) ** 2); b.circ(x, b.between(top + 4, 186), 2.4, b.pick(['#ff7a1a', '#ff9a3c', '#ff7a1a', '#f4f4f4', '#3f6fc0']), 0.9); }
    b.path('M0 184Q180 170 360 184V240H0Z', b.lin(['#3fae5a', '#1f7a3e']));
    for (let i = -4; i <= 4; i++) b.line(`M${180 + i * 34} 180L${180 + i * 80} 244`, '#fff', 2.5, 0.55);
    b.line('M180 196V150M146 150H214M146 150V96M214 150V96', '#ffd23f', 5);
    const left = b.v % 2 === 1;
    b.group(`translate(${left ? 108 : 252} ${b.v ? n(b.between(104, 118)) : 112}) rotate(${left ? 24 : -28}) scale(.85)`, () => {
      b.path('M-30 0Q0 -26 30 0Q0 26 -30 0Z', '#8a4a22'); b.path('M-30 0Q0 12 30 0Q0 26 -30 0Z', '#5e2f14', 0.6);
      b.line('M-19 -7Q-15 0 -19 7M19 -7Q15 0 19 7', '#fff', 3); b.line('M-10 -3H10M-6 -6V0M-2 -6V0M2 -6V0M6 -6V0', '#fff', 2);
    });
  },
  events(b) {
    const skies = [['#3b2a7a', '#a8457e', '#f59a5a'], ['#1f3f7a', '#7a4f9a', '#f7a65a'], ['#5a2a6a', '#d0506a', '#ffb85a']];
    b.sky(...skies[b.v % skies.length]);
    b.stars(18, 80);
    const burst = (x: number, y: number, r: number, c: string) => {
      b.glow(x, y, r * 1.4, c, 0.35);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a); b.line(`M${n(x + cs * r * 0.35)} ${n(y + sn * r * 0.35)}L${n(x + cs * r * 0.85)} ${n(y + sn * r * 0.85)}`, c, 2.4, 0.9); b.circ(x + cs * r, y + sn * r, 2.2, c); }
    };
    const j = b.v ? b.between(-20, 20) : 0;
    burst(150 + j, 92, 40, '#ffd66b'); burst(236 + j, 78, 26, '#ff9ec4'); burst(92 + j, 122, 18, '#9fe3ff');
    const tent = (x: number, y: number, w: number, c: string) => {
      const h = w * 0.55;
      b.rect(x - w / 2, y - h * 0.6, w, h * 0.6, '#fff4e4');
      for (let i = 0; i < 6; i += 2) b.rect(x - w / 2 + (i * w) / 6, y - h * 0.6, w / 6, h * 0.6, c);
      b.path(`M${n(x - w * 0.14)} ${y}V${n(y - h * 0.3)}Q${x} ${n(y - h * 0.5)} ${n(x + w * 0.14)} ${n(y - h * 0.3)}V${y}Z`, '#5a2a4a');
      for (let i = 0; i < 6; i++) { const x0 = x - w * 0.58 + (i * w * 1.16) / 6, x1 = x0 + (w * 1.16) / 6; b.path(`M${x} ${n(y - h * 1.35)}L${n(x0)} ${n(y - h * 0.6)}H${n(x1)}Z`, i % 2 ? '#fff4e4' : c); }
      b.line(`M${x} ${n(y - h * 1.35)}v-14`, '#5a2a4a', 2); b.path(`M${x} ${n(y - h * 1.35 - 14)}l12 4l-12 4Z`, '#ffd66b');
    };
    tent(92, 206, 80, '#e8553f'); tent(272, 206, 76, '#3f7fd0'); tent(182, 212, 108, '#f0a020');
    b.rect(0, 206, W, 34, b.lin(['#4a2350', '#2a1438']));
    for (let i = 0; i < 22; i++) { const x = i * 17 + b.between(0, 8), y = b.between(214, 226); b.circ(x, y, 6, '#22102e'); b.rect(x - 9, y + 6, 18, 30, '#22102e', 8); }
  },
  food(b) {
    const bgs = [['#f6b26b', '#e8704a'], ['#f4c66a', '#e58a3a'], ['#f2a08a', '#d65a5a']];
    b.sky(...bgs[b.v % bgs.length]);
    b.glow(180, 100, 160, '#fff3d6', 0.7);
    for (let i = 0; i < 12; i++) b.rect(i * 32, 0, 16, 170, '#fff', 0, 0.07);
    b.rect(0, 168, W, 72, b.lin(['#8a4a32', '#5a2c22'])); b.rect(0, 168, W, 5, '#b06a48');
    b.ell(176, 196, 96, 12, '#2a120c', 0.35);
    const kind = b.v % 3;
    const steam = (x: number, y: number) => { for (const dx of [-22, 0, 22]) b.line(`M${x + dx} ${y}c-10 -12 10 -18 0 -30c-8 -10 6 -16 2 -24`, '#fff', 5, 0.6); };
    if (kind === 1) {
      b.ell(166, 186, 98, 30, '#f7efe2'); b.ell(166, 180, 88, 26, '#d98a3a'); b.ell(166, 177, 76, 21, '#f6c453');
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 20 + (i % 3) * 20; b.ell(166 + Math.cos(a) * r, 177 + Math.sin(a) * r * 0.24, 9, 4, '#c8402e'); }
      for (let i = 0; i < 6; i++) b.ell(116 + i * 20, 172 + (i % 2) * 10, 5, 2.5, '#4f8a3a');
      steam(166, 146);
    } else if (kind === 2) {
      b.ell(180, 192, 92, 16, '#f7efe2');
      b.path('M118 176H242Q242 192 226 192H134Q118 192 118 176Z', '#d98a3a');
      b.rect(114, 160, 132, 18, '#6a3420', 9); b.path('M116 158H244L226 172L210 162L160 162L146 172Z', '#ffc93c');
      b.rect(118, 150, 124, 10, '#d8402e', 5); b.path('M110 150q10 -12 20 0t20 0t20 0t20 0t20 0t20 0t20 0v6H110Z', '#6fb04a');
      b.path('M116 146Q116 96 180 96Q244 96 244 146Z', b.lin(['#f0a850', '#c8702a']));
      for (const [x, y] of [[150, 120], [172, 110], [196, 116], [214, 128], [160, 134], [186, 128]]) b.ell(x, y, 4, 2.2, '#fff1d0');
    } else {
      steam(176, 112);
      b.line('M196 140L262 70M206 142L276 84', '#6a3420', 5);
      b.path('M104 140Q176 108 248 140Z', '#f6d27a');
      for (let i = 0; i < 7; i++) b.line(`M${116 + i * 18} 140q6 -14 14 -8`, '#e0a84a', 3);
      b.ell(150, 132, 14, 9, '#fff'); b.circ(150, 132, 5.5, '#f5a020');
      b.ell(196, 130, 12, 6, '#5fa04a'); b.ell(208, 135, 9, 5, '#4a8a3a');
      b.path('M96 140H256Q250 190 200 196H152Q102 190 96 140Z', b.lin(['#ffffff', '#e6d6c8']));
      b.path('M100 152H252L250 160H102Z', '#2f5d8a');
      for (let i = 0; i < 8; i++) b.circ(122 + i * 15.5, 172, 3, '#d9483b');
      b.rect(150, 194, 52, 7, '#d8c4b4', 3);
    }
    b.group('translate(292 200)', () => { b.path('M-18 -56H18L13 0H-13Z', '#fff6ea'); b.path('M-16 -40H16L14.5 -22H-14.5Z', '#2f7d6a'); b.rect(-21, -64, 42, 10, '#3a2a2a', 4); });
  },
  night(b) {
    const skies = [['#120c34', '#2e1a66', '#7a2f8a'], ['#0a1434', '#1f2a6a', '#5a3a9a'], ['#1a0c30', '#4a1a5e', '#a03a7a']];
    b.sky(...skies[b.v % skies.length]);
    b.stars(46, 140);
    const mx = b.v ? b.between(110, 250) : 226;
    b.glow(mx, 78, 70, '#ffe9b0', 0.4);
    b.path(`M${n(mx + 8)} 54a26 26 0 1 0 18 38a22 22 0 0 1 -18 -38Z`, '#fff0c0');
    for (let x = -10; x < W;) { const w = b.between(26, 50), h = b.between(50, 120); b.rect(x, 220 - h, w, h + 20, '#2a1a5a'); for (let y = 228 - h; y < 200; y += 12) for (let k = x + 6; k < x + w - 8; k += 10) if (b.r() < 0.3) b.rect(k, y, 5, 6, '#ffd98a', 1, 0.55); x += w + 2; }
    const fronts: [number, number, number, string][] = [[-10, 110, 70, '#ff5fa8'], [100, 150, 92, '#5fe3ff'], [250, 120, 76, '#ffc94a']];
    for (const [x, w, h, c] of fronts) {
      b.rect(x, 240 - h - 20, w, h + 20, '#160f33'); b.rect(x, 240 - h - 20, w, 5, '#3a2a70');
      const y = 240 - h - 6;
      b.glow(x + w / 2, y + 10, w * 0.55, c, 0.35);
      b.add(`<rect x="${x + 22}" y="${y}" width="${w - 44}" height="20" rx="10" fill="none" stroke="${c}" stroke-width="3"/>`);
      b.line(`M${x + 34} ${y + 10}h${w - 68}`, c, 3, 0.8);
      b.rect(x + 14, y + 32, w - 28, 60, b.lin(['#ffcf7a', '#e07a4a']), 3, 0.85);
      for (let k = x + 14 + (w - 28) / 3; k < x + w - 20; k += (w - 28) / 3) b.rect(k - 1.5, y + 32, 3, 60, '#160f33');
    }
    let d = 'M-10 120'; d += 'Q90 160 180 124T370 118'; b.line(d, '#0a0620', 1.5);
    for (let i = 0; i < 18; i++) { const t = (i + 0.5) / 18, x = -10 + t * 380, u = (t * 2) % 1, y = (t < 0.5 ? 120 + 4 * u : 124 - 6 * u) + Math.sin(u * Math.PI) * 18; b.circ(x, y, 6, '#ffd98a', 0.25); b.circ(x, y, 2.4, '#fff0c0'); }
  },
  sound(b) {
    const skies = [['#0e6a78', '#1fa39a', '#9fe0c4'], ['#14507a', '#2a8fa8', '#a8dce0'], ['#1a6a5a', '#3aa88a', '#c4e8b0']];
    b.sky(...skies[b.v % skies.length]);
    for (let i = 1; i < 7; i++) b.add(`<circle cx="180" cy="124" r="${i * 30}" fill="none" stroke="#fff" stroke-width="2" opacity="${n(0.32 - i * 0.04)}"/>`);
    b.glow(180, 124, 90, '#fff6c8', 0.5);
    for (let i = 0; i < 36; i++) { const x = i * 10 + 2, h = 8 + Math.abs(Math.sin(i * 0.5 + b.v)) * 34 * (0.5 + b.r() * 0.6); b.rect(x, 240 - h, 6, h + 6, '#fff', 3, 0.28); }
    if (b.v % 2) {
      b.circ(180, 124, 62, '#1c2430'); for (const r of [54, 46, 38]) b.add(`<circle cx="180" cy="124" r="${r}" fill="none" stroke="#fff" stroke-width="1" opacity=".12"/>`);
      b.line('M136 100A50 50 0 0 1 166 76', '#fff', 4, 0.25); b.circ(180, 124, 22, '#ff8a4a'); b.circ(180, 124, 4, '#1c2430');
    } else {
      b.group('translate(180 128) rotate(-10)', () => {
        b.rect(-5, -62, 10, 14, '#b07a1a', 4);
        b.path('M-46 30C-34 20 -32 0 -30 -18C-28 -44 -14 -52 0 -52C14 -52 28 -44 30 -18C32 0 34 20 46 30Z', b.lin(['#ffe08a', '#f0b23a', '#c8841a'], 1, 0.4));
        b.line('M-18 -32C-21 -14 -21 4 -28 20', '#fff6d0', 5, 0.6);
        b.rect(-50, 26, 100, 12, '#d8962a', 6); b.circ(0, 46, 10, '#b07a1a');
      });
    }
    const note = (x: number, y: number, s: number, r: number) => b.group(`translate(${n(x)} ${n(y)}) rotate(${r}) scale(${s})`, () => { b.ell(0, 0, 9, 7, '#fff'); b.ell(26, -6, 9, 7, '#fff'); b.line('M8 0V-34L34 -40V-6', '#fff', 4); b.path('M8 -34L34 -40V-32L8 -26Z', '#fff'); });
    note(70, 150, 0.9, -12); note(268, 112, 0.8, 10); note(262, 200, 0.6, -6);
  },
  talk(b) {
    const skies = [['#5a4ad8', '#8a6cf0', '#c9a8ff'], ['#3f5ad8', '#6f8af0', '#b8c8ff'], ['#7a4ad0', '#b06ae0', '#f0b0e0']];
    b.sky(...skies[b.v % skies.length]);
    b.glow(120, 70, 140, '#fff', 0.35);
    for (let i = 0; i < 9; i++) b.circ(b.between(0, W), b.between(0, H), b.between(10, 40), '#fff', 0.07);
    const bubble = (x: number, y: number, w: number, h: number, c: string, left: boolean) => {
      b.rect(x, y + 6, w, h, '#2a1a7a', 26, 0.18);
      b.rect(x, y, w, h, c, 26);
      b.path(left ? `M${x + 24} ${y + h - 6}L${x + 14} ${y + h + 18}L${x + 50} ${y + h - 4}Z` : `M${x + w - 24} ${y + h - 6}L${x + w - 14} ${y + h + 18}L${x + w - 50} ${y + h - 4}Z`, c);
    };
    const accent = ['#ffb84a', '#ff8aa8', '#6fe0c0'][b.v % 3];
    bubble(78, 62, 150, 84, '#ffffff', true);
    for (let i = 0; i < 3; i++) b.circ(121 + i * 32, 104, 10, '#6a5ae0', 1 - i * 0.25);
    bubble(170, 124, 120, 70, accent, false);
    b.rect(194, 148, 72, 8, '#fff', 4, 0.95); b.rect(194, 164, 46, 8, '#fff', 4, 0.8);
    b.spark(262, 82, 14); b.spark(284, 108, 7, '#fff', 0.8); b.spark(96, 190, 9, '#fff', 0.8);
  },
  seasons(b) {
    const S = [
      { sky: ['#f2a65a', '#f8cf8a', '#fdecc8'], far: '#d98a4a', near: '#b8602e', t: ['#e0602a', '#f5a03a'], t2: ['#c8402a', '#e8803a'], bits: '#ffcf5a' },
      { sky: ['#8fb8e0', '#c4dcf0', '#f0f6fc'], far: '#d8e6f4', near: '#ffffff', t: ['#3f6f6a', '#6a9a90'], t2: ['#2f5a5a', '#5a8a84'], bits: '#ffffff' },
      { sky: ['#8fc8f0', '#c8e4f8', '#fdeef4'], far: '#a8d49a', near: '#6fb86a', t: ['#f0a0c0', '#ffd0e0'], t2: ['#e88ab0', '#fcc0d8'], bits: '#ffc0d8' },
      { sky: ['#4aa8e8', '#8fd0f4', '#e0f4fc'], far: '#8cc860', near: '#5aa84a', t: ['#3f8f3a', '#7cc05a'], t2: ['#2f7a3a', '#6ab04a'], bits: '#e8f8c8' },
    ][b.v % 4];
    b.sky(...S.sky);
    b.glow(240, 84, 90, '#fff', 0.7); b.circ(240, 84, 26, '#fffbe8');
    b.path('M0 160Q100 120 200 150T360 136V240H0Z', S.far);
    b.tree(250, 168, 0.6, S.t2[0], S.t2[1]); b.tree(290, 164, 0.5, S.t[0], S.t[1]);
    b.path('M0 186Q120 160 220 184T360 176V240H0Z', S.near);
    b.path('M200 176C170 196 230 210 170 240H230C270 210 200 198 212 177Z', b.v % 4 === 1 ? '#c8d8ea' : '#f6e6c8', 0.85);
    b.tree(118, 200, 1.45, S.t[0], S.t[1]); b.tree(62, 206, 0.9, S.t2[0], S.t2[1]);
    for (let i = 0; i < 26; i++) { const x = b.between(20, 340), y = b.between(40, 230); if (b.v % 4 === 1) b.circ(x, y, b.between(1.5, 3.5), S.bits, 0.9); else b.add(`<ellipse cx="${n(x)}" cy="${n(y)}" rx="5" ry="2.6" fill="${i % 2 ? S.bits : S.t[1]}" transform="rotate(${Math.round(b.between(0, 180))} ${n(x)} ${n(y)})"/>`); }
  },
  daily(b) {
    const skies = [['#6a9cc0', '#a8c8dc', '#f4e6d4'], ['#7a8cc0', '#b8b8dc', '#f8dcc8'], ['#5aa0b0', '#a8d0cc', '#f4ecd0']];
    b.sky(...skies[b.v % skies.length]);
    b.glow(110, 90, 80, '#fff6dc', 0.8); b.circ(110, 90, 20, '#fff6dc');
    b.cloud(250, 70, 0.7, '#fff', 0.7);
    const walls = ['#c8705a', '#e0b080', '#8aa0b8', '#d89a6a', '#a8b89a'];
    let x = -10, i = b.v;
    while (x < W) { const w = b.between(44, 70), h = b.between(60, 100), c = walls[i++ % walls.length]; b.rect(x, 176 - h, w, h, c); b.rect(x - 2, 176 - h - 5, w + 4, 7, '#5a4a50', 2); for (let y = 186 - h; y < 140; y += 20) for (let k = x + 8; k < x + w - 12; k += 16) b.rect(k, y, 9, 12, '#fff4dc', 1.5, 0.85); b.rect(x + 6, 150, w - 12, 8, walls[(i + 2) % 5], 3); b.rect(x + 10, 158, w - 20, 18, '#4a4a5a', 0, 0.6); x += w; }
    b.rect(0, 176, W, 10, '#d8d0c4'); b.rect(0, 186, W, 54, b.lin(['#5a6478', '#3a4254']));
    for (let k = 0; k < 8; k++) b.rect(k * 50 + 10, 222, 26, 4, '#f4e6c0', 2, 0.7);
    b.group('translate(180 196)', () => {
      b.ell(0, 14, 64, 5, '#000', 0.25);
      for (const k of [-38, 38]) { b.add(`<circle cx="${k}" cy="-12" r="24" fill="none" stroke="#1f2633" stroke-width="5"/>`); b.circ(k, -12, 3, '#e8e8e8'); }
      b.line('M-38 -12L-14 -44H26L-2 -12ZM-2 -12L-18 -54M26 -44L38 -12M26 -44L22 -58H34', '#ff7a2a', 5);
      b.line('M-28 -56H-10', '#1f2633', 6); b.line('M22 -58H36', '#1f2633', 5); b.circ(-2, -12, 6, '#e8e8e8');
    });
  },
  other(b) {
    const skies = [['#4a3ab8', '#8a5ae0', '#f0a0c0'], ['#2a5ab8', '#5a8ae0', '#a0e0e0'], ['#a83a88', '#e06a8a', '#ffc08a']];
    b.sky(...skies[b.v % skies.length]);
    b.glow(180, 130, 130, '#fff', 0.45);
    for (let i = 0; i < 16; i++) b.spark(b.between(20, 340), b.between(20, 220), b.between(2, 6), '#fff', 0.6);
    b.group('translate(180 140)', () => {
      b.path('M-86 -40Q-40 -56 0 -36Q40 -56 86 -40V50Q40 36 0 56Q-40 36 -86 50Z', '#2a1a6a', 0.35);
      b.path('M-80 -48Q-40 -62 0 -42V46Q-40 28 -80 42Z', '#fffaf2'); b.path('M80 -48Q40 -62 0 -42V46Q40 28 80 42Z', '#f0e6f4');
      for (let i = 0; i < 5; i++) { const y = -28 + i * 13; b.line(`M-64 ${y}Q-40 ${y - 8} -14 ${y + 2}`, '#b8a8d8', 3.5); b.line(`M14 ${y + 2}Q40 ${y - 8} ${i === 4 ? 44 : 64} ${y}`, '#b8a8d8', 3.5); }
      b.path('M40 -50V-10L48 -18L56 -10V-51Z', '#ff7a5a');
    });
  },
};

export function variantFor(s: Scene, name: string, text = '', months: readonly number[] = []) {
  const t = `${name} ${text}`.toLowerCase(), title = name.toLowerCase();
  if (s === 'seasons') {
    const m = Array.isArray(months) ? months.filter((q) => q >= 1 && q <= 12) : [];
    const by = m.length && m.length < 9 ? [1, 1, 2, 2, 2, 3, 3, 0, 0, 0, 0, 1][m[Math.floor(m.length / 2)] - 1]
      : /winter|snow|cold|holiday/.test(t) ? 1 : /spring|bloom|storm/.test(t) ? 2 : /summer|heat|corn sweat|july/.test(t) ? 3 : /fall|autumn|october|leaves/.test(t) ? 0 : -1;
    return by < 0 ? 0 : by + 4;
  }
  if (s === 'food') return /pizza|slice/.test(t) ? 4 : /burger|sandwich|grill|breakfast|bagel|hot dog|horseshoe/.test(t) ? 5 : /noodle|ramen|soup|pho|chinese|korean|thai|hot pot|curry|indian/.test(t) ? 3 : 0;
  if (s === 'places') return /tower|altgeld|chime/.test(title) ? 3 : /foellinger|dome|auditorium|library/.test(title) ? 6 : 0;
  if (s === 'sound') return /bell|chime|carillon/.test(t) ? 4 : /radio|music|concert|jazz|record|song|band/.test(t) ? 3 : 0;
  return 0;
}

let serial = 0;
export function cover(group: string | undefined, seed?: string, variant = 0) {
  const s = sceneOf(group), h = hash(seed ?? group ?? '');
  const b = new Brush(h, `jn${(serial++).toString(36)}x`, seed === undefined ? 0 : variant || 1 + (h % 11));
  DRAW[s](b);
  return b.svg();
}
