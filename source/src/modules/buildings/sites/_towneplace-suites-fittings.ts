import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import { coat, surfOf } from '../realism/mf-craft-signs-draw.ts';
import { paint, type Brush, type P2 } from '../realism/mf-parts.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import { blocks } from './_towneplace-suites-stone.ts';

export const ALU = paint(0xc3c6c7, SURF.metal);
export const SATIN = paint(0xb9bcbd);
export const DARK = paint(0x2a2c2e);
export const LAMP = paint(0xffd29a, SURF.lamp);
const IRON = paint(0x4b4d50, SURF.metal);
const WEAVE = paint(0x4a4541);
const POT = paint(0xc47c3c);
const SCONCE = paint(0xa3a6a8);
const RED = paint(0xb02a22);

export function sconce(g: Brush, s: number, y: number, o = 0) {
  const z = o + 0.13, r = 0.1, h = 0.21, n = g.close ? 10 : 6;
  if (!g.hi) { g.use(LAMP).front(s - r, s + r, y - h, y + h, z); return; }
  if (g.close) {
    g.use(SCONCE, 0.8).ring(s - 0.05, s + 0.05, y - 0.11, y + 0.11, z, 0, o, false, 1, 0.8, L | R | B);
    g.use(SCONCE, 0.92).lathe(s, z, [[r, y - h + 0.05], [r, y + h - 0.05]], n);
    g.use(SCONCE, 1.08);
    g.lathe(s, z, [[r + 0.012, y - h], [r + 0.012, y - h + 0.05], [r, y - h + 0.06]], n);
    g.lathe(s, z, [[r, y + h - 0.06], [r + 0.012, y + h - 0.05], [r + 0.012, y + h]], n);
  } else g.use(SCONCE).lathe(s, z, [[r, y - h], [r, y + h]], n);
  g.use(LAMP).lathe(s, z, [[0, y - h - 0.035], [r * 0.92, y - h - 0.025], [r * 0.92, y - h]], n);
  g.lathe(s, z, [[r * 0.92, y + h], [r * 0.92, y + h + 0.025], [0, y + h + 0.035]], n);
}

export function downlight(g: Brush, s: number, y: number, o: number) {
  if (g.close) g.use(paint(0xeeeeea)).lathe(s, o, [[0, y - 0.012], [0.13, y - 0.012]], 10);
  g.use(LAMP).lathe(s, o, [[0, y - 0.02], [0.09, y - 0.02]], g.close ? 8 : 6);
}

const SOIL = 0.7;
export function planter(g: Brush, s: number, y: number, o: number) {
  if (!g.hi) { g.use(POT).cyl(s, o, y - 0.3, y + 0.75, 0.27, 8, 0.45); return; }
  if (!g.close) { g.use(POT).lathe(s, o, [[0.26, y - 0.3], [0.41, y + 0.6], [0.46, y + 0.62], [0.46, y + 0.75], [0.38, y + SOIL]], 10); return; }
  g.use(POT, 0.9).lathe(s, o, [[0.27, y - 0.3], [0.29, y + 0.04], [0.29, y + 0.08], [0.265, y + 0.1]], 16);
  g.use(POT).lathe(s, o, [[0.265, y + 0.1], [0.32, y + 0.27], [0.327, y + 0.29], [0.375, y + 0.45], [0.41, y + 0.6]], 16);
  g.use(POT, 1.05).lathe(s, o, [[0.41, y + 0.6], [0.45, y + 0.61], [0.46, y + 0.64], [0.46, y + 0.72], [0.445, y + 0.75], [0.39, y + 0.75], [0.38, y + SOIL]], 16);
  g.use(paint(0x3b2e24)).lathe(s, o, [[0.39, y + SOIL], [0, y + SOIL]], 12);
}

