import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';

type G = CanvasRenderingContext2D;
export interface Theme { id: string; match: RegExp; ground: number; ink: number; titles: string[] }

export const THEMES: Theme[] = [
  { id: 'bees', match: /pollinat|beekeep|\bbees?\b|butterfl|insect|entomolog|flowering plants/, ground: 0x3e6a34, ink: 0xe8b030, titles: ['Meet the Bees', 'How Pollination Works', 'Life in the Hive', 'Butterflies and Moths', 'Garden for Pollinators', 'The Honey Harvest'] },
  { id: 'music', match: /\bband\b|instrument|sousa|music|orchestra/, ground: 0x6a2430, ink: 0xd8b050, titles: ['Brass and Reeds', 'The Marching Band', 'Composers', 'On Tour'] },
  { id: 'fire', match: /firefight|fire service|fire station/, ground: 0x8a2420, ink: 0xe8c060, titles: ['In Their Honor', 'Training Ground', 'Tools of the Trade', 'Service'] },
  { id: 'sport', match: /stadium|football|athletic|champion|hall of fame|basketball|golf|tennis/, ground: 0x1c335c, ink: 0xe06a2a, titles: ['Championship Seasons', 'Legends', 'Game Day', 'Through the Years'] },
  { id: 'science', match: /genom|\bigb\b|woese|biolog|science|laborator/, ground: 0x1e4a5a, ink: 0x70c0b0, titles: ['Tree of Life', 'Inside the Cell', 'Discovery', 'In the Lab'] },
  { id: 'nature', match: /natural history|fossil|skull|dinosaur|geolog/, ground: 0x5a4a34, ink: 0xd8c8a0, titles: ['Deep Time', 'Fossils', 'Ancient Seas', 'Life on Land'] },
  { id: 'ancient', match: /ancient|andean|mediterranean|antiquit|archaeolog/, ground: 0x8a4a2c, ink: 0xe8d0a8, titles: ['Vessels', 'Daily Life', 'Trade Routes', 'Woven Cloth'] },
  { id: 'archive', match: /archiv|special collection|manuscript/, ground: 0x34404e, ink: 0xd8c8a8, titles: ['From the Archives', 'Letters', 'Maps and Plans', 'Rare Books'] },
  { id: 'history', match: /histor|heritage|preservation|architectur|traction|interurban|legacy/, ground: 0x4a3a2c, ink: 0xd8b888, titles: ['Early Days', 'Main Street', 'The Railroad', 'Our Town'] },
];

export function themeOf(f: Floor, r: PRoom): number {
  const s = r.src, own = `${s.name ?? ''} ${s.use ?? ''} ${s.space?.name ?? ''} ${(s.space?.signs ?? []).map((q) => q.text).join(' ')}`.toLowerCase();
  const find = (t: string) => THEMES.findIndex((q) => q.match.test(t));
  const i = find(own);
  if (i >= 0 && THEMES[i].id !== 'history' && THEMES[i].id !== 'archive') return i;
  const j = find(`${f.b.name ?? ''} ${f.L.name ?? ''} ${s.tenant ?? ''}`.toLowerCase());
  return j >= 0 ? j : i;
}

const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
const dot = (g: G, c: string, x: number, y: number, rx: number, ry = rx, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };

function bee(g: G, x: number, y: number, s: number) {
  dot(g, 'rgba(230,240,255,.85)', x - s * 0.2, y - s * 0.55, s * 0.3, s * 0.45, -0.4); dot(g, 'rgba(230,240,255,.85)', x + s * 0.25, y - s * 0.55, s * 0.3, s * 0.45, 0.4);
  dot(g, '#e8b030', x, y, s, s * 0.6);
  g.fillStyle = '#2a2018'; for (const k of [-0.4, 0, 0.4]) g.fillRect(x + k * s - s * 0.08, y - s * 0.52, s * 0.16, s * 1.04);
  dot(g, '#2a2018', x + s, y, s * 0.35);
}
function bloom(g: G, x: number, y: number, s: number, c: string) {
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; dot(g, c, x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.4, s * 0.22, a); }
  dot(g, '#6a4020', x, y, s * 0.35);
}
function hex(g: G, x: number, y: number, s: number) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + Math.cos((i / 6) * 6.283 + 0.52) * s, y + Math.sin((i / 6) * 6.283 + 0.52) * s); g.closePath(); }

