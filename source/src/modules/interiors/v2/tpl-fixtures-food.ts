
import type { Atlas } from '../atlas.ts';
import { rgb, shade, type Mesher, type UV } from '../mesher.ts';
import type { Cook } from './tpl-fixtures-cuisine.ts';
import { turn, type Laid } from './tpl-fixtures-draw.ts';

type G = CanvasRenderingContext2D;
type Pen = Pick<Atlas, 'add'>;
type V = [number, number, number];
const TAU = Math.PI * 2;

export type Dish = 'ramen' | 'shoyu' | 'gyoza' | 'sushi' | 'maki' | 'miso' | 'sake' | 'poke' | 'poke2' | 'banchan' | 'meat' | 'grill' | 'bibimbap' | 'jjigae' | 'kchicken'
  | 'rice' | 'combo' | 'combo2' | 'kungpao' | 'greens' | 'lomein' | 'chili' | 'mapo' | 'beefnoodle' | 'malatang' | 'steamer' | 'steamer2'
  | 'padthai' | 'curry' | 'greencurry' | 'rolls' | 'tomyum' | 'pho' | 'bun'
  | 'thali' | 'kadai' | 'kadai2' | 'naan' | 'kebab' | 'falafel' | 'hummus' | 'pita' | 'jollof' | 'stew' | 'injera' | 'plantain'
  | 'tacos' | 'enchilada' | 'chips' | 'guac' | 'pasta' | 'pasta2' | 'parm' | 'bread' | 'slice' | 'pizza' | 'pizza2' | 'brisket' | 'ribs' | 'mac' | 'boba' | 'boba2';

type Form = ['bowl' | 'deep' | 'plate' | 'heap' | 'tray' | 'pot' | 'steam' | 'basket' | 'board' | 'cup' | 'flask' | 'small', number, number];
const WHITE = 0xf2eee6, BLACK = 0x2a2422, WOOD = 0xb88a58, STEEL = 0xa8acb0, BRASS = 0xb8743a;
const FORMS: Record<Dish, Form> = {
  ramen: ['deep', 0.115, 0x7a2a1e], shoyu: ['deep', 0.115, BLACK], gyoza: ['tray', 0.12, BLACK], sushi: ['board', 0.15, WOOD], maki: ['tray', 0.14, BLACK], miso: ['small', 0.065, 0x7a2018], sake: ['flask', 0.04, 0xe8e4dc],
  poke: ['bowl', 0.12, 0xc8a878], poke2: ['bowl', 0.12, 0xc8a878], banchan: ['small', 0.06, WHITE], meat: ['tray', 0.13, WHITE], grill: ['pot', 0.2, 0x6a6664],
  bibimbap: ['deep', 0.115, BLACK], jjigae: ['deep', 0.1, BLACK], kchicken: ['basket', 0.13, 0x8a5a30],
  rice: ['small', 0.065, 0xe8ecf0], combo: ['heap', 0.135, WHITE], combo2: ['heap', 0.135, 0x3a3430], kungpao: ['heap', 0.14, 0x3a5a9a], greens: ['heap', 0.13, WHITE], lomein: ['heap', 0.14, 0x7a2a1e], chili: ['bowl', 0.16, WHITE], mapo: ['bowl', 0.15, WHITE],
  beefnoodle: ['deep', 0.125, 0x2a4a8a], malatang: ['deep', 0.13, 0xc8a040], steamer: ['steam', 0.11, 0xc8a068], steamer2: ['steam', 0.11, 0xc8a068],
  padthai: ['heap', 0.135, WHITE], curry: ['bowl', 0.13, 0x3a6a5a], greencurry: ['bowl', 0.13, WHITE], rolls: ['tray', 0.12, WHITE], tomyum: ['pot', 0.13, STEEL],
  pho: ['deep', 0.13, WHITE], bun: ['bowl', 0.12, 0x4a7a8a],
  thali: ['plate', 0.16, 0x8a8478], kadai: ['pot', 0.12, BRASS], kadai2: ['pot', 0.12, BRASS], naan: ['basket', 0.13, 0x8a5a30],
  kebab: ['plate', 0.15, WHITE], falafel: ['plate', 0.14, 0x2a4a8a], hummus: ['bowl', 0.11, 0xa85a3a], pita: ['basket', 0.12, 0x8a5a30],
  jollof: ['heap', 0.135, WHITE], stew: ['bowl', 0.12, 0x6a3a24], injera: ['plate', 0.22, 0x8a6a3a], plantain: ['plate', 0.11, WHITE],
  tacos: ['plate', 0.15, 0xb8643a], enchilada: ['plate', 0.15, 0x2a5a8a], chips: ['basket', 0.12, 0xa82a24], guac: ['small', 0.08, 0x4a4a48],
  pasta: ['heap', 0.14, WHITE], pasta2: ['heap', 0.14, WHITE], parm: ['plate', 0.15, WHITE], bread: ['basket', 0.11, 0x8a5a30], slice: ['plate', 0.13, WHITE], pizza: ['plate', 0.21, 0xa87a4a], pizza2: ['plate', 0.21, 0xa87a4a],
  brisket: ['tray', 0.16, STEEL], ribs: ['tray', 0.16, STEEL], mac: ['small', 0.08, BLACK], boba: ['cup', 0.042, 0xc89a70], boba2: ['cup', 0.042, 0x8aa860],
};

function rnd(seed: number) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
const dot = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const oval = (g: G, c: string, x: number, y: number, rx: number, ry: number, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
const rect = (g: G, c: string, x: number, y: number, w: number, h: number, a = 0) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.fillRect(-w / 2, -h / 2, w, h); g.restore(); };
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;

