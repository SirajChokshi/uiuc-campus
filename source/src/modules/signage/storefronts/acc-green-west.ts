
import type { ChunkBuild } from '../build.ts';
import type { Frontage } from '../layout.ts';
import { SURF, type Builder, type P3, type Paint } from '../mesh.ts';
import { font, type Tile } from '../paint.ts';
import type { FontKey, Style } from '../style.ts';

type C2 = CanvasRenderingContext2D;
type Glow = [number, number, number?];
interface Host {
  cb: ChunkBuild; b: Builder; f: Frontage; st: Style; near: boolean; whole?: unknown; filled: Set<string>;
  shade: number[][]; hems: number[][];
  bareSign(u0: number, v0: number, u1: number, v1: number, d: number, lamps?: boolean): Tile;
}
export interface Shell { H: number; head: number; dL: number; dR: number; kick: number; tr: number; runs: number[][]; band: number; frame: Paint }

const GLASS = 0.27, FRONT = 0.45;
const DARK: Paint = { c: '#232528', rough: 0.45, metal: 0.4, surf: SURF.metal };
const LIT: Glow = [1.3, 0.12, 0.5], EVEN: Glow = [0.8, 0.08, 2];

const GLAZING: Record<string, { kick?: number; bay?: number; tr?: number }> = {
  'shiquan-wonton': { kick: 0.3, bay: 1.2, tr: 2.6 },
  'naya-indian-cuisine': { kick: 0.3, bay: 1.15, tr: 2.75 },
  'evergreen-tobacco': { kick: 0.2, bay: 1.15 },
  'moment-bakery': { kick: 0.5, bay: 1.1, tr: 0 },
  'campus-pantry': { kick: 0.4, bay: 1.5, tr: 2.05 },
  'circle-k-2': { kick: 0.25, bay: 1.25, tr: 2.3 },
};

const asked = (f: Frontage) => (!f.side && f.style.extras?.has('green-west') ? f.id : '');

export const greenWestGlazing = (f: Frontage) => GLAZING[asked(f)];

const face = (u0: number, v0: number, u1: number, v1: number, d: number) => (p: { quad(a: P3, b: P3, c: P3, e: P3): void }) => p.quad([u0, v0, d], [u1, v0, d], [u1, v1, d], [u0, v1, d]);

function say(c: C2, text: string, k: FontKey, x: number, y: number, w: number, h: number, ink: string, edge?: string) {
  c.letterSpacing = '0px';
  c.font = font(k, 100);
  const size = Math.min((100 * w) / Math.max(1, c.measureText(text).width), h / 0.72);
  c.font = font(k, size);
  const m = c.measureText(text), up = m.actualBoundingBoxAscent || size * 0.72, down = m.actualBoundingBoxDescent || 0;
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const base = y + (up - down) / 2;
  if (edge) { c.lineJoin = 'round'; c.lineWidth = size * 0.16; c.strokeStyle = edge; c.strokeText(text, x, base, w); }
  c.fillStyle = ink; c.fillText(text, x, base, w);
}

function board(s: Host, u0: number, v0: number, u1: number, v1: number, back: number, out: number, bg: string, draw: Tile['draw'], glow: Glow = LIT) {
  s.b.box(DARK, u0 - 0.03, v0 - 0.03, back, u1 + 0.03, v1 + 0.03, back + out, 'bf');
  s.cb.sign(s.cb.atlas.add(u1 - u0, v1 - v0, bg, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); draw(c, w, h); }, s.near ? 1.8 : 1.2), face(u0, v0, u1, v1, back + out + 0.004), glow);
}

function letters(s: Host, text: string, u0: number, v0: number, u1: number, v1: number, d: number, look: Partial<Style>) {
  const was = s.st;
  s.st = { ...was, text, sub: undefined, runs: undefined, icon: 'none', sign: 'channel', ...look };
  const t = s.bareSign(u0, v0, u1, v1, d, false);
  s.st = was;
  return t;
}