export function table(g: Brush, s: number, y: number, o: number, h = 0.74, r = 0.42) {
  if (!g.close) {
    g.use(paint(0x9a9c9e, SURF.metal)).lathe(s, o, [[0, y + h - 0.03], [r, y + h - 0.03], [r, y + h], [0, y + h]], 8);
    g.use(IRON).lathe(s, o, [[0.035, y], [0.035, y + h - 0.03]], 4);
    g.lathe(s, o, [[0.26, y], [0.05, y + 0.06]], 6);
    return;
  }
  g.use(paint(0x9a9c9e, SURF.metal)).lathe(s, o, [[0, y + h - 0.03], [r, y + h - 0.03], [r, y + h], [0, y + h]], 12);
  g.use(paint(0x6c6f72, SURF.metal));
  for (const q of [0.14, 0.28]) g.lathe(s, o, [[q + 0.03, y + h + 0.005], [q, y + h + 0.005]], 10);
  g.use(IRON).lathe(s, o, [[0.035, y], [0.035, y + h - 0.03]], 6);
  g.lathe(s, o, [[0.26, y], [0.05, y + 0.06]], 8);
}

export function chair(g: Brush, s: number, y: number, o: number, a: number, h = 0.45) {
  const c = Math.cos(a), d = Math.sin(a);
  const P = (f: number, v: number, w: number): P3 => [s + c * f - d * w, y + v, o + d * f + c * w];
  const both = (q: P3[], n: P3) => { g.face(q, n); g.face(q, [-n[0], -n[1], -n[2]], 0.85); };
  g.use(WEAVE);
  if (!g.close) {
    both([P(-0.22, h, -0.22), P(0.22, h, -0.22), P(0.22, h, 0.22), P(-0.22, h, 0.22)], [0, 1, 0]);
    both([P(-0.22, h, -0.21), P(-0.22, h, 0.21), P(-0.3, h + 0.46, 0.21), P(-0.3, h + 0.46, -0.21)], [c, 0.2, d]);
  } else {
    const W = [-0.22, 0, 0.22], bow = (w: number) => 0.05 * (1 - (w / 0.22) ** 2);
    const seat = (w: number, f: number) => P(f, h - bow(w) * 0.5, w), rest = (w: number, v: number) => P(-0.22 - 0.08 * v - bow(w), h + 0.46 * v, w);
    for (let i = 0; i < 2; i++) {
      const p = W[i], q = W[i + 1];
      g.use(WEAVE, i % 2 ? 1.08 : 1);
      both([seat(p, -0.22), seat(p, 0.22), seat(q, 0.22), seat(q, -0.22)], [0, 1, 0]);
      both([rest(p, 0.15), rest(q, 0.15), rest(q, 1), rest(p, 1)], [c, 0.2, d]);
    }
    g.use(IRON);
    for (let i = 0; i < 2; i++) g.bar(rest(W[i], 1), rest(W[i + 1], 1), 0.03);
  }
  g.use(IRON);
  if (!g.close) {
    for (const w of [-0.2, 0.2]) for (const f of [-0.2, 0.2]) both([P(f - 0.015, 0, w - 0.015), P(f + 0.015, 0, w + 0.015), P(f + 0.015, h, w + 0.015), P(f - 0.015, h, w - 0.015)], [c - d, 0, d + c]);
    return;
  }
  for (const w of [-0.22, 0.22]) {
    g.bar(P(0.24, 0, w), P(0.21, h + 0.2, w), 0.025);
    g.bar(P(-0.28, 0, w), P(-0.22, h, w), 0.025);
    g.bar(P(-0.22, h, w), P(-0.3, h + 0.47, w), 0.025);
    g.bar(P(-0.25, h + 0.2, w), P(0.23, h + 0.2, w), 0.04, 0.025);
    if (h > 0.6) g.bar(P(-0.26, 0.28, w), P(0.23, 0.28, w), 0.02);
  }
  if (h > 0.6) g.bar(P(0.23, 0.28, -0.22), P(0.23, 0.28, 0.22), 0.02);
}

