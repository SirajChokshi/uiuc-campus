import { L, R, T } from '../realism/facades-mesh.ts';
import { paint, type Brush, type P2 } from '../realism/mf-parts.ts';
import type { P3, Surf } from './_api.ts';
import { SATIN } from './_towneplace-suites-fittings.ts';
import { grid } from './_towneplace-suites-stone.ts';

export const CLOTH = paint(0x2e2f35);
const UNDER = paint(0x3a3b40), HEM = paint(0x222327);
const FOOT = 2.9, SPRING = 3.12, RISE = 0.55;
const RAIL = FOOT - 0.14;
export const MARK = 3.25;

const lift = (t: number) => SPRING + RISE * Math.pow(Math.max(0, 1 - t * t), 0.62);
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const FANS = [[0.16, 0.42, 0.78], [0.22, 0.5, 0.95]];

export function canopy(g: Brush, s: number, hw: number, o1: number, ground: (s: number, o: number) => number) {
  const far = g.lod > 1, n = far ? 4 : g.close ? 24 : g.hi ? 12 : 6, bays = 3, bay = o1 / bays;
  const ts = Array.from({ length: n + 1 }, (_, i) => -Math.cos((Math.PI * i) / n));
  const prof = ts.map((t): P2 => [s + hw * t, lift(t)]);
  const q = o1 - 0.1, l = s - hw + 0.1, r = s + hw - 0.1;

  g.use(CLOTH);
  if (g.hi) {
    const per = g.close ? 3 : 2, m = bays * per;
    const sec: P2[] = [[s - hw, FOOT], ...prof, [s + hw, FOOT]];
    const last = sec.length - 1;
    const give = (j: number) => (j % per ? Math.sin((Math.PI * (j % per)) / per) ** 0.8 : 0);
    grid(g, last, m, (i, j) => {
      const k = give(j), [x, y] = sec[i], edge = i === 0 || i === last;
      return [[x - Math.sign(x - s) * (edge ? 0.012 : 0.006) * k, edge ? y + 0.012 * k : y - 0.03 * k, (j / m) * o1], 1 - 0.25 * k];
    }, true, (i, j) => {
      const ph = (j % per) / per, slope = j % per ? Math.cos(Math.PI * ph) * 0.22 : 0;
      return [0, i > 1 && i < last - 1 ? 0.05 * give(j) : 0, slope];
    });
  } else g.loop(prof, o1, prof, 0, false, 1, 0.85, false);

  const inner = prof.map(([x, y]): P2 => [s + (x - s) * 0.985, y - 0.05]);
  if (!far) g.use(UNDER).loop(inner, o1, inner, 0, true, 0.9, 0.7, false);

  const end: P2[] = [[s - hw, FOOT], [s + hw, FOOT], ...[...prof].reverse()];
  g.use(CLOTH);
  if (g.close) {
    const rows = 6;
    const at = (i: number, j: number): P2 => { const [x, y] = prof[i]; return [x, FOOT + (y - FOOT) * (j / rows)]; };
    const crease = (x: number, y: number) => {
      const u = hw - Math.abs(x - s), v = y - FOOT, d = Math.hypot(u, v);
      const free = smooth(0.85, 1.2, Math.abs(x - s)) * smooth(0, 0.12, d) * Math.max(0, 1 - d / 1.3);
      if (free <= 0) return 0;
      let c = 0;
      for (const a of FANS[x < s ? 0 : 1]) {
        const off = (v * Math.cos(a) - u * Math.sin(a)) / (0.05 + d * 0.06);
        c += off * Math.exp(-off * off) * 2.3;
      }
      return c * free;
    };
    grid(g, n, rows, (i, j) => {
      const [x, y] = at(i, j), c = crease(x, y);
      return [[x, y, o1 - 0.003 * Math.abs(c)], 0.72 + 0.16 * (j / rows) + 0.3 * c];
    }, false, (i, j) => {
      const [x, y] = at(i, j), e = 0.05;
      return [((x - s) / hw) * 0.14 - (crease(x + e, y) - crease(x - e, y)) * 0.2, (j / rows - 0.4) * 0.16 - (crease(x, y + e) - crease(x, y - e)) * 0.2, 0];
    });
  } else g.poly(end, o1, g.hi ? 0.8 : 1);
  if (!far) g.use(UNDER).face(end.map(([x, y]): P3 => [x, y, o1 - 0.03]), [0, 0, -1], 0.8);

  const side = (f: Surf, x: number, k: number) => g.use(f).quad([x, FOOT, o1, x, SPRING, o1, x, SPRING, 0, x, FOOT, 0], k, 0, 0);
  for (const k of [-1, 1]) {
    if (!g.hi) side(CLOTH, s + k * hw, k);
    if (!far) side(UNDER, s + k * (hw - 0.04), -k);
    const x = k < 0 ? l : r;
    g.use(SATIN).cube(x - 0.035, x + 0.035, -0.5, SPRING + 0.05, q - 0.035, q + 0.035, g.close ? 0.006 : 0, L | R);
    if (!g.hi) continue;
    g.bar([x, RAIL, 0], [x, RAIL, q], 0.035);
    if (!g.close) continue;
    const gy = ground(x, q);
    g.use(SATIN, 0.85).cube(x - 0.09, x + 0.09, -0.3, gy + 0.015, q - 0.09, q + 0.09, 0.004, L | R | T);
    g.use(SATIN, 0.92).cube(x - 0.045, x + 0.045, gy, gy + 0.08, q - 0.045, q + 0.045, 0.004, L | R | T);
    g.use(HEM).bar([s + k * (hw - 0.012), FOOT + 0.018, 0], [s + k * (hw - 0.012), FOOT + 0.018, o1], 0.03, 0.036);
    g.use(SATIN);
    g.bar([x, FOOT + 0.03, 0], [x, FOOT + 0.03, q], 0.03);
    g.block(x - 0.06, x + 0.06, RAIL - 0.07, RAIL + 0.07, 0, 0.012, 0, 1, L | R | T);
    for (let b = 1; b < bays; b++) g.bar([x, RAIL, b * bay], [x, FOOT + 0.03, b * bay], 0.028);
  }
  if (!g.hi) return;
  g.use(SATIN).bar([l, RAIL, q], [r, RAIL, q], 0.035);
  for (let b = 1; b < bays; b++) g.bar([l, FOOT + 0.03, b * bay], [r, FOOT + 0.03, b * bay], 0.03);
  if (!g.close) return;
  g.bar([l, FOOT + 0.03, q], [r, FOOT + 0.03, q], 0.03);
  for (const t of [-0.5, 0, 0.5]) g.bar([s + hw * t, RAIL, q], [s + hw * t, FOOT + 0.03, q], 0.028);
  for (let b = 1; b < bays; b++) {
    const o = b * bay;
    const bow = prof.filter((_, i) => i % 3 === 0 && i > 0 && i < n).map(([x, y]): P3 => [s + (x - s) * 0.955, y - 0.08, o]);
    g.tube([[l, FOOT, o], ...bow, [r, FOOT, o]], 0.018, 4, false);
    for (const t of [-0.5, 0.5]) g.bar([s + hw * t, FOOT + 0.03, o], [s + hw * t, lift(t) - 0.08, o], 0.025);
  }
  for (const t of [-0.5, 0, 0.5]) g.bar([s + hw * t, lift(t) - 0.08, 0], [s + hw * t, lift(t) - 0.08, q], 0.028);
  g.use(HEM).bar([s - hw, FOOT + 0.016, o1 - 0.006], [s + hw, FOOT + 0.016, o1 - 0.006], 0.02, 0.032);
}
