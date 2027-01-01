import { font } from '../paint.ts';
import type { FontKey } from '../style.ts';
import { mulberry, shade } from '../util.ts';
import type { C2 } from './art.ts';
import { kftSeal, kftWordmark } from './art-kung-fu-tea.ts';
import type { ExactPoster } from './exact-bays.ts';

const TAU = Math.PI * 2;

function words(c: C2, t: string, k: FontKey, x: number, y: number, w: number, size: number, col: string) {
  c.font = font(k, size);
  const l = c.measureText(t).width;
  if (l > w) c.font = font(k, (size * w) / l);
  c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(t, x, y);
}
function oval(c: C2, x: number, y: number, a: number, b: number, col: string, r = 0) {
  c.beginPath(); c.ellipse(x, y, a, b, r, 0, TAU); c.fillStyle = col; c.fill();
}
function poly(c: C2, p: number[], col: string) {
  c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath(); c.fillStyle = col; c.fill();
}
function line(c: C2, p: number[], col: string, w: number) {
  c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
function wash(c: C2, w: number, h: number, a: string, b: string) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, a); g.addColorStop(1, b);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function bars(c: C2, x: number, y: number, w: number, n: number, s: number, col: string, seed: number) {
  const r = mulberry(seed);
  c.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const l = w * (0.6 + r() * 0.4);
    c.fillRect(x - l / 2, y + i * s * 2.2, l, s);
  }
}

export function kftCup(c: C2, x: number, base: number, h: number, col: string, pearls = true) {
  const t = h * 0.3, b = h * 0.22, top = base - h;
  oval(c, x, base, b * 1.2, h * 0.035, 'rgba(40,25,20,0.25)');
  poly(c, [x - t, top, x + t, top, x + b, base, x - b, base], col);
  poly(c, [x - t, top, x + t, top, x + t * 0.97, top + h * 0.16, x - t * 0.97, top + h * 0.16], shade(col, 0.45));
  poly(c, [x + t * 0.5, top, x + t, top, x + b, base, x + b * 0.5, base], 'rgba(60,35,20,0.14)');
  if (pearls) for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) oval(c, x - b * 0.85 + i * b * 0.34 + (j % 2) * b * 0.1, base - h * (0.05 + j * 0.07), h * 0.038, h * 0.038, '#2a1c1c');
  poly(c, [x - t * 0.8, top + h * 0.08, x - t * 0.62, top + h * 0.08, x - b * 0.62, base - h * 0.1, x - b * 0.78, base - h * 0.1], 'rgba(255,255,255,0.45)');
  kftSeal(c, x, top + h * 0.45, h * 0.27, '#3b2a2b', '#e6d3c8', '#c98f86');
  oval(c, x, top, t * 1.06, h * 0.06, '#f1ede6');
  oval(c, x, top, t * 0.85, h * 0.035, shade(col, 0.35));
}
const WHITE = '#fbfaf7', INK = '#26232a', RED = '#d3203a', MAROON = '#7d2430', SKY = '#7fc4e8';

export function kftLogo(c: C2, x: number, y: number, r: number) {
  oval(c, x, y, r, r * 1.05, WHITE); oval(c, x, y, r * 0.93, r * 0.98, INK);
  words(c, 'KUNG', 'cond', x, y - r * 0.48, r * 1.4, r * 0.55, RED);
  words(c, 'FU', 'cond', x - r * 0.25, y, r * 0.7, r * 0.55, RED);
  words(c, 'TEA', 'cond', x - r * 0.2, y + r * 0.48, r * 0.9, r * 0.55, WHITE);
  kftSeal(c, x + r * 0.55, y + r * 0.35, r * 0.8, WHITE, INK, INK);
}

