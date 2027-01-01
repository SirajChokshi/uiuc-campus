import type { Kit } from '../kit.ts';
import { SECTION } from './dims.ts';
import { quad, tint } from './shape.ts';

interface Sec { p: number[][]; n: number[][]; k: number[]; head: boolean }
const S = SECTION;
const mirror = (p: number[][]) => p.map(([x, y]) => [-x, y]).reverse();
const FULL_SIDE = [[0.076, -0.004], [0.076, 0.011], [0.03, 0.024], [0.012, 0.038], [0.0095, 0.056], [0.0095, S - 0.058], [0.016, S - 0.048], [0.033, S - 0.043]];
const FULL_CHEEK = [[0.033, S - 0.043], [0.037, S - 0.037], [0.0375, S - 0.016], [0.033, S - 0.006], [0.024, S - 0.0012]];
const FULL_HEAD = [[0.024, S - 0.0012], [0.016, S], [0, S + 0.0005], [-0.016, S], [-0.024, S - 0.0012]];

function sec(p: number[][], head: boolean, k?: number[]): Sec {
  const e = p.slice(1).map((q, i) => { const dx = q[0] - p[i][0], dy = q[1] - p[i][1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; });
  const n = p.map((_, i) => { const a = e[Math.max(0, i - 1)], b = e[Math.min(e.length - 1, i)], x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
  return { p, n, k: k ?? p.map(() => 1), head };
}
const KS = [0.6, 0.95, 0.95, 0.8, 0.85, 0.7, 0.55, 0.6], KC = [0.8, 1, 1.05, 1.3, 1.5];
const FULL = [sec(FULL_SIDE, false, KS), sec(FULL_CHEEK, false, KC), sec(FULL_HEAD, true, [0.25, 1, 1.1, 1, 0.25]), sec(mirror(FULL_CHEEK), false, [...KC].reverse()), sec(mirror(FULL_SIDE), false, [...KS].reverse())];
const LOW = [sec([[0.03, 0.02], [0.025, S]], false, [0.6, 1]), sec([[0.025, S], [-0.025, S]], true), sec([[-0.025, S], [-0.03, 0.02]], false, [1, 0.6])];
const FAR = [sec([[0.03, 0], [0.08, S], [-0.08, S], [-0.03, 0]], false, [0.7, 1.3, 1.3, 0.7])];
FAR[0].n = [[0.7, 0.7], [0, 1], [0, 1], [-0.7, 0.7]];
const SECTIONS = { full: FULL, low: LOW, far: FAR };
export type Detail = keyof typeof SECTIONS;

export interface St { x: number; y: number; z: number; rx: number; rz: number; s: number; w?: number;   sh?: number; h?: number }
export interface Finish { iron: [number, number, number]; shine: number }

export function rail(k: Kit, st: St[], detail: Detail, f: Finish, cap: 0 | 1 | 2 | 3 = 0) {
  if (st.length < 2) return;
  k.paint('rail_iron', 0xffffff, 1, 0);
  const ironL = k.layer * 8 + k.bias;
  k.paint('rail_head', 0xffffff, 1, 0);
  const headL = k.layer * 8 + k.bias;
  const dull = f.shine <= 0;
  for (const q of SECTIONS[detail]) {
    const shiny = q.head && !dull, code = shiny ? headL : ironL, m = q.p.length;
    let prev = -1;
    for (let i = 0; i < st.length; i++) {
      const a = st[i], w = a.w ?? 1, sh = a.sh ?? 0, hs = a.h ?? 1, i0 = k.n;
      const v = 0.92 + 0.16 * (0.5 + 0.5 * Math.sin(a.s * 0.37 + a.x * 0.11) * Math.sin(a.s * 0.131 + 1.3));
      for (let j = 0; j < m; j++) {
        const u = q.p[j][0] * w + sh * (1 - w), h = q.p[j][1] * hs, nx = q.n[j][0];
        if (shiny) { const b = f.shine * q.k[j] * (0.95 + (v - 0.92) * 0.6); tint(k, b, b, b * 1.02); }
        else { const b = q.k[j] * v * (q.head ? 1.25 : 1); tint(k, f.iron[0] * b, f.iron[1] * b, f.iron[2] * b); }
        k.v(a.x + a.rx * u, a.y + h, a.z + a.rz * u, a.rx * nx, q.n[j][1], a.rz * nx, a.s, q.p[j][0] + q.p[j][1]);
        k.col[k.col.length - 1] = code;
      }
      if (prev >= 0) for (let j = 0; j < m - 1; j++) quad(k, prev + j, prev + j + 1, i0 + j + 1, i0 + j);
      prev = i0;
    }
  }
  if (cap && detail !== 'far') for (const e of [1, 2] as const) if (cap & e) {
    const a = st[e === 1 ? 0 : st.length - 1], g = e === 1 ? -1 : 1, w = a.w ?? 1, sh = a.sh ?? 0;
    k.paint('rail_iron'); tint(k, f.iron[0] * 0.9, f.iron[1] * 0.9, f.iron[2] * 0.9);
    const P = (u: number, h: number) => { const o = u * w + sh * (1 - w); return [a.x + a.rx * o, a.y + h * (a.h ?? 1), a.z + a.rz * o]; };
    const fx = a.rz * g, fz = -a.rx * g;
    k.faceTo(P(-0.076, 0), P(0.076, 0), P(0.02, 0.03), P(-0.02, 0.03), fx, 0, fz);
    k.faceTo(P(-0.011, 0.03), P(0.011, 0.03), P(0.011, S - 0.048), P(-0.011, S - 0.048), fx, 0, fz);
    k.faceTo(P(-0.037, S - 0.046), P(0.037, S - 0.046), P(0.035, S), P(-0.035, S), fx, 0, fz);
  }
}