function paintTop(g: G, d: Dish) {
  const r = rnd(d.length * 13 + d.charCodeAt(1)), C = 48;
  const bg = (c: string) => { g.fillStyle = c; g.fillRect(-4, -4, 104, 104); };
  const bits = (cs: string[], n: number, s: number, R = 40, cx = C, cy = C, long = 1) => {
    for (let i = 0; i < n; i++) { const a = r() * TAU, q = Math.sqrt(r()) * R; oval(g, cs[i % cs.length], cx + Math.cos(a) * q, cy + Math.sin(a) * q, s * long * (0.7 + r() * 0.6), s * (0.7 + r() * 0.6), r() * TAU); }
  };
  const strands = (c: string, n: number, R = 38, t = 2.5, cx = C, cy = C) => {
    g.strokeStyle = c; g.lineWidth = t;
    for (let i = 0; i < n; i++) { const a = r() * TAU, q = r() * R * 0.6; g.beginPath(); g.arc(cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * (0.3 + r() * 0.4), a, a + 2 + r() * 2); g.stroke(); }
  };
  const rim = (c: string, inner: string, k = 36) => { bg(c); dot(g, 'rgba(0,0,0,0.12)', C, C, k + 3); dot(g, inner, C, C, k); };
  const egg = (x: number, y: number) => { oval(g, '#f6efe0', x, y, 11, 9, 0.4); dot(g, '#e8901e', x, y, 6); };
  const herb = (n = 14, R = 30) => bits(['#3f7a2a', '#6aa040'], n, 2.2, R);
  const W = css(WHITE);
  switch (d) {
    case 'ramen': case 'shoyu':
      bg(d === 'ramen' ? '#e0b070' : '#8a5428'); strands('#f0d890', 16, 30, 3, 40, 56);
      rect(g, '#1e2a1e', 66, 20, 26, 22, 0.5);
      for (const [x, y] of [[30, 34], [40, 26]]) { dot(g, '#9a5a3a', x, y, 13); dot(g, '#c88a68', x, y, 9); dot(g, '#e0b090', x, y, 4); }
      egg(64, 58); egg(52, 72); bits(['#4a9a3a', '#8ac060'], 16, 2.5, 12, 40, 54); return;
    case 'beefnoodle': case 'malatang':
      bg(d === 'malatang' ? '#b83a18' : '#9a5a2a'); strands('#ecd8a0', 14, 32);
      bits(['#6a3a24', '#7a4a2c'], 7, 8, 26, C, C, 1.3);
      if (d === 'malatang') { bits(['#f0e8d8', '#e8c060'], 6, 6, 30); }
      oval(g, '#4a8a3a', 66, 34, 14, 7, 0.6); oval(g, '#c8d8a0', 60, 40, 8, 4, 0.6); herb(); return;
    case 'pho':
      bg('#b88850'); strands('#f4ecd8', 18, 34, 3); bits(['#b86a60', '#9a5a48'], 7, 9, 22, 44, 50, 1.5);
      g.strokeStyle = '#f8f4ec'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(25 + r() * 46, 25 + r() * 46, 7, 0, 4); g.stroke(); }
      bits(['#2f7a2a', '#4a9a3a'], 10, 5, 14, 64, 34, 1.6); dot(g, '#a8c040', 30, 68, 8); return;
    case 'bun': rim('#f4ecd8', '#f0e8d0', 44); strands('#d8ccb0', 14); bits(['#4a9a3a', '#e8802a'], 20, 3, 18, 34, 40, 2); bits(['#8a4a24', '#a8602e'], 9, 7, 18, 60, 58); return;
    case 'miso': bg('#b88848'); bits(['#f4ecd8'], 6, 5, 26); bits(['#2a4a2a', '#5a9a3a'], 10, 3, 28); return;
    case 'gyoza': case 'rolls':
      bg(d === 'gyoza' ? '#2a2422' : W);
      for (let i = 0; i < 4; i++) { const x = 18 + i * 20; if (d === 'gyoza') { oval(g, '#c88a40', x, 48, 8, 26); oval(g, '#ecd8a8', x, 46, 6, 22); } else { rect(g, '#c88a3a', x, 48, 13, 56, 0.1); rect(g, '#e0aa5a', x - 2, 48, 5, 52, 0.1); } }
      return;
    case 'sushi':
      bg('#c89a64'); for (let i = 0; i < 6; i++) rect(g, 'rgba(120,80,40,0.25)', 48, 8 + i * 16, 100, 2);
      ['#f08050', '#c82a30', '#f0d8c0', '#f08050', '#e8b040', '#c82a30'].forEach((c, i) => { const x = 20 + (i % 3) * 28, y = i < 3 ? 28 : 68; oval(g, '#f8f4ea', x, y, 11, 16); oval(g, c, x, y, 10, 17); rect(g, 'rgba(255,255,255,0.5)', x, y - 5, 14, 2, 0.4); rect(g, 'rgba(255,255,255,0.5)', x, y + 4, 14, 2, 0.4); });
      return;
    case 'maki':
      bg('#2a2422');
      for (let i = 0; i < 6; i++) { const x = 18 + (i % 3) * 30, y = i < 3 ? 28 : 68; dot(g, '#101810', x, y, 14); dot(g, '#f6f2e8', x, y, 12); dot(g, i % 2 ? '#f08050' : '#c82a30', x, y, 6); dot(g, '#8ab040', x + 3, y + 2, 3.5); }
      return;
    case 'poke': case 'poke2':
      bg('#f4f0e4'); bits([d === 'poke' ? '#c83a40' : '#f08050'], 16, 6, 18, 34, 36); bits(['#7ab040', '#6aa030'], 14, 4, 14, 64, 34); bits(['#f0b030'], 8, 5, 12, 64, 64); bits(['#3a5a2a', '#e8e0c0'], 12, 4, 14, 34, 66); return;
    case 'banchan': rim(W, '#c8401e', 38); bits(['#e86a3a', '#f0a070', '#a82a18'], 14, 6, 26, C, C, 1.5); return;
    case 'meat': bg(W); for (let i = 0; i < 5; i++) { rect(g, '#b83a40', 18 + i * 15, 48, 14, 64, 0.2); for (let j = 0; j < 4; j++) rect(g, '#f0c8c0', 14 + i * 15 + j * 3, 26 + j * 15, 10, 3, 0.5); } return;
    case 'grill':
      bg('#3a3432'); g.strokeStyle = '#6a6460'; g.lineWidth = 2; for (let q = 10; q < 48; q += 9) { g.beginPath(); g.arc(C, C, q, 0, TAU); g.stroke(); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, x = C + Math.cos(a) * 24, y = C + Math.sin(a) * 24; oval(g, i % 3 ? '#8a4a2a' : '#c86a60', x, y, 13, 8, a + 1.5); rect(g, '#3a2014', x, y, 18, 2, a + 1); rect(g, '#3a2014', x + 2, y + 4, 14, 2, a + 1); }
      bits(['#e8d8a0', '#5a9a3a'], 6, 4, 8); return;
    case 'bibimbap':
      bg('#e8dcc0'); ['#e8802a', '#3a7a2a', '#7a4a2a', '#f0e0a0', '#c8401e', '#8a6a4a'].forEach((c, i) => { const a = (i / 6) * TAU; bits([c], 10, 6, 12, C + Math.cos(a) * 26, C + Math.sin(a) * 26); });
      egg(C, C); return;
    case 'jjigae': bg('#c0401c'); bits(['#f4ecd8'], 7, 7, 28); bits(['#e8704a', '#a82a18'], 8, 6, 30, C, C, 1.6); herb(); return;
    case 'kchicken': bg('#efe6d0'); bits(['#b8401a', '#d0602a', '#c8802a'], 14, 10, 30, C, C, 1.3); bits(['#f4ecd8'], 20, 1.5, 30); return;
    case 'rice': bg('#f4f0e6'); bits(['#e4dccb', '#ffffff'], 40, 2.5, 42, C, C, 1.8); return;
    case 'kungpao': bg('#6a2a14'); bits(['#b8642a', '#c8803a', '#a84a20'], 28, 7, 44); bits(['#d02a18', '#e8c890', '#4a9a3a'], 22, 3, 44, C, C, 1.6); return;
    case 'greens': bg('#2f5a24'); bits(['#4a8a3a', '#2f6a2a', '#a8c880'], 30, 6, 44, C, C, 2); return;
    case 'lomein': bg('#8a5a24'); strands('#d8a050', 34, 44, 3); bits(['#e8702a', '#4a9a3a'], 18, 3, 42, C, C, 2); return;
    case 'combo': case 'combo2':
      bg(d === 'combo' ? '#a04a18' : '#5a2a14'); bits(d === 'combo' ? ['#d0702a', '#c0601e', '#e08a3a'] : ['#6a3420', '#7a4228', '#4a2414'], 26, 8, 44);
      bits(d === 'combo' ? ['#f0e0b0', '#4a8a34'] : ['#3f7a2a', '#5a9a3a'], 14, d === 'combo' ? 3 : 7, 40); return;
    case 'chili': bg('#a82a14'); bits(['#e8d0b0', '#c88a50'], 10, 7, 28, C, C, 1.4); bits(['#d8201a', '#e8401a', '#7a140c'], 34, 3.5, 40, C, C, 2.4); herb(10); return;
    case 'mapo': bg('#b8401a'); for (let i = 0; i < 14; i++) { const a = r() * TAU, q = r() * 34; rect(g, '#f0d8a8', C + Math.cos(a) * q, C + Math.sin(a) * q, 13, 13, r()); } bits(['#6a2a14'], 16, 3, 36); herb(10); return;
    case 'steamer': case 'steamer2':
      bg('#a8844e'); for (let i = 0; i < 8; i++) rect(g, '#8a6a3a', 48, 6 + i * 12, 100, 2);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6, x = C + Math.cos(a) * 20, y = C + Math.sin(a) * 20; if (d === 'steamer') { dot(g, '#e8d8c0', x, y, 13); dot(g, '#f8f0e4', x - 2, y - 2, 9); dot(g, '#d8c0a0', x, y, 3); } else { dot(g, '#e8c050', x, y, 12); dot(g, '#c8a080', x, y, 9); dot(g, '#f08030', x, y, 4); } }
      return;
    case 'padthai': bg('#c07a2a'); strands('#e8b060', 32, 44, 3.5); bits(['#f08060'], 7, 6, 34, C, C, 1.4); bits(['#f4ecd8', '#6aa040'], 14, 2.5, 12, 66, 60, 2.5); dot(g, '#a8c040', 30, 64, 7); return;
    case 'curry': case 'greencurry': bg('#f4f0e6'); dot(g, d === 'curry' ? '#c8501e' : '#a8b060', 56, 52, 32); bits(['#e8c890', '#f4e0b0'], 8, 6, 22, 56, 52); bits(['#3a7a2a', '#d02a18'], 10, 3, 24, 56, 52, 1.8); return;
    case 'tomyum': bg('#d8602a'); bits(['#f09070', '#e8dcc0'], 8, 7, 30, C, C, 1.4); bits(['#3a7a2a', '#c8d080'], 12, 3, 32, C, C, 2); return;
    case 'thali':
      bg('#9a9488'); dot(g, '#f4f0e6', 48, 56, 16); oval(g, '#d8a860', 66, 70, 16, 10, -0.6);
      ['#d8701e', '#4a7a2a', '#e0a82a', '#f4f0e6'].forEach((c, i) => { const a = 3.4 + i * 0.85, x = C + Math.cos(a) * 28, y = C + Math.sin(a) * 28; dot(g, '#8a8e92', x, y, 12); dot(g, c, x, y, 10); });
      return;
    case 'kadai': bg('#d0661e'); bits(['#b8501a', '#e08a3a'], 10, 7, 30); g.strokeStyle = '#f8e8c8'; g.lineWidth = 4; g.beginPath(); g.arc(C, C, 18, 0, 4.5); g.stroke(); herb(8); return;
    case 'kadai2': bg('#4a6a24'); for (let i = 0; i < 9; i++) { const a = r() * TAU, q = r() * 30; rect(g, '#f0e0b0', C + Math.cos(a) * q, C + Math.sin(a) * q, 12, 12, r()); } return;
    case 'naan': case 'pita': case 'bread':
      bg(d === 'bread' ? '#f0e8d8' : '#a83a2a');
      for (let i = 0; i < 3; i++) { const x = 36 + i * 12, y = 40 + i * 8; if (d === 'bread') { oval(g, '#a8703a', x, y, 26, 12, 0.7); oval(g, '#e8d0a0', x, y, 21, 8, 0.7); } else { oval(g, '#c89858', x, y, d === 'naan' ? 32 : 24, d === 'naan' ? 20 : 24, 0.5 + i); oval(g, '#e4c088', x, y, d === 'naan' ? 28 : 21, d === 'naan' ? 17 : 21, 0.5 + i); } }
      bits(['#7a4a24'], 12, 3, 26); return;
    case 'kebab': rim(W, '#e8c060', 36); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) rect(g, j % 3 === 2 ? '#c83a20' : '#7a4024', 28 + j * 13, 32 + i * 16, 11, 11, 0.3); bits(['#f4f0e6'], 8, 3, 26); return;
    case 'falafel': rim('#2a4a8a', '#e8d8b0', 36); bits(['#7a4a20', '#8a5a28'], 6, 9, 18); bits(['#4a9a3a', '#d83a2a'], 14, 4, 10, 66, 62); return;
    case 'hummus': bg('#dcc49a'); g.strokeStyle = '#c8a878'; g.lineWidth = 4; g.beginPath(); g.arc(C, C, 26, 0, 5); g.stroke(); dot(g, '#c8a030', C, C, 12); bits(['#b8401a', '#e8d0a0'], 10, 3, 14); herb(6, 20); return;
    case 'jollof': bg('#c0582a'); bits(['#e8803a', '#b84a20'], 60, 2.5, 46); oval(g, '#8a4a20', 56, 44, 16, 10, 0.5); bits(['#e8b040'], 4, 6, 10, 34, 62, 1.5); return;
    case 'stew': bg('#7a3a1a'); bits(['#5a2a14', '#c8702a', '#4a7a2a'], 16, 6, 32); dot(g, '#f0e8d0', 34, 40, 14); return;
    case 'injera': bg('#b8a088'); bits(['#a08870'], 40, 2, 44); ['#8a2a14', '#d8a020', '#3a6a24', '#c8601e', '#7a3a20', '#e8d8a0'].forEach((c, i) => { const a = (i / 6) * TAU; dot(g, c, C + Math.cos(a) * 26, C + Math.sin(a) * 26, 11); }); dot(g, '#a83a1a', C, C, 10); return;
    case 'plantain': rim(W, W, 36); bits(['#d8902a', '#b86a20'], 12, 6, 26, C, C, 1.6); return;
    case 'tacos': rim('#b8643a', '#e8c890', 38); for (let i = 0; i < 3; i++) { const y = 28 + i * 20; oval(g, '#e0b060', C, y, 24, 10); oval(g, '#7a3a20', C, y, 18, 5); bits(['#4a9a3a', '#f4f0e6', '#d83a2a'], 8, 2.5, 12, C, y); } return;
    case 'enchilada': rim('#2a5a8a', '#f0e8d8', 38); for (let i = 0; i < 3; i++) { rect(g, '#b83a1a', 40, 32 + i * 15, 40, 13); rect(g, '#f0c040', 40, 32 + i * 15, 30, 4); } dot(g, '#e8a040', 70, 40, 10); dot(g, '#6a3a24', 68, 62, 10); return;
    case 'chips': bg('#f4ecd8'); for (let i = 0; i < 16; i++) { const a = r() * TAU, q = r() * 34, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q; g.fillStyle = i % 2 ? '#e8b850' : '#d8a040'; g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + 11, y + 8); g.lineTo(x - 11, y + 8); g.fill(); } return;
    case 'guac': bg('#8aa840'); bits(['#a8c060', '#6a8a30', '#d83a2a'], 20, 4, 36); return;
    case 'pasta': case 'pasta2': bg(d === 'pasta' ? '#e0b860' : '#ecd8a0'); strands(d === 'pasta' ? '#f0cc78' : '#f8ecc8', 32, 44, 3); if (d === 'pasta') { dot(g, '#b83a1e', C, C, 17); bits(['#6a3a20'], 3, 7, 10); } herb(10, 18); return;
    case 'parm': rim(W, '#e0b860', 34); strands('#f0cc78', 12, 28); oval(g, '#b83a1e', C, C, 24, 17, 0.4); oval(g, '#f4e4b8', C, C, 17, 11, 0.4); herb(6, 12); return;
    case 'slice': rim(W, W, 36); g.fillStyle = '#c88a40'; g.beginPath(); g.moveTo(48, 80); g.lineTo(24, 26); g.lineTo(72, 26); g.fill(); g.fillStyle = '#f0c860'; g.beginPath(); g.moveTo(48, 78); g.lineTo(28, 33); g.lineTo(68, 33); g.fill(); dot(g, '#b83a20', 42, 42, 5); dot(g, '#b83a20', 54, 46, 5); dot(g, '#b83a20', 48, 60, 5); return;
    case 'pizza': case 'pizza2':
      bg('#a87a4a'); dot(g, '#c8883a', C, C, 46); dot(g, '#c8401e', C, C, 40); bits(['#f4dc90', '#f0c860'], 30, 8, 32);
      if (d === 'pizza') bits(['#a82a1a'], 14, 6, 32); else { bits(['#f8f0e0'], 9, 7, 28); bits(['#3a7a2a'], 9, 4, 30, C, C, 1.6); }
      for (let i = 0; i < 3; i++) rect(g, 'rgba(120,60,20,0.5)', C, C, 84, 1.5, (i / 3) * Math.PI); return;
    case 'brisket': case 'ribs':
      bg('#c8a07a');
      if (d === 'brisket') for (let i = 0; i < 5; i++) { rect(g, '#3a2018', 20 + i * 9, 48, 10, 60); rect(g, '#a85a50', 21 + i * 9, 48, 6, 54); }
      else for (let i = 0; i < 4; i++) { rect(g, '#6a2414', 36, 18 + i * 20, 56, 16); rect(g, '#9a3a20', 36, 15 + i * 20, 50, 5); rect(g, '#e8dcc0', 66, 18 + i * 20, 8, 6); }
      dot(g, '#e8b030', 78, 28, 13); dot(g, '#d8e0b0', 78, 68, 13); return;
    case 'mac': bg('#e8a830'); bits(['#f4c850', '#d89020'], 30, 4, 40, C, C, 1.6); return;
    case 'sake': case 'boba': case 'boba2': bg(W); return;
    default: { const never: never = d; return never; }
  }
}