function cup(c: C2, x: number, base: number, h: number, col: string, top: string, pearls: boolean, label = 'FRESH') {
  const t = h * 0.27, b = h * 0.2, y = base - h;
  poly(c, [x - t, y, x + t, y, x + b, base, x - b, base], col);
  poly(c, [x + t * 0.5, y, x + t, y, x + b, base, x + b * 0.5, base], 'rgba(60,35,20,0.12)');
  poly(c, [x - t * 0.8, y + h * 0.1, x - t * 0.62, y + h * 0.1, x - b * 0.62, base - h * 0.08, x - b * 0.78, base - h * 0.08], 'rgba(255,255,255,0.4)');
  c.beginPath(); c.ellipse(x, y, t, h * 0.1, 0, Math.PI, TAU); c.fillStyle = top; c.fill();
  if (pearls) for (let i = 0; i < 16; i++) {
    const a = (i / 15) * Math.PI, k = 0.85 - (i % 3) * 0.2;
    oval(c, x + Math.cos(a) * t * k, y - Math.sin(a) * h * 0.09 * k + (i % 2) * h * 0.03, h * 0.035, h * 0.035, top);
  }
  oval(c, x, y + h * 0.55, h * 0.13, h * 0.13, INK);
  words(c, 'KUNG', 'cond', x, y + h * 0.5, h * 0.18, h * 0.09, RED);
  words(c, 'TEA', 'cond', x, y + h * 0.6, h * 0.15, h * 0.09, WHITE);
  words(c, label, 'cond', x, y + h * 0.8, h * 0.3, h * 0.09, RED);
}

function mound(c: C2, x: number, y: number, r: number, col: string, n: number) {
  const q = mulberry(n);
  oval(c, x, y, r, r * 0.35, shade(col, -0.15));
  for (let i = 0; i < n; i++) {
    const a = q() * Math.PI, k = q();
    const px = x + Math.cos(a) * r * k * 0.9, py = y - Math.sin(a) * r * 0.6 * k;
    oval(c, px, py, r * 0.13, r * 0.13, col);
    oval(c, px - r * 0.04, py - r * 0.04, r * 0.04, r * 0.03, 'rgba(255,255,255,0.55)');
  }
}

export function kftDragon(c: C2, x: number, y: number, s: number, edge = INK) {
  const P = (p: number[]) => p.map((v, i) => (i % 2 ? y + v * s : x + v * s));
  const shape = (p: number[], col: string) => {
    const q = P(p);
    poly(c, q, col); line(c, [...q, q[0], q[1]], edge, s * 0.018);
  };
  shape([0.18, 0.95, 0.12, 0.7, 0.22, 0.55, 0.1, 0.5, 0.25, 0.4, 0.15, 0.28, 0.35, 0.25, 0.45, 0.4, 0.35, 0.6, 0.3, 0.9], RED);
  shape([0.3, 0.28, 0.25, 0.08, 0.42, 0.22, 0.5, 0.25, 0.62, 0.3, 0.78, 0.3, 0.88, 0.22, 0.9, 0.38, 0.75, 0.42, 0.62, 0.42, 0.78, 0.5, 0.68, 0.56, 0.5, 0.55, 0.4, 0.62, 0.32, 0.48], RED);
  shape([0.3, 0.28, 0.12, 0.15, 0.22, 0.12, 0.38, 0.22], WHITE);
  shape([0.42, 0.22, 0.45, 0.05, 0.52, 0.24], WHITE);
  shape([0.62, 0.42, 0.66, 0.48, 0.7, 0.42], WHITE);
  shape([0.52, 0.55, 0.55, 0.7, 0.45, 0.8, 0.42, 0.6], WHITE);
  shape([0.3, 0.4, 0.38, 0.5, 0.32, 0.7, 0.25, 0.85, 0.25, 0.6], WHITE);
  for (let i = 0; i < 12; i++) oval(c, x + (0.28 + (i % 3) * 0.03) * s, y + (0.52 + Math.floor(i / 3) * 0.06) * s, s * 0.008, s * 0.008, INK);
  oval(c, x + 0.52 * s, y + 0.31 * s, s * 0.05, s * 0.03, WHITE);
  oval(c, x + 0.53 * s, y + 0.31 * s, s * 0.015, s * 0.025, INK);
  line(c, P([0.8, 0.4, 0.92, 0.48, 0.95, 0.6, 0.88, 0.65]), WHITE, s * 0.03);
  line(c, P([0.8, 0.3, 0.82, 0.18, 0.75, 0.1]), WHITE, s * 0.03);
}

