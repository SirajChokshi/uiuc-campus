import { makeRng } from '../../../core/load.ts';
import { itemRect } from '../furnish.ts';
import { clamp, inset, overlaps } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import type { Bit, Dir, Fit } from './tpl-academic-fit.ts';
import { blankest, front, line } from './tpl-academic-groups.ts';
import type { Scheme } from './tpl-academic-looks.ts';
import type { Kit, Slot } from './tpl-academic-stock.ts';

export type Theme = 'jewish' | 'islamic' | 'church' | 'art' | 'design' | 'music' | 'sport' | 'greek' | 'culture' | 'science' | 'sky' | 'law' | 'health' | 'service' | 'farm' | 'letters' | 'school' | 'build' | 'trade';

const THEMES: [Theme, RegExp][] = [
  ['jewish', /jewish|hillel|chabad|synagogue|beit midrash/],
  ['islamic', /mosque|islamic|muslim/],
  ['church', /church|newman center|\bministr|catholic|lutheran|presbyterian|presby hall|mennonite|methodist|christ scientist|koinonia/],
  ['music', /music|band building|performing arts|krannert center/],
  ['art', /art and design|art museum|fine arts|photograph|tagore|gallery/],
  ['design', /architecture|landscape arch/],
  ['sport', /football|basketball|stadium|irwin academic|athletic|ubben/],
  ['sky', /observatory|astronom|atmospheric|geospatial|i-guide|geography|\bgis\b|weather/],
  ['culture', /\bcultural|native american|american indian|asian american|african american|latina|latino|gender & women/],
  ['law', /college of law|law library|labor & employment/],
  ['health', /medic|clinical|veterinar|nursing|speech and hearing/],
  ['service', /veterans|police|fire service|\bfsi\b|ifsi/],
  ['build', /engineering|grainger|everitt|siebel|talbot|newmark|transportation/],
  ['farm', /agricultur|mumford|turner hall|bevier|funk library|horticulture|farm house/],
  ['science', /chem|noyes|burrill|genomic|natural history|biolog|physic/],
  ['school', /education building|elementary school|child development/],
  ['trade', /wohlers|business instructional|gies college/],
  ['letters', /english building|library and information|literatures|linguistic|archives|rare book/],
];

export const captionOf = (s: string) => s.replace(/\s*\(.*\)|University of Illinois | and Krannert Art Museum| Fraternity( House)?| Sorority( House)?/g, '').trim();

export function themeOf(room: string, building: string, host: string): Theme | undefined {
  if (/greek/.test(host)) return 'greek';
  const of = (s: string) => THEMES.find(([, re]) => re.test(s))?.[0];
  if (/unitarian|channing-murray/.test(building)) return 'letters';
  const own = of(building), here = of(room);
  return (own === 'music' ? own : here ?? own) ?? (host === 'museum' ? 'art' : undefined);
}