const SIGNS: Record<string, (s: Host, g: Shell) => void> = {
  'shiquan-wonton': (s, { head, H, runs, band }) => {
    const m = runs.length > 1 ? (runs[0][1] + runs[1][0]) / 2 : s.f.width / 2, gold = '#f4d21f';
    board(s, m - 1.25, head + 0.1, m + 1.25, head + 0.46, band, 0.16, gold, (c, w, h) => say(c, 'SHIQUAN WONTON', 'soft', w / 2, h / 2, w * 0.9, h * 0.56, '#2b2620'), EVEN);
    const t = s.cb.atlas.add(2.5, H - head - 0.56, gold, (c, w, h) => {
      say(c, '十', 'black', w * 0.25, h * 0.6, w * 0.4, h * 0.5, gold);
      say(c, '全', 'black', w * 0.74, h * 0.5, w * 0.46, h * 0.68, gold);
      c.fillStyle = '#f2f0ea'; c.beginPath(); c.arc(w * 0.47, h * 0.2, h * 0.17, 0, Math.PI * 2); c.fill();
    }, 2);
    t.cut = true;
    for (const [k, out] of [[0.3, 0.06], [0.8, 0.14]]) s.cb.sign(t, face(m - 1.25, head + 0.52, m + 1.25, H - 0.04, band + out), k < 0.5 ? [0.15, 0, 2] : [1.4, 0.12, 2], k);
  },
  'naya-indian-cuisine': (s, { head, H, dL, dR, band }) => {
    const m = (dL + dR) / 2, v0 = head + 0.12, v1 = H - 0.1, a = m - 2.9;
    letters(s, 'NAYA', a, v0, a + 1.9, v1, band, { fg: '#f4f4f2', font: 'black', track: 0 });
    board(s, a + 2.05, v0 + 0.08, a + 5.8, v1 - 0.08, band, 0.16, '#2c2d30', (c, w, h) => say(c, 'INDIAN CUISINE', 'soft', w / 2, h / 2, w * 0.9, h * 0.6, '#f4f4f2'));
  },
  'campus-pantry': (s, { head, dR }) => {
    const u1 = Math.min(s.f.width - 0.05, dR + 0.5), u0 = u1 - 6.4, v0 = head - 0.05, v1 = v0 + 0.42, d = FRONT + 0.9, red = '#b8432b';
    s.b.box({ c: red, rough: 0.5, metal: 0.2, surf: SURF.metal }, u0, v0, FRONT - 0.05, u1, v1, d);
    s.b.box({ c: '#e8e4da', rough: 0.6 }, u0, v1, FRONT - 0.05, u1, v1 + 0.05, d + 0.01);
    s.b.box({ c: '#2c4c8c', rough: 0.5 }, u0 - 0.01, v0 - 0.005, FRONT - 0.05, u0 + 0.25, v1 + 0.055, d + 0.015);
    s.b.box({ c: '#cfc8ba', rough: 0.8, glow: 0.25 }, u0 + 0.3, v0 - 0.01, FRONT, u1 - 0.08, v0, d - 0.08, 'bt');
    s.shade.push([u0, u1, d, head]); s.hems.push([u0, u1, v0]);
    s.cb.sign(s.cb.atlas.add(5.6, 0.3, red, (c, w, h) => { c.fillStyle = red; c.fillRect(0, 0, w, h); say(c, 'FOOD • LIQUOR • WINE • KEGS', 'geo', w / 2, h / 2, w * 0.96, h * 0.7, '#f6f3ec'); }, 1.6), face(u0 + 0.5, v0 + 0.06, u0 + 6.1, v0 + 0.36, d + 0.006), [0.9, 0.05, 0.3]);
    const a = u0 + 0.8, e = u1 - 0.5, lo = v1 + 0.08, hi = lo + 0.62;
    s.b.box(DARK, a + 0.1, v1 + 0.05, d - 0.2, e - 0.1, lo + 0.02, d - 0.13);
    const t = s.cb.atlas.add(e - a, hi - lo, '#1f3466', (c, w, h) => say(c, 'CAMPUS PANTRY', 'cond', w / 2, h / 2, w * 0.94, h * 0.74, '#22396e', '#f2f2ee'), 2);
    t.cut = true;
    s.cb.sign(t, face(a, lo, e, hi, d - 0.1), [0.9, 0.05, 2]);
    s.cb.sign(t, (p) => p.quad([e, lo, d - 0.16], [a, lo, d - 0.16], [a, hi, d - 0.16], [e, hi, d - 0.16]), [0.15, 0, 2], 0.3);
  },
};