function delivery(c: C2, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#e9e27a'; c.fillRect(x, y, w * 0.4, h);
  c.fillStyle = '#3aa8c8'; c.fillRect(x + w * 0.4, y, w * 0.6, h);
  words(c, 'NEW USERS', 'cond', x + w * 0.1, y + h * 0.3, w * 0.16, h * 0.3, INK);
  words(c, '$100', 'cond', x + w * 0.1, y + h * 0.68, w * 0.14, h * 0.4, INK);
  words(c, 'PROUDLY', 'cond', x + w * 0.3, y + h * 0.35, w * 0.16, h * 0.28, INK);
  words(c, 'DELIVER WITH', 'cond', x + w * 0.3, y + h * 0.68, w * 0.18, h * 0.28, INK);
  const r = Math.min(h * 0.38, w * 0.07);
  oval(c, x + w * 0.55, y + h * 0.5, r, r, WHITE);
  oval(c, x + w * 0.55 - r * 0.3, y + h * 0.45, r * 0.12, r * 0.2, INK); oval(c, x + w * 0.55 + r * 0.3, y + h * 0.45, r * 0.12, r * 0.2, INK);
  words(c, 'Fantuan', 'round', x + w * 0.78, y + h * 0.5, w * 0.35, h * 0.6, INK);
}

function wow(c: C2, w: number, h: number, p: ExactPoster) {
  wash(c, w, h, '#a87a4c', '#d8b88c');
  const [a, b, mid, last] = p.text.split(' ');
  words(c, `${a} ${b}`, 'cond', w / 2, h * 0.045, w * 0.75, h * 0.06, '#5a3a28');
  words(c, mid, 'black', w / 2, h * 0.15, w * 0.85, h * 0.17, WHITE);
  words(c, last, 'black', w / 2, h * 0.27, w * 0.8, h * 0.1, '#7a4436');
  cup(c, w * 0.08, h * 0.62, h * 0.36, '#d9b27a', '#2a1c1c', true, '');
  poly(c, [w * 0.22, h * 0.52, w * 0.92, h * 0.52, w * 0.86, h * 0.74, w * 0.28, h * 0.74], '#e3c79a');
  mound(c, w * 0.57, h * 0.52, w * 0.33, '#2e1e1c', 30);
  for (let i = 0; i < 9; i++) oval(c, w * (0.3 + i * 0.07), h * (0.56 + (i % 3) * 0.03), w * 0.035, w * 0.035, '#3a2622');
  oval(c, w * 0.68, h * 0.35, w * 0.18, h * 0.035, '#4a3228', -0.15);
  line(c, [w * 0.8, h * 0.34, w * 0.98, h * 0.31], '#5a4a40', h * 0.02);
  line(c, [w * 0.62, h * 0.37, w * 0.6, h * 0.46], '#2e1e1c', h * 0.025);
  c.fillStyle = '#6e3a34'; c.fillRect(0, h * 0.72, w, h * 0.28);
  for (let i = 0; i < 6; i++) oval(c, w * (0.08 + i * 0.17), h * 0.72, w * 0.1, h * 0.025, '#6e3a34');
  words(c, 'TOP OFF YOUR NEXT', 'cond', w / 2, h * 0.78, w * 0.85, h * 0.05, WHITE);
  words(c, 'DRINK WITH OUR', 'cond', w / 2, h * 0.83, w * 0.7, h * 0.05, WHITE);
  words(c, 'NEW FAN FAVORITE!', 'cond', w / 2, h * 0.89, w * 0.9, h * 0.07, WHITE);
  words(c, 'ONLY AT', 'cond', w * 0.22, h * 0.96, w * 0.25, h * 0.04, WHITE);
  kftWordmark(c, w * 0.4, h * 0.925, w * 0.4);
}

