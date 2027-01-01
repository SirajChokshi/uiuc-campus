import { hashStr, mulberry, type Rng } from '../util.ts';

type C2 = CanvasRenderingContext2D;
export type Pt = [number, number];

const GLYPHS: Record<string, [width: number, strokes: string]> = {
  A: [5, '2.6,0 1.3,5 0,10 | 2.6,0 3.8,5 4.8,10 | 0.2,6.8 4.6,6.2'],
  B: [4.6, '0.6,0 0.4,10 | 0.2,0.6 3,0.2 4.2,2 3,4.2 0.8,5! 3.6,5.2 4.6,7.4 3.2,9.5 0.2,9.8'],
  C: [4.6, '4,3.2 4.4,1.2 3.2,0.1 1.4,1.6 0.3,5 0.5,8.6 2,9.9 4.4,7.8'],
  D: [4.8, '0.6,0 0.4,10 | 0,0.5 2.6,0.3 4.4,2.4 4.6,6 3,9 0,9.9'],
  E: [4, '0.8,0.2 0.5,5 0.4,9.8 | 0.6,0.5 4.2,0 | 0.6,5 3.4,4.6 | 0.3,9.7 4.2,9.2'],
  F: [4, '0.8,0.2 0.5,5 0.4,10 | 0.6,0.5 4.2,0 | 0.6,5 3.4,4.6'],
  G: [5, '4.2,3 4.6,1.1 3.3,0.1 1.5,1.7 0.3,5.2 0.6,8.8 2.2,9.9 4.6,5.6 | 2.6,5.8 5.2,5.5! 4.4,10.8'],
  H: [4.8, '0.6,0 0.3,10 | 4.6,0 4.2,10 | 0.2,5.4 4.6,4.8'],
  I: [1.2, '0.8,0 0.4,10'],
  J: [3.6, '3.4,0 3.2,7 2.2,9.8 0.6,9.6 0,7.6'],
  K: [4.6, '0.6,0 0.3,10 | 4.6,0 0.6,5.6 | 1.6,4.6 4.6,10'],
  L: [3.8, '0.8,0 0.4,9.8! 4,9.3'],
  M: [6.4, '0.2,10 0.8,0! 3.2,7.5! 5.6,0! 6,10'],
  N: [5, '0.2,10 0.8,0.2! 4.2,9.8! 5,0'],
  O: [5, '3.2,0.2 1.4,1.4 0.3,5 0.6,8.8 2.2,9.9 4,7.6 4.8,3.6 4.2,0.8 2.6,0.4'],
  P: [4.6, '0.6,0 0.3,10 | 0.2,0.8 2.8,0.1 4.5,1.4 4,3.8 2.2,5.2 0.5,5.4'],
  Q: [5, '3.2,0.2 1.4,1.4 0.3,5 0.6,8.8 2.2,9.9 4,7.6 4.8,3.6 4.2,0.8 2.6,0.4 | 2.8,7.4 5.2,10.6'],
  R: [4.8, '0.6,0 0.3,10 | 0.2,0.8 2.8,0.1 4.4,1.4 3.8,3.8 1,5.2! 2.4,6.4 3.4,9.4 5,9.6'],
  S: [4.4, '4.3,1.2 2.8,0.2 1.2,1.4 0.8,3.4 2.4,5 3.6,6.8 3.2,9 1.4,10 -0.4,9.2'],
  T: [4.6, '2.6,0.4 2,10 | 0,0.8 2.4,0.3 5,0'],
  U: [4.8, '0.6,0 0.4,7.6 1.8,9.9 3.8,8.4 4.6,0'],
  V: [4.8, '0.2,0 2.2,10! 4.8,0'],
  W: [7, '0.2,0 1.6,10! 3.5,2! 5,10! 7,0'],
  X: [4.6, '0.2,0 4.4,10 | 4.6,0 0,10'],
  Y: [4.6, '0.2,0 2.3,5.2 | 4.6,0 2.3,5.2 2,10'],
  Z: [4.4, '0.4,0.4 4.4,0.1! 0,9.8! 4.6,9.5'],
  '/': [2.4, '2.6,-1.6 -0.2,12'],
  '.': [1, '0.5,8.8 0.5,10'],
  '-': [2.6, '0,5.4 2.6,5.1'],
  "'": [1, '0.7,-0.4 0.3,2.4'],
  ',': [1, '0.6,9 0,11.4'],
};
const THIN = new Set(['/', "'", ',']);