export function greenWestSign(s: Host, g: Shell) {
  const draw = SIGNS[asked(s.f)];
  if (!draw || s.whole || s.filled.has('fascia') || s.filled.has('awning')) return false;
  draw(s, g);
  return true;
}

export const greenWestAwnings = (s: Host) => asked(s.f) === 'circle-k-2' && !s.whole && !s.filled.has('awning');

function panes(g: Shell, bay: number) {
  return g.runs.flatMap(([a, c]) => { const n = Math.max(1, Math.round((c - a) / bay)), w = (c - a) / n; return Array.from({ length: n }, (_, i) => [a + i * w, a + (i + 1) * w]); });
}

function bottle(c: C2, x: number, y: number, h: number, body: string, label: string) {
  const w = h * 0.26;
  c.fillStyle = body;
  c.beginPath(); c.moveTo(x - w * 0.17, y); c.lineTo(x + w * 0.17, y); c.lineTo(x + w * 0.17, y + h * 0.25);
  c.quadraticCurveTo(x + w / 2, y + h * 0.32, x + w / 2, y + h * 0.45); c.lineTo(x + w / 2, y + h); c.lineTo(x - w / 2, y + h); c.lineTo(x - w / 2, y + h * 0.45);
  c.quadraticCurveTo(x - w / 2, y + h * 0.32, x - w * 0.17, y + h * 0.25); c.fill();
  c.fillStyle = label; c.fillRect(x - w / 2, y + h * 0.56, w, h * 0.26);
  c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x - w * 0.36, y + h * 0.45, w * 0.1, h * 0.5);
}