function fruit(c: C2, w: number, h: number, p: ExactPoster) {
  const cols: [string, string, string, string, string][] = [['#9cc8e6', 'PEACH', '#e8d8c8', '#2e2424', '#f2a080'], ['#f2c4d4', 'STRAWBERRY', '#f0c8cc', '#e8606a', '#e0404a'], ['#f6d890', 'MANGO', '#f4e4b8', '#f2c030', '#f0b030']];
  const [head, ...rest] = p.text.split(' ');
  cols.forEach(([bg, name, milk, top, piece], i) => {
    const x = (w * (i + 0.5)) / 3;
    c.fillStyle = bg; c.fillRect((w * i) / 3, 0, w / 3 + 1, h);
    words(c, name, 'cond', x, h * 0.3, w * 0.28, h * 0.05, WHITE);
    cup(c, x, h * 0.93, h * 0.48, milk, top, false);
    mound(c, x, h * 0.46, w * 0.14, top, 20);
    oval(c, x - w * 0.1, h * 0.88, w * 0.06, w * 0.07, piece);
    oval(c, x - w * 0.06, h * 0.83, w * 0.04, w * 0.02, '#5a9a4a', -0.5);
  });
  c.fillStyle = RED; c.fillRect(w * 0.03, h * 0.04, w * 0.14, h * 0.04);
  words(c, 'NEW', 'cond', w * 0.1, h * 0.06, w * 0.12, h * 0.035, WHITE);
  words(c, head, 'black', w * 0.33, h * 0.16, w * 0.58, h * 0.14, '#d97a2a');
  words(c, rest.slice(0, 2).join(' '), 'cond', w * 0.8, h * 0.12, w * 0.34, h * 0.07, WHITE);
  words(c, rest.slice(2).join(' '), 'cond', w * 0.8, h * 0.2, w * 0.34, h * 0.08, WHITE);
}

function band(c: C2, w: number, h: number, p: ExactPoster) {
  c.fillStyle = SKY; c.fillRect(0, 0, w, h);
  poly(c, [0, 0, w, 0, w, h * 0.2, 0, h * 0.28], RED);
  words(c, p.text, 'cond', w * 0.36, h * 0.12, w * 0.68, h * 0.17, WHITE);
  oval(c, w * 0.82, h * 0.6, h * 0.3, h * 0.3, RED);
  kftDragon(c, w * 0.05, h * 0.25, h * 0.62);
  kftLogo(c, w * 0.52, h * 0.62, h * 0.13);
  cup(c, w * 0.84, h * 0.82, h * 0.68, '#d8a868', '#5a4038', true);
  oval(c, w * 0.84, h * 0.22, h * 0.18, h * 0.06, '#f4f0e8');
  for (let i = 0; i < 20; i++) oval(c, w * 0.84 + Math.cos(i * 2.4) * h * 0.12 * ((i % 5) / 5 + 0.2), h * 0.2 + Math.sin(i * 2.4) * h * 0.04, h * 0.012, h * 0.01, '#5a4038');
  delivery(c, 0, h * 0.84, w, h * 0.16);
}

function neonOpen(c: C2, w: number, h: number, p: ExactPoster) {
  oval(c, w / 2, h / 2, w * 0.49, h * 0.49, '#1c1a4a');
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    oval(c, w / 2 + Math.cos(a) * w * 0.43, h / 2 + Math.sin(a) * h * 0.41, h * 0.045, h * 0.045, '#3f5cff');
    oval(c, w / 2 + Math.cos(a) * w * 0.43, h / 2 + Math.sin(a) * h * 0.41, h * 0.022, h * 0.022, '#9fb4ff');
  }
  words(c, p.text, 'cond', w / 2, h * 0.52, w * 0.68, h * 0.55, '#ff3a4a');
}

function menuSheet(c: C2, w: number, h: number) {
  c.fillStyle = '#f2f2ee'; c.fillRect(0, 0, w, h);
  c.fillStyle = INK; c.fillRect(0, 0, w, h * 0.14);
  const cols = ['#e8a0b0', '#a8c8e8', '#c8d8a0', '#f0d090', '#c0b0e0', '#a0d0c0'];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const x = w * (0.04 + i * 0.32), y = h * (0.2 + j * 0.26), col = cols[(i + j * 2) % 6];
    c.fillStyle = col; c.fillRect(x, y, w * 0.28, h * 0.22);
    cup(c, x + w * 0.08, y + h * 0.2, h * 0.17, shade(col, -0.25), WHITE, false, '');
    bars(c, x + w * 0.2, y + h * 0.05, w * 0.1, 3, h * 0.02, '#6a6670', i + j * 3 + 1);
  }
}

