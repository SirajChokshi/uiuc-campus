import { KUNG_FU_TEA } from './art-kung-fu-tea.ts';
import type { Art, C2, Ink } from './art.ts';
import { brushLine, brushWidth, ribbon, type Brush, type Pt } from './brush.ts';
import type { FontKey } from '../style.ts';
import { mixHex, mulberry } from '../util.ts';

function fill({ c, fg, edge }: Ink, key: number) {
  if (edge) { c.strokeStyle = edge; c.lineWidth = key; c.stroke(); }
  c.fillStyle = fg; c.fill();
}
function line({ c, edge }: Ink, col: string, w: number, key: number) {
  if (edge) { c.strokeStyle = edge; c.lineWidth = w + key; c.stroke(); }
  c.strokeStyle = col; c.lineWidth = w; c.stroke();
}

function swash(c: C2, x0: number, x1: number, y: number, arch: number, thick: number) {
  const r = mulberry(7), n = 70, pts: Pt[] = [], rough = Array.from({ length: n + 1 }, () => 0.7 + r() * 0.6);
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, y - arch * Math.sin(Math.PI * t ** 0.8) + (r() - 0.5) * thick * 0.12]); }
  ribbon(c, pts, (t) => thick * Math.sin(Math.PI * Math.min(1, t ** 0.6)) ** 0.7 * rough[Math.round(t * n)] + 1);
}

const NAME: Brush = { slant: 0.42, weight: 1.7, gap: 2.2, space: 3.4 };
const TAG: Brush = { slant: 0.4, weight: 1.8, gap: 2.3, space: 2.6 };

function scratchingPost(p: Ink) {
  const { c } = p, main = 'SCRATCHING POST', tag = 'CATS / BOARD GAMES / CAFÉ';
  const size = (100 * 960) / brushWidth(main, 100, NAME), small = (100 * 660) / brushWidth(tag, 100, TAG);
  c.beginPath();
  brushLine(c, 'THE', 70, 84, 70, NAME);
  brushLine(c, main, 20, 122 + size, size, NAME);
  swash(c, 60, 880, 122 + size + 56, 30, 24);
  brushLine(c, tag, 500 - brushWidth(tag, small, TAG) / 2, 122 + size + 100 + small, small, TAG);
  fill(p, 9);
}

function hexCat(p: Ink) {
  const { c } = p, fg = '#e845c4', core = mixHex(fg, '#ffffff', 0.3);
  const tube = (w: number, path: () => void) => {
    c.beginPath(); path();
    line(p, fg, w, 8); c.strokeStyle = core; c.lineWidth = w * 0.25; c.stroke();
  };
  tube(22, () => { c.moveTo(200, 24); c.lineTo(372, 128); c.lineTo(372, 352); c.lineTo(200, 456); c.lineTo(28, 352); c.lineTo(28, 128); c.closePath(); });
  tube(13, () => {
    c.moveTo(180, 160);
    c.quadraticCurveTo(180, 148, 192, 138); c.quadraticCurveTo(196, 118, 208, 110); c.lineTo(210, 82); c.lineTo(234, 98);
    c.quadraticCurveTo(262, 100, 274, 140);
    c.bezierCurveTo(296, 200, 294, 250, 272, 296);
    c.lineTo(274, 372); c.lineTo(168, 372);
    c.bezierCurveTo(124, 366, 118, 312, 150, 274);
    c.bezierCurveTo(178, 242, 212, 224, 220, 180);
    c.quadraticCurveTo(186, 184, 180, 160); c.closePath();
  });
  tube(10, () => { c.moveTo(250, 284); c.lineTo(248, 370); c.moveTo(188, 256); c.bezierCurveTo(224, 292, 224, 340, 198, 360); });
  tube(12, () => { c.moveTo(136, 356); c.bezierCurveTo(88, 350, 92, 314, 112, 292); c.bezierCurveTo(140, 260, 112, 230, 88, 242); c.quadraticCurveTo(70, 252, 68, 274); });
}

const TAU = Math.PI * 2;
const disc = (c: C2, x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const ring = (c: C2, x: number, y: number, rx: number, ry = rx) => { c.moveTo(x + rx, y); c.ellipse(x, y, rx, ry, 0, 0, TAU); };
const poly = (c: C2, ...q: number[]) => { c.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); c.closePath(); };