const DRESS: Record<string, (s: Host, g: Shell) => void> = {
  'shiquan-wonton': rive, 'naya-indian-cuisine': rive,
  'evergreen-tobacco': (s, g) => {
    const rope: Paint = { c: '#6fd894', rough: 0.5, glow: 2.2, day: 0.45 }, t = 0.02;
    const film = s.cb.atlas.add(1, 0.8, '#c9cfca', (c, w, h) => {
      c.fillStyle = '#d5dad5';
      for (let i = 0; i < 12; i++) {
        let x = 0.05 + ((i * 5) % 4) * 0.02;
        for (let k = 0; x < 0.8; k++) { const len = 0.06 + ((i * 7 + k * 3) % 6) * 0.025; c.fillRect(w * x, h * (0.05 + i * 0.08), w * len, h * 0.03); x += len + 0.03; }
      }
    }, 2);
    film.cut = true;
    for (const [a, e] of panes(g, 1.15)) {
      const u0 = a + 0.09, u1 = e - 0.09, v0 = g.kick + 0.12, v1 = g.head - 0.14, d = GLASS + 0.01;
      for (const v of [v0, v1]) s.b.box(rope, u0, v, d, u1, v + t, d + 0.02, 'b');
      for (const u of [u0, u1 - t]) s.b.box(rope, u, v0, d, u + t, v1, d + 0.02, 'btd');
      s.cb.sign(film, face(u0 + 0.1, v0 + 0.1, u1 - 0.1, v0 + 0.8, GLASS + 0.012), [0.35, 0.1, 2], 0.6);
    }
  },
  'campus-pantry': (s, g) => {
    const looks = [['#5d9fc4', '#d8c79a', 'COLD DRINKS', '#eeece6', '#b5654a'], ['#26232a', '#8e4a68', 'WINE', '#d9cfd4', '#26232a'], ['#34507e', '#b9a46a', 'BEER', '#c9d2dc', '#34507e'], ['#8a3434', '#d6ccb8', 'SPIRITS', '#e8e2d6', '#8a3434']];
    const tiles = looks.map(([bg, low, word, body, label]) => s.cb.atlas.add(1.4, 1.55, bg, (c, w, h) => {
      const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, bg); sky.addColorStop(0.6, bg); sky.addColorStop(1, low);
      c.fillStyle = sky; c.fillRect(0, 0, w, h);
      say(c, word, 'cond', w / 2, h * 0.15, w * 0.7, h * 0.1, '#f4f1ea');
      bottle(c, w * 0.36, h * 0.3, h * 0.6, body, label); bottle(c, w * 0.64, h * 0.42, h * 0.48, body, label);
    }, 0.8));
    panes(g, 1.5).forEach(([a, e], i) => s.cb.sign(tiles[Math.floor(i / 2) % tiles.length], face(a + 0.06, g.kick + 0.09, e - 0.06, g.tr - 0.06, GLASS + 0.012), [0.4, 0.1, 2], 0.6));
  },
  'circle-k-2': (s, g) => {
    const white: Paint = { c: '#e2e2de', rough: 0.8 }, seam: Paint = { c: '#dfe2e2', rough: 0.45, metal: 0.3, surf: SURF.metal }, rib: Paint = { c: '#c3c7c8', rough: 0.45, metal: 0.3, surf: SURF.metal };
    const m = (g.dL + g.dR) / 2, a = m - 2.4, e = m + 2.4, v = g.head, out = FRONT + 0.55;
    s.b.box(white, a, v, 0, e, v + 1.25, FRONT + 0.04);
    const ends = [[g.runs[0][0] - 0.1, a], [e, s.f.width - 0.3]];
    for (const [u0, u1] of ends) {
      const top = v + 1.25;
      s.b.prismU(seam, u0, u1, [[FRONT, v], [out, v], [out, v + 0.12], [FRONT + 0.08, top], [FRONT, top]]);
      for (const [u, k] of [[u0, 1], [u1, -1]] as const) {
        const q: P3[] = [[u, v, FRONT], [u, v, out], [u, v + 0.12, out], [u, top, FRONT]];
        const [i, j] = k > 0 ? [1, 2] : [2, 1];
        s.b.tri(seam, q[0], q[i], q[j]);
        s.b.tri(seam, q[0], k > 0 ? q[2] : q[3], k > 0 ? q[3] : q[2]);
      }
      if (s.near) for (let u = u0 + 0.2; u < u1 - 0.1; u += 0.45) s.b.beam(rib, [u, v + 0.12, out + 0.01], [u, top, FRONT + 0.09], 0.03);
      s.shade.push([u0, u1, out, v]); s.hems.push([u0, u1, v]);
    }
    if (!s.near) return;
    const looks = [['#e9e5dc', '#a8232c', 'HOT COFFEE'], ['#9c2a2e', '#efe9df', 'FRESH FOOD'], ['#e9e5dc', '#a8232c', 'COLD DRINKS'], ['#c46a34', '#f3ece2', 'SNACKS']];
    const tiles = looks.map(([bg, ink, word]) => s.cb.atlas.add(0.8, 1.1, bg, (c, w, h) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      const [one, two] = word.split(' ');
      say(c, one, 'cond', w / 2, h * 0.17, w * 0.74, h * 0.14, ink);
      if (two) say(c, two, 'cond', w / 2, h * 0.36, w * 0.74, h * 0.14, ink);
      c.fillStyle = ink; c.fillRect(0, h * 0.56, w, h * 0.44);
      c.fillStyle = bg; c.beginPath(); c.arc(w / 2, h * 0.78, w * 0.2, 0, Math.PI * 2); c.fill();
    }, 0.8));
    panes(g, 1.25).forEach(([p, q], i) => { if (i % 3 !== 1) { const x = (p + q) / 2; s.cb.sign(tiles[i % 4], face(x - 0.38, 1.1, x + 0.38, 2.14, GLASS + 0.012), [0.4, 0.1, 2], 0.65); } });
  },
};

function rive(s: Host, g: Shell) {
  for (const [a, e] of g.runs) {
    s.b.box(g.frame, a, g.tr - 0.12, GLASS, e, g.tr + 0.12, GLASS + 0.09, 'blr');
    if (s.near) for (const v of [g.kick + 0.5, (g.kick + 0.5 + g.tr) / 2]) s.b.box(g.frame, a, v - 0.025, GLASS, e, v + 0.025, GLASS + 0.06, 'blr');
  }
}

export function greenWestDress(s: Host, g: Shell) {
  const id = asked(s.f);
  if (!id || s.whole || (id === 'circle-k-2' && s.filled.has('awning'))) return;
  DRESS[id]?.(s, g);
}