const topOf = (A: Pen, d: Dish): UV => A.add(`fxdish|${d}`, 96, 96, (g) => {
  paintTop(g, d);
  const q = g.createRadialGradient(44, 44, 18, 48, 48, 52);
  q.addColorStop(0, 'rgba(40,20,10,0)'); q.addColorStop(1, 'rgba(40,20,10,0.3)'); g.fillStyle = q; g.fillRect(-4, -4, 104, 104);
});

function cap(M: Mesher, uv: UV, x: number, y: number, z: number, r: number, rise = 0, n = 10, spin = 0) {
  const b = M.buf('sign'), col = rgb(0xffffff), cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, hu = (uv[2] - uv[0]) / 2, hv = (uv[3] - uv[1]) / 2;
  const c = M.vert(b, x, y + rise, z, 0, 1, 0, cu, cv, col);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), t = a + spin;
    M.vert(b, x + ca * r, y, z + sa * r, ca * 0.3, 0.95, sa * 0.3, cu + Math.cos(t) * hu, cv + Math.sin(t) * hv, col);
    if (i) b.idx.push(c, c + i + 1, c + i);
  }
}

function mound(M: Mesher, uv: UV, x: number, y: number, z: number, r: number, rise: number, spin = 0) {
  const b = M.buf('sign'), col = rgb(0xffffff), cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, hu = (uv[2] - uv[0]) / 2, hv = (uv[3] - uv[1]) / 2, n = 10;
  const c = M.vert(b, x, y + rise, z, 0, 1, 0, cu, cv, col);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), t = a + spin, wob = 1 + 0.1 * Math.sin(t * 3 + 1) + 0.06 * Math.sin(t * 5), tu = Math.cos(t) * hu, tv = Math.sin(t) * hv;
    M.vert(b, x + ca * r * 0.62 * wob, y + rise * (0.72 + 0.2 * Math.sin(t * 4)), z + sa * r * 0.62 * wob, ca * 0.45, 0.89, sa * 0.45, cu + tu * 0.62, cv + tv * 0.62, col);
    M.vert(b, x + ca * r * wob, y, z + sa * r * wob, ca * 0.8, 0.6, sa * 0.8, cu + tu * 0.95, cv + tv * 0.95, col);
    if (i) { const q = c + 1 + i * 2; b.idx.push(c, q, q - 2, q - 2, q, q + 1, q - 2, q + 1, q - 1); }
  }
}