interface Look {   bg: string; fg: string; ink: string; wall?: number; kit?: Kit; things: Slot[]; quiet?: boolean }
const pics = (s: string): Kit => { const [picture, picture2, picture3] = s.split(' ').map((q) => `hd_art_${q}`); return { picture, picture2, picture3 }; };
const LOOKS: Record<Theme, Look> = {
  jewish: { bg: '#f1ece0', fg: '#23407a', ink: '#b08a3e', wall: 0x3c5580, kit: { table: 'com_table_communal', chair: 'hd_var_acad_chair_library_a' }, things: ['books', 'books', 'books'], quiet: true },
  islamic: { bg: '#1f5a52', fg: '#e6d3a0', ink: '#c9a24a', wall: 0x3f6f66, things: ['books', 'books'], quiet: true },
  church: { bg: '#efe6d2', fg: '#6a2e34', ink: '#a8843e', things: ['books', 'piano'], quiet: true },
  art: { bg: '#f4f2ee', fg: '#b5442e', ink: '#222222', kit: { ...pics('academic_ember_abstract academic_ink_mountains home_blush_abstract'), pc: 'hd_var_acad_monitor_keyboard_a' }, things: ['bust', 'vitrine', 'easel'] },
  design: { bg: '#e9eef2', fg: '#2c4a6a', ink: '#c0603a', kit: pics('academic_colonnade academic_ember_abstract home_cove'), things: ['drafting', 'drawers', 'drafting'] },
  music: { bg: '#f3ead8', fg: '#5a2a22', ink: '#2a2420', kit: pics('bar_jazz_stage bar_live_music academic_river_valley'), things: ['piano', 'drawers'] },
  sport: { bg: '#13294b', fg: '#e84a27', ink: '#ffffff', wall: 0x24385a, things: ['trophy'] },
  greek: { bg: '#5a2430', fg: '#d8b868', ink: '#f2e8d0', things: ['trophy'] },
  culture: { bg: '#efe4d0', fg: '#a8482e', ink: '#2e5a6a', wall: 0xa8644a, things: ['vitrine', 'books'] },
  science: { bg: '#f6f6f2', fg: '#2c5a8a', ink: '#333a40', kit: pics('academic_nebula academic_coneflowers academic_star_chart'), things: ['vitrine'] },
  sky: { bg: '#141c34', fg: '#e8c878', ink: '#8ab0e0', wall: 0x2c3a5c, kit: pics('academic_star_chart academic_nebula academic_river_valley'), things: ['drawers'] },
  law: { bg: '#efe8d8', fg: '#5c2a2a', ink: '#8a6a3a', things: ['books', 'books', 'bust'] },
  health: { bg: '#f2f6f6', fg: '#2a7a80', ink: '#b04a4a', things: ['books'] },
  service: { bg: '#2a3550', fg: '#c8a050', ink: '#e8e4d8', things: ['trophy'] },
  farm: { bg: '#efe6cc', fg: '#6a7a3a', ink: '#8a5a2a', kit: pics('bar_farm_sunset academic_coneflowers academic_river_valley'), things: ['vitrine'] },
  school: { bg: '#2f4a40', fg: '#f2efe4', ink: '#e0b85a', things: ['books'] },
  build: { bg: '#1f4a78', fg: '#eef4fa', ink: '#9cc0e0', things: ['drafting'] },
  trade: { bg: '#f4f3ef', fg: '#1f3a5a', ink: '#c8642a', things: ['books'] },
  letters: { bg: '#ece2cc', fg: '#3a4a3a', ink: '#7a3a2a', things: ['books', 'bust'] },
};

const GREEK: Record<string, string> = { alpha: 'Α', beta: 'Β', gamma: 'Γ', delta: 'Δ', epsilon: 'Ε', zeta: 'Ζ', eta: 'Η', theta: 'Θ', iota: 'Ι', kappa: 'Κ', lambda: 'Λ', mu: 'Μ', nu: 'Ν', xi: 'Ξ', omicron: 'Ο', pi: 'Π', rho: 'Ρ', sigma: 'Σ', tau: 'Τ', upsilon: 'Υ', phi: 'Φ', chi: 'Χ', psi: 'Ψ', omega: 'Ω' };
export const lettersOf = (s: string) => s.toLowerCase().split(/[\s-]+/).map((w) => GREEK[w] ?? '').join('');
const HOUSES: [string, string][] = [['#5a2430', '#d8b868'], ['#1f3358', '#d8c088'], ['#23463a', '#e0cc90'], ['#3e2c58', '#e0c890'], ['#7a3a24', '#f0dcb0'], ['#2a2c30', '#d0a850']];
const houseOf = (title: string) => { let h = 7; for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 9973; return HOUSES[h % HOUSES.length]; };
const lookFor = (k: Theme, title: string): Look => { if (k !== 'greek') return LOOKS[k]; const [bg, fg] = houseOf(title); return { ...LOOKS.greek, bg, fg }; };