export function grill(g: Brush, s: number, y: number, o: number) {
  const f = o + 0.55, steel = paint(0x9fa2a4, SURF.metal);
  g.use(DARK).cube(s - 0.4, s + 0.4, y + 0.12, y + 0.82, o + 0.05, f, 0, L | R);
  g.use(steel).cheek([[o + 0.05, y + 0.82], [f + 0.04, y + 0.82], [f + 0.08, y + 0.92], [f, y + 0.98], [o + 0.05, y + 0.98]], s - 0.42, s + 0.42, 1, true);
  g.use(paint(0x55585b, SURF.metal)).cheek([[o + 0.05, y + 0.98], [f, y + 0.98], [f - 0.03, y + 1.12], [f - 0.14, y + 1.24], [o + 0.2, y + 1.28], [o + 0.07, y + 1.18]], s - 0.4, s + 0.4, 1, true);
  g.use(steel);
  for (const k of [-1, 1]) g.cube(Math.min(s + k * 0.42, s + k * 0.75), Math.max(s + k * 0.42, s + k * 0.75), y + 0.9, y + 0.93, o + 0.1, f - 0.02, 0);
  if (!g.close) return;
  g.use(paint(0x1a1b1c)).front(s - 0.005, s + 0.005, y + 0.16, y + 0.78, f + 0.004);
  g.use(steel);
  for (const k of [-1, 1]) g.bar([s + k * 0.06, y + 0.55, f + 0.03], [s + k * 0.06, y + 0.72, f + 0.03], 0.02);
  g.bar([s - 0.32, y + 1.04, f + 0.06], [s + 0.32, y + 1.04, f + 0.06], 0.025);
  for (const k of [-0.3, 0.3]) g.bar([s + k, y + 1.04, f - 0.01], [s + k, y + 1.04, f + 0.06], 0.02);
  g.use(DARK);
  for (let i = 0; i < 4; i++) g.disc(s - 0.27 + i * 0.18, y + 0.9, f + 0.06, f + 0.11, 0.03, 6);
  for (const k of [-0.33, 0.33]) for (const q of [o + 0.12, f - 0.07]) g.cube(s + k - 0.03, s + k + 0.03, y, y + 0.12, q - 0.05, q + 0.05, 0, L | R);
}

export function screen(g: Brush, s0: number, s1: number, y0: number, y1: number, o: number) {
  const cloth = paint(0x55575a), mid = (s0 + s1) / 2;
  g.use(cloth).front(s0, s1, y0, y1, o);
  g.use(cloth, 0.9).quad([s0, y0, o - 0.01, s1, y0, o - 0.01, s1, y1, o - 0.01, s0, y1, o - 0.01], 0, 0, -1);
  if (!g.hi) return;
  g.use(DARK);
  g.cube(s0, s1, y1, y1 + 0.1, o - 0.06, o + 0.05, 0, T | B);
  g.cube(s0, s1, y0 - 0.04, y0, o - 0.03, o + 0.02, 0, T);
  for (const x of [s0 + 0.02, mid, s1 - 0.02]) g.cube(x - 0.02, x + 0.02, y0, y1, o - 0.025, o + 0.015, 0, L | R);
}

