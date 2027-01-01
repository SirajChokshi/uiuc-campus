import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';
import type { Cook } from './tpl-fixtures-cuisine.ts';

export type Decor = 'japanese' | 'poke' | 'korean' | 'chinese' | 'sichuan' | 'thai' | 'viet' | 'indian' | 'mezze' | 'african' | 'mexican' | 'italian' | 'bbq' | 'boba';
type G = CanvasRenderingContext2D;
type Pen = Pick<Atlas, 'add'>;
const TAU = Math.PI * 2;
const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;

export const PIECES: Record<Decor, { ratio: number; tall: number; frame?: number; kinds: number; sign: [number, number];   art?: string[] }> = {
  japanese: { ratio: 0.75, tall: 1.6, frame: 0x3a2a20, kinds: 3, sign: [0x1f2c4a, 0xf2ead8], art: ['academic_ink_mountains', 'home_cranes'] },
  poke: { ratio: 0.75, tall: 1.2, frame: 0xc8a47a, kinds: 2, sign: [0x2a6a70, 0xf6f0e2], art: ['home_monstera'] },
  korean: { ratio: 0.75, tall: 1.6, frame: 0x4a3020, kinds: 3, sign: [0x2a2422, 0xf0dcb0], art: ['academic_ink_mountains'] },
  chinese: { ratio: 0.75, tall: 1.5, frame: 0x4a1c14, kinds: 3, sign: [0x7a1c14, 0xe8c060], art: ['academic_ink_mountains', 'home_cranes'] },
  sichuan: { ratio: 0.75, tall: 1.5, frame: 0x2e1a14, kinds: 3, sign: [0x2a1814, 0xe8b850], art: ['academic_ink_mountains'] },
  thai: { ratio: 0.75, tall: 1.5, frame: 0x4a2a18, kinds: 3, sign: [0x4a1e30, 0xe0b458] },
  viet: { ratio: 0.75, tall: 1.5, frame: 0x4a3424, kinds: 3, sign: [0x2e4a3a, 0xf0dca0], art: ['academic_ink_mountains'] },
  indian: { ratio: 0.75, tall: 1.5, frame: 0x4a2a18, kinds: 3, sign: [0x6a1c20, 0xe8bc60] },
  mezze: { ratio: 0.75, tall: 1.5, frame: 0x3e2c20, kinds: 3, sign: [0x1c3a66, 0xf0e4c8] },
  african: { ratio: 0.75, tall: 1.5, kinds: 2, sign: [0x3a2418, 0xe8b850] },
  mexican: { ratio: 0.75, tall: 1.2, kinds: 2, sign: [0x8a3a24, 0xf6e4b8] },
  italian: { ratio: 0.75, tall: 1.2, frame: 0x3e2a1c, kinds: 2, sign: [0x2e3a2a, 0xf0e2c0] },
  bbq: { ratio: 0.75, tall: 1.1, frame: 0x2a2420, kinds: 2, sign: [0x2a2420, 0xe8c890] },
  boba: { ratio: 0.75, tall: 1.1, frame: 0xc8a47a, kinds: 3, sign: [0x6a4a3a, 0xfbeee4] },
};