export function themed(s: Scheme, k: Theme): Scheme {
  const L = LOOKS[k];
  return { ...s, feature: L.wall !== undefined ? ['painted_drywall', L.wall] : s.feature, kit: { ...s.kit, ...L.kit } };
}
export const bookish = (k: Theme | undefined) => !!k && !!LOOKS[k].quiet;

export interface Panel { x: number; z: number; y: number; yaw: number; w: number; h: number; theme: Theme; n: number; title: string }

export function mark(a: Fit, k: Theme, title: string, crowded: boolean, props = true) {
  const L = lookFor(k, title), A = a.r.area;
  if (!crowded) front(a);
  const sides = blankest(a);
  const n = (A < 30 && !(L.quiet && A > 16)) || L.kit?.picture ? 1 : 2, w = A < 16 ? 1.0 : 1.5, y = Math.max(1.32, a.dado + 0.15), h = Math.min(w * 0.72, a.r.h - y - 0.25);
  let free: Dir[] = crowded ? sides : [0, ...sides.filter((q) => q !== 0)];
  if (h > 0.6) for (let i = 0; i < n; i++) {
    const b: Bit = { kind: 'panel', src: 'panel', w, h, d: 0.04, y, solid: false, top: h };
    const at = a.reserve(b, free, i ? 0.7 : 0.5);
    if (!at) break;
    free = free.filter((q) => q !== at.s).sort((p, q) => Number(q === (at.s + 2) % 4) - Number(p === (at.s + 2) % 4));
    const { it } = at;
    if (!i && L.wall !== undefined) a.feature = [it.x, it.z];
    a.panels.push({ x: it.x, z: it.z, y: it.y, yaw: it.yaw, w, h, theme: k, n: i, title: i && k !== 'greek' ? '' : title });
  }
  if (!props || A < (crowded ? 50 : 18)) return;
  const most = crowded ? 1 : clamp(Math.round(A / 20), 1, L.things.length);
  L.things.slice(0, most).forEach((t, i) => {
    const b = a.m(t);
    a.wall(b, [sides[(i + 1) % 4], ...sides], 0.15 + i * 0.35, { gap: 0.15, under: b.h < 1.3 });
  });
}
export function hangThemed(a: Fit, k: Theme) {
  if (LOOKS[k].kit?.picture) a.hangRound((i) => a.m((['picture', 'picture2', 'picture3'] as Slot[])[(i + a.tint) % 3]), clamp(Math.round(a.r.area / 25), 1, 3), 3.5);
  if (bookish(k) || k === 'law') line(a, a.m('books'), clamp(Math.round(a.area / 6), 2, 10), blankest(a));
}

export function drawPanels(st: Stage, room: number, panels: Panel[]) {
  if (!panels.length) return;
  const { M } = st, here = st.plan.items.filter((i) => i.room === room && i.y + i.h > 1.3);
  for (const p of panels) {
    const q = inset(itemRect({ ...p, d: 0.3 }), 0.02);
    if (here.some((i) => i.y < p.y + p.h && i.y + i.h > p.y + 0.25 && overlaps(q, itemRect(i)))) continue;
    const L = lookFor(p.theme, p.title), pw = 256, ph = 184;
    const uv = st.atlas.add(`acad|${p.theme}|${p.n}|${p.title}`, pw, ph, (g) => paint(g, p, L, pw, ph));
    M.place(p.x, p.y, p.z, p.yaw);
    M.box('wood', 0x4a3424, 0, -0.04, 0, p.w + 0.08, p.h + 0.08, 0.04);
    M.quad('sign', 0xffffff, [p.w / 2, 0, -0.024], [-p.w, 0, 0], [0, p.h, 0], uv);
  }
  M.place();
}

type G = CanvasRenderingContext2D;
const PAIRED = new Set<Theme>(['jewish', 'church', 'sport', 'culture', 'school', 'greek', 'service', 'law', 'health', 'build', 'trade', 'letters', 'islamic']);