export function slider(g: Brush, m: number, y0: number, y1: number, o: number) {
  const metal = paint(0xb4b8ba), hw = 0.7, side = 0.65, fr = 0.05, head = y0 + 2.3, a = m - hw - side - fr, z = m + hw + side + fr, f = o + 0.05;
  g.use(metal);
  if (!g.hi) {
    g.front(a, z, head, y1, f); g.front(m - 0.05, m + 0.05, y0, head, f);
    for (const x of [m - hw, m + hw]) g.front(x - 0.05, x + 0.05, y0, head, f);
    return;
  }
  g.block(a, z, head, y1, o, o + 0.16, 0.01, 1, B);
  g.frame(a, z, y0, head, fr, f, o, 1, L | R);
  for (const [p, r, d] of [[a + fr, m - hw, 0.03], [m + hw, z - fr, 0.03], [m - hw, m, 0.09], [m, m + hw, 0.09]]) {
    g.frame(p, r, y0 + 0.02, head, 0.07, o + d, o, 1, ALL, 0.17);
    if (d > 0.05) g.ring(p, r, y0 + 0.02, head, o + d, 0, o + 0.03, false, 0.85, 0.7, L | R);
  }
  g.use(metal, 0.8).block(a, z, y0, y0 + 0.02, o, o + 0.14, 0, 1, T);
  g.use(DARK).block(m - 0.16, m + 0.16, head + 0.08, head + 0.14, o + 0.16, o + 0.21, 0.01);
  if (!g.close) return;
  g.use(metal, 0.7).front(a + 0.02, z - 0.02, head + 0.03, head + 0.04, o + 0.165);
  for (const q of [0.04, 0.08, 0.12]) g.quad([a, y0 + 0.024, o + q, z, y0 + 0.024, o + q, z, y0 + 0.024, o + q + 0.01, a, y0 + 0.024, o + q + 0.01], 0, 1, 0);
  g.use(RED).disc(m - 0.35, y0 + 1.3, o + 0.012, o + 0.012, 0.06, 10);
}

export function doorKit(g: Brush, s: number, y: number, o: number) {
  g.use(RED).block(s - 0.06, s + 0.06, y - 0.08, y + 0.08, o, o + 0.08, 0.01);
  g.use(DARK).block(s - 0.1, s + 0.1, y + 0.5, y + 0.8, o, o + 0.14, 0.015);
  if (g.close) g.use(paint(0xd8d8d8)).disc(s, y, o + 0.08, o + 0.09, 0.02, 8);
}

export function camera(g: Brush, s: number, y: number, o: number) {
  if (!g.close) return;
  g.use(paint(0xe4e4e0)).lathe(s, o, [[0.07, y - 0.05], [0.08, y]], 10);
  g.use(paint(0x15161a, SURF.glass)).lathe(s, o, [[0, y - 0.12], [0.05, y - 0.1], [0.07, y - 0.05]], 10);
}

export function sillBlock(g: Brush, stone: Surf, a: number, z: number, y0: number, y1: number, back: number, d: number, joints = 0) {
  g.use(stone);
  if (!g.hi) { g.block(a, z, y0, y1, 0, d, 0, 1, B | T); return; }
  if (!g.close) { g.block(a, z, y0, y1, 0, d, 0, 1, L | R | B | T); g.quad([a, y1, back, z, y1, back, z, y1, 0, a, y1, 0], 0, 1, 0, 0.7, 1); return; }
  const sec: P2[] = [[0, y0], [d - 0.012, y0], [d, y0 + 0.012], [d, y1 - 0.04], [d - 0.015, y1 - 0.025], [0, y1]];
  g.run2(a, z, sec, false);
  g.quad([a, y1, back, z, y1, back, z, y1, 0, a, y1, 0], 0, 1, 0, 0.7, 1);
  if (joints) blocks(g, stone, a, z, y0 + 0.012, y1 - 0.04, d + 0.012, joints + 1, 1, 0.95, 1);
}

export function notchedSill(g: Brush, stone: Surf, a: number, z: number, y0: number, y1: number, back: number, d: number) {
  if (!g.hi) { sillBlock(g, stone, a, z, y0, y1, back, d); return; }
  const m = (a + z) / 2;
  g.use(stone, 0.8).block(a + 0.02, z - 0.02, y0, y1 - 0.03, back, d - 0.07, 0, 0.85, T);
  for (const [p, q] of [[a, m - 0.07], [m + 0.07, z]]) g.use(stone).block(p, q, y0, y1, 0, d, 0.025, 1, L | R | T);
}