function motif(g: G, t: Theme, n: number, x: number, y: number, w: number, h: number) {
  const ink = css(t.ink), cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h) / 2;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = css(shade(t.ground, 1.35)); g.fillRect(x, y, w, h);
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = Math.max(2, s * 0.08);
  const R = (i: number) => ((Math.sin(i * 91.7 + n * 13.1) * 43758.5) % 1 + 1) % 1;
  switch (t.id) {
    case 'bees':
      if (n % 6 === 2) { for (let i = 0; i < 12; i++) for (let j = 0; j < 10; j++) { hex(g, x + i * s * 0.36 + (j % 2) * s * 0.18, y + j * s * 0.31, s * 0.19); g.fillStyle = (i + j) % 3 ? '#e0a020' : '#b87818'; g.fill(); g.strokeStyle = '#f4dc90'; g.lineWidth = 1.5; g.stroke(); } }
      else if (n % 6 === 3) { for (const k of [-1, 1]) { dot(g, '#e07a20', cx + k * s * 0.45, cy - s * 0.2, s * 0.45, s * 0.35, k * -0.4); dot(g, '#c86018', cx + k * s * 0.32, cy + s * 0.35, s * 0.3, s * 0.28); dot(g, '#fff', cx + k * s * 0.7, cy - s * 0.35, s * 0.06); } dot(g, '#201810', cx, cy, s * 0.07, s * 0.55); }
      else if (n % 6 === 4) { for (let i = 0; i < 7; i++) { const px = x + w * (0.1 + i * 0.13), py = y + h * (0.3 + R(i) * 0.4); g.fillStyle = '#2e5a28'; g.fillRect(px - 2, py, 4, h); bloom(g, px, py, s * 0.28, ['#f0d040', '#e88aa0', '#b08ad8', '#f4f0e8'][i % 4]); } }
      else if (n % 6 === 5) { for (let i = 0; i < 3; i++) { const px = x + w * (0.22 + i * 0.28); g.fillStyle = '#d88a18'; g.fillRect(px - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.9); g.fillStyle = '#c8a040'; g.fillRect(px - s * 0.33, cy - s * 0.45, s * 0.66, s * 0.15); g.fillStyle = '#f4ecd8'; g.fillRect(px - s * 0.2, cy, s * 0.4, s * 0.3); } }
      else { bloom(g, cx - s * 0.4, cy + s * 0.3, s * 0.55, n % 2 ? '#e88aa0' : '#f0d040'); bloom(g, cx + s * 0.6, cy + s * 0.55, s * 0.4, '#b08ad8'); bee(g, cx + s * 0.2, cy - s * 0.35, s * 0.35); }
      break;
    case 'music':
      g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x, cy - s * 0.4 + i * s * 0.2); g.lineTo(x + w, cy - s * 0.4 + i * s * 0.2); g.stroke(); }
      for (let i = 0; i < 6; i++) { const px = x + w * (0.12 + i * 0.15), py = cy + (R(i) - 0.5) * s * 0.7; dot(g, '#fff4dc', px, py, s * 0.12, s * 0.09, -0.3); g.fillRect(px + s * 0.09, py - s * 0.55, 2.5, s * 0.55); }
      break;
    case 'fire':
      for (let i = 0; i < 4; i++) { g.save(); g.translate(cx, cy); g.rotate((i * Math.PI) / 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(-s * 0.4, -s * 0.8); g.lineTo(s * 0.4, -s * 0.8); g.fill(); g.restore(); }
      dot(g, css(t.ground), cx, cy, s * 0.3);
      break;
    case 'sport':
      g.fillStyle = '#3c7a3c'; g.fillRect(x, y, w, h); g.strokeStyle = '#f0f0e8'; g.lineWidth = 2;
      for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(x + (w * i) / 8, y); g.lineTo(x + (w * i) / 8, y + h); g.stroke(); }
      dot(g, ink, cx, cy, s * 0.6); g.fillStyle = '#fff'; g.font = `bold ${Math.round(s * 0.6)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String([77, 12, 24, 50][n % 4]), cx, cy);
      break;
    case 'science':
      for (const k of [0, Math.PI]) { g.strokeStyle = k ? '#f0e0a0' : ink; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(x + (w * i) / 40, cy + Math.sin(i / 5 + k) * s * 0.55); g.stroke(); }
      g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i <= 40; i += 2) { const q = Math.sin(i / 5) * s * 0.55; g.beginPath(); g.moveTo(x + (w * i) / 40, cy + q); g.lineTo(x + (w * i) / 40, cy - q); g.stroke(); }
      break;
    case 'nature':
      g.beginPath(); for (let i = 0; i < 80; i++) { const a = i / 6, q = (s * 0.85 * i) / 80; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.stroke();
      break;
    case 'ancient':
      if (n % 2) for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { g.fillStyle = ['#c8783a', '#2a4a6a', '#e8d0a8', '#6a2a20'][(i + j) % 4]; g.fillRect(x + (i * w) / 6, y + (j * h) / 5, w / 6 + 1, h / 5 + 1); }
      else { dot(g, '#c8783a', cx, cy + s * 0.15, s * 0.5, s * 0.6); g.fillRect(cx - s * 0.2, cy - s * 0.8, s * 0.4, s * 0.5); g.fillStyle = '#2a1a10'; g.fillRect(cx - s * 0.48, cy, s * 0.96, s * 0.18); }
      break;
    default:
      g.fillStyle = '#c8b088'; g.fillRect(x, y, w, h); g.fillStyle = '#6a5038';
      if (t.id === 'archive' || n % 2) { g.fillStyle = '#e8dcc0'; g.fillRect(cx - s * 0.9, cy - s * 0.65, s * 1.8, s * 1.3); g.fillStyle = '#6a5038'; for (let i = 0; i < 8; i++) for (const k of [-0.8, 0.1]) g.fillRect(cx + k * s, cy - s * 0.5 + i * s * 0.13, s * (0.5 + R(i) * 0.2), 2); }
      else { for (let i = 0; i < 6; i++) { const bh = h * (0.3 + R(i) * 0.4); g.fillRect(x + (i * w) / 6 + 2, y + h - bh, w / 6 - 4, bh); } g.fillRect(x, y + h * 0.9, w, h * 0.1); }
  }
  g.restore();
}

function board(g: G, w: number, h: number, t: Theme, n: number) {
  g.fillStyle = '#f2ede2'; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = css(t.ground); g.fillRect(-2, -2, w + 4, h * 0.17 + 2);
  g.fillStyle = '#fff8e8'; g.font = `bold ${Math.round(h * 0.075)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(t.titles[n % t.titles.length], w / 2, h * 0.085, w * 0.9);
  const text = (x: number, y: number, tw: number, k: number) => { g.fillStyle = '#5a544a'; for (let i = 0; i < k; i++) g.fillRect(x, y + i * h * 0.037, tw * (i % 4 === 3 ? 0.55 : 1), 3); };
  if (n % 3 === 0) { motif(g, t, n, w * 0.07, h * 0.22, w * 0.86, h * 0.42); text(w * 0.1, h * 0.7, w * 0.8, 7); }
  else if (n % 3 === 1) { text(w * 0.1, h * 0.23, w * 0.8, 5); motif(g, t, n, w * 0.07, h * 0.45, w * 0.86, h * 0.5); }
  else { motif(g, t, n, w * 0.07, h * 0.22, w * 0.5, h * 0.4); text(w * 0.62, h * 0.24, w * 0.3, 10); motif(g, t, n + 1, w * 0.43, h * 0.66, w * 0.5, h * 0.29); text(w * 0.08, h * 0.68, w * 0.3, 7); }
}