interface Pen { fill(c: string, x: number, y: number, a: number, b: number): void; dot(c: string, x: number, y: number, q: number): void; path(c: string, lw: number, pts: number[][], close?: boolean): void; R: () => number; L: Look; g: G; w: number }
const composite = ({ fill, dot, R, L, g, w }: Pen) => {
  fill(L.bg, w / 2 - 50, 18, 100, 12);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) {
    const x = 22 + i * 31, y = 40 + j * 42;
    fill('#b8b4ac', x, y, 26, 32);
    g.save(); g.beginPath(); g.rect(x, y, 26, 32); g.clip();
    dot(['#2a3040', '#5a3a3a', '#3a4a40', '#e8e4dc', '#4a5a7a'][Math.floor(R() * 5)], x + 13, y + 36, 12);
    dot(['#e8c0a0', '#c89870', '#8a5a3a', '#f0ccb0'][Math.floor(R() * 4)], x + 13, y + 14, 6.5);
    g.fillStyle = ['#2a1e18', '#6a4a2a', '#b08a50', '#1a1a1a'][Math.floor(R() * 4)]; g.beginPath(); g.arc(x + 13, y + 12, 7, Math.PI, 0); g.fill();
    g.restore();
    fill('#8a8478', x + 4, y + 34, 18, 2);
  }
};
const SECOND: Partial<Record<Theme, { bg: string; draw(p: Pen): void }>> = {
  greek: { bg: '#f2ecdc', draw: composite },
  service: { bg: '#e8e4d8', draw: composite },
  law: { bg: '#e6dcc4', draw: ({ fill, path }) => {
    path('#5c2a2a', 5, [[48, 66], [128, 30], [208, 66]], true);
    for (let i = 0; i < 6; i++) fill('#5c2a2a', 60 + i * 26, 74, 9, 62);
    fill('#5c2a2a', 50, 140, 156, 7); fill('#8a6a3a', 40, 150, 176, 7);
  } },
  health: { bg: '#f4f1ea', draw: ({ path, dot }) => {
    for (const s of [0, Math.PI]) path(s ? '#b04a4a' : '#2a7a80', 5, Array.from({ length: 40 }, (_, i) => [30 + i * 5, 92 + Math.sin(i / 4 + s) * 36]));
    for (let i = 1; i < 39; i += 3) { const e = Math.sin(i / 4) * 36; path('#8a8a80', 2, [[30 + i * 5, 92 + e], [30 + i * 5, 92 - e]]); dot('#2a7a80', 30 + i * 5, 92 + e, 3); }
  } },
  build: { bg: '#1f4a78', draw: ({ path, fill }) => {
    for (let x = 30; x < 240; x += 20) fill('#2c5888', x, 12, 1, 160);
    for (let y = 24; y < 170; y += 20) fill('#2c5888', 12, y, 232, 1);
    path('#eef4fa', 3, [[28, 120], [228, 120], [188, 70], [68, 70]], true);
    path('#eef4fa', 2, [[68, 120], [68, 70], [98, 120], [128, 70], [158, 120], [188, 70], [188, 120]]);
    path('#9cc0e0', 2, [[28, 144], [228, 144]]); path('#9cc0e0', 2, [[28, 138], [28, 150]]); path('#9cc0e0', 2, [[228, 138], [228, 150]]);
  } },
  trade: { bg: '#1f3a5a', draw: ({ path, g }) => {
    let a0 = 0;
    ['#c8642a', '#e8c070', '#7aa0c8', '#8ab08a'].forEach((c, i) => { const e = [2.4, 1.6, 1.3, 1][i]; g.strokeStyle = c; g.lineWidth = 22; g.beginPath(); g.arc(92, 92, 40, a0, a0 + e - 0.05); g.stroke(); a0 += e; path(c, 8, [[164, 62 + i * 20], [176, 62 + i * 20]]); path('#c8d0d8', 4, [[184, 62 + i * 20], [226 - i * 6, 62 + i * 20]]); });
  } },
  letters: { bg: '#3a4a3a', draw: ({ fill, R }) => {
    for (let j = 0; j < 3; j++) { for (let x = 26; x < 222;) { const w = 8 + R() * 8, h = 30 + R() * 12; fill(['#c8b088', '#8a3a2a', '#6a7a9a', '#d8c8a0', '#a07a40'][Math.floor(R() * 5)], x, 62 + j * 48 - h, w - 1.5, h); x += w; } fill('#c8a878', 22, 62 + j * 48, 212, 5); }
  } },
  islamic: { bg: '#e6d3a0', draw: ({ path, dot }) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const x = 53 + i * 50, y = 44 + j * 48;
      for (const t of [0, Math.PI / 4]) path('#1f5a52', 3, [0, 1, 2, 3].map((k) => [x + Math.cos(t + k * 1.5708) * 22, y + Math.sin(t + k * 1.5708) * 22]), true);
      dot('#a8843e', x, y, 6);
    }
  } },
};