function hiring(c: C2, w: number, h: number, p: ExactPoster) {
  c.fillStyle = WHITE; c.fillRect(0, 0, w, h);
  c.fillStyle = '#4a5a8a'; c.fillRect(0, 0, w, h * 0.28);
  words(c, p.text, 'cond', w / 2, h * 0.14, w * 0.85, h * 0.24, WHITE);
  bars(c, w / 2, h * 0.35, w * 0.7, 2, h * 0.03, '#8a8a90', 4);
  c.fillStyle = INK; c.fillRect(w * 0.3, h * 0.52, w * 0.4, w * 0.4);
  const q = mulberry(9), s = w * 0.05;
  c.fillStyle = WHITE;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (q() > 0.5) c.fillRect(w * 0.3 + i * s, h * 0.52 + j * s, s, s);
  bars(c, w / 2, h * 0.92, w * 0.6, 1, h * 0.03, '#8a8a90', 5);
}

const FAVORITES: [string, string, string, string, boolean][] = [
  ['COCOA CREAM WOW', '#e8d8c8', '#d8b890', '#f4f0e8', false], ['ROSEHIP LEMONADE', '#f0d040', '#c02a40', '#f0d0a0', false],
  ['PASSIONFRUIT GREEN TEA', '#f0dcc8', '#f0b030', '#f0c040', false], ['THAI MILK TEA', '#a060c8', '#e0a870', '#f0b040', false],
  ['HONEY GREEN TEA', '#e8a0c8', '#d84a40', '#e85a50', false], ['OREO SLUSH', '#4a8a4a', '#c8c0c0', '#2e2a2c', false],
  ['HONEY OOLONG', '#6ab8e8', '#d88a40', '#f4f0e8', false], ['KUNG FU MILK TEA', '#a060c8', '#e0d0b8', '#2e2424', true],
  ['SESAME MATCHA', '#e8d8c8', '#a8c860', '#2e2424', true],
];

function favorites(c: C2, w: number, h: number, p: ExactPoster) {
  c.fillStyle = WHITE; c.fillRect(0, 0, w, h);
  FAVORITES.forEach(([name, bg, milk, top, pearls], i) => {
    const x = w * (0.1 + (i % 5) * 0.2), y = h * (0.2 + Math.floor(i / 5) * 0.4);
    for (let k = 0; k < 8; k++) oval(c, x + w * (0.06 + (k % 3) * 0.012), y - h * 0.14 + k * h * 0.025, h * 0.008, h * 0.008, shade(bg, -0.2));
    oval(c, x, y, w * 0.06, h * 0.15, bg);
    oval(c, x - w * 0.04, y + h * 0.05, h * 0.06, h * 0.06, shade(milk, -0.15));
    cup(c, x, y + h * 0.13, h * 0.26, milk, top, pearls, '');
    c.fillStyle = shade(bg, -0.45); c.fillRect(x - w * 0.065, y + h * 0.14, w * 0.13, h * 0.05);
    words(c, name, 'cond', x, y + h * 0.165, w * 0.12, h * 0.045, WHITE);
  });
  kftLogo(c, w * 0.93, h * 0.56, h * 0.09);
  const [fan, rest] = p.text.split(' ');
  words(c, fan, 'cond', w * 0.85, h * 0.6, w * 0.09, h * 0.12, RED);
  words(c, rest, 'cond', w * 0.9, h * 0.73, w * 0.18, h * 0.11, RED);
  delivery(c, 0, h * 0.84, w, h * 0.16);
}