const BITS: Partial<Record<Dish, number[]>> = {
  combo: [0xc8641e, 0xa84a16, 0x3f7a2a], combo2: [0x6a3018, 0x3f7a2a, 0x8a4a24], kungpao: [0xa85a26, 0x8a3a18, 0xc02a18], greens: [0x3a7a2e, 0x2a5a22, 0x6a9a48],
  lomein: [0xc8903e, 0x4a8a34, 0xd8702a], padthai: [0xd89a48, 0xe88060, 0x6aa040], jollof: [0x8a4a20, 0xc85a2a, 0xe8b040], pasta: [0x6a3a20, 0xa8341a, 0x6a3a20], pasta2: [0xe8d8a8, 0x6aa040, 0xe0cc98],
};

const GROW = 1.15;

export function dish(M: Mesher, A: Pen, d: Dish, x: number, y: number, z: number, along = false, spin = 0) {
  const [form, r0, c] = FORMS[d], r = r0 * (d === 'grill' ? 1 : GROW), n = r > 0.14 ? 12 : r > 0.08 ? 10 : 8;
  const top = (h: number, k: number, rise = 0) => cap(M, topOf(A, d), x, y + h, z, r * k, rise, n, spin);
  switch (form) {
    case 'deep': { const h = r * 0.8; turn(M, 'paint', c, [[r * 0.5, y], [r * 0.9, y + h * 0.55], [r, y + h]], n, x, z); top(h - 0.002, 0.98, 0.02); return; }
    case 'bowl': { const h = r * 0.5; turn(M, 'paint', c, [[r * 0.55, y], [r, y + h]], n, x, z); top(h - 0.003, 0.98, r * 0.12); return; }
    case 'small': { const h = r * 0.75; turn(M, 'paint', c, [[r * 0.6, y], [r, y + h]], n, x, z); top(h - 0.003, 0.98, r * 0.25); return; }
    case 'heap': {
      const h = r * 0.24, uv = topOf(A, d), bits = BITS[d] ?? [c], combo = d === 'combo' || d === 'combo2';
      turn(M, 'paint', c, [[r * 0.6, y], [r, y + h], [r * 0.8, y + h * 0.8]], n, x, z);
      const base = y + h * 0.8, ox = combo ? Math.cos(spin) * r * 0.3 : 0, oz = combo ? Math.sin(spin) * r * 0.3 : 0, k = combo ? 0.5 : 0.74;
      if (combo) {
        turn(M, 'paint', c, [[r * 0.8, base], [0, base]], n, x, z);
        mound(M, topOf(A, d === 'combo' ? 'rice' : 'lomein'), x - ox, base, z - oz, r * k, r * 0.3, spin + 2);
      }
      mound(M, uv, x + ox, base, z + oz, r * k, r * (combo ? 0.3 : 0.26), spin);
      for (let i = 0; i < 5; i++) {
        const a = spin + i * 2.4, q = r * k * (i ? 0.5 : 0.1), s = r * (combo ? 0.11 : 0.13);
        M.ball('paint', bits[i % bits.length], x + ox + Math.cos(a) * q, base + r * (i ? 0.2 : 0.26), z + oz + Math.sin(a) * q, s, s * 0.7, s * 0.85, 5);
      }
      return;
    }
    case 'plate': turn(M, 'paint', c, [[r * 0.7, y], [r, y + 0.022]], n, x, z); top(0.022, 1, d.startsWith('pizza') || d === 'thali' ? 0.01 : r * 0.13); return;
    case 'pot': {
      const h = d === 'grill' ? 0.03 : r * 0.7;
      turn(M, 'paint', c, [[r * (d === 'grill' ? 1.12 : 0.75), y], [r * 1.05, y + h * 0.6], [r, y + h]], n, x, z); top(h, 0.96, d === 'grill' ? 0.02 : 0);
      if (d !== 'grill') for (const s of [-1, 1]) M.box('paint', c, x + s * (r + 0.02), y + h * 0.7, z, 0.05, 0.015, 0.05, 'b');
      return;
    }
    case 'steam': turn(M, 'paint', c, [[r, y], [r, y + 0.07]], n, x, z); turn(M, 'paint', shade(c, 0.75), [[r * 1.02, y + 0.03], [r * 1.02, y + 0.04]], n, x, z); top(0.068, 0.92, 0.015); return;
    case 'basket': turn(M, 'paint', c, [[r * 0.7, y], [r, y + 0.06]], n, x, z); top(0.058, 0.98, 0.04); return;
    case 'tray': case 'board': {
      const h = form === 'board' ? 0.035 : 0.018, hx = along ? r * 0.55 : r, hz = along ? r : r * 0.55;
      M.box('paint', c, x, y, z, hx * 2 + 0.02, h, hz * 2 + 0.02, 'b');
      if (along) M.quad('sign', 0xffffff, [x + hx, y + h + 0.003, z + hz], [0, 0, -hz * 2], [-hx * 2, 0, 0], topOf(A, d));
      else M.quad('sign', 0xffffff, [x - hx, y + h + 0.003, z + hz], [hx * 2, 0, 0], [0, 0, -hz * 2], topOf(A, d));
      return;
    }
    case 'cup':
      turn(M, 'paint', 0x2a1a14, [[r * 0.7, y], [r * 0.78, y + 0.04]], 8, x, z);
      turn(M, 'paint', c, [[r * 0.78, y + 0.04], [r, y + 0.16], [0, y + 0.165]], 8, x, z);
      M.rod('paint', 0xd84a4a, [x, y + 0.16, z], [x + 0.015, y + 0.23, z], 0.012); return;
    case 'flask': turn(M, 'paint', c, [[r * 0.8, y], [r * 1.2, y + 0.06], [r * 0.45, y + 0.13], [r * 0.55, y + 0.17], [0, y + 0.17]], 8, x, z); return;
    default: { const never: never = form; return never; }
  }
}

