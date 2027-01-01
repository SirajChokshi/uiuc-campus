import { clamp } from '../../util.ts';
import type { Kit } from '../kit.ts';

const G: Record<string, string> = {
  A: '00163640 0232', B: '00063645443303 3342413000', C: '4536160501103041', D: '00062644422000', E: '46060040 0333', F: '460600 0333',
  G: '45361605011030414323', H: '0006 4046 0343', I: '2026', K: '0006 4603 1340', L: '060040', M: '0006234640',
  N: '0006 0640 4046', O: '100105163645413010', P: '00063645443303', R: '00063645443303 2340', S: '453616050413334241301001', T: '0646 2620',
  U: '060110304146', W: '0610233046', X: '0046 0640', Y: '062346 2320',
  0: '100105163645413010', 1: '152620 1030', 2: '05163645440040', 3: '05163645443313 334241301001', 4: '30360242', 5: '460603334241301001',
  6: '4536160501103041423303', 7: '064610', 8: '13040516364544341302011030414233', 9: '01103041453616051443', '.': '2020', '-': '0333',
};

const span = (ch: string): [number, number] => (ch === 'I' ? [2, 2] : ch === '.' ? [2, 2] : ch === '-' ? [0, 3] : ch === ' ' ? [0, 2] : ch === '1' ? [1, 3] : [0, 4]);

export function letter(k: Kit, text: string, at: (u: number, v: number) => number[], n: number[], h: number, maxW = Infinity, weight = 0.16, gap = 1.3) {
  const chars = [...text.toUpperCase()], cols = chars.reduce((a, ch) => a + span(ch)[1] - span(ch)[0], 0);
  const lay = (H: number) => {
    const w = H * weight, free = maxW - w * chars.length;
    const sp = clamp((free / (H / 6) - cols * 0.62) / Math.max(1, chars.length - 1), gap * 0.55, gap), total = cols + sp * (chars.length - 1);
    return { w, sp, sx: Math.min(H / 6, free / total) };
  };
  let H = h, m = lay(H);
  for (let i = 0; i < 12 && m.sx < (H / 6) * 0.5; i++) { H *= 0.95; m = lay(H); }
  const { w, sp, sx } = m, sy = H / 6, total = (cols + sp * (chars.length - 1)) * sx + w * chars.length;
  let x = -total / 2 + w / 2;
  for (const ch of chars) {
    const [l0, l1] = span(ch), x0 = x - l0 * sx;
    for (const line of (G[ch] ?? '').split(' ')) {
      const pts: number[][] = [];
      for (let j = 0; j < line.length; j += 2) pts.push([x0 + +line[j] * sx, (+line[j + 1] - 3) * sy]);
      stroke(k, pts, w / 2, at, n);
    }
    x += (l1 - l0) * sx + w + sp * sx;
  }
}
const clamp0 = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function stroke(k: Kit, p: number[][], r: number, at: (u: number, v: number) => number[], n: number[]) {
  const N = p.length;
  if (N < 2) return;
  const quad = (a: number[], b: number[], c: number[], d: number[]) => k.faceTo(at(a[0], a[1]), at(b[0], b[1]), at(c[0], c[1]), at(d[0], d[1]), n[0], n[1], n[2]);
  if (N === 2 && p[0][0] === p[1][0] && p[0][1] === p[1][1]) { const [x, y] = p[0]; quad([x - r, y], [x + r, y], [x + r, y + 2 * r], [x - r, y + 2 * r]); return; }
  const dir = p.slice(1).map((q, i) => { const l = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]) || 1; return [(q[0] - p[i][0]) / l, (q[1] - p[i][1]) / l]; });
  const closed = N > 2 && p[0][0] === p[N - 1][0] && p[0][1] === p[N - 1][1];
  const end = (i: number, e: number) => {
    const d = dir[i], [x, y] = p[i + e], o = dir[i + (e ? 1 : -1)] ?? (closed ? dir[e ? 0 : N - 2] : undefined), dot = o ? d[0] * o[0] + d[1] * o[1] : 0;
    let nx = -d[1], ny = d[0], m = r, ext = r * 0.35;
    if (o && dot > 0.5) {
      const tx = d[0] + o[0], ty = d[1] + o[1], l = Math.hypot(tx, ty);
      nx = -ty / l; ny = tx / l; m = r / (-d[1] * nx + d[0] * ny); ext = 0;
    } else if (o) ext = dot > -0.2 ? r : r * 0.6;
    if (!e) ext = -ext;
    const cx = x + d[0] * ext, cy = y + d[1] * ext;
    return [[cx - nx * m, cy - ny * m], [cx + nx * m, cy + ny * m]];
  };
  for (let i = 0; i < N - 1; i++) { const a = end(i, 0), b = end(i, 1); quad(a[0], b[0], b[1], a[1]); }
}