function side(c: C2, w: number, h: number, p: ExactPoster) {
  c.fillStyle = '#f4f0f2'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 40; j++) oval(c, w * (i + (j % 2) * 0.5) / 12, h * j / 40, w * 0.012, w * 0.012, '#e0d8e0');
  const names = p.text.split(' / ');
  const looks: [string, string, string, boolean][] = [['#d85a2a', '#f0a040', '#e0402a', false], ['#e0d0b8', '#2e2424', '#7a2a5a', true], ['#d8a860', '#f4f0e8', '#7a3a30', false]];
  names.forEach((name, i) => {
    const [milk, top, tag, pearls] = looks[i % 3], left = i % 2 === 0, y = h * (0.02 + i * 0.27);
    const x = w * (left ? 0.26 : 0.74), t = w * (left ? 0.75 : 0.25);
    c.fillStyle = shade(milk, 0.3); c.fillRect(x - w * 0.24, y, w * 0.48, h * 0.26);
    cup(c, x, y + h * 0.25, h * 0.23, milk, top, pearls);
    const parts = name.split(' ');
    c.fillStyle = tag; c.fillRect(t - w * 0.23, y + h * 0.05, w * 0.46, h * 0.14);
    parts.forEach((q, k) => words(c, q, 'cond', t, y + h * (0.075 + k * 0.045), w * 0.4, h * 0.045, WHITE));
  });
  delivery(c, 0, h * 0.84, w, h * 0.16);
}

const HOURS: [string, string][] = [['MONDAY', '11:30AM - 10:00PM'], ['TUESDAY', '11:30AM - 10:00PM'], ['WEDNESDAY', '11:30AM - 10:00PM'], ['THURSDAY', '11:30AM - 10:00PM'], ['FRIDAY', '11:30AM - 10:30PM'], ['SATURDAY', '11:30AM - 10:30PM'], ['SUNDAY', '12:00PM - 10:00PM']];

function hours(c: C2, w: number, h: number, p: ExactPoster) {
  const l = w * 0.05, r = w * 0.95, k = w * 0.035, edge = '#3a2c2e';
  const say = (t: string, x: number, y: number, m: number, s: number, align: CanvasTextAlign = 'center') => {
    c.font = font('cond', s);
    const f = Math.min(1, m / c.measureText(t).width);
    c.font = font('cond', s * f); c.textAlign = align; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.strokeStyle = edge; c.lineWidth = s * 0.25; c.strokeText(t, x, y);
    c.fillStyle = WHITE; c.fillText(t, x, y);
  };
  const box = [l, h * 0.15, l, h * 0.97, r, h * 0.97, r, h * 0.15];
  line(c, box, edge, k * 1.6); line(c, box, WHITE, k);
  oval(c, w * 0.25, h * 0.15, w * 0.21, h * 0.14, edge);
  oval(c, w * 0.25, h * 0.15, w * 0.2, h * 0.13, WHITE);
  ['KUNG', 'FU', 'TEA'].forEach((t, i) => words(c, t, 'cond', w * 0.2, h * 0.08 + i * h * 0.07, w * 0.2, h * 0.07, INK));
  kftSeal(c, w * 0.36, h * 0.2, w * 0.12, WHITE, INK, WHITE);
  const [a, b] = p.text.split(' ');
  say(a, w * 0.72, h * 0.08, w * 0.48, h * 0.11);
  say(b, w * 0.7, h * 0.19, w * 0.44, h * 0.11);
  HOURS.forEach(([day, time], i) => {
    const y = h * (0.35 + i * 0.09);
    say(day, w * 0.09, y, w * 0.33, h * 0.085, 'left');
    say(time, w * 0.67, y, w * 0.48, h * 0.085);
  });
}

function open(c: C2, w: number, h: number, p: ExactPoster) {
  c.fillStyle = WHITE; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#3a4a8a'; c.lineWidth = h * 0.05; c.strokeRect(w * 0.05, h * 0.08, w * 0.9, h * 0.84);
  words(c, p.text, 'cond', w / 2, h / 2, w * 0.75, h * 0.65, '#3a4a8a');
}