const bottle = (M: Mesher, c: number, lid: number, x: number, y: number, z: number, h = 0.16, r = 0.03) => {
  turn(M, 'paint', c, [[r, y], [r, y + h * 0.65], [r * 0.45, y + h * 0.85]], 6, x, z);
  turn(M, 'paint', lid, [[r * 0.45, y + h * 0.85], [r * 0.45, y + h], [0, y + h]], 6, x, z);
};
const glass = (M: Mesher, c: number, x: number, y: number, z: number) => turn(M, 'paint', c, [[0.028, y], [0.036, y + 0.11], [0, y + 0.105]], 6, x, z);

function sauces(M: Mesher, k: Cook['sauce'], x: number, y: number, z: number) {
  switch (k) {
    case undefined: return;
    case 'soy': bottle(M, 0x2a1410, 0xc82a20, x, y, z, 0.13); bottle(M, 0xa83a14, 0x2a2422, x + 0.07, y, z, 0.09); return;
    case 'sriracha': bottle(M, 0x9a2a1c, 0x3a6a3a, x, y, z, 0.17); bottle(M, 0x4a2014, 0xe8c040, x + 0.07, y, z, 0.17); return;
    case 'soju': bottle(M, 0x3e6a4a, 0x2e4a36, x, y, z, 0.2, 0.03); return;
    case 'salsa': bottle(M, 0x9a2a1c, 0xe8d8b0, x, y, z, 0.15); bottle(M, 0x5a8a2a, 0xe8d8b0, x + 0.07, y, z, 0.15); return;
    case 'oil': bottle(M, 0x8a8a2a, 0x2a2422, x, y, z, 0.2); bottle(M, 0x3a1414, 0x2a2422, x + 0.07, y, z, 0.18); return;
    case 'bbq': bottle(M, 0x5a1a10, 0x1a1a1a, x, y, z, 0.18); bottle(M, 0xc8801e, 0x1a1a1a, x + 0.07, y, z, 0.18); return;
    case 'tea':
      turn(M, 'paint', 0x6a3a28, [[0.045, y], [0.065, y + 0.04], [0.045, y + 0.085], [0.012, y + 0.095], [0, y + 0.11]], 8, x, z);
      M.rod('paint', 0x6a3a28, [x + 0.05, y + 0.035, z], [x + 0.1, y + 0.085, z], 0.016); return;
    default: { const never: never = k; return never; }
  }
}