function type(p: Ink, t: string, k: FontKey, size: number, x: number, y: number, max: number, o: { col?: string; sx?: number; lean?: number; track?: number; key?: number } = {}) {
  const { c } = p, sx = o.sx ?? 1;
  c.save(); c.font = p.font(k, size); c.letterSpacing = `${o.track ?? 0}px`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const s = Math.min(1, max / ((c.measureText(t).width || 1) * sx));
  c.translate(x + ((o.track ?? 0) * sx * s) / 2, y); c.transform(sx * s, 0, -(o.lean ?? 0), s, 0, 0);
  if (o.key && p.edge) { c.strokeStyle = p.edge; c.lineWidth = o.key / s; c.strokeText(t, 0, 0); }
  c.fillStyle = o.col ?? p.fg; c.fillText(t, 0, 0);
  c.restore();
}

function arc(p: Ink, t: string, k: FontKey, size: number, x: number, y: number, r: number, track: number, col: string, under = false) {
  const { c } = p;
  c.save(); c.font = p.font(k, size); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = col;
  const ws = [...t].map((ch) => c.measureText(ch).width), dir = under ? -1 : 1;
  let a = (-dir * (ws.reduce((s, w) => s + w + track, 0) - track)) / 2 / r + (under ? Math.PI : 0);
  [...t].forEach((ch, i) => {
    const half = ws[i] / 2 / r;
    a += dir * half;
    c.save(); c.translate(x, y); c.rotate(under ? a - Math.PI : a); c.fillText(ch, 0, under ? r : -r); c.restore();
    a += dir * (half + track / r);
  });
  c.restore();
}

function avionics(p: Ink) {
  const { c, fg } = p, X = 250;
  c.beginPath(); ring(c, X, X, 236); ring(c, X, X, 220);
  for (let i = 0; i < 56; i++) { const a = (i / 56) * TAU, u = Math.cos(a), v = Math.sin(a); c.moveTo(X + u * 220, X + v * 220); c.lineTo(X + u * 236, X + v * 236); }
  line(p, fg, 6, 5);
  const E = 282;
  c.beginPath();
  ring(c, E, 104, 34, 22); ring(c, E, 104, 20, 12);
  for (const y of [142, 168]) { ring(c, E, y, 36, 20); c.moveTo(E - 36, y); c.lineTo(E - 36, y + 9); c.ellipse(E, y + 9, 36, 20, 0, Math.PI, 0, true); c.lineTo(E + 36, y); }
  ring(c, E, 204, 38, 22); ring(c, E, 206, 28, 14);
  c.moveTo(E - 38, 204); c.bezierCurveTo(E - 38, 250, E + 38, 250, E + 38, 204);
  poly(c, E - 34, 226, E - 22, 244, 176, 306, 160, 286);
  ring(c, 166, 298, 12, 14);
  c.moveTo(E - 6, 240); c.lineTo(E - 6, 258); c.quadraticCurveTo(E - 30, 262, E - 30, 284); c.lineTo(E - 16, 284); c.quadraticCurveTo(E - 14, 270, E, 272);
  c.quadraticCurveTo(E + 14, 270, E + 16, 290); c.lineTo(E + 30, 290); c.quadraticCurveTo(E + 30, 262, E + 6, 258); c.lineTo(E + 6, 240);
  line(p, fg, 6, 5);
  type(p, 'AVIONICS', 'soft', 62, X, 370, 250, { sx: 0.62, track: 22, key: 6 });
  type(p, 'CHAMPAIGN, ILLINOIS', 'soft', 24, X, 406, 190, { sx: 0.75, track: 5, key: 5 });
  arc(p, 'FLYING MACHINE COFFEE', 'soft', 17, X, X, 204, 3, fg, true);
}

function avionicsPlane(p: Ink) {
  const { c, fg } = p, X = 250;
  c.beginPath(); ring(c, X, X, 232); line(p, fg, 14, 6);
  c.beginPath(); ring(c, X, X, 188); line(p, fg, 54, 6);
  for (const s of [-1, 1]) { c.fillStyle = p.edge ?? '#101214'; c.beginPath(); poly(c, X + s * 188, X - 12, X + s * 188 + 9, X, X + s * 188, X + 12, X + s * 188 - 9, X); c.fill(); }
  c.beginPath();
  poly(c, 370, 176, 128, 252, 214, 282);
  poly(c, 370, 176, 214, 282, 282, 340);
  poly(c, 214, 282, 218, 338, 246, 309);
  line(p, fg, 11, 6);
}