const front = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);

function pot(M: Mesher, x: number, y: number, z: number, s: number, c: number) {
  M.cyl('gloss', c, x, y, z, 0.08 * s, 0.12 * s, 0.17 * s, 10); M.cyl('gloss', c, x, y + 0.12 * s, z, 0.17 * s, 0.16 * s, 0.08 * s, 10);
  M.cyl('paint', 0x2a1c14, x, y + 0.1 * s, z, 0.172 * s, 0.04 * s, 0.172 * s, 10); M.cyl('gloss', c, x, y + 0.28 * s, z, 0.08 * s, 0.1 * s, 0.11 * s, 10);
}
function cup(M: Mesher, x: number, y: number, z: number, s: number, c = 0xd0a840) {
  M.box('wood', 0x3a2a20, x, y, z, 0.18 * s, 0.08 * s, 0.18 * s, 'b'); M.cyl('metal', c, x, y + 0.08 * s, z, 0.03 * s, 0.12 * s, 0.03 * s, 6);
  M.cyl('metal', c, x, y + 0.2 * s, z, 0.04 * s, 0.16 * s, 0.12 * s, 10);
}
function horn(M: Mesher, x: number, y: number, z: number, s: number) {
  M.cyl('metal', 0xd0a840, x, y, z, 0.03 * s, 0.3 * s, 0.05 * s, 8); M.cyl('metal', 0xd0a840, x, y + 0.3 * s, z, 0.05 * s, 0.12 * s, 0.16 * s, 12);
  M.rod('metal', 0xc09a38, [x + 0.08 * s, y + 0.05 * s, z], [x + 0.08 * s, y + 0.28 * s, z], 0.03 * s);
}
function flower(M: Mesher, x: number, y: number, z: number, h: number, s: number, c: number) {
  M.box('paint', 0x3e7a34, x, y, z, 0.02 * s + 0.01, h, 0.02 * s + 0.01, 'tb');
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; M.ball('paint', c, x + Math.cos(a) * 0.1 * s, y + h, z + Math.sin(a) * 0.1 * s, 0.08 * s, 0.025 * s, 0.08 * s, 6); }
  M.ball('paint', 0x5a3418, x, y + h + 0.02 * s, z, 0.06 * s, 0.04 * s, 0.06 * s, 6);
}
const PETALS = [0xf0c030, 0xe07090, 0xa080d8, 0xf08a30, 0xf4f0e8];