function paint(g: G, p: Panel, look: Look, w: number, h: number) {
  const L = p.n && !PAIRED.has(p.theme) ? { ...look, bg: look.fg, fg: look.bg } : look;
  const R = makeRng(9, `${p.theme}${p.n}${p.title}`), cx = w / 2, cy = h * 0.42, r = 52;
  const fill = (c: string, x: number, y: number, a: number, b: number) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  const dot = (c: string, x: number, y: number, q: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); };
  const path = (c: string, lw: number, pts: number[][], close = false) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); g.stroke(); };
  const say = (s: string, y: number, size: number, c = L.fg, font = 'Georgia, serif') => { g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${size}px ${font}`; const m = g.measureText(s).width; if (m > w - 24) g.font = `600 ${Math.floor((size * (w - 24)) / m)}px ${font}`; g.fillText(s, cx, y); };
  const poly = (n: number, q: number, turn = -Math.PI / 2, x = cx, y = cy) => Array.from({ length: n }, (_, i) => [x + Math.cos(turn + (i * 2 * Math.PI) / n) * q, y + Math.sin(turn + (i * 2 * Math.PI) / n) * q]);
  const rows = (c: string, x: number, y: number, n: number, len: number) => { for (let i = 0; i < n; i++) fill(c, x, y + i * 11, len * (0.6 + R() * 0.4), 4); };
  fill(L.bg, -2, -2, w + 4, h + 4);
  path(L.ink, 3, [[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], true);
  let caption = p.n ? '' : p.title;
  if (p.n && SECOND[p.theme]) {
    const S = SECOND[p.theme]!;
    fill(S.bg, 10, 10, w - 20, h - 20);
    S.draw({ fill, dot, path, R, L: look, g, w });
    return;
  }
  if (!caption) g.translate(0, 14);
  switch (p.theme) {
    case 'jewish':
      if (p.n === 0) { path(L.fg, 7, poly(3, r), true); path(L.fg, 7, poly(3, r, Math.PI / 2), true); }
      else { for (let i = 1; i <= 3; i++) { g.strokeStyle = L.ink; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy - 30, i * 17, 0, Math.PI); g.stroke(); } fill(L.ink, cx - 3, cy - 30, 6, 78); fill(L.ink, cx - 26, cy + 46, 52, 7); for (let i = -3; i <= 3; i++) dot('#e08a2a', cx + i * 17, cy - 38, 5); }
      break;
    case 'islamic':
      for (const [x, q] of [[cx, r], [cx - 84, 22], [cx + 84, 22]]) { path(L.fg, 4, poly(4, q, 0, x), true); path(L.fg, 4, poly(4, q, Math.PI / 4, x), true); dot(L.ink, x, cy, q * 0.3); }
      break;
    case 'church':
      if (p.n === 0) { fill(L.fg, cx - 7, cy - r, 14, r * 2); fill(L.fg, cx - 34, cy - 26, 68, 14); }
      else { ['#7a2e3a', '#2e4a7a', '#c89a3a', '#3a6a4a'].forEach((c, i) => { fill(c, 58 + i * 36, cy - 20, 30, 70); dot(c, 73 + i * 36, cy - 20, 15); }); }
      break;
    case 'art':
      for (let i = 0; i < 7; i++) { const c = ['#b5442e', '#2c4a7a', '#d9a23a', '#2a2a2a', '#5a8a7a'][i % 5]; if (i % 2) dot(c, 50 + R() * 156, 40 + R() * 80, 14 + R() * 22); else fill(c, 30 + R() * 140, 24 + R() * 70, 30 + R() * 50, 20 + R() * 30); }
      break;
    case 'design':
      path(L.fg, 3, [[50, 28], [206, 28], [206, 128], [50, 128]], true); path(L.fg, 3, [[120, 28], [120, 90], [206, 90]]); path(L.fg, 3, [[50, 80], [95, 80]]); path(L.ink, 2, [[150, 90], [150, 128]]);
      g.strokeStyle = L.ink; g.beginPath(); g.arc(120, 90, 22, 0, 1.6); g.stroke();
      break;
    case 'music':
      for (let s = 0; s < 2; s++) { for (let i = 0; i < 5; i++) fill(L.ink, 24, 34 + s * 56 + i * 8, w - 48, 1.5); for (let i = 0; i < 9; i++) { const x = 40 + i * 22, y = 40 + s * 56 + Math.floor(R() * 6) * 4; dot(L.fg, x, y, 5); fill(L.fg, x + 3, y - 24, 2, 24); } }
      break;
    case 'sport':
      if (p.n === 0) { fill(L.fg, cx - 30, cy - 50, 60, 18); fill(L.fg, cx - 13, cy - 50, 26, 100); fill(L.fg, cx - 30, cy + 32, 60, 18); caption = 'ILLINI'; }
      else { say('CHAMPIONS', 50, 30, L.fg, 'Arial, sans-serif'); for (let i = 0; i < 6; i++) fill(L.ink, 40 + (i % 3) * 64, 80 + Math.floor(i / 3) * 24, 48, 10); }
      break;
    case 'greek': case 'service': {
      const letters = p.theme === 'greek' ? lettersOf(p.title) : '';
      if (letters) {
        say(letters, cy + 4, 76, L.fg, '"Noto Serif", Georgia, serif');
        fill(L.ink, 60, 24, w - 120, 3); fill(L.ink, 60, 132, w - 120, 3);
        break;
      }
      g.fillStyle = L.fg; g.beginPath(); g.moveTo(cx - 42, cy - 48); g.lineTo(cx + 42, cy - 48); g.lineTo(cx + 42, cy + 4); g.quadraticCurveTo(cx + 38, cy + 40, cx, cy + 54); g.quadraticCurveTo(cx - 38, cy + 40, cx - 42, cy + 4); g.fill();
      if (p.theme === 'service') { g.fillStyle = L.bg; g.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? 12 : 30, t = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(cx + Math.cos(t) * q, cy + Math.sin(t) * q); } g.fill(); }
      else { path(L.bg, 10, [[cx - 36, cy + 14], [cx, cy - 16], [cx + 36, cy + 14]]); dot(L.bg, cx, cy - 32, 8); }
      break;
    }
    case 'culture':
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const x = 48 + i * 40, y = 40 + j * 38; g.fillStyle = [L.fg, L.ink, '#c8962e', '#4a7a5a'][(i + j + p.n) % 4]; g.beginPath(); if (p.n) { g.moveTo(x, y - 18); g.lineTo(x + 18, y); g.lineTo(x, y + 18); g.lineTo(x - 18, y); } else g.arc(x, y, 16, 0, 7); g.fill(); }
      break;
    case 'science':
      for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) if (j > 2 || i < 2 || i > 10 - j - 1 || (j === 0 ? i === 0 || i === 11 : i > 8)) fill(['#d98a7a', '#e8c070', '#8ab08a', '#7aa0c8', '#b09ac8'][Math.min(4, Math.floor(i / 2.5))], 26 + i * 17, 30 + j * 17, 15, 15);
      break;
    case 'sky': {
      for (let i = 0; i < 60; i++) dot('#c8d0e8', 14 + R() * (w - 28), 14 + R() * 124, R() * 1.8 + 0.5);
      const s = Array.from({ length: 7 }, (_, i) => [40 + i * 28, 40 + R() * 70]); path(L.ink, 2, s); for (const [x, y] of s) dot(L.fg, x, y, 5);
      break;
    }
    case 'law':
      fill(L.fg, cx - 3, cy - 48, 6, 96); fill(L.fg, cx - 60, cy - 36, 120, 5); fill(L.fg, cx - 26, cy + 44, 52, 7);
      for (const s of [-1, 1]) { path(L.ink, 2, [[cx + s * 56 - 20, cy + 8], [cx + s * 56, cy - 34], [cx + s * 56 + 20, cy + 8]]); g.fillStyle = L.ink; g.beginPath(); g.arc(cx + s * 56, cy + 8, 22, 0, Math.PI); g.fill(); }
      break;
    case 'health':
      path(p.n ? L.fg : L.ink, 5, [[24, cy], [80, cy], [94, cy - 16], [106, cy], [118, cy + 14], [130, cy - 50], [144, cy + 36], [156, cy], [232, cy]]);
      break;
    case 'farm':
      fill('#bcd4e0', 20, 20, w - 40, 60); dot('#f0c860', 190, 46, 14); fill(L.fg, 20, 80, w - 40, 54);
      for (let i = -6; i <= 6; i++) path('#c8b060', 3, [[cx + i * 8, 80], [cx + i * 18, 134]]);
      break;
    case 'letters':
      fill('#fbf6ea', cx - 80, cy - 44, 78, 92); fill('#fbf6ea', cx + 2, cy - 44, 78, 92); rows(look.fg, cx - 70, cy - 32, 7, 58); rows(look.fg, cx + 12, cy - 32, 7, 58);
      break;
    case 'school':
      if (p.n) { rows(L.fg, 30, 34, 8, 90); path(L.ink, 3, [[140, 120], [140, 36]]); path(L.ink, 3, [[140, 120], [228, 120]]); path(L.fg, 3, [[146, 110], [170, 92], [190, 96], [222, 48]]); }
      else { say('Learn & Teach', cy - 6, 32); path(L.ink, 3, [[50, cy + 26], [cx, cy + 32], [206, cy + 24]]); }
      break;
    case 'build':
      for (let i = 0; i < 2; i++) { const x = cx + (i ? 38 : -34), y = cy + (i ? 16 : -8), q = i ? 26 : 38; g.fillStyle = L.fg; g.beginPath(); for (let j = 0; j < 48; j++) { const t = (j / 48) * 2 * Math.PI, e = (j >> 1) % 2 ? q : q * 0.8; g.lineTo(x + Math.cos(t) * e, y + Math.sin(t) * e); } g.fill(); dot(L.bg, x, y, q * 0.4); }
      break;
    case 'trade':
      for (let i = 0; i < 7; i++) { const e = 20 + i * 11 + R() * 12; fill(L.fg, 44 + i * 25, 130 - e, 16, e); }
      path(L.ink, 4, [[44, 90], [100, 70], [140, 76], [212, 26]]);
      break;
    default: { const never: never = p.theme; return never; }
  }
  if (caption) say(caption, h - 26, 20, p.theme === 'science' || p.theme === 'art' ? L.ink : L.fg);
}