type Stroke = { pts: Pt[]; sharp: boolean[] };
const parsed = new Map<string, Stroke[]>();
function strokesOf(ch: string): Stroke[] {
  let s = parsed.get(ch);
  if (!s) {
    s = GLYPHS[ch][1].split('|').map((q) => {
      const t = q.trim().split(/\s+/);
      return { pts: t.map((p) => p.replace('!', '').split(',').map(Number) as Pt), sharp: t.map((p) => p.endsWith('!')) };
    });
    parsed.set(ch, s);
  }
  return s;
}

const upper = (t: string) => t.toUpperCase().replace(/[’‘]/g, "'");
const plain = (ch: string) => ch.normalize('NFD')[0];

function sample({ pts, sharp }: Stroke): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const p = i > 0 && !sharp[i] ? pts[i - 1] : [2 * a[0] - b[0], 2 * a[1] - b[1]], n = i + 2 < pts.length && !sharp[i + 1] ? pts[i + 2] : [2 * b[0] - a[0], 2 * b[1] - a[1]];
    const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (j: number) => 0.5 * (2 * a[j] + (b[j] - p[j]) * t + (2 * p[j] - 5 * a[j] + 4 * b[j] - n[j]) * t2 + (3 * a[j] - p[j] - 3 * b[j] + n[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}

export function ribbon(c: C2, pts: Pt[], width: (t: number, dx: number, dy: number) => number) {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = len[len.length - 1] || 1, right: Pt[] = [];
  pts.forEach(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / d, dy = (b[1] - a[1]) / d, r = width(len[i] / L, dx, dy) / 2;
    if (i) c.lineTo(x - dy * r, y + dx * r); else c.moveTo(x - dy * r, y + dx * r);
    right.push([x + dy * r, y - dx * r]);
  });
  for (let i = right.length - 1; i >= 0; i--) c.lineTo(right[i][0], right[i][1]);
  c.closePath();
}

export interface Brush { slant?: number; weight?: number; gap?: number; space?: number }
const GAP = 1.9, SPACE = 3.6;
export function brushWidth(text: string, size: number, o: Brush = {}) {
  const cs = [...upper(text)];
  const u = cs.reduce((w, ch) => w + (ch === ' ' ? o.space ?? SPACE : GLYPHS[plain(ch)][0] + (o.gap ?? GAP)), 0) - (o.gap ?? GAP);
  return ((u + (o.slant ?? 0.42) * 10) * size) / 10;
}

export function brushLine(c: C2, text: string, x: number, y: number, size: number, o: Brush = {}) {
  const slant = o.slant ?? 0.42, weight = o.weight ?? 1.75, k = size / 10, r: Rng = mulberry(hashStr(text));
  let u = 0;
  for (const ch of upper(text)) {
    if (ch === ' ') { u += o.space ?? SPACE; continue; }
    const g = plain(ch), lift = (r() - 0.5) * 0.5, tall = 0.96 + r() * 0.08, lean = slant + (r() - 0.5) * 0.06, u0 = u;
    const at = ([px, py]: Pt): Pt => { const up = (10 - py) * tall - lift; return [x + (u0 + px + up * lean) * k, y - up * k]; };
    const strokes = g === ch ? strokesOf(g) : [...strokesOf(g), { pts: [[1.6, -1.2], [3.2, -2.8]] as Pt[], sharp: [false, false] }];
    const w = (THIN.has(g) ? 0.75 : weight) * k;
    for (const s of strokes) {
      let from = 0;
      s.pts.forEach((_, i) => {
        if (i === 0 || (!s.sharp[i] && i < s.pts.length - 1)) return;
        const leg = sample({ pts: s.pts.slice(from, i + 1), sharp: [] }).map(at), first = from === 0, last = i === s.pts.length - 1;
        ribbon(c, leg, (t, dx, dy) => {
          const press = 0.55 + 0.55 * Math.max(0, Math.min(1, 0.5 + (dy - dx * 0.3) * 0.6));
          const land = first ? 0.8 + 0.2 * Math.min(1, t * 6) : 1, end = last ? 1 - 0.65 * Math.max(0, (t - 0.7) / 0.3) : 1;
          return w * press * land * end;
        });
        from = i;
      });
    }
    u += GLYPHS[g][0] + (o.gap ?? GAP);
  }
}