export function drawThemed(S: Stage, it: Item, name: string) {
  const { M, atlas } = S, { w, h, d } = it, t = THEMES[Math.floor(it.tint / 8)] ?? THEMES[THEMES.length - 1], n = it.tint % 8, hd = d / 2;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, 'b');
  if (name === 'topic') {
    B('paint', 0x2e2c2a, 0, 0, 0, w, h, d);
    front(M, 'sign', 0xffffff, 0, 0.03, -hd - 0.005, w - 0.06, h - 0.06, atlas.add(`leisure|topic${t.id}${n % 6}`, 192, 240, (g, a, b) => board(g, a, b, t, n % 6)));
    return;
  }
  if (name === 'mural') {
    B('paint', shade(t.ground, 0.7), 0, 0, 0, w, h, d);
    front(M, 'sign', 0xffffff, 0, 0.05, -hd - 0.005, w - 0.1, h - 0.1, atlas.add(`leisure|mural${t.id}`, 384, 192, (g, a, b) => { motif(g, t, 0, 0, 0, a / 2, b); motif(g, t, t.id === 'bees' ? 3 : 1, a / 2, 0, a / 2, b); }));
    return;
  }
  if (name === 'case') {
    const y = 0.85;
    B('wood', 0x7a5c40, 0, 0, 0, w, y, d); B('fabric', 0xe4dccb, 0, y, 0, w - 0.06, 0.01, d - 0.06);
    B('glass', 0xc8d8e0, 0, y, 0, w - 0.02, h - y, d - 0.02);
    for (const i of [-1, 1]) for (const j of [-1, 1]) B('metal', 0x3a3a3a, i * (w / 2 - 0.015), y, j * (hd - 0.015), 0.025, h - y, 0.025);
    B('wood', 0x7a5c40, 0, h - 0.04, 0, w, 0.04, d);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w * 0.3, k = t.id === 'bees' ? n % 4 : (i + n) % 3, o = y + 0.01;
      switch (t.id) {
        case 'bees':
          if (k === 0) { B('wood', 0xb08a50, x, o, 0, 0.36, 0.3, 0.04); front(M, 'paint', 0xe0a020, x, o + 0.03, -0.025, 0.3, 0.24); }
          else if (k === 3) flower(M, x, o, 0, 0.2 + i * 0.05, 0.8, PETALS[i]);
          else if (k === 1) for (let q = 0; q < 3; q++) { M.cyl('gloss', 0xd88a18, x + (q - 1) * 0.12, o, (q % 2) * 0.1, 0.05, 0.13, 0.05, 8); M.cyl('metal', 0xc8a040, x + (q - 1) * 0.12, o + 0.13, (q % 2) * 0.1, 0.052, 0.02, 0.052, 8); }
          else { B('paint', 0xf4f0e4, x, o, 0, 0.4, 0.03, 0.4); for (let q = 0; q < 6; q++) M.ball('paint', PETALS[q % 5], x + ((q % 3) - 1) * 0.12, o + 0.04, (q < 3 ? -1 : 1) * 0.09, 0.05, 0.01, 0.035, 6); }
          break;
        case 'music': if (k === 1) M.cyl('gloss', 0x8a2020, x, o, 0, 0.16, 0.2, 0.16, 12); else horn(M, x, o, 0, 0.9 + k * 0.1); break;
        case 'fire': if (k === 1) M.cyl('gloss', 0xb02020, x, o, 0, 0.07, 0.35, 0.07, 8); else { M.cyl('gloss', k ? 0x202020 : 0xb02020, x, o + 0.05, 0, 0.17, 0.02, 0.17, 10); M.ball('gloss', k ? 0x202020 : 0xb02020, x, o + 0.08, 0, 0.12, 0.11, 0.13, 8); } break;
        case 'sport': if (k === 1) M.ball('fabric', 0x7a3e20, x, o + 0.09, 0, 0.14, 0.085, 0.085, 8); else cup(M, x, o, 0, 1 + k * 0.15); break;
        case 'science': for (let q = 0; q < 5; q++) M.ball('gloss', [0xd05050, 0x5080d0, 0xe0c050][(q + k) % 3], x + Math.cos(q * 1.3) * 0.1, o + 0.08 + q * 0.06, Math.sin(q * 1.3) * 0.1, 0.05, 0.05, 0.05, 6); break;
        case 'nature': if (k === 1) M.ball('stone', 0xd8ccb0, x, o + 0.12, 0, 0.12, 0.12, 0.18, 8); else M.cyl('stone', 0xa89878, x, o, 0, 0.16, 0.06, 0.1, 10); break;
        case 'ancient': pot(M, x, o, 0, 0.8 + k * 0.15, [0xb8683a, 0x7a5a40, 0x4a6a7a][k]); break;
        default: B('fabric', [0x6a2a24, 0x2a4a3a, 0x3a3a5a][k], x, o, 0, 0.36, 0.04, 0.28); B('paint', 0xece2c8, x, o + 0.04, 0, 0.33, 0.015, 0.25); if (t.id === 'history' && k === 2) pot(M, x, o + 0.05, 0, 0.6, 0x8a7a60);
      }
    }
    return;
  }
  if (name === 'hive') {
    B('wood', 0x6a4a30, 0, 0, 0, w, 0.3, d);
    for (let i = 0; i < 3; i++) { B('paint', [0xf0ece0, 0xe8d8a0, 0xf0ece0][(i + n) % 3], 0, 0.3 + i * 0.28, 0, w - 0.1, 0.27, d - 0.1); front(M, 'paint', 0x8a7a60, 0, 0.45 + i * 0.28, -hd + 0.045, 0.16, 0.03); }
    B('metal', 0xb8bcc0, 0, 1.14, 0, w, 0.08, d); front(M, 'paint', 0x201810, 0, 0.31, -hd + 0.045, w * 0.6, 0.04);
    return;
  }
  const y = 0.5;
  B('paint', t.id === 'bees' ? 0x6a4a30 : shade(t.ground, 0.75), 0, 0, 0, w, y, d);
  switch (t.id) {
    case 'bees':
      B('paint', 0x4a7a38, 0, y, 0, w - 0.1, 0.04, d - 0.1);
      for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.25 + (i % 3) * 0.2; flower(M, Math.cos(a) * q * w * 0.8, y, Math.sin(a) * q * d * 0.8, 0.4 + (i % 4) * 0.25, 1.3, PETALS[i % 5]); }
      B('metal', 0x333333, 0, y, 0, 0.03, 1.2, 0.03);
      M.ball('paint', 0xe8b030, 0, y + 1.3, 0, 0.32, 0.2, 0.2, 10);
      for (const k of [-0.12, 0.02, 0.14]) M.ball('paint', 0x2a2018, k, y + 1.3, 0, 0.05, 0.205, 0.205, 8);
      M.ball('paint', 0x2a2018, -0.36, y + 1.3, 0, 0.13, 0.13, 0.13, 8);
      for (const k of [-1, 1]) M.ball('glass', 0xe0ecf4, 0.05, y + 1.52, k * 0.22, 0.22, 0.02, 0.16, 8);
      break;
    case 'music': M.cyl('gloss', 0x7a1e24, -0.2, y, 0, 0.4, 0.45, 0.4, 14); M.cyl('paint', 0xf0ece0, -0.2, y + 0.45, 0, 0.39, 0.01, 0.39, 14); horn(M, 0.45, y, 0, 2.4); break;
    case 'fire': M.cyl('gloss', 0xb02020, 0, y, 0, 0.16, 0.6, 0.14, 10); M.ball('gloss', 0xb02020, 0, y + 0.6, 0, 0.15, 0.1, 0.15, 10); M.rod('metal', 0xc0c0c0, [-0.26, y + 0.4, 0], [0.26, y + 0.4, 0], 0.12); break;
    case 'sport': cup(M, 0, y, 0, 3); cup(M, -0.5, y, 0, 1.8, 0xc0c4c8); cup(M, 0.5, y, 0, 1.8, 0xc0c4c8); break;
    case 'science':
      for (let i = 0; i < 16; i++) { const a = i * 0.6, px = Math.cos(a) * 0.3, pz = Math.sin(a) * 0.3, py = y + 0.1 + i * 0.09; M.ball('gloss', 0x50b0a0, px, py, pz, 0.06, 0.06, 0.06, 6); M.ball('gloss', 0xe0c060, -px, py, -pz, 0.06, 0.06, 0.06, 6); M.rod('paint', 0xeeeeee, [px, py, pz], [-px, py, -pz], 0.02); }
      break;
    case 'nature':
      M.rod('stone', 0xd8ccb0, [-0.7, y + 0.7, 0], [0.6, y + 0.8, 0], 0.08); M.ball('stone', 0xd8ccb0, 0.75, y + 0.85, 0, 0.22, 0.13, 0.13, 8);
      for (let i = 0; i < 6; i++) for (const k of [-1, 1]) M.rod('stone', 0xd0c4a8, [-0.4 + i * 0.15, y + 0.74, 0], [-0.4 + i * 0.15, y + 0.4, k * 0.25], 0.03);
      for (const k of [-0.4, 0.4]) B('metal', 0x333333, k, y, 0, 0.03, 0.75, 0.03);
      break;
    case 'ancient': pot(M, 0, y, 0, 2.6, 0xb8683a); pot(M, -0.55, y, 0.1, 1.5, 0x7a5a40); pot(M, 0.55, y, -0.1, 1.7, 0x9a6a48); break;
    default:
      B('paint', 0x8a8a70, 0, y, 0, w - 0.1, 0.03, d - 0.1); B('paint', 0x5a5650, 0, y + 0.03, 0, w - 0.1, 0.01, 0.25);
      for (let i = 0; i < 8; i++) B('paint', [0x9a5a44, 0xc8b088, 0x7a6a5a, 0xa87a58][i % 4], -w / 2 + 0.3 + (i % 4) * ((w - 0.6) / 3), y + 0.03, (i < 4 ? -1 : 1) * 0.3, 0.3, 0.15 + ((i * 7) % 3) * 0.08, 0.25);
  }
}