function mainScoop(p: Ink) {
  const { c, fg } = p, X = 250;
  disc(c, X, X, 244, '#0b0b0c');
  arc(p, 'ESTABLISHED 2021', 'soft', 27, X, X, 204, 5, fg);
  arc(p, 'ICE CREAM PARLOR', 'soft', 27, X, X, 222, 5, fg, true);
  type(p, 'The Main', 'serif', 92, X, 232, 380, { lean: 0.2 });
  type(p, 'Scoop', 'serif', 92, X, 322, 300, { lean: 0.2 });
}

function einstein(p: Ink) {
  const { c } = p, X = 250, gold = '#f0b81c', dark = '#3a281c', pale = '#fbf8f0';
  disc(c, X, X, 246, dark); disc(c, X, X, 238, gold);
  disc(c, X, 240, 134, dark); disc(c, X, 240, 126, pale);
  c.fillStyle = dark; c.beginPath(); c.moveTo(96, 290); c.bezierCurveTo(110, 230, 170, 250, 250, 262); c.bezierCurveTo(330, 250, 390, 230, 404, 290);
  c.bezierCurveTo(400, 330, 330, 372, 250, 372); c.bezierCurveTo(170, 372, 100, 330, 96, 290); c.fill();
  c.fillStyle = pale; c.beginPath(); c.ellipse(198, 244, 46, 62, 0, 0, TAU); c.fill();
  c.fillStyle = dark; c.beginPath(); c.moveTo(156, 222); c.bezierCurveTo(150, 160, 250, 160, 244, 214); c.bezierCurveTo(220, 190, 190, 196, 156, 222); c.fill();
  c.beginPath(); c.ellipse(185, 270, 17, 10, -0.2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(211, 270, 17, 10, 0.2, 0, TAU); c.fill();
  c.strokeStyle = dark; c.lineWidth = 6;
  const curls = [[276, 214], [292, 198], [316, 196], [336, 210], [344, 232], [270, 234]];
  for (const [x, y] of curls) disc(c, x, y, 22, dark);
  for (const [x, y] of curls) disc(c, x, y, 17, pale);
  c.fillStyle = pale; c.beginPath(); c.ellipse(308, 306, 38, 58, 0, 0, Math.PI); c.fill();
  c.beginPath(); c.ellipse(308, 256, 40, 48, 0, 0, TAU); c.fill();
  c.fillStyle = dark; c.beginPath(); poly(c, 296, 304, 320, 304, 312, 316, 318, 344, 308, 356, 298, 344, 304, 316); c.fill();
  disc(c, 308, 282, 6, dark);
  c.lineWidth = 7; c.beginPath(); c.moveTo(200, 234); c.lineTo(306, 234); c.stroke();
  for (const x of [216, 292]) { c.beginPath(); c.arc(x, 234, 12, 0, TAU); c.stroke(); }
  for (const x of [182, 326]) { disc(c, x, 234, 20, gold); c.beginPath(); c.arc(x, 234, 20, 0, TAU); c.stroke(); disc(c, x, 234, 7, dark); }
  arc(p, 'EINSTEIN BROS', 'cond', 70, X, X, 172, 3, dark);
  arc(p, 'BAGELS', 'cond', 70, X, X, 222, 5, dark, true);
}

export const ARTS: Record<string, Art> = {
  'kung-fu-tea-urbana': KUNG_FU_TEA,
  'scratching-post': { w: 1000, h: 410, says: 'The Scratching Post', draw: scratchingPost },
  'scratching-post-cat': { w: 400, h: 480, draw: hexCat },
  avionics: { w: 1030, h: 500, says: 'Avionics', draw: (p) => { avionics(p); p.c.translate(530, 0); avionicsPlane(p); } },
  'main-scoop': { w: 500, h: 500, says: 'The Main Scoop', draw: mainScoop },
  'einstein-bros': { w: 500, h: 500, says: 'Einstein Bros Bagels', draw: einstein },
};