function rnd(seed: number) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const dot = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ring = (g: G, c: string, x: number, y: number, r: number, t: number) => { g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
const poly = (g: G, c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const line = (g: G, c: string, t: number, p: number[]) => { g.strokeStyle = c; g.lineWidth = t; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const oval = (g: G, c: string, x: number, y: number, rx: number, ry: number, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
function petals(g: G, c: string, x: number, y: number, n: number, r0: number, r1: number, wide: number, turn = 0) {
  g.fillStyle = c;
  for (let i = 0; i < n; i++) {
    g.save(); g.translate(x, y); g.rotate(turn + (i / n) * TAU);
    g.beginPath(); g.moveTo(r0, 0); g.quadraticCurveTo((r0 + r1) / 2, wide, r1, 0); g.quadraticCurveTo((r0 + r1) / 2, -wide, r0, 0); g.fill();
    g.restore();
  }
}
function star(g: G, c: string, x: number, y: number, r: number, n = 8, inner = 0.62) {
  const p: number[] = [];
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, q = i % 2 ? r * inner : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  poly(g, c, p);
}
function mandala(g: G, x: number, y: number, r: number, c: string[]) {
  dot(g, c[0], x, y, r);
  petals(g, c[1], x, y, 24, r * 0.7, r * 0.98, r * 0.12);
  dot(g, c[2], x, y, r * 0.74);
  petals(g, c[3], x, y, 16, r * 0.42, r * 0.72, r * 0.17);
  petals(g, c[1], x, y, 16, r * 0.48, r * 0.62, r * 0.06);
  dot(g, c[0], x, y, r * 0.46);
  petals(g, c[1], x, y, 12, r * 0.2, r * 0.45, r * 0.13, 0.2);
  dot(g, c[2], x, y, r * 0.22);
  petals(g, c[3], x, y, 8, 0, r * 0.2, r * 0.08);
  dot(g, c[1], x, y, r * 0.06);
  for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * TAU; dot(g, c[3], x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, r * 0.025); }
}
function arch(g: G, x0: number, x1: number, top: number, spring: number, foot: number, lobes = 5) {
  const m = (x0 + x1) / 2, hw = (x1 - x0) / 2, rise = spring - top;
  const at = (s: number, k: number): [number, number] => { const a = (k * Math.PI) / 2; return [m + s * hw * Math.cos(a) * (1 - 0.12 * k), spring - rise * Math.pow(Math.sin(a), 1.25)]; };
  g.beginPath(); g.moveTo(x0, foot); g.lineTo(x0, spring);
  const lobe = (s: number, a: number, b: number) => {
    const [ax, ay] = at(s, a), [bx, by] = at(s, b), mx = (ax + bx) / 2, my = (ay + by) / 2, l = Math.hypot(bx - ax, by - ay);
    const ox = mx - m, oy = my - spring, ol = Math.hypot(ox, oy) || 1;
    g.quadraticCurveTo(mx + (ox / ol) * l * 0.75, my + (oy / ol) * l * 0.75, bx, by);
  };
  for (let i = 0; i < lobes; i++) lobe(-1, i / lobes, (i + 1) / lobes);
  for (let i = lobes; i > 0; i--) lobe(1, i / lobes, (i - 1) / lobes);
  g.lineTo(x1, foot); g.closePath();
}
function within(g: G, path: () => void, c: string, edge: string, t: number, inside: () => void) {
  path(); g.fillStyle = c; g.fill();
  g.save(); path(); g.clip(); inside(); g.restore();
  path(); g.strokeStyle = edge; g.lineWidth = t; g.stroke();
}
function border(g: G, w: number, h: number, c: string, d: string, t = 14) {
  g.strokeStyle = c; g.lineWidth = t; g.strokeRect(t / 2, t / 2, w - t, h - t);
  for (let x = t / 2; x < w; x += t * 1.3) { dot(g, d, x, t / 2, t * 0.22); dot(g, d, x, h - t / 2, t * 0.22); }
  for (let y = t / 2; y < h; y += t * 1.3) { dot(g, d, t / 2, y, t * 0.22); dot(g, d, w - t / 2, y, t * 0.22); }
}
function jali(g: G, w: number, h: number, c: string, s = 28) {
  for (let y = 0; y < h + s; y += s) for (let x = 0; x < w + s; x += s) {
    g.strokeStyle = c; g.lineWidth = 3;
    for (const o of [0, Math.PI / 4]) { g.beginPath(); for (let i = 0; i <= 4; i++) { const a = o + (i / 4) * TAU; g.lineTo(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5); } g.stroke(); }
    dot(g, c, x, y, 3);
  }
}
function lotus(g: G, x: number, y: number, s: number, a: string, b: string) {
  g.save(); g.translate(x, y); g.scale(s, s);
  for (const [c, k, n] of [[a, 1, 7], [b, 0.72, 5]] as [string, number, number][]) for (let i = 0; i < n; i++) {
    g.save(); g.rotate(((i / (n - 1)) - 0.5) * 2.6 * k);
    g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(26 * k, -40 * k, 0, -80 * k); g.quadraticCurveTo(-26 * k, -40 * k, 0, 0); g.fill();
    g.strokeStyle = 'rgba(90,30,30,0.5)'; g.lineWidth = 1.5; g.stroke();
    g.restore();
  }
  g.restore();
}

function indian(g: G, w: number, h: number, k: number) {
  const gold = '#d9a441', red = '#7c1f24', teal = '#1d5658', cream = '#ecd9b4', saffron = '#d9782a';
  if (k === 0) {
    fill(g, cream, 0, 0, w, h);
    for (const x of [44, w - 44]) { petals(g, red, x, 48, 8, 4, 20, 8); dot(g, gold, x, 48, 5); }
    within(g, () => arch(g, 40, w - 40, 52, 170, h - 28), '#3a1c12', gold, 8, () => jali(g, w, h, '#b98a45'));
    fill(g, gold, 28, h - 30, w - 56, 10);
  } else if (k === 1) {
    fill(g, red, 0, 0, w, h);
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) mandala(g, x, y, 78, [red, gold, teal, saffron]);
    mandala(g, w / 2, h / 2, 104, [teal, gold, red, saffron]);
    border(g, w, h, '#4a1418', gold);
  } else {
    fill(g, '#c98a3e', 0, 0, w, h);
    for (const x of [42, w - 42]) { petals(g, cream, x, 46, 8, 4, 18, 8); dot(g, red, x, 46, 5); }
    within(g, () => arch(g, 36, w - 36, 50, 165, h - 26), teal, gold, 7, () => {
      fill(g, '#173f48', 0, h - 80, w, 100);
      for (let i = 0; i < 5; i++) oval(g, '#4a7a4a', 50 + i * 40, h - 62 + (i % 2) * 14, 22, 7);
      line(g, '#6a9a5a', 5, [w / 2, h - 70, w / 2, 200]); line(g, '#6a9a5a', 4, [w / 2 - 40, h - 66, w / 2 - 44, 236]); line(g, '#6a9a5a', 4, [w / 2 + 40, h - 66, w / 2 + 44, 236]);
      lotus(g, w / 2, 206, 0.85, '#d8788a', '#f0b8b8');
      lotus(g, w / 2 - 44, 240, 0.45, '#d8788a', '#f0b8b8'); lotus(g, w / 2 + 44, 240, 0.45, '#d8788a', '#f0b8b8');
      petals(g, gold, w / 2, 108, 12, 5, 20, 7); dot(g, saffron, w / 2, 108, 7);
    });
  }
}

function mezze(g: G, w: number, h: number, k: number) {
  const blue = '#1f4a8a', sky = '#3f8fa8', cream = '#efe6d2', ochre = '#c98a3a', dark = '#16305a';
  const tiles = (s: number, a: string, b: string, c: string) => {
    for (let y = 0; y < h + s; y += s) for (let x = 0; x < w + s; x += s) {
      star(g, a, x, y, s * 0.5, 8, 0.7); star(g, b, x, y, s * 0.28, 8, 0.7); dot(g, c, x, y, s * 0.08);
      poly(g, c, [x + s / 2, y + s * 0.38, x + s * 0.62, y + s / 2, x + s / 2, y + s * 0.62, x + s * 0.38, y + s / 2]);
    }
  };
  if (k === 0) {
    fill(g, cream, 0, 0, w, h); tiles(64, blue, cream, ochre); border(g, w, h, dark, cream);
  } else if (k === 1) {
    fill(g, '#d8c3a0', 0, 0, w, h);
    for (let i = 0; i < 14; i++) { const a = Math.PI * (0.85 + (i / 13) * 1.3); line(g, i % 2 ? '#9a4a30' : cream, 22, [w / 2 + Math.cos(a) * 80, 140 + Math.sin(a) * 80, w / 2 + Math.cos(a) * 104, 140 + Math.sin(a) * 104]); }
    within(g, () => { g.beginPath(); g.moveTo(60, h - 24); g.lineTo(60, 176); g.arc(w / 2, 140, 78, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(w - 60, h - 24); g.closePath(); }, '#2e2018', ochre, 6, () => jali(g, w, h, '#c79a58', 24));
  } else {
    fill(g, dark, 0, 0, w, h);
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { star(g, sky, x, y, 90, 12, 0.75); star(g, dark, x, y, 60, 12, 0.75); }
    star(g, ochre, w / 2, h / 2, 112, 16, 0.82); star(g, cream, w / 2, h / 2, 96, 16, 0.8); star(g, blue, w / 2, h / 2, 80, 8, 0.7);
    star(g, sky, w / 2, h / 2, 56, 8, 0.7); star(g, cream, w / 2, h / 2, 34, 8, 0.65); dot(g, ochre, w / 2, h / 2, 12);
    border(g, w, h, ochre, dark);
  }
}

function african(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    const c = ['#d9a02a', '#2c6a3a', '#a8322a', '#1e1a16', '#e8dcc0'];
    const s = w / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) {
      const x = i * s, y = j * (h / 6), bh = h / 6, m = (i + j) % 3;
      fill(g, c[m === 0 ? 0 : m === 1 ? 1 : 2], x, y, s, bh);
      if (m === 0) for (let q = 0; q < 4; q++) fill(g, c[3], x, y + 6 + q * 14, s, 5);
      else if (m === 1) { poly(g, c[0], [x + s / 2, y + 6, x + s - 8, y + bh / 2, x + s / 2, y + bh - 6, x + 8, y + bh / 2]); dot(g, c[2], x + s / 2, y + bh / 2, 8); }
      else for (let q = 0; q < 3; q++) poly(g, c[4], [x + q * 21, y + bh - 8, x + q * 21 + 10, y + 10, x + q * 21 + 21, y + bh - 8]);
    }
  } else if (k === 1) {
    const ink = '#3a2418', pale = '#e6d8bc';
    fill(g, ink, 0, 0, w, h);
    for (let j = 0; j < 8; j++) {
      const y = j * (h / 8), bh = h / 8;
      line(g, pale, 3, [0, y + 2, w, y + 2]);
      for (let x = 0; x < w; x += 32) {
        if (j % 4 === 0) line(g, pale, 3, [x, y + bh - 8, x + 16, y + 10, x + 32, y + bh - 8]);
        else if (j % 4 === 1) { dot(g, pale, x + 8, y + 15, 3); dot(g, pale, x + 24, y + 29, 3); }
        else if (j % 4 === 2) { line(g, pale, 3, [x + 8, y + 12, x + 24, y + 32]); line(g, pale, 3, [x + 24, y + 12, x + 8, y + 32]); }
        else ring(g, pale, x + 16, y + bh / 2, 10, 3);
      }
    }
  }
}

function chinese(g: G, w: number, h: number, k: number) {
  const red = '#8e2219', gold = '#d4a64a', paper = '#eadcc0';
  if (k === 0) {
    fill(g, paper, 0, 0, w, h);
    for (let y = 16; y < h - 40; y += 56) for (let x = 16; x < w - 40; x += 56) {
      g.strokeStyle = red; g.lineWidth = 6; g.strokeRect(x, y, 56, 56); g.lineWidth = 4; g.strokeRect(x + 14, y + 14, 28, 28);
      line(g, red, 4, [x + 28, y, x + 28, y + 14]); line(g, red, 4, [x + 28, y + 42, x + 28, y + 56]); line(g, red, 4, [x, y + 28, x + 14, y + 28]); line(g, red, 4, [x + 42, y + 28, x + 56, y + 28]);
    }
    g.strokeStyle = red; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
  } else if (k === 1) {
    fill(g, red, 0, 0, w, h);
    g.strokeStyle = gold; g.lineWidth = 5; g.strokeRect(16, 16, w - 32, h - 32);
    dot(g, gold, w / 2, h / 2, 92); dot(g, red, w / 2, h / 2, 84);
    petals(g, gold, w / 2, h / 2, 12, 20, 76, 22); dot(g, red, w / 2, h / 2, 40); petals(g, gold, w / 2, h / 2, 8, 6, 36, 16); dot(g, red, w / 2, h / 2, 9);
    for (const [x, y] of [[44, 44], [w - 44, 44], [44, h - 44], [w - 44, h - 44]]) { g.strokeRect(x - 12, y - 12, 24, 24); g.strokeRect(x - 5, y - 5, 10, 10); }
  } else {
    fill(g, paper, 0, 0, w, h);
    dot(g, '#b8322a', 180, 80, 30);
    const r = rnd(9), pts = [30, 320, 70, 250, 90, 200, 140, 160, 170, 110];
    line(g, '#3a2a22', 10, pts); line(g, '#3a2a22', 5, [90, 200, 60, 140, 70, 100]); line(g, '#3a2a22', 5, [140, 160, 200, 170, 220, 150]);
    for (const [x, y] of [[70, 250], [90, 200], [140, 160], [170, 110], [60, 140], [70, 100], [200, 170], [220, 150], [115, 180]]) for (let i = 0; i < 3; i++) {
      const px = x + (r() - 0.5) * 36, py = y + (r() - 0.5) * 36; petals(g, '#c83a4a', px, py, 5, 0, 12, 9); dot(g, gold, px, py, 2.5);
    }
    g.strokeStyle = '#6a7a6a'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
  }
}

function mexican(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    const c = ['#c8326a', '#f0a02a', '#2a8a8a', '#e8dcc0', '#6a2a7a', '#d84a2a', '#3a7a3a'];
    let y = 0, i = 0;
    while (y < h) {
      const t = [26, 8, 14, 6, 20, 10][i % 6]; fill(g, c[i % c.length], 0, y, w, t + 1);
      if (t >= 20) for (let x = 0; x < w; x += 24) poly(g, '#f4e6c8', [x + 12, y + 3, x + 20, y + t / 2, x + 12, y + t - 3, x + 4, y + t / 2]);
      y += t; i++;
    }
  } else if (k === 1) {
    fill(g, '#f2ead8', 0, 0, w, h);
    for (let y = 0; y < h; y += 86) for (let x = 0; x < w; x += 86) {
      for (const [a, b] of [[0, 0], [86, 0], [0, 86], [86, 86]]) { dot(g, '#1f4a9a', x + a, y + b, 24); dot(g, '#e8a82a', x + a, y + b, 10); }
      petals(g, '#1f4a9a', x + 43, y + 43, 8, 6, 30, 11); petals(g, '#d8642a', x + 43, y + 43, 4, 4, 20, 10, 0.4); dot(g, '#e8a82a', x + 43, y + 43, 7);
      g.strokeStyle = '#cfc4ac'; g.lineWidth = 2; g.strokeRect(x, y, 86, 86);
    }
  }
}