function ware(M: Mesher, k: Cook['ware'], x: number, y: number, z: number, ox: number, oz: number) {
  if (k === 'none') return;
  const c = k === 'sticks' ? 0xc8a070 : k === 'spoons' ? 0xc0c4c8 : 0xb0b4b8, L = k === 'forks' ? 0.08 : 0.11;
  const bar = (o: number, t: number) => {
    const px = x - oz * o, pz = z + ox * o;
    const a: V = [px - ox * L + oz * t, y + 0.006, pz - oz * L - ox * t];
    M.quad('paint', c, a, [-oz * t * 2, 0, ox * t * 2], [ox * L * 2, 0, oz * L * 2]);
  };
  if (k === 'forks') { M.quad('paint', 0xe8e0d0, [x - ox * 0.1 + oz * 0.03, y + 0.003, z - oz * 0.1 - ox * 0.03], [-oz * 0.06, 0, ox * 0.06], [ox * 0.2, 0, oz * 0.2]); bar(0, 0.008); }
  else { bar(-0.008, 0.004); bar(0.008, 0.004); }
}

const DRINK: Partial<Record<Cook['id'], number>> = { thai: 0xe0904a, pho: 0x8a5a3a, indian: 0xf0b040, mezze: 0xc8d8d8, african: 0xa82a3a, mexican: 0xe8dcc0, italian: 0x7a1a24, pizza: 0xc8d8d8, bbq: 0x8a4a1a, ramen: 0xc8d8d8, noodles: 0xc8a860, poke: 0xc8d8d8 };