function hersheys(c: C2, w: number, h: number, p: ExactPoster) {
  wash(c, w, h, '#6a4a3c', '#8a6a58');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
    c.fillStyle = '#5a3a2e'; c.fillRect(w * (0.55 + i * 0.11), h * (0.12 + j * 0.1), w * 0.09, h * 0.08);
  }
  words(c, p.text, 'cond', w * 0.42, h * 0.09, w * 0.75, h * 0.13, WHITE);
  const cups: [number, string, string, string][] = [[0.2, '#b88a60', '#f0d8b0', "S'MORES SLUSH"], [0.5, '#a88a78', '#3a2622', 'COCOA LAVA SLUSH'], [0.8, '#c8a080', '#e8d8c0', 'ICED COCOA']];
  for (const [x, milk, top, name] of cups) {
    cup(c, w * x, h * 0.7, h * 0.48, milk, top, false, '');
    for (let i = 0; i < 4; i++) line(c, [w * (x - 0.12 + i * 0.08), h * 0.23, w * (x - 0.11 + i * 0.075), h * (0.3 + (i % 2) * 0.06)], '#3a2622', w * 0.03);
    c.fillStyle = WHITE; c.fillRect(w * (x - 0.14), h * (x === 0.5 ? 0.77 : 0.71), w * 0.28, h * 0.05);
    words(c, name, 'cond', w * x, h * (x === 0.5 ? 0.795 : 0.735), w * 0.26, h * 0.04, '#5a3a2e');
  }
  words(c, `MADE WITH ${p.text} CHOCOLATE`, 'cond', w / 2, h * 0.91, w * 0.85, h * 0.06, WHITE);
}

export function kftPoster(c: C2, w: number, h: number, p: ExactPoster) {
  const art = p.art ?? 'band';
  switch (art) {
    case 'wow': return wow(c, w, h, p);
    case 'fruit': return fruit(c, w, h, p);
    case 'band': return band(c, w, h, p);
    case 'neon': return neonOpen(c, w, h, p);
    case 'menu': return menuSheet(c, w, h);
    case 'hiring': return hiring(c, w, h, p);
    case 'favorites': return favorites(c, w, h, p);
    case 'side': return side(c, w, h, p);
    case 'hours': return hours(c, w, h, p);
    case 'open': return open(c, w, h, p);
    case 'hersheys': return hersheys(c, w, h, p);
    default: { const never: never = art; return never; }
  }
}

export function kftCloud(c: C2, x: number, y: number, s: number, col: string, ground: string) {
  const k = s * 0.09;
  const lobes = [[-0.5, 0.05, 0.25], [-0.15, -0.12, 0.32], [0.25, -0.02, 0.27], [0.55, 0.1, 0.17]];
  for (const [a, b, r] of lobes) oval(c, x + a * s, y + b * s, r * s + k, r * s * 0.7 + k, col);
  for (const [a, b, r] of lobes) oval(c, x + a * s, y + b * s, r * s, r * s * 0.7, ground);
  c.beginPath(); c.arc(x - 0.15 * s, y - 0.1 * s, s * 0.14, 0.3, 5); c.strokeStyle = col; c.lineWidth = k; c.stroke();
  c.beginPath(); c.arc(x + 0.25 * s, y, s * 0.1, 1, 5.5); c.stroke();
  line(c, [x - 0.8 * s, y + 0.25 * s, x + 0.8 * s, y + 0.25 * s], col, k);
  line(c, [x + 0.7 * s, y + 0.12 * s, x + 1.05 * s, y + 0.12 * s], col, k);
}

export function kftTransom(c: C2, w: number, h: number, fill: string, red: string, seed: number, suite?: string) {
  c.fillStyle = fill; c.fillRect(0, 0, w, h);
  const r = mulberry(seed * 31 + 5), cols = [red, '#8aa84a', '#d8803a'], n = Math.max(2, Math.round((w / h) * 1.6));
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const x = w * ((i + 0.5 + (j ? 0.2 : -0.1) + (r() - 0.5) * 0.15) / n), y = h * (suite ? (j ? 0.85 : 0.15) : j ? 0.78 : 0.28);
    kftCloud(c, x, y, h * (suite ? 0.2 : 0.26), cols[(i + j + seed) % 3], fill);
  }
  if (suite) { words(c, suite, 'round', w / 2, h / 2, w * 0.7, h * 0.36, '#3a2c2e'); return; }
  const logos = Math.max(1, Math.round(w / h));
  for (let i = 0; i < logos; i++) kftLogo(c, w * ((i + 0.5) / logos), h * 0.53, h * 0.1);
}