function globe(g: Brush, s: number, y: number, o: number, r: number) {
  const n = g.close ? 14 : 8, k = g.close ? 8 : 4, i0 = g.m.nv;
  for (let i = 0; i <= k; i++) for (let j = 0; j <= n; j++) {
    const a = -Math.PI / 2 + (i / k) * Math.PI, b = (j / n) * Math.PI * 2, x = Math.cos(a) * Math.cos(b), h = Math.sin(a), z = Math.cos(a) * Math.sin(b);
    g.v(s + x * r, y + h * r, o + z * r, x, h, z);
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < n; j++) { const v = i0 + i * (n + 1) + j; g.m.q(v, v + n + 1, v + n + 2, v + 1); }
}

export function globeLamp(g: Brush, s: number, y: number, o: number) {
  const black = paint(0x1f2123, SURF.metal);
  if (!g.hi) {
    g.use(black).cyl(s, o, y - 0.3, y + 3.2, 0.08, 6, 0.06, false);
    coat(g, GLOBE).ball(s, y + 3.4, o, 0.25, 6);
    return;
  }
  g.use(paint(0xa9a69e, SURF.concrete)).lathe(s, o, [[0.32, y - 0.3], [0.32, y + 0.05], [0.3, y + 0.07], [0.22, y + 0.07]], g.close ? 12 : 8);
  y += 0.05;
  g.use(black).lathe(s, o, [[0.24, y], [0.24, y + 0.14], [0.19, y + 0.18]], 8, 1, true, 0.39);
  if (g.close) g.lathe(s, o, [[0.17, y + 0.18], [0.2, y + 0.27], [0.18, y + 0.36], [0.11, y + 0.6], [0.085, y + 0.9], [0.07, y + 3.0], [0.1, y + 3.05], [0.1, y + 3.1], [0.17, y + 3.24]], 10);
  else g.lathe(s, o, [[0.2, y + 0.18], [0.19, y + 0.34], [0.1, y + 0.65], [0.07, y + 3.0], [0.17, y + 3.24]], 6);
  globe(coat(g, GLOBE), s, y + 3.44, o, 0.26);
}
const GLOBE = surfOf(0xf6f1e6, 0xf6f1e6, true);

export function kerb(g: Brush, a: P3, b: P3, tone = 1) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), ns = -(b[2] - a[2]) / l, no = (b[0] - a[0]) / l;
  const sec: P2[] = [[0.1, -0.08], [0.1, 0.08], [0.07, 0.11], [-0.07, 0.11], [-0.1, 0.08], [-0.1, -0.08]];
  const at = (p: P3, [d, h]: P2): P3 => [p[0] + ns * d, p[1] + h, p[2] + no * d];
  g.use(paint(0xd6a826), tone);
  if (!g.close) {
    const box: P2[] = [[0.1, -0.08], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.08]];
    for (let i = 0; i < 3; i++) {
      const d = i === 1 ? 0 : box[i][0];
      g.q(at(a, box[i]), at(b, box[i]), at(b, box[i + 1]), at(a, box[i + 1]), [ns * d, i === 1 ? 1 : 0, no * d]);
    }
    for (const [p, k] of [[a, -1], [b, 1]] as [P3, number][]) g.face(box.map((q) => at(p, q)), [no * k, 0, -ns * k], 0.9);
    return;
  }
  for (let i = 0; i < sec.length - 1; i++) {
    const d = (sec[i][0] + sec[i + 1][0]) / 2, up = i === 0 || i === 4 ? 0 : 0.1;
    g.q(at(a, sec[i]), at(b, sec[i]), at(b, sec[i + 1]), at(a, sec[i + 1]), [ns * d, up, no * d], i === 0 || i === 4 ? 0.85 : 1);
  }
  for (const [p, k] of [[a, -1], [b, 1]] as [P3, number][]) g.face(sec.map((q) => at(p, q)), [no * k, 0, -ns * k], 0.8);
}