export const grillsOf = (w: number) => (w > 2 ? [-w / 4, w / 4] : [0]);

function grillTable(M: Mesher, A: Pen, t: Laid, y: number, v: number, meal: boolean, fine: boolean) {
  const at = grillsOf(t.w), sides: Dish[] = ['banchan', 'rice', 'miso', 'banchan'];
  for (const g of at) {
    dish(M, A, 'grill', g, y, 0, false, v + g);
    if (!fine) continue;
    const o = Math.min(0.33, t.w / 2 - 0.08), q = Math.min(0.17, t.d / 2 - 0.08);
    for (let i = 0; i < (meal ? 6 : 0); i++) {
      const x = g + (i % 2 ? o : -o), z = (Math.floor(i / 2) - (meal ? 1 : 0)) * q;
      if (i < 5) dish(M, A, sides[(i + v) % 4], x, y, z, false, i + v);
    }
  }
  if (fine && meal && at.length === 1) {
    sauces(M, 'soju', t.w / 2 - 0.12, y, 0.17);
    if (t.d >= 0.85) dish(M, A, 'meat', 0, y, t.d / 2 - 0.1);
  }
}

export function serveTable(M: Mesher, A: Pen, t: Laid, K: Cook, fine: boolean) {
  const v = t.v ?? 0, round = !!t.round, meal = t.meal ?? true;
  let y = t.top + 0.004;
  const cloth = t.cloth ?? K.cloth;
  if (cloth !== undefined) {
    y = t.top + 0.01;
    if (round) turn(M, 'paint', cloth, [[t.w / 2 + 0.04, y - 0.45], [t.w / 2 + 0.015, y], [0, y]], 16);
    else {
      const hx = t.w / 2 + 0.012, hz = t.d / 2 + 0.012, lo = y - 0.2, up: V = [0, 0.2, 0];
      M.quad('paint', cloth, [-hx, y, hz], [hx * 2, 0, 0], [0, 0, -hz * 2]);
      M.quad('paint', cloth, [-hx, lo, hz], [hx * 2, 0, 0], up, undefined, 0.72, 0.95); M.quad('paint', cloth, [hx, lo, -hz], [-hx * 2, 0, 0], up, undefined, 0.72, 0.95);
      M.quad('paint', cloth, [hx, lo, hz], [0, 0, -hz * 2], up, undefined, 0.72, 0.95); M.quad('paint', cloth, [-hx, lo, -hz], [0, 0, hz * 2], up, undefined, 0.72, 0.95);
    }
  } else if (K.runner !== undefined && !round && t.w > 0.7) {
    const e = t.w / 2 + 0.008, q = 0.13;
    M.quad('paint', K.runner, [-e, y, q], [e * 2, 0, 0], [0, 0, -q * 2]);
    for (const s of [q - 0.015, -q + 0.03]) M.quad('paint', 0xc8a050, [-e, y + 0.002, s], [e * 2, 0, 0], [0, 0, -0.015]);
    M.quad('paint', K.runner, [e, y - 0.2, q], [0, 0, -q * 2], [0, 0.2, 0], undefined, 0.75); M.quad('paint', K.runner, [-e, y - 0.2, -q], [0, 0, q * 2], [0, 0.2, 0], undefined, 0.75);
    y += 0.004;
  }
  if (K.serve === 'grill') { grillTable(M, A, t, y, v, meal, fine); return; }
  if (!K.each.length) return;
  const pick = (l: Dish[], i: number) => l[(v + i) % l.length];
  let mid = y;
  if (round && K.serve === 'rounds') { turn(M, 'paint', 0x5a2a1c, [[t.w * 0.27, y], [t.w * 0.27, y + 0.04], [0, y + 0.04]], 16); mid = y + 0.04; }
  if (!fine) return;

  const roomy = Math.min(t.w, t.d) >= 0.85, long = t.w > 1.15 && !round;
  const wide = K.shared.length ? FORMS[K.shared[0]][1] : 0, big = wide > 0.18, small = FORMS[K.each[0]][1] < 0.1;
  if (K.shared.length && t.candle) {
    if (round) {
      if (meal) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; dish(M, A, pick(K.shared, i), Math.cos(a) * t.w * 0.17, mid, Math.sin(a) * t.w * 0.17, false, i); }
      sauces(M, K.sauce ?? 'tea', 0, mid, 0);
    } else if (meal) {
      const n = long ? (big ? 2 : 3) : roomy && small ? 2 : roomy || big || small ? 1 : 0;
      for (let i = 0; i < n; i++) if (n === 2 && !long) dish(M, A, pick(K.shared, i), i ? 0.13 : -0.13, y, i ? 0.1 : -0.1, false, v + i);
      else dish(M, A, pick(K.shared, i), ((i + 0.5) / n - 0.5) * t.w * 0.8, y, 0, false, v + i);
      if (!n) sauces(M, K.sauce, -0.03, y, 0);
      else if (roomy && !long && n === 1) sauces(M, K.sauce, t.w / 2 - 0.16, y, -t.d / 2 + 0.08);
    } else sauces(M, K.sauce, 0, y, 0);
  } else if (t.candle) sauces(M, K.sauce, 0, y, 0);

  t.plates.forEach(([px, pz], i) => {
    const l = Math.hypot(px, pz) || 1;
    const [ox, oz] = round ? [px / l, pz / l] : Math.abs(px) / t.w > Math.abs(pz) / t.d ? [Math.sign(px), 0] : [0, Math.sign(pz) || 1];
    const d = pick(K.each, i), [form, r0] = FORMS[d], r = r0 * GROW, flat = form === 'tray' || form === 'board';
    const inset = Math.max(0, (flat ? r * 0.55 : r) - 0.12), x = px - ox * inset, z = pz - oz * inset, s = r + 0.04;
    const served = meal && (t.plates.length <= 2 || (i + v) % 3 !== 2);
    if (served && !(big && !round && !roomy)) {
      dish(M, A, d, x, y, z, ox !== 0 && !round, v + i * 1.7);
      if (K.ware === 'sticks' && (form === 'deep' || form === 'small') && (i + v) % 2 === 0) {
        const h = y + r * (form === 'deep' ? 0.8 : 0.75) + 0.012, L = 0.12;
        for (const o of [-0.012, 0.012]) M.rod('paint', 0x8a5a30, [x - oz * L + ox * o, h, z + ox * L + oz * o], [x + oz * L + ox * o, h, z - ox * L + oz * o], 0.008);
      }
      ware(M, K.ware, x - oz * s, y, z + ox * s, ox, oz);
      const drink = DRINK[K.id];
      if (drink && (i + v) % 2 === 0 && roomy && t.plates.length <= 4) glass(M, drink, x + oz * (s + 0.02) - ox * 0.06, y, z - ox * (s + 0.02) - oz * 0.06);
    } else if (served && K.ware !== 'none') {
      turn(M, 'paint', WHITE, [[0.06, y], [0.09, y + 0.018], [0.07, y + 0.012], [0, y + 0.01]], 10, x, z);
    } else if (!meal && cloth !== undefined && !round) {
      turn(M, 'paint', 0xa88c58, [[0.12, y + 0.004], [0, y + 0.004]], 10, x, z);
      turn(M, 'paint', WHITE, [[0.09, y + 0.008], [0, y + 0.008]], 10, x, z);
    }
  });
}
