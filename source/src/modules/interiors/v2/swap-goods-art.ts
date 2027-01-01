import { makeRng } from '../../../core/load.ts';
import type { Atlas } from '../atlas.ts';
import { addOwn } from '../blur/texelfit-signs.ts';
import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
const CELLS = [
  'card', 'card2', 'card3', 'card4', 'lid', 'inside',
  'white', 'white2', 'case1', 'case2', 'case3', 'case4',
  'wrap', 'wrap2', 'crate', 'core', 'archive', 'tote',
  'sack', 'sack2', 'sack3', 'books', 'pcb', 'plan',
  'paper', 'mat', 'screen', 'gauge', 'keys', 'grain',
  'pallet', 'open', 'unit', 'film', 'hazard',
  'edge', 'edge2', 'edge3', 'laptop', 'monitor', 'plain', 'crate2', 'card5', 'hard', 'core2',
] as const;
export type Cell = (typeof CELLS)[number];
const S = 128;

const fill = (g: G, c: string | CanvasGradient, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const line = (g: G, c: string, w: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const say = (g: G, t: string, x: number, y: number, size: number, c: string, max = 110) => { g.fillStyle = c; g.font = `bold ${size}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, max); };

function speckle(g: G, R: () => number, n = 260, a = 0.07) {
  for (let i = 0; i < n; i++) fill(g, R() < 0.5 ? `rgba(40,25,10,${a * R()})` : `rgba(255,245,225,${a * R()})`, R() * S, R() * S, 2 + R() * 10, 1 + R() * 3);
}
function seams(g: G, a = 0.5) {
  for (const [x0, y0, x1, y1] of [[0, 0, 10, 0], [S, 0, S - 10, 0], [0, 0, 0, 9], [0, S, 0, S - 12]]) {
    const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, `rgba(30,18,8,${a})`); q.addColorStop(1, 'rgba(30,18,8,0)');
    fill(g, q, 0, 0, S, S);
  }
  g.strokeStyle = 'rgba(25,15,5,0.75)'; g.lineWidth = 4; g.strokeRect(0, 0, S, S);
}
function kraft(g: G, R: () => number, c = '#b48a5a') {
  fill(g, c, 0, 0, S, S);
  for (let x = 0; x < S; x += 4) fill(g, 'rgba(60,35,10,0.05)', x, 0, 2, S);
  speckle(g, R, 300, 0.1);
}
function label(g: G, R: () => number, x: number, y: number, w = 40, h = 30) {
  fill(g, 'rgba(0,0,0,0.25)', x + 1, y + 1, w, h); fill(g, '#f2f0e8', x, y, w, h);
  for (let i = 0; i < 3; i++) fill(g, '#55585c', x + 4, y + 4 + i * 4, (w - 8) * (0.5 + R() * 0.5), 2);
  for (let i = x + 5; i < x + w - 5; i += 2 + Math.floor(R() * 3)) fill(g, '#1c1c1c', i, y + h - 11, 1 + Math.floor(R() * 2), 8);
}
function arrows(g: G, x: number, y: number, c = 'rgba(40,25,15,0.8)') {
  for (const d of [0, 11]) { fill(g, c, x + d + 3, y + 7, 3, 12); g.beginPath(); g.moveTo(x + d - 1, y + 8); g.lineTo(x + d + 4.5, y); g.lineTo(x + d + 10, y + 8); g.fill(); }
  fill(g, c, x - 1, y + 21, 22, 3);
}
function branded(g: G, R: () => number, base: string, band: string, ink: string, word: string) {
  kraft(g, R, base);
  fill(g, band, 0, 34, S, 40); fill(g, band, 0, 80, S, 6);
  say(g, word, 64, 55, 24, ink, 104);
  disc(g, band, 28, 104, 10); label(g, R, 78, 92, 34, 24);
  fill(g, 'rgba(220,200,160,0.5)', 56, 0, 16, 14);
  seams(g);
}
function film(g: G, R: () => number, a: number) {
  fill(g, `rgba(225,232,238,${a})`, 0, 0, S, S);
  for (let i = 0; i < 16; i++) { const y = R() * S; line(g, `rgba(255,255,255,${0.12 + R() * 0.25})`, 1 + R() * 4, -5, y, S + 5, y - 10 - R() * 14); }
}
function sack(g: G, R: () => number, base: string, band: string, word: string) {
  fill(g, base, 0, 0, S, S); speckle(g, R, 400, 0.12);
  fill(g, band, 0, 48, S, 32); say(g, word, 64, 65, 20, '#f4efe2', 90);
  fill(g, band, 0, 90, S, 5);
  for (let x = 4; x < S; x += 8) fill(g, 'rgba(60,50,40,0.35)', x, 6, 5, 2);
  seams(g, 0.45);
}
function edge(g: G, R: () => number, base: string, band: string) {
  fill(g, base, 0, 0, S, S); speckle(g, R, 300, 0.12); g.globalAlpha = 0.35; fill(g, band, 0, 0, S, 22); g.globalAlpha = 1;
  const q = g.createLinearGradient(0, 0, 0, S);
  q.addColorStop(0, 'rgba(20,10,0,0.3)'); q.addColorStop(0.3, 'rgba(0,0,0,0)'); q.addColorStop(0.6, 'rgba(0,0,0,0.05)'); q.addColorStop(1, 'rgba(20,10,0,0.45)'); fill(g, q, 0, 0, S, S);
  for (const [a, b] of [[0, 12], [S, S - 12]]) { const e = g.createLinearGradient(a, 0, b, 0); e.addColorStop(0, 'rgba(20,10,0,0.45)'); e.addColorStop(1, 'rgba(20,10,0,0)'); fill(g, e, 0, 0, S, S); }
}
function stack(g: G, R: () => number) {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    g.save(); g.translate(i * 64, j * 64); g.scale(0.5, 0.5);
    kraft(g, R, ['#b48a5a', '#a98052', '#bb9262'][Math.floor(R() * 3)]); label(g, R, 60, 60, 44, 34); seams(g, 0.6); g.restore();
  }
}

const PAINT: Record<Cell, (g: G, R: () => number) => void> = {
  card: (g, R) => { kraft(g, R); fill(g, '#c9a878', 0, 0, S, 8); fill(g, '#c4a070', 56, 0, 16, 22); label(g, R, 70, 78); arrows(g, 16, 84); seams(g); },
  card2: (g, R) => { kraft(g, R, '#a67c4e'); fill(g, 'rgba(50,30,15,0.7)', 18, 22, 70, 12); fill(g, 'rgba(50,30,15,0.5)', 18, 40, 50, 6); fill(g, 'rgba(50,30,15,0.5)', 18, 50, 60, 6); label(g, R, 20, 80, 44, 30); fill(g, '#2a1c10', 84, 84, 26, 9); seams(g); },
  card3: (g, R) => { kraft(g, R, '#c09a6c'); fill(g, '#b8322a', 14, 30, 100, 22); say(g, 'FRAGILE', 64, 42, 17, '#f6efe4', 92); arrows(g, 18, 78); arrows(g, 90, 78); seams(g); },
  card4: (g, R) => { kraft(g, R, '#ad8456'); fill(g, '#c8a878', 0, 58, S, 12); label(g, R, 44, 80); fill(g, '#e0b030', 92, 16, 18, 18); seams(g); },
  lid: (g, R) => { kraft(g, R, '#b89060'); fill(g, 'rgba(50,30,10,0.6)', 63, 0, 2, S); fill(g, 'rgba(205,170,120,0.85)', 54, 0, 20, S); fill(g, 'rgba(255,255,255,0.15)', 57, 0, 4, S); label(g, R, 84, 20, 30, 24); seams(g, 0.4); },
  inside: (g, R) => { fill(g, '#5a4028', 0, 0, S, S); for (let i = 0; i < 70; i++) disc(g, R() < 0.5 ? '#e8e2d2' : '#d4ccb8', 10 + R() * 108, 10 + R() * 108, 5); fill(g, '#3d5a78', 40, 44, 48, 40); seams(g, 0.8); },
  white: (g, R) => { kraft(g, R, '#dcd8cc'); fill(g, '#2e5a8a', 0, 20, S, 26); say(g, 'COPY PAPER', 64, 34, 16, '#fff', 108); label(g, R, 72, 82); seams(g); },
  white2: (g, R) => { kraft(g, R, '#e2e4e2'); fill(g, '#3a8a8a', 0, 0, S, 18); fill(g, '#3a8a8a', 22, 40, 28, 9); fill(g, '#3a8a8a', 31, 31, 10, 27); label(g, R, 66, 40); fill(g, '#9aa0a4', 20, 90, 88, 5); seams(g); },
  case1: (g, R) => branded(g, R, '#b48a5a', '#a8322a', '#fff4e0', 'PANTRY'),
  case2: (g, R) => branded(g, R, '#c4a074', '#2c6a44', '#fff4e0', 'HARVEST'),
  case3: (g, R) => branded(g, R, '#d8d0bc', '#24508a', '#ffffff', 'SUPPLY'),
  case4: (g, R) => branded(g, R, '#b08a5c', '#d88a1c', '#2a2018', 'PRO 24'),
  wrap: (g, R) => { stack(g, R); film(g, R, 0.28); },
  wrap2: (g, R) => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { g.save(); g.translate(i * 43, j * 43); g.scale(0.34, 0.34); branded(g, R, '#c4a074', '#24508a', '#fff', 'CASE'); g.restore(); }
    film(g, R, 0.3);
  },
  crate: (g, R) => {
    fill(g, '#b8946a', 0, 0, S, S);
    for (let y = 0; y < S; y += 21) { fill(g, `rgba(90,60,30,${R() * 0.2})`, 0, y, S, 21); fill(g, 'rgba(50,30,15,0.6)', 0, y, S, 2); }
    speckle(g, R, 400, 0.14);
    line(g, '#8e6c46', 14, 10, 118, 118, 10);
    g.strokeStyle = '#9a7650'; g.lineWidth = 14; g.strokeRect(7, 7, 114, 114);
    g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 2; g.strokeRect(14, 14, 100, 100); arrows(g, 24, 24); seams(g, 0.4);
  },
  core: (g, R) => { kraft(g, R, '#c8b48e'); fill(g, '#a89470', 0, 0, S, 34); fill(g, 'rgba(60,45,25,0.6)', 0, 34, S, 3); fill(g, '#f0ece0', 14, 52, 100, 56); say(g, `CORE ${10 + Math.floor(R() * 80)}`, 64, 70, 20, '#222', 90); say(g, '412-418 FT', 64, 94, 15, '#444', 90); seams(g); },
  archive: (g, R) => { kraft(g, R, '#cfc8b8'); fill(g, '#b8b0a0', 0, 0, S, 30); fill(g, 'rgba(50,45,40,0.6)', 0, 30, S, 3); g.strokeStyle = '#4a5a6a'; g.lineWidth = 2; g.strokeRect(22, 44, 84, 50); for (let i = 0; i < 4; i++) fill(g, '#6a7480', 30, 54 + i * 10, 40 + R() * 28, 3); fill(g, '#2a2622', 50, 102, 28, 10); seams(g); },
  tote: (g, R) => {
    fill(g, '#e8e8e8', 0, 0, S, S);
    for (let x = 12; x < S; x += 26) { fill(g, 'rgba(0,0,0,0.22)', x, 18, 5, 100); fill(g, 'rgba(255,255,255,0.5)', x + 5, 18, 3, 100); }
    fill(g, '#fafafa', 0, 0, S, 16); fill(g, 'rgba(0,0,0,0.4)', 0, 16, S, 4); fill(g, '#1e1e1e', 46, 28, 36, 12); label(g, R, 46, 62, 36, 26); seams(g, 0.45);
  },
  sack: (g, R) => sack(g, R, '#d8ccb0', '#3a6a3a', 'FEED'),
  sack2: (g, R) => sack(g, R, '#e4e0d4', '#a83a2a', 'SEED'),
  sack3: (g, R) => sack(g, R, '#b89a70', '#2c4a78', '25 KG'),
  books: (g, R) => {
    fill(g, '#3a3028', 0, 0, S, S);
    const C = ['#7a2e2a', '#2e4a6a', '#3e5e44', '#8a6a3a', '#4a3a5a', '#a89a80', '#2a2e34', '#9a4a2a'];
    for (let x = 2; x < S - 6;) { const w = 7 + R() * 9, h = 84 + R() * 40; fill(g, C[Math.floor(R() * C.length)], x, S - h, w - 1, h); fill(g, 'rgba(230,210,160,0.6)', x + 2, S - h + 12, w - 5, 3); fill(g, 'rgba(0,0,0,0.3)', x + w - 3, S - h, 2, h); x += w; }
    fill(g, '#a88a60', 0, S - 30, S, 30); label(g, R, 50, S - 26, 30, 22);
  },
  pcb: (g, R) => {
    fill(g, '#1e6a40', 0, 0, S, S);
    for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S; line(g, 'rgba(150,210,140,0.45)', 1.5, x, y, x + 20, y, x + 30, y + 10); }
    fill(g, '#1a1a1c', 40, 40, 40, 40); fill(g, '#1a1a1c', 90, 20, 22, 14); fill(g, '#1a1a1c', 16, 96, 30, 14);
    for (let i = 0; i < 8; i++) disc(g, i % 2 ? '#c0c4c8' : '#2a4a9a', 12 + R() * 104, 12 + R() * 104, 4);
    fill(g, '#d8d8d0', 92, 100, 28, 18);
  },
  plan: (g, R) => {
    fill(g, '#eef0ee', 0, 0, S, S); g.strokeStyle = '#3a5a8a'; g.lineWidth = 2; g.strokeRect(6, 6, 116, 116); g.strokeRect(20, 22, 60, 44);
    g.beginPath(); g.arc(50, 44, 13, 0, 7); g.stroke(); line(g, '#3a5a8a', 1.5, 20, 76, 80, 76); line(g, '#3a5a8a', 1.5, 92, 22, 92, 66);
    g.strokeRect(20, 88, 40 + R() * 20, 22); g.strokeRect(84, 96, 38, 26);
  },
  paper: (g, R) => { fill(g, '#f4f2ea', 0, 0, S, S); fill(g, '#333', 16, 14, 60, 7); for (let i = 0; i < 11; i++) fill(g, '#8a8c90', 16, 32 + i * 8, 50 + R() * 46, 3); },
  mat: (g) => { fill(g, '#2f6a58', 0, 0, S, S); for (let i = 8; i < S; i += 12) { const c = i % 48 === 8 ? 'rgba(230,240,220,0.7)' : 'rgba(230,240,220,0.3)'; fill(g, c, i, 0, 1.5, S); fill(g, c, 0, i, S, 1.5); } },
  screen: (g) => {
    fill(g, '#10241c', 0, 0, S, S); for (let i = 16; i < S; i += 16) { fill(g, 'rgba(120,200,150,0.25)', i, 0, 1, S); fill(g, 'rgba(120,200,150,0.25)', 0, i, S, 1); }
    const p: number[] = []; for (let x = 0; x <= S; x += 4) p.push(x, 64 + Math.sin(x / 10) * 30); line(g, '#e8d040', 3, ...p);
  },
  gauge: (g) => { fill(g, '#d8d6cc', 0, 0, S, S); fill(g, '#1a1c1e', 12, 16, 70, 34); say(g, '12.04', 47, 34, 22, '#f05a40', 62); for (let i = 0; i < 3; i++) disc(g, '#2a2c30', 26 + i * 38, 82, 12); disc(g, '#c03028', 30, 112, 6); disc(g, '#202020', 56, 112, 6); disc(g, '#40c060', 104, 32, 7); },
  keys: (g) => { fill(g, '#a8acb0', 0, 0, S, S); for (let i = 0; i < 11; i++) for (let j = 0; j < 5; j++) fill(g, '#26282c', 8 + i * 10.3, 12 + j * 13, 8.5, 10); fill(g, '#989ca0', 40, 84, 48, 36); },
  grain: (g, R) => { fill(g, '#c8a478', 0, 0, S, S); for (let i = 0; i < 40; i++) { const y = R() * S; line(g, 'rgba(120,80,40,0.25)', 1 + R() * 2, 0, y, 64, y + R() * 6, S, y); } },
  pallet: (g, R) => {
    fill(g, '#1e1710', 0, 0, S, S); fill(g, '#a88860', 0, 0, S, 30); fill(g, '#9a7a54', 0, 104, S, 24);
    for (const x of [0, 56, 112]) fill(g, '#8e6e4a', x, 30, 16, 74);
    speckle(g, R, 200, 0.15);
  },
  open: (g, R) => { fill(g, '#2a2c30', 0, 0, S, S); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { fill(g, '#55595e', i * 42 + 3, j * 64 + 3, 38, 58); for (let k = 0; k < 14; k++) disc(g, ['#c0c4c8', '#c8a040', '#8a9096', '#c04030', '#3060b0', '#d0d0d0'][i + j * 3], i * 42 + 9 + R() * 26, j * 64 + 10 + R() * 44, 3.5); } },
  unit: (g, R) => { fill(g, '#b4b8ba', 0, 0, S, S); speckle(g, R, 200, 0.08); for (let y = 16; y < 90; y += 8) fill(g, '#4a4e52', 14, y, 100, 4); label(g, R, 16, 96, 36, 22); seams(g, 0.4); },
  film: (g, R) => { fill(g, '#c8ced4', 0, 0, S, S); film(g, R, 0.4); },
  edge: (g, R) => edge(g, R, '#d8ccb0', '#3a6a3a'),
  edge2: (g, R) => edge(g, R, '#e4e0d4', '#a83a2a'),
  edge3: (g, R) => edge(g, R, '#b89a70', '#2c4a78'),
  laptop: (g, R) => { fill(g, '#1c2028', 0, 0, S, S); fill(g, '#2a3444', 6, 8, 116, 112); for (let i = 0; i < 12; i++) fill(g, ['#7ac0e8', '#e8c060', '#90d080', '#c8ccd4'][i % 4], 14 + (i % 3) * 8, 16 + i * 8, 30 + R() * 60, 4); },
  monitor: (g) => { fill(g, '#1c2028', 0, 0, S, S); fill(g, '#3a4656', 5, 6, 118, 116); line(g, '#e8a040', 4, 40, 80, 40, 50, 64, 36, 88, 50, 88, 80, 64, 94, 40, 80); line(g, '#e8a040', 3, 40, 50, 64, 64, 88, 50); line(g, '#e8a040', 3, 64, 64, 64, 94); },
  plain: (g, R) => { kraft(g, R, '#b08a5c'); fill(g, '#c4a070', 56, 0, 16, 18); seams(g); },
  crate2: (g, R) => {
    fill(g, '#b8946a', 0, 0, S, S);
    for (let y = 0; y < S; y += 21) { fill(g, `rgba(90,60,30,${R() * 0.2})`, 0, y, S, 21); fill(g, 'rgba(50,30,15,0.6)', 0, y, S, 2); }
    speckle(g, R, 400, 0.14);
    line(g, '#8e6c46', 12, 8, 118, 62, 10); line(g, '#8e6c46', 12, 66, 10, 120, 118);
    fill(g, '#9a7650', 60, 0, 8, S); g.strokeStyle = '#9a7650'; g.lineWidth = 12; g.strokeRect(5, 7, 118, 114);
    fill(g, '#e8e2d4', 84, 50, 22, 26); seams(g, 0.4);
  },
  card5: (g, R) => { kraft(g, R, '#b68c5c'); fill(g, 'rgba(50,30,15,0.45)', 20, 30, 40, 5); fill(g, 'rgba(50,30,15,0.45)', 20, 40, 28, 5); label(g, R, 22, 84, 34, 26); seams(g); },
  hard: (g) => {
    fill(g, '#e0e0e0', 0, 0, S, S); fill(g, '#555', 0, 44, S, 6); fill(g, '#f4f4f4', 0, 8, S, 6);
    for (const x of [20, 94]) fill(g, '#2a2a2a', x, 36, 14, 26);
    fill(g, '#2a2a2a', 48, 62, 32, 12); for (const x of [40, 84]) fill(g, 'rgba(0,0,0,0.15)', x, 84, 5, 36); seams(g, 0.6);
  },
  core2: (g, R) => { kraft(g, R, '#c0ac86'); fill(g, '#a89470', 0, 0, S, 34); fill(g, 'rgba(60,45,25,0.6)', 0, 34, S, 3); fill(g, '#ece6d8', 24, 56, 80, 48); say(g, `CORE ${10 + Math.floor(R() * 80)}`, 64, 80, 22, '#333', 72); seams(g); },
  hazard: (g, R) => { kraft(g, R, '#c8ccd0'); g.save(); g.translate(44, 52); g.rotate(Math.PI / 4); fill(g, '#c8642a', -15, -15, 30, 30); g.restore(); say(g, '!', 44, 53, 20, '#111'); label(g, R, 80, 94, 34, 24); seams(g); },
};

export type Sheet = (c: Cell) => UV | undefined;
const sheets = new WeakMap<object, Sheet>();

export function goodsSheet(atlas: Pick<Atlas, 'add'> | null | undefined, scale = 1): Sheet {
  if (!atlas) return () => undefined;
  let get = sheets.get(atlas);
  if (get) return get;
  const got = new Map<Cell, UV | undefined>(), px = Math.round(S * scale);
  let full = false;
  get = (c) => {
    if (got.has(c)) return got.get(c);
    if (full) return undefined;
    const uv = addOwn(atlas, `swap|goods|${c}`, px, px, (g) => { g.scale(px / S, px / S); PAINT[c](g, makeRng(7, c)); });
    if (!uv) { full = true; return undefined; }
    const du = ((uv[2] - uv[0]) * 1.5) / S, dv = ((uv[3] - uv[1]) * 1.5) / S, at: UV = [uv[0] + du, uv[1] + dv, uv[2] - du, uv[3] - dv];
    got.set(c, at);
    return at;
  };
  sheets.set(atlas, get);
  return get;
}