function boba(g: G, w: number, h: number, k: number) {
  const [bg, tea, top, word] = [['#f3d9cf', '#c89a70', '#e8c8a8', 'MILK TEA'], ['#d8e6cf', '#8aa860', '#c8d8a8', 'MATCHA'], ['#f6e6b8', '#e8a040', '#f4cc80', 'MANGO']][k];
  fill(g, bg, 0, 0, w, h);
  dot(g, 'rgba(255,255,255,0.55)', w / 2, 150, 100);
  g.save(); g.translate(w / 2, 160);
  line(g, '#3a2a24', 12, [10, -60, 34, -130]);
  poly(g, tea, [-52, -60, 52, -60, 38, 90, -38, 90]);
  poly(g, top, [-52, -60, 52, -60, 49, -30, -49, -30]);
  for (let i = 0; i < 12; i++) dot(g, '#2a1a14', -27 + (i % 4) * 18 + (Math.floor(i / 4) % 2) * 5, 78 - Math.floor(i / 4) * 16, 8);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(0, -62, 50, 30, 0, Math.PI, 0); g.fill();
  fill(g, '#ffffff', -58, -68, 116, 10);
  dot(g, '#3a2a24', -14, -4, 5); dot(g, '#3a2a24', 14, -4, 5);
  g.strokeStyle = '#3a2a24'; g.lineWidth = 3; g.beginPath(); g.arc(0, 2, 8, 0.2, Math.PI - 0.2); g.stroke();
  oval(g, 'rgba(230,120,120,0.6)', -26, 6, 7, 4); oval(g, 'rgba(230,120,120,0.6)', 26, 6, 7, 4);
  g.restore();
  g.fillStyle = '#5a3a2a'; g.font = '700 30px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, w / 2, 300, w - 40);
}
function words(g: G, s: string, c: string, x: number, y: number, size: number, most: number, face = SANS, weight = 700) {
  g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${weight} ${size}px ${face}`; g.fillText(s, x, y, most);
}
function grain(g: G, w: number, h: number, c: string, seed: number, n = 40) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) { const x = r() * w; line(g, c, 1 + r() * 2, [x, 0, x + (r() - 0.5) * 8, h]); }
}
function waves(g: G, w: number, h: number, a: string, b: string, s = 32, y0 = 0) {
  for (let j = 0, y = y0; y < h + s; j++, y += s / 2) for (let x = (j % 2) * s - s; x < w + s; x += s * 2) {
    dot(g, a, x, y, s);
    for (const k of [0.85, 0.6, 0.35]) ring(g, b, x, y, s * k, s * 0.09);
  }
}
function bamboo(g: G, w: number, h: number, c: string, leaf: string, seed: number) {
  const r = rnd(seed);
  for (const x of [50, 120, 190]) {
    const lean = (r() - 0.5) * 30;
    for (let y = h; y > -20; y -= 64) {
      const a = x + lean * (1 - y / h), b = x + lean * (1 - (y - 60) / h);
      line(g, c, 12, [a, y, b, y - 60]);
      if (y < h * 0.8) for (let i = 0; i < 3; i++) { const s = i % 2 ? 1 : -1; oval(g, leaf, b + s * 26, y - 66 + i * 8, 24, 6, s * (0.3 + r() * 0.6)); }
    }
  }
}
function fret(g: G, x0: number, y0: number, w: number, h: number, c: string, s: number) {
  const nx = Math.round(w / s), ny = Math.round(h / s), sx = w / nx, sy = h / ny;
  g.strokeStyle = c; g.lineWidth = 4;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = x0 + i * sx, y = y0 + j * sy;
    g.strokeRect(x, y, sx, sy); g.strokeRect(x + sx * 0.28, y + sy * 0.28, sx * 0.44, sy * 0.44);
    line(g, c, 4, [x + sx / 2, y, x + sx / 2, y + sy * 0.28]); line(g, c, 4, [x + sx / 2, y + sy * 0.72, x + sx / 2, y + sy]);
    line(g, c, 4, [x, y + sy / 2, x + sx * 0.28, y + sy / 2]); line(g, c, 4, [x + sx * 0.72, y + sy / 2, x + sx, y + sy / 2]);
  }
}
function glowIn(g: G, w: number, h: number, a: string, b: string) {
  const q = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h * 0.65);
  q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h);
}

function japanese(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    glowIn(g, w, h, '#fbf0d6', '#e2cfa8');
    for (let x = 0; x <= w; x += w / 4) fill(g, '#6a4a30', x - 3, 0, 6, h);
    for (let y = 0; y < h - 60; y += 46) fill(g, '#6a4a30', 0, y - 3, w, 6);
    fill(g, '#7a5636', 0, h - 64, w, 64); fill(g, '#5a3c26', 0, h - 68, w, 8);
    g.strokeStyle = '#4a3222'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
  } else if (k === 1) {
    fill(g, '#1f2c4a', 0, 0, w, h); waves(g, w, h, '#1f2c4a', '#b8bcc4', 32);
    dot(g, '#e8dcc4', w / 2, h * 0.42, 70); dot(g, '#a8322a', w / 2, h * 0.42, 52);
  } else {
    fill(g, '#e6dcc4', 0, 0, w, h); bamboo(g, w, h, '#4a5a44', '#34443a', 5);
    fill(g, '#a8322a', 210, 290, 20, 20);
  }
}

function poke(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    fill(g, '#f2e6cc', 0, 0, w, h); dot(g, '#e8904a', w / 2, 130, 70);
    g.save(); g.beginPath(); g.rect(0, 170, w, h); g.clip(); fill(g, '#3a8a90', 0, 170, w, h);
    for (let y = 190; y < h; y += 30) for (let x = -20 + (y % 60); x < w + 40; x += 60) { g.strokeStyle = '#e8f0e8'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 22, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    g.restore();
  } else {
    fill(g, '#2e6e72', 0, 0, w, h);
    for (const [x, y, a] of [[70, 90, 0.6], [190, 150, -0.5], [90, 250, 0.9]]) {
      g.save(); g.translate(x, y); g.rotate(a); line(g, '#c8d8a0', 4, [0, 80, 0, -80]);
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) oval(g, i % 2 ? '#7aa878' : '#5a9068', s * 26, 60 - i * 18, 30 - i * 2, 7, -s * 0.5);
      g.restore();
    }
    petals(g, '#f0a080', 190, 270, 5, 0, 34, 22); dot(g, '#f6d890', 190, 270, 8);
  }
}

function korean(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    glowIn(g, w, h, '#f8ecd2', '#dccaa6');
    for (let x = 0; x <= w; x += 32) fill(g, '#6a4630', x - 3, 0, 6, h);
    for (const y0 of [20, 150, 270]) for (let i = 0; i < 4; i++) fill(g, '#6a4630', 0, y0 + i * 14, w, 5);
    g.strokeStyle = '#4a3020'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
  } else if (k === 1) {
    const r = rnd(4), cs = ['#c86a5a', '#e0b060', '#7a9a8a', '#6a7a9a', '#e8dcc4', '#a87a8a', '#d89a70'];
    for (let y = 0; y < h; y += 68) for (let x = 0; x < w;) { const s = 40 + r() * 70; fill(g, cs[Math.floor(r() * cs.length)], x, y, s, 68); g.strokeStyle = 'rgba(255,250,240,0.6)'; g.lineWidth = 3; g.strokeRect(x, y, s, 68); x += s; }
  } else {
    fill(g, '#e8dcc4', 0, 0, w, h);
    dot(g, '#b83a2a', 90, 70, 24); dot(g, '#f8f4ea', 180, 70, 22);
    for (const [x, t, c] of [[40, 150, '#3a6a5a'], [216, 150, '#3a6a5a'], [84, 120, '#2e5a50'], [172, 120, '#2e5a50'], [128, 90, '#24504a']] as [number, number, string][]) {
      g.fillStyle = c; g.beginPath(); g.moveTo(x - 40, 280); g.quadraticCurveTo(x - 20, t, x, t); g.quadraticCurveTo(x + 20, t, x + 40, 280); g.fill();
    }
    for (const x of [36, 220]) { line(g, '#7a3a24', 7, [x, 290, x, 180]); for (let i = 0; i < 3; i++) oval(g, '#1e3a2e', x, 190 + i * 30, 26, 9); }
    g.save(); g.beginPath(); g.rect(0, 270, w, h); g.clip(); waves(g, w, h, '#2a4a6a', '#d8e0e0', 22, 270); g.restore();
  }
}

function sichuan(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    glowIn(g, w, h, '#f0d8a8', '#c8a070'); fret(g, 14, 14, w - 28, h - 28, '#3a2018', 57);
    g.strokeStyle = '#2e1a14'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
  } else if (k === 1) {
    fill(g, '#d8c4a0', 0, 0, w, h);
    for (let x = 0; x < w; x += 32) fill(g, 'rgba(90,60,30,0.25)', x, 0, 3, h);
    const r = rnd(2);
    for (const x0 of [70, 128, 186]) {
      line(g, '#6a5a3a', 3, [x0, 0, x0, 290]);
      for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1; oval(g, i % 3 ? '#a82a1a' : '#c8402a', x0 + s * (8 + r() * 6), 50 + i * 15, 6, 17, -s * 0.5); }
    }
  } else {
    fill(g, '#2e1a14', 0, 0, w, h);
    g.strokeStyle = '#c89a48'; g.lineWidth = 4; g.strokeRect(16, 16, w - 32, h - 32);
    g.fillStyle = '#a82a1c'; g.beginPath(); g.moveTo(w / 2, 230); g.arc(w / 2, 230, 110, Math.PI * 1.1, Math.PI * 1.9); g.closePath(); g.fill();
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.1 + i * 0.08); line(g, '#c89a48', 3, [w / 2, 230, w / 2 + Math.cos(a) * 110, 230 + Math.sin(a) * 110]); }
    dot(g, '#2e1a14', w / 2, 230, 44);
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.1 + i * 0.08); line(g, '#c89a48', 3, [w / 2, 230, w / 2 + Math.cos(a) * 46, 230 + Math.sin(a) * 46]); }
  }
}

function flame(g: G, c: string, x: number, y: number, s: number) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = c;
  g.beginPath(); g.moveTo(0, -60); g.bezierCurveTo(10, -30, 34, -10, 22, 14); g.quadraticCurveTo(12, 30, 0, 30); g.quadraticCurveTo(-12, 30, -22, 14); g.bezierCurveTo(-34, -10, -10, -30, 0, -60); g.fill();
  g.restore();
}
function thai(g: G, w: number, h: number, k: number) {
  const gold = '#d4a44a', wine = '#5a1e2a', teak = '#5a3420';
  if (k === 0) {
    fill(g, teak, 0, 0, w, h); grain(g, w, h, 'rgba(30,15,8,0.25)', 3);
    for (const y of [24, 180]) { fill(g, '#3e2214', 28, y, w - 56, 136); g.strokeStyle = gold; g.lineWidth = 4; g.strokeRect(36, y + 8, w - 72, 120); flame(g, gold, w / 2, y + 84, 1); flame(g, '#3e2214', w / 2, y + 90, 0.5); }
  } else if (k === 1) {
    fill(g, wine, 0, 0, w, h);
    for (let y = 70; y < h; y += 90) for (let x = 48 + ((y - 70) % 180 ? 40 : 0); x < w - 20; x += 80) { flame(g, gold, x, y, 0.55); flame(g, wine, x, y + 4, 0.28); }
    border(g, w, h, '#3a1218', gold);
  } else {
    fill(g, '#2a3a34', 0, 0, w, h);
    for (const y of [120, 250]) { line(g, '#6a8a5a', 4, [w / 2, y, w / 2, y + 70]); lotus(g, w / 2, y, 1.1, '#c88a8a', '#ecd0c0'); }
    border(g, w, h, '#1a2622', gold, 12);
  }
}

function viet(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    fill(g, '#3e5a4a', 0, 0, w, h);
    for (const x of [14, w / 2 + 6]) for (const y of [16, 176]) { fill(g, '#2a3e32', x, y, w / 2 - 20, 148); for (let i = 0; i < 12; i++) fill(g, '#56786a', x + 8, y + 8 + i * 11.5, w / 2 - 36, 7); }
  } else if (k === 1) {
    fill(g, '#e8dcc0', 0, 0, w, h); bamboo(g, w, h, '#7a8a4a', '#4a6a3a', 11);
  } else {
    fill(g, '#6a4a2c', 0, 0, w, h);
    for (let x = 0; x < w; x += 21.3) { fill(g, '#b89a60', x + 2, 0, 17, h); fill(g, '#cbb07a', x + 5, 0, 5, h); for (let y = (x * 3) % 70; y < h; y += 80) fill(g, '#7a5a34', x + 2, y, 17, 4); }
    for (const y of [60, h - 70]) fill(g, '#4a3020', 0, y, w, 10);
  }
}

function italian(g: G, w: number, h: number, k: number) {
  if (k === 0) {
    fill(g, '#26282a', 0, 0, w, h);
    words(g, 'Oggi', '#f0e8d8', w / 2, 56, 44, 200, SERIF, 400);
    line(g, '#c8b890', 2, [50, 90, w - 50, 90]);
    ['Bruschetta', 'Minestrone', 'Lasagna', 'Osso Buco', 'Tiramisu'].forEach((s, i) => words(g, s, '#e0d8c8', w / 2, 128 + i * 40, 24, 200, SERIF, 400));
  } else {
    fill(g, '#e8dcc0', 0, 0, w, h);
    words(g, 'VINO', '#7a1e24', w / 2, 60, 54, 200, SERIF);
    fill(g, '#2e3a2a', w / 2 - 26, 160, 52, 130); fill(g, '#2e3a2a', w / 2 - 10, 110, 20, 56); oval(g, '#2e3a2a', w / 2, 164, 26, 18);
    fill(g, '#7a1e24', w / 2 - 11, 106, 22, 20); fill(g, '#e8dcc0', w / 2 - 20, 200, 40, 54);
    for (let i = 0; i < 9; i++) dot(g, '#5a2a4a', 60 + (i % 3) * 14 + Math.floor(i / 3) * 6, 230 + Math.floor(i / 3) * 14, 8);
    g.strokeStyle = '#7a1e24'; g.lineWidth = 5; g.strokeRect(12, 12, w - 24, h - 24);
  }
}

function bbq(g: G, w: number, h: number, k: number) {
  fill(g, k ? '#6a2a1e' : '#2a2622', 0, 0, w, h); grain(g, w, h, 'rgba(0,0,0,0.25)', 8 + k);
  g.strokeStyle = '#e0c890'; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28);
  const [a, b, c] = k ? ['SLOW', 'SMOKED', 'OVER HICKORY'] : ['PIT', 'BBQ', 'BRISKET · RIBS'];
  words(g, a, '#e0c890', w / 2, 90, 56, 200, SERIF); words(g, b, '#e0c890', w / 2, 170, 64, 210, SERIF); words(g, c, '#c8a878', w / 2, 260, 24, 200);
}

export function paintPiece(atlas: Pen, d: Decor, k: number): UV {
  const P = PIECES[d], n = k % P.kinds, w = 256, h = Math.round(w / P.ratio);
  return atlas.add(`fxdecor|${d}|${n}`, 192, Math.round(192 / P.ratio), (g) => {
    g.scale(0.75, 0.75);
    switch (d) {
      case 'japanese': japanese(g, w, h, n); break;
      case 'poke': poke(g, w, h, n); break;
      case 'korean': korean(g, w, h, n); break;
      case 'chinese': chinese(g, w, h, n); break;
      case 'sichuan': sichuan(g, w, h, n); break;
      case 'thai': thai(g, w, h, n); break;
      case 'viet': viet(g, w, h, n); break;
      case 'indian': indian(g, w, h, n); break;
      case 'mezze': mezze(g, w, h, n); break;
      case 'african': african(g, w, h, n); break;
      case 'mexican': mexican(g, w, h, n); break;
      case 'italian': italian(g, w, h, n); break;
      case 'bbq': bbq(g, w, h, n); break;
      case 'boba': boba(g, w, h, n); break;
      default: { const never: never = d; return never; }
    }
    const q = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, h * 0.7);
    q.addColorStop(0, 'rgba(60,40,20,0)'); q.addColorStop(1, 'rgba(60,40,20,0.28)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  });
}

export function paintFrieze(atlas: Pen, d: Decor): UV | undefined {
  if (d === 'mexican' || d === 'boba' || d === 'poke' || d === 'italian' || d === 'bbq' || d === 'viet' || d === 'japanese') return undefined;
  return atlas.add(`fxfrieze|${d}`, 256, 64, (g, w, h) => {
    switch (d) {
      case 'korean': {
        const cs = ['#2e6a5a', '#a83a2a', '#2a4a7a', '#d8a040'];
        fill(g, '#2e5a4a', 0, 0, w, h);
        for (let i = 0; i < 4; i++) { fill(g, cs[i], i * 64, 8, 64, 48); petals(g, '#f0e4c8', i * 64 + 32, 32, 6, 3, 20, 9); dot(g, '#d8a040', i * 64 + 32, 32, 5); }
        return;
      }
      case 'sichuan':
        fill(g, '#2e1a14', 0, 0, w, h);
        for (let x = 0; x < w; x += 64) line(g, '#c89a48', 5, [x, 50, x + 12, 50, x + 12, 14, x + 52, 14, x + 52, 40, x + 26, 40, x + 26, 27, x + 39, 27]);
        return;
      case 'thai':
        fill(g, '#5a1e2a', 0, 0, w, h); fill(g, '#d4a44a', 0, 2, w, 5); fill(g, '#d4a44a', 0, 57, w, 5);
        for (let x = 32; x < w; x += 64) { flame(g, '#d4a44a', x, 40, 0.48); poly(g, '#d4a44a', [x + 32, 22, x + 40, 32, x + 32, 42, x + 24, 32]); }
        poly(g, '#d4a44a', [0, 22, 8, 32, 0, 42]);
        return;
      case 'indian':
        fill(g, '#7c1f24', 0, 0, w, h); fill(g, '#d9a441', 0, 0, w, 6); fill(g, '#d9a441', 0, h - 6, w, 6);
        for (let x = 32; x < w; x += 64) { petals(g, '#d9a441', x, 32, 8, 4, 22, 9); dot(g, '#1d5658', x, 32, 7); poly(g, '#e8c88a', [x + 32, 20, x + 40, 32, x + 32, 44, x + 24, 32]); }
        poly(g, '#e8c88a', [0, 20, 8, 32, 0, 44]);
        return;
      case 'mezze':
        fill(g, '#efe6d2', 0, 0, w, h); fill(g, '#16305a', 0, 0, w, 6); fill(g, '#16305a', 0, h - 6, w, 6);
        for (let x = 32; x < w; x += 64) { star(g, '#1f4a8a', x, 32, 25, 8, 0.7); star(g, '#c98a3a', x, 32, 11, 8, 0.7); }
        return;
      case 'african':
        fill(g, '#3a2418', 0, 0, w, h);
        for (let x = 0; x < w; x += 32) { poly(g, '#d9a02a', [x, 56, x + 16, 26, x + 32, 56]); poly(g, '#e6d8bc', [x - 16, 8, x + 16, 8, x, 34]); }
        poly(g, '#e6d8bc', [w - 16, 8, w + 16, 8, w, 34]);
        return;
      case 'chinese':
        fill(g, '#8e2219', 0, 0, w, h);
        for (let x = 0; x < w; x += 64) line(g, '#d4a64a', 5, [x, 50, x + 12, 50, x + 12, 14, x + 52, 14, x + 52, 40, x + 26, 40, x + 26, 27, x + 39, 27]);
        fill(g, '#d4a64a', 0, 2, w, 4); fill(g, '#d4a64a', 0, 58, w, 4);
        return;
      default: { const never: never = d; return never; }
    }
  });
}

export function paintSign(atlas: Pen, K: Cook, name: string): UV {
  const [bg, fg] = PIECES[K.decor].sign, a = css(bg), b = css(fg), own = name.trim().toUpperCase();
  const face = /poke|boba|korean/.test(K.decor) || K.id === 'ramen' ? SANS : SERIF;
  return atlas.add(`fxsign|${K.id}|${own}`, 512, 128, (g, w, h) => {
    fill(g, a, -2, -2, w + 4, h + 4); grain(g, w, h, 'rgba(0,0,0,0.12)', 6, 50);
    g.strokeStyle = b; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
    if (own && own.length <= 28 && own !== K.sign) { words(g, own, b, w / 2, 50, 46, w - 60, face); words(g, K.sign, b, w / 2, 96, 26, w - 80, face, 600); }
    else words(g, K.sign, b, w / 2, 66, 64, w - 60, face);
  });
}

export function paintNoren(atlas: Pen, K: Cook): UV {
  const [bg, fg] = PIECES[K.decor].sign;
  return atlas.add(`fxnoren|${K.id}`, 96, 128, (g, w, h) => {
    fill(g, css(bg), -2, -2, w + 4, h + 4);
    for (let x = 0; x < w; x += 16) fill(g, 'rgba(0,0,0,0.12)', x, 0, 6, h);
    fill(g, css(fg), 0, 100, w, 5); fill(g, css(fg), 0, 111, w, 3);
  });
}

export function paintMenu(atlas: Pen, K: Cook): UV {
  const [bg, fg] = PIECES[K.decor].sign;
  return atlas.add(`fxmenu|${K.id}`, 480, 160, (g, w, h) => {
    fill(g, '#1c1b1a', -2, -2, w + 4, h + 4);
    const pw = w / 3;
    K.menu.split(';').forEach((s, i) => {
      const [head, ...dishes] = s.split('|'), x = i * pw;
      fill(g, '#26292a', x + 4, 4, pw - 8, h - 8); fill(g, css(bg), x + 4, 4, pw - 8, 34);
      words(g, head.toUpperCase(), css(fg), x + pw / 2, 22, 17, pw - 20);
      g.font = `500 13px ${SANS}`;
      dishes.forEach((d, j) => {
        const y = 58 + j * 26;
        g.textAlign = 'left'; g.fillStyle = '#ece6da'; g.fillText(d, x + 14, y, pw - 62);
        g.textAlign = 'right'; g.fillStyle = '#e8c27a'; g.fillText(`${(i === 2 || K.id === 'boba' ? 4 : 10) + ((j * 3 + i * 2) % 5)}.${j % 2 ? '50' : '95'}`, x + pw - 14, y);
      });
    });
  });
}
