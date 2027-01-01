import { M, mat, mix, rect, shade as dim, sides, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const clay = mat('plain', 0xbb7c82, { r: 0.92 });
const white = mat('plain', 0xeceae4, { r: 0.7 });
const viga = mat('wood', 0x3a2e28);
const shade = mat('plain', 0x8a5040);
const glass: Mat = mat('glass', 0x3a3634, { glow: 1.0 });
const deck = mat('concrete', 0xc6c8c9);
const tar = mat('concrete', 0x3a3a3c);
const stable = mat('plain', 0x8a5a40, { r: 0.9 });
const curtain = mat('plain', 0x34404e, { r: 0.9 });
const FILL = 0.26;
const inner = (c: number, g = 1): Mat => mat('plain', c, { r: 0.9, glow: -FILL * g });
const porch = inner(0xe07850), porchEnd = inner(0xd8643e, 0.9), lining = inner(0xd86a48, 0.8);
const boards = mat('wood', 0xf0d2a8, { r: 0.8, glow: -FILL * 1.3 }), booth = inner(0xb02a26, 0.9), seat = inner(0x8e2420, 0.9);
const red = inner(0xc8342c), cloth = inner(0xc8ccc8, 0.7), iron = inner(0x262220, 1.5), dark = inner(0x4a3024);
const trimIn = inner(0xe8e0d4, 0.7), reveal = inner(0xe4dcd2, 0.8), pane = mat('plain', 0x5a4a44, { r: 0.25, glow: -FILL * 0.6 }), floor = mat('concrete', 0xc4b8a4, { glow: -FILL * 0.8 }), tabletop = inner(0x8a5a44, 0.9);
const paints = new Map<number, Mat>();
const paint = (c: number): Mat => { let m = paints.get(c); if (!m) paints.set(c, (m = mat('plain', c, { r: 0.9 }))); return m; };

const X0 = -974.25, X1 = -948.7, Z0 = -816.2, Z1 = -798.9;
const L = X1 - X0, H = 5.2, BACK = 4.0, DEEP = 4.9, T = 0.5, SILL = 0.9, SPRING = 1.35;

const ENTRY = -961.5 - X0, EW = 3.1, PROJ = 0.45, ER = 0.85, ES = 1.65;
const ARCHES: P2[] = [-9.65, -4.6, 4.6, 9.65].map((d): P2 => [ENTRY + d, 3.0]);
const GAP = (ARCHES[1][0] - ARCHES[0][0]) / 2;

const segs = (k: Kit) => k.pick(14, 6, 4);
const arc = (c: number, ys: number, r: number, n: number, z: number): V3[] =>
  Array.from({ length: n + 1 }, (_, i): V3 => { const a = (Math.PI * i) / n; return [c + Math.cos(a) * r, ys + Math.sin(a) * r, z]; });

function ring(k: Kit, c: number, ys: number, r: number, t: number, d: number, m = white) {
  const n = segs(k), rim = arc(c, ys, r + t, n, d);
  k.grid(m, [rim, arc(c, ys, r, n, d)]);
  if (!k.hi || d < 0.03) return;
  k.grid(m, [arc(c, ys, r + t, n, 0), rim]);
  k.grid(m, [arc(c, ys, r, n, 0), arc(c, ys, r, n, d)]);
}

function jambs(k: Kit, c: number, r: number, t: number, sill: number, spring: number, d: number, m = white) {
  for (const s of [-1, 1]) {
    const a = Math.min(c + s * r, c + s * (r + t)), b = Math.max(c + s * r, c + s * (r + t));
    if (k.hi && d >= 0.03) k.box(m, a, sill, 0, b, spring, d, 'ntb'); else k.panel(m, a, sill, b, spring, d);
  }
}

function opening(k: Kit, a: number, b: number, c: number, w: number, sill: number, top: number, z0: number, z1: number, spring = SPRING) {
  const r = w / 2, n = k.pick(14, 8, 5);
  if (c - r > a) k.box(clay, a, -3, z0, c - r, top, z1, 'b');
  if (c + r < b) k.box(clay, c + r, -3, z0, b, top, z1, 'b');
  if (sill > 0) k.box(clay, c - r, -3, z0, c + r, sill, z1, 'bew');
  const o: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI - (Math.PI * i) / n; o.push([c + Math.cos(t) * r, spring + Math.sin(t) * r]); }
  o.push([c + r, top], [c - r, top]);
  k.extrude(clay, o, z0, z1, [], true);
  if (k.hi) {
    k.grid(reveal, [arc(c, spring, r - 0.012, n, z0), arc(c, spring, r - 0.012, n, z1)]);
    k.box(reveal, c - r, sill, z0, c - r + 0.012, spring, z1, 'nswtb'); k.box(reveal, c + r - 0.012, sill, z0, c + r, spring, z1, 'nsetw');
  }
  k.at(0, 0, z1, 0, () => { ring(k, c, spring, r, 0.24, 0.07); jambs(k, c, r, 0.24, sill, spring, 0.07); });
  if (k.mid) k.at(0, 0, z0, Math.PI, () => {
    const A = -b, B = -a, C = -c, ceil = top - 0.6, z = 0.01;
    if (C - r > A) k.panel(lining, A, 0, C - r, ceil, z);
    if (C + r < B) k.panel(lining, C + r, 0, B, ceil, z);
    if (sill > 0) k.panel(lining, C - r, 0, C + r, sill, z);
    k.at(0, 0, z, 0, () => k.extrude(lining, o.slice(0, n + 1).map(([x, y]): P2 => [-x, y]).concat([[C - r, ceil], [C + r, ceil]]), 0, 0));
    ring(k, C, spring, r, 0.2, 0.025, trimIn); jambs(k, C, r, 0.2, sill, spring, 0.025, trimIn);
  });
}

function beam(k: Kit, u: number, y: number, z: number) {
  if (k.hi) {
    const N = 8, at = (d: number) => Array.from({ length: N + 1 }, (_, i): V3 => { const q = (i / N) * Math.PI * 2; return [u + Math.sin(q) * 0.115, y - Math.cos(q) * 0.115, z + d]; });
    const B = at(0.55);
    k.grid(viga, [at(-0.1), B], { wrap: true });
    k.poly(viga, B.slice(0, N));
  } else if (k.mid) k.box(viga, u - 0.1, y - 0.1, z, u + 0.1, y + 0.1, z + 0.5, 'nt');
}

function sconce(k: Kit, u: number, y: number, z = 0) {
  if (k.lo) return;
  if (!k.hi) return k.box(white, u - 0.24, y, z, u + 0.24, y + 0.62, z + 0.16, 'nbt');
  k.lathe(white, u, y, z, [[0.25, 0], [0.25, 0.62]], 8, { a0: Math.PI, a1: Math.PI * 2, sz: 0.7, cap: true });
}

function belt(k: Kit, a: number, b: number, y = SILL - 0.2, z = 0) {
  if (b - a < 0.05) return;
  if (k.hi) k.box(white, a, y, z, b, y + 0.2, z + 0.05, 'nb');
  else k.panel(white, a, y, b, y + 0.2, z + 0.04);
}

function blindArch(k: Kit, fill: Mat, c: number, sill: number, w: number, h: number, t = 0.2) {
  const r = w / 2, spring = sill + h - r;
  if (k.lo) { k.archPanel(white, c, sill, w + 2 * t, h + t, 0.03); k.archPanel(fill, c, sill, w, h, 0.06); return; }
  k.archPanel(fill, c, sill, w, h, 0.03);
  ring(k, c, spring, r, t, 0.12);
  jambs(k, c, r, t, sill, spring, 0.12);
  if (sill > 0.5) k.relief(white, c - r - t, sill - 0.2, c + r + t, sill, 0.14);
}

function mural(k: Kit, c: number, sill: number, w: number, h: number) {
  const r = w / 2, ys = h - r, x0 = c - r, hi = k.hi;
  let z = 0.036, surf: Mat = paint(0xffffff), grain: [number, number, number] = [0, 1, 1];
  const edge = (i: number): P2 => { const a = (Math.PI * i) / 12; return [r + Math.cos(a) * r, ys + Math.sin(a) * r]; };
  const frame: P2[] = [[0, 0], [w, 0], ...Array.from({ length: 13 }, (_, i) => edge(i))];
  type Q = [number, number, number, number, number];
  const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const q = (x: number, y: number, col: number): Q => [x, y, lin((col >> 16) & 255), lin((col >> 8) & 255), lin(col & 255)];
  const inside = (p: Q) => p[0] >= 0 && p[0] <= w && p[1] >= 0 && (p[1] <= ys || Math.hypot(p[0] - r, p[1] - ys) <= r * 0.99);
  const clip = (pts: Q[]) => {
    if (pts.every(inside)) return pts;
    let out = pts;
    for (let i = 0; i < frame.length && out.length; i++) {
      const A = frame[i], B = frame[(i + 1) % frame.length], side = (p: Q) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
      const src = out; out = [];
      src.forEach((p, j) => {
        const n = src[(j + 1) % src.length], sp = side(p), sn = side(n);
        if (sp >= 0) out.push(p);
        if ((sp >= 0) !== (sn >= 0)) { const t = sp / (sp - sn); out.push(p.map((v, m) => v + (n[m] - v) * t) as Q); }
      });
    }
    return out;
  };
  const layer = () => { z += 0.0004; };
  const poly = (pts: Q[]) => {
    let o = clip(pts);
    if (o.length < 3) return;
    let a = 0;
    o.forEach((p, i) => { const n = o[(i + 1) % o.length]; a += p[0] * n[1] - n[0] * p[1]; });
    if (Math.abs(a) < 1e-8) return;
    if (a < 0) o = [...o].reverse();
    const [ca, sa, sc] = [Math.cos(grain[0]), Math.sin(grain[0]), grain[1]], base = k.buf.count, gain = surf.s === 'wood' ? 1.35 : 1.1;
    k.poly(surf, o.map((p): V3 => [x0 + p[0], sill + p[1], z]), o.map((p): P2 => [(p[0] * ca - p[1] * sa) * sc + grain[2], (p[0] * sa + p[1] * ca) * sc]));
    o.forEach((p, i) => { for (let m = 0; m < 3; m++) k.buf.col[(base + i) * 3 + m] *= p[2 + m] * gain; });
  };
  const wood = (angle: number | null, scale = 1, shift = 0) => {
    surf = angle === null ? paint(0xffffff) : mat('wood', 0xffffff, { r: 0.85 });
    grain = [angle ?? 0, scale, shift];
  };
  const pairs = (v: number[]) => { const p: P2[] = []; for (let i = 0; i < v.length; i += 2) p.push([v[i], v[i + 1]]); return p; };
  const quad = (a: P2, b: P2, cc: P2, d: P2, ca: number, cb = ca, c3 = cb, c4 = c3) => { layer(); poly([q(...a, ca), q(...b, cb), q(...cc, c3), q(...d, c4)]); };
  const wash = (lo: number, up: number, a: number, b: number, cc: number, d: number, across = false) =>
    across ? quad([a, b], [cc, b], [cc, d], [a, d], lo, up, up, lo) : quad([a, b], [cc, b], [cc, d], [a, d], lo, lo, up, up);
  const box = (col: number, a: number, b: number, cc: number, d: number) => wash(col, col, a, b, cc, d);
  const plaster = (lo: number, up: number, a: number, b: number, cc: number, d: number, n = 4) => {
    if (!hi) return wash(lo, up, a, b, cc, d);
    layer();
    const g: Q[][] = [];
    for (let j = 0; j <= n; j++) {
      g.push([]);
      for (let i = 0; i <= n; i++) g[j].push(q(a + ((cc - a) * i) / n, b + ((d - b) * j) / n, dim(mix(lo, up, j / n), 0.9 + k.rnd() * 0.2)));
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) poly([g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]);
  };
  const bar = (col: number, a: number, b: number, cc: number, d: number, t: number, lit = 0.25, t1 = t) => {
    const l = Math.hypot(cc - a, d - b), nx = -(d - b) / l / 2, ny = (cc - a) / l / 2;
    quad([a - nx * t, b - ny * t], [cc - nx * t1, d - ny * t1], [cc + nx * t1, d + ny * t1], [a + nx * t, b + ny * t], dim(col, 1 - lit), dim(col, 1 - lit), dim(col, 1 + lit), dim(col, 1 + lit));
  };
  const form = (o: P2[], core: number, rim: number, lx = 0.25, ly = 0.2) => {
    layer();
    const n = o.length, mx = o.reduce((s, p) => s + p[0], 0) / n, my = o.reduce((s, p) => s + p[1], 0) / n;
    const ext = Math.max(...o.map((p) => Math.hypot(p[0] - mx, p[1] - my)));
    const C = q(mx + lx * ext, my + ly * ext, core);
    const R = o.map((p) => { const l = Math.hypot(p[0] - mx, p[1] - my) || 1, s = ((p[0] - mx) * lx + (p[1] - my) * ly) / l / (Math.hypot(lx, ly) || 1); return q(p[0], p[1], dim(rim, 1 + s * 0.18)); });
    R.forEach((p, i) => poly([C, p, R[(i + 1) % n]]));
  };
  const oval = (core: number, x: number, y: number, rx: number, ry = rx, rim = core, rot = 0) => {
    const n = hi ? (Math.max(rx, ry) > 0.07 ? 12 : 8) : 5, v: P2[] = [], ca = Math.cos(rot), sa = Math.sin(rot);
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, px = Math.cos(t) * rx, py = Math.sin(t) * ry; v.push([x + px * ca - py * sa, y + px * sa + py * ca]); }
    if (core === rim || !hi) { layer(); poly(v.map((p) => q(p[0], p[1], core))); } else form(v, core, rim);
  };
  const blob = (core: number, rim: number, ...v: number[]) => {
    const p = pairs(v), n = p.length;
    if (!hi) { layer(); return poly(p.map((v) => q(v[0], v[1], mix(core, rim, 0.4)))); }
    const o: P2[] = [];
    for (let i = 0; i < n; i++) {
      const A = p[(i + n - 1) % n], B = p[i], C = p[(i + 1) % n], D = p[(i + 2) % n];
      for (const t of [0, 0.5]) {
        const f = (j: number) => 0.5 * (2 * B[j] + (C[j] - A[j]) * t + (2 * A[j] - 5 * B[j] + 4 * C[j] - D[j]) * t * t + (3 * B[j] - A[j] - 3 * C[j] + D[j]) * t * t * t);
        o.push([f(0), f(1)]);
      }
    }
    form(o, core, rim);
  };
  const stroke = (col: number, t0: number, t1: number, ...v: number[]) => {
    const p = pairs(v), n = p.length - 1; layer();
    const side = (i: number, s: number): Q => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = ((t0 + ((t1 - t0) * i) / n) / 2) * s;
      return q(p[i][0] - ((b[1] - a[1]) / l) * t, p[i][1] + ((b[0] - a[0]) / l) * t, dim(col, 1 + s * 0.2));
    };
    for (let i = 0; i < n; i++) poly([side(i, 1), side(i + 1, 1), side(i + 1, -1), side(i, -1)]);
  };
  const leaf = (col: number, x: number, y: number, s: number) => {
    const n = hi ? 9 : 4;
    for (let i = 0; i < n; i++) {
      const a = -1.35 + (2.7 * ((i * 5) % n)) / (n - 1), l = s * (0.7 + 0.4 * ((i * 7) % 4) / 3), dx = Math.sin(a) * l, dy = Math.cos(a) * l * 1.35;
      const cc = mix(col, i % 3 ? 0x1c3328 : 0x93a878, 0.3);
      if (hi) stroke(cc, 0.16 * s, 0.004, x, y, x + dx * 0.45, y + dy * 0.7, x + dx * 1.1, y + dy);
      else bar(cc, x, y, x + dx, y + dy, 0.06, 0.2, 0.005);
    }
  };
  return { quad, wash, box, plaster, bar, oval, blob, stroke, leaf, wood };
}

function stableMural(k: Kit, c: number, sill: number, w: number, h: number) {
  const { quad, wash, box, plaster, bar, oval, blob, stroke, leaf, wood } = mural(k, c, sill, w, h);
  const hi = k.hi, post = 1.24, top = 1.3;
  const timber = 0x8a6450, dark = 0x3e2c26;
  plaster(0x7c5a4c, 0x5a4038, 0, 1.2, 1.0, 2.35, 4);
  plaster(0x8a6656, 0x644a40, 1.0, 0.6, 1.42, 2.4, 2);
  plaster(0x9a7262, 0x7e5c50, 1.42, 0.5, w, 2.7, 5);
  quad([1.2, 0], [w, 0], [w, 0.5], [1.2, 0.72], 0x8a5e4c, 0x6e4a3c, 0x4e342c, 0x5a3c32);
  wash(0x6a5048, 0x4a3832, 0, 2.3, w, h);
  quad([1.42, 2.3], [w, 2.3], [w, 2.62], [1.42, 2.4], 0x80604f, 0x80604f, 0x7a5a4e, 0x7a5a4e);
  wood(Math.PI / 2, 1.2);
  for (const y of hi ? [2.36, 2.52, 2.7] : [2.36]) bar(0x6e5246, 0, y, 1.42, y + 0.02, 0.06, 0.35);
  if (hi) {
    bar(0x6e5246, 1.0, 2.33, 1.3, 2.5, 0.05); bar(0x6e5246, 1.42, 2.4, w, 2.62, 0.05);
    wood(0, 1.2);
    bar(0x8a6652, 1.0, 1.3, 1.0, 2.36, 0.07, 0.35);
    wood(null);
    bar(0x8a847e, 1.4, 1.6, 1.4, 2.4, 0.06, 0.3);
    box(0x4a3a34, 1.32, 1.95, 1.37, 2.25);
    for (let i = 0; i < 5; i++) stroke(i % 2 ? 0x7a3a2e : 0x5e2e26, 0.035, 0.01, 1.14, 2.25, 1.08 + i * 0.03, 2.1, 1.07 + i * 0.035, 1.92 + (i % 2) * 0.06);
    bar(0x7a5a48, 1.04, 1.78, 1.24, 1.78, 0.03); bar(0x7a5a48, 1.04, 1.6, 1.24, 1.6, 0.03);
    oval(0x8e6a58, 1.14, 1.66, 0.04, 0.05, 0x5e4438);
  }
  wood(null);
  blob(0x7a7476, 0x55504f, -0.15, 1.25, 0.5, 1.25, 0.56, 1.8, 0.46, 1.95, 0.28, 1.8, 0.12, 1.7, -0.15, 1.66);
  if (hi) {
    blob(0x5e5a5c, 0x4e4a4c, -0.15, 1.28, 0.42, 1.28, 0.44, 1.5, 0.25, 1.45, -0.15, 1.45);
    stroke(0x4a4444, 0.04, 0.05, 0.12, 1.71, 0.28, 1.81, 0.46, 1.96);
  }
  for (const s of [-1, 1]) {
    const X = (d: number) => 0.6 + s * d;
    blob(0x77716f, 0x4e4848, X(0.07), 1.92, X(0.13), 1.9, X(0.22), 2.05, X(0.25), 2.2, X(0.14), 2.1);
    if (hi) { blob(0x9a8a86, 0x6e6260, X(0.12), 1.97, X(0.14), 1.96, X(0.2), 2.06, X(0.22), 2.14, X(0.16), 2.08); stroke(0x3a3434, 0.02, 0.03, X(0.13), 1.91, X(0.22), 2.05, X(0.25), 2.2); }
  }
  blob(0x8e8888, 0x625c5e, 0.6, 2.04, 0.72, 1.98, 0.76, 1.8, 0.71, 1.62, 0.69, 1.42, 0.51, 1.42, 0.49, 1.62, 0.44, 1.8, 0.48, 1.98);
  if (hi) {
    blob(0x66605f, 0x5a5454, 0.46, 1.95, 0.53, 1.97, 0.55, 1.62, 0.53, 1.45, 0.5, 1.6, 0.45, 1.8);
    blob(0xa09896, 0x8a8484, 0.6, 1.92, 0.66, 1.8, 0.65, 1.55, 0.6, 1.5, 0.57, 1.6, 0.57, 1.8);
    for (const s of [-1, 1]) {
      const x = 0.6 + s * 0.105;
      oval(0xa89e9a, x, 1.78, 0.035, 0.05, 0x847c7c, s * 0.45);
      oval(0x1e1818, x, 1.78, 0.018, 0.03, 0x1e1818, s * 0.45);
      stroke(0x4a4444, 0.02, 0.015, x - s * 0.03, 1.85, x + s * 0.03, 1.82);
    }
    stroke(0x3e3838, 0.1, 0.02, 0.6, 2.06, 0.59, 1.98, 0.6, 1.9);
  }
  wood(0, 1.3);
  wash(0x8e6654, 0xa47a66, 0, 0, post, top);
  if (hi) {
    for (let i = 0; i < 9; i++) {
      const x = (i * post) / 9, f = 0.9 + k.rnd() * 0.2;
      wood(0, 1.3, i * 0.137);
      wash(dim(0x8a6250, f), dim(0xa67c68, f), x, 0, x + post / 9, top);
      wood(null); box(0x5a3e32, x, 0, x + 0.012, top);
    }
  }
  for (const [a, b, cc, d] of [[0.08, 0.08, post - 0.08, top - 0.1], [0.08, top - 0.1, post - 0.08, 0.08]]) {
    if (hi) { wood(null); bar(0x4e362c, a + 0.025, b - 0.03, cc + 0.025, d - 0.03, 0.1, 0); }
    wood(Math.atan2(cc - a, d - b), 1.5);
    bar(0x9a705c, a, b, cc, d, 0.08, 0.2);
  }
  wood(0, 1.5);
  bar(0x94705c, 0.05, 0, 0.05, top, 0.1, 0.3); bar(0x94705c, post - 0.05, 0, post - 0.05, top, 0.1, 0.3);
  wood(Math.PI / 2, 1.5);
  bar(0xa07864, 0, top - 0.05, post, top - 0.05, 0.12, 0.35); bar(0x8a6452, 0, 0.05, post, 0.05, 0.1, 0.3);
  wood(null);
  if (hi) for (const y of [0.2, top - 0.25]) { bar(0x2a2422, 0, y, 0.16, y, 0.05, 0.3, 0.015); }
  blob(0xc8b2aa, 0x9a8682, 0.6, 1.6, 0.68, 1.5, 0.7, 1.38, 0.66, 1.27, 0.6, 1.25, 0.54, 1.27, 0.5, 1.38, 0.52, 1.5);
  if (hi) {
    oval(0x3e302c, 0.555, 1.34, 0.016, 0.028, 0x3e302c, -0.4); oval(0x3e302c, 0.645, 1.34, 0.016, 0.028, 0x3e302c, 0.4);
    stroke(0x7a625c, 0.015, 0.015, 0.56, 1.275, 0.6, 1.265, 0.64, 1.275);
  }
  for (const [x, y, s] of [[1.9, 1.92, 1], [2.04, 2.12, 0.85]]) {
    if (hi) oval(0x6a4c42, x + 0.015, y - 0.02, 0.07 * s, 0.11 * s);
    oval(0x5a7aa0, x, y, 0.07 * s, 0.11 * s, 0x34486a);
    if (hi) oval(0x6e8cae, x + 0.01, y + 0.01, 0.04 * s, 0.065 * s, 0x4e6a90);
  }
  if (hi) { bar(0x4a3a30, 1.6, 2.45, 1.6, 2.2, 0.01, 0); oval(0xa08a70, 1.6, 2.18, 0.1, 0.05, 0x6a5444); leaf(0x5a7a50, 1.6, 2.2, 0.07); }
  wash(0x7a5a4c, 0x8a6858, 1.56, 0.55, 1.76, 1.42);
  wash(0xa07a68, 0xb89080, 1.76, 0.5, 2.08, 1.42);
  quad([1.56, 1.42], [1.76, 1.42], [2.08, 1.42], [1.9, 1.48], 0xc09a88);
  box(0x5a3020, 1.86, 1.08, 2.0, 1.22); oval(0xc8782e, 1.93, 1.22, 0.07, 0.09, 0x6a3a22);
  wash(0xe0a040, 0xc8782e, 1.875, 1.09, 1.985, 1.22);
  if (hi) { oval(0xf4cc70, 1.93, 1.17, 0.035, 0.06, 0xd89038); for (let i = 0; i < 5; i++) bar(0x7a4a30, 1.92, 1.1, 2.05 + i * 0.03, 1.02 + i * 0.025, 0.02, 0.3); }
  blob(0xd8c8c0, 0xa89890, 1.8, 1.44, 1.98, 1.44, 2.0, 1.58, 1.78, 1.58);
  if (hi) { box(0xa8483c, 1.79, 1.53, 1.99, 1.56); oval(0x6a5a50, 1.89, 1.58, 0.11, 0.02); }
  const skin = 0x8a5c48, hair = 0x1e1816;
  bar(0x4a3228, 1.47, 0.62, 1.47, 0.78, 0.055); bar(0x5a3c30, 1.58, 0.62, 1.58, 0.78, 0.055);
  if (hi) { oval(0x2e2420, 1.49, 0.61, 0.05, 0.02); oval(0x2e2420, 1.6, 0.61, 0.05, 0.02); }
  quad([1.38, 0.76], [1.66, 0.78], [1.58, 1.36], [1.44, 1.36], 0x7a2e2a, 0xa8463c, 0xa8463c, 0x7a2e2a);
  if (hi) for (let i = 0; i < 4; i++) stroke(i % 2 ? 0xa8463c : 0x7e302c, 0.01, 0.03, 1.46 + i * 0.035, 1.33, 1.44 + i * 0.055, 1.05, 1.42 + i * 0.07, 0.78);
  blob(0xcfc2c4, 0x9a8c92, 1.44, 1.36, 1.58, 1.36, 1.62, 1.55, 1.63, 1.68, 1.55, 1.75, 1.45, 1.7, 1.42, 1.55);
  box(0x3a5662, 1.43, 1.33, 1.59, 1.39);
  bar(skin, 1.55, 1.7, 1.56, 1.8, 0.07);
  oval(dim(skin, 1.1), 1.57, 1.86, 0.085, 0.11, dim(skin, 0.8));
  blob(0x2e2624, hair, 1.48, 1.8, 1.49, 1.93, 1.57, 1.99, 1.66, 1.93, 1.61, 1.9, 1.56, 1.82);
  stroke(hair, 0.09, 0.04, 1.51, 1.86, 1.44, 1.75, 1.41, 1.6, 1.42, 1.48);
  stroke(0xc4b8ba, 0.1, 0.08, 1.56, 1.68, 1.6, 1.56);
  stroke(skin, 0.06, 0.045, 1.6, 1.56, 1.7, 1.49, 1.84, 1.5);
  blob(0xa86e50, 0x6e4432, 1.84, 0.24, 1.94, 0.24, 2.0, 0.42, 1.95, 0.62, 1.83, 0.62, 1.78, 0.42);
  if (hi) box(0x7a4c38, 1.82, 0.6, 1.96, 0.64);
  leaf(0x4f7a4a, 1.89, 0.62, 0.13);
  wash(0x8a6a48, 0xb89468, 2.04, 0.3, 2.2, 0.68, true);
  if (hi) { for (let y = 0.34; y < 0.68; y += 0.05) box(0x7e5e40, 2.04, y, 2.2, y + 0.012); for (let i = 0; i < 6; i++) bar(0x8a6a4a, 2.06 + i * 0.025, 0.68, 2.02 + i * 0.04, 0.84 + (i % 2) * 0.05, 0.018); }
  wood(0, 1.5);
  bar(timber, post + 0.05, 0, post + 0.05, h, 0.1, 0.35);
  wood(null);
  if (hi) { oval(dark, post + 0.05, 1.24, 0.045, 0.05); oval(timber, post + 0.05, 1.24, 0.028, 0.032); }
}

function windowMural(k: Kit, c: number, sill: number, w: number, h: number) {
  const { quad, wash, box, bar, oval, blob, stroke, leaf } = mural(k, c, sill, w, h);
  wash(0x26303c, 0x3c4a5c, 0, 0, w, h);
  bar(0x5a4032, 0.78, 0, 0.78, h, 0.08); bar(0x5a4032, 0.8, 0.92, w, 0.92, 0.06);
  quad([1.3, 0.05], [w, 0.05], [w, 0.9], [1.36, 0.9], 0x7a2e2a, 0xa8463c, 0x9a3c34, 0x6e2a28);
  blob(0xb85044, 0x7e2e2a, 0.7, h + 0.1, w + 0.1, h + 0.1, w + 0.1, 0.85, 1.36, 0.85, 1.05, 1.2);
  if (k.hi) {
    stroke(0x7a2c28, 0.06, 0.02, 0.95, h, 1.15, 1.3, 1.4, 0.9); stroke(0x7a2c28, 0.06, 0.02, 1.25, h, 1.35, 1.3, 1.48, 0.92);
    stroke(0xc86a5a, 0.04, 0.02, 1.1, h, 1.25, 1.3, 1.44, 0.92); stroke(0x6e2a28, 0.02, 0.05, 1.45, 0.85, 1.45, 0.5, 1.42, 0.1);
    box(0xb89450, 1.34, 0.85, w, 0.9);
  }
  leaf(0x4a7a58, 0.38, 0.5, 0.32);
  blob(0x9a6648, 0x5e3a2a, 0.28, 0.08, 0.48, 0.08, 0.55, 0.3, 0.48, 0.52, 0.28, 0.52, 0.21, 0.3);
  if (k.hi) oval(0x5a3828, 0.38, 0.52, 0.11, 0.025);
  leaf(0x56885e, 1.1, 0.3, 0.24);
  quad([0.99, 0.08], [1.21, 0.08], [1.25, 0.32], [0.95, 0.32], 0x34507a, 0x5a7aaa, 0x6a8ab4, 0x3e5a88);
  box(0x4a3a30, 0, 0, w, 0.09);
}

function dab(k: Kit, m: Mat, a: P2, b: P2, t: number, z: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * t, ny = ((b[0] - a[0]) / l) * t;
  k.quad(m, [a[0] - nx, a[1] - ny, z], [b[0] - nx, b[1] - ny, z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}

function tendril(k: Kit, x: number, y: number, s: number, flip: number, ...v: number[]) {
  const g = paint(0x3f7a5a);
  for (let i = 0; i + 3 < v.length; i += 2) dab(k, g, [x + flip * v[i] * s, y + v[i + 1] * s], [x + flip * v[i + 2] * s, y + v[i + 3] * s], 0.016 * Math.max(0.7, s), 0.015);
}

function flower(k: Kit, x: number, y: number, flip = 1) {
  if (!k.hi) return;
  const blue = paint(0x3d6aa8), pale = paint(0x7a9ccc);
  tendril(k, x, y, 1, flip, 0.05, 0.05, 0.13, 0.14, 0.12, 0.24, 0.17, 0.32, 0.15, 0.4, 0.09, 0.41, 0.08, 0.36);
  tendril(k, x, y, 1, flip, 0.12, 0.22, 0.07, 0.25, 0.07, 0.2);
  tendril(k, x, y, 1, flip, -0.05, -0.04, -0.14, -0.1, -0.22, -0.08, -0.3, -0.13, -0.36, -0.11, -0.35, -0.06);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + 0.3, dx = Math.cos(a), dy = Math.sin(a);
    const p = (r: number, o: number, z: number): V3 => [x + dx * r - dy * o, y + dy * r + dx * o, z];
    k.polyTo(blue, [p(0, 0, 0.02), p(0.07, -0.05, 0.02), p(0.13, -0.03, 0.02), p(0.13, 0.03, 0.02), p(0.07, 0.05, 0.02)], [0, 0, 1]);
    k.polyTo(pale, [p(0.03, 0, 0.025), p(0.08, -0.02, 0.025), p(0.11, 0, 0.025), p(0.08, 0.02, 0.025)], [0, 0, 1]);
  }
  k.panel(paint(0xb83a34), x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0.03);
}

const GLYPHS: Record<string, number[][]> = {
  A: [[0, 0, 2, 6, 4, 0], [0.7, 2, 3.3, 2]],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  E: [[3.6, 6, 0, 6, 0, 0, 3.6, 0], [0, 3, 3, 3]],
  F: [[3.6, 6, 0, 6, 0, 0], [0, 3, 3, 3]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  I: [[0.5, 0, 0.5, 6]],
  J: [[3.5, 6, 3.5, 1, 2.5, 0, 1, 0, 0, 1, 0, 1.8]],
  L: [[0, 6, 0, 0, 3.4, 0]],
  M: [[0, 0, 0, 6, 2, 2.5, 4, 6, 4, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  R: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3], [2, 3, 4, 0]],
  S: [[4, 5.2, 3, 6, 1, 6, 0, 5.2, 0, 4, 1, 3.2, 3, 2.8, 4, 2, 4, 0.8, 3, 0, 1, 0, 0, 0.8]],
  T: [[0, 6, 4, 6], [2, 6, 2, 0]],
};
const FAR_GLYPHS: Record<string, number[][]> = {
  C: [[4, 6, 0, 6, 0, 0, 4, 0]], O: [[0, 0, 4, 0, 4, 6, 0, 6, 0, 0]], J: [[3.5, 6, 3.5, 0, 0, 0, 0, 1.8]],
  R: [[0, 0, 0, 6, 4, 6, 4, 3, 0, 3], [2, 3, 4, 0]], S: [[4, 6, 0, 6, 0, 3, 4, 3, 4, 0, 0, 0]],
};

function arcText(k: Kit, text: string, c: number, ys: number, r: number, cap: number, z: number, squeeze = 1) {
  const ink = paint(0x2a52b0), g = cap / 6, gx = g * squeeze, t = g * 0.7;
  const wide = (ch: string) => (ch === 'I' || ch === '·' ? 1 : ch === ' ' ? 1.4 : 4) * gx, gap = gx * 2.3;
  let u = -([...text].reduce((n, ch) => n + wide(ch) + gap, 0) - gap) / 2;
  for (const ch of text) {
    const w = wide(ch), a = (u + w / 2) / r, ca = Math.cos(a), sa = Math.sin(a);
    u += w + gap;
    const at = (x: number, y: number): V3 => [c + sa * (r + y) + ca * x, ys + ca * (r + y) - sa * x, z];
    const strokes = ch === '·' ? [[0.5, 2.7, 0.5, 3.3]] : (k.hi ? undefined : FAR_GLYPHS[ch]) ?? GLYPHS[ch] ?? [];
    for (const s of strokes) for (let i = 0; i + 3 < s.length; i += 2) {
      const x0 = s[i] * gx - w / 2, y0 = s[i + 1] * g - cap / 2, x1 = s[i + 2] * gx - w / 2, y1 = s[i + 3] * g - cap / 2;
      const l = Math.hypot(x1 - x0, y1 - y0), dx = ((x1 - x0) / l) * t, dy = ((y1 - y0) / l) * t;
      k.quad(ink, at(x0 - dx * 0.6 + dy, y0 - dy * 0.6 - dx), at(x1 + dx * 0.6 + dy, y1 + dy * 0.6 - dx), at(x1 + dx * 0.6 - dy, y1 + dy * 0.6 + dx), at(x0 - dx * 0.6 - dy, y0 - dy * 0.6 + dx));
      if (k.hi && cap > 0.21 && s[i] === s[i + 2] && Math.abs(s[i + 3] - s[i + 1]) > 4) for (const [sx, sy] of [[x0, y0], [x1, y1]]) {
        k.quad(ink, at(sx - t * 2, sy - t * 0.6), at(sx + t * 2, sy - t * 0.6), at(sx + t * 2, sy + t * 0.6), at(sx - t * 2, sy + t * 0.6));
      }
    }
  }
}

function railing(k: Kit, c: number, w: number, z: number) {
  const a = c - w / 2, b = c + w / 2, top = SILL + 0.5, low = top - 0.17;
  const strip = (x0: number, y0: number, x1: number, y1: number) => (k.hi ? k.quad2(white, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]) : k.panel(white, x0, y0, x1, y1, z));
  strip(a, top - 0.04, b, top);
  if (k.hi) { strip(a, low - 0.03, b, low); strip(c - 0.025, SILL, c + 0.025, top); }
  const n = Math.round(w / (k.hi ? 0.15 : 0.5)), s = w / n;
  for (let i = 0; i < n; i++) {
    const x = a + s * (i + 0.5);
    strip(x - 0.013, SILL, x + 0.013, k.hi ? low : top);
    if (!k.hi) continue;
    const m = (top + low) / 2 - 0.02, p = (j: number, d: number): V3 => { const t = (j / 6) * Math.PI * 2; return [x + Math.cos(t) * d, m + Math.sin(t) * d, z]; };
    k.grid(white, [Array.from({ length: 7 }, (_, j) => p(j, 0.058)), Array.from({ length: 7 }, (_, j) => p(j, 0.04))]);
  }
}

function picnic(k: Kit, x: number, z0: number, z1: number, fl: number) {
  k.box(red, x - 0.38, fl + 0.72, z0, x + 0.38, fl + 0.77, z1, k.hi ? 'b' : 'bnew');
  for (const s of [-1, 1]) if (k.hi) k.box(red, x + s * 0.5, fl + 0.42, z0, x + s * 0.75, fl + 0.46, z1, 'b');
  if (!k.hi) return;
  for (const z of [z0 + 0.3, z1 - 0.3]) {
    k.box(iron, x - 0.7, fl + 0.37, z - 0.02, x + 0.7, fl + 0.42, z + 0.02, 'bt');
    for (const s of [-1, 1]) k.beam(iron, [x + s * 0.65, fl, z], [x + s * 0.25, fl + 0.72, z], 0.04);
  }
}

function cafeTable(k: Kit, x: number, z: number, fl: number) {
  k.box(cloth, x - 0.4, fl + 0.73, z - 0.6, x + 0.4, fl + 0.77, z + 0.6, 'b');
  if (!k.hi) return;
  k.box(iron, x - 0.04, fl, z - 0.04, x + 0.04, fl + 0.73, z + 0.04, 'bt');
  k.box(iron, x - 0.25, fl, z - 0.25, x + 0.25, fl + 0.04, z + 0.25);
  for (const s of [-1, 1]) for (const d of [-0.3, 0.3]) {
    const cx = x + s * 0.6, cz = z + d, bx = cx + s * 0.2;
    k.box(iron, cx - 0.2, fl + 0.43, cz - 0.2, cx + 0.2, fl + 0.47, cz + 0.2, 'b');
    k.box(iron, bx - 0.02, fl + 0.85, cz - 0.2, bx + 0.02, fl + 0.95, cz + 0.2, 'b');
    for (const e of [-0.18, 0.18]) { k.box(iron, bx - 0.02, fl, cz + e - 0.02, bx + 0.02, fl + 0.85, cz + e + 0.02, 'bt'); k.box(iron, cx - s * 0.18 - 0.02, fl, cz + e - 0.02, cx - s * 0.18 + 0.02, fl + 0.43, cz + e + 0.02, 'bt'); }
    for (const e of [-0.07, 0.07]) k.box(iron, bx - 0.01, fl + 0.47, cz + e - 0.02, bx + 0.01, fl + 0.85, cz + e + 0.02, 'btns');
  }
}

function furnish(k: Kit, fl: number) {
  const back = -DEEP + 0.32;
  for (const [from, to] of [[2.2, ENTRY - 1.6], [ENTRY + 1.6, L - 1.0]]) {
    const n = Math.floor((to - from) / 1.75), w = (to - from) / n;
    for (let i = 0; i <= n; i++) {
      const x = from + i * w;
      if (k.hi || i % 2 === 0) {
        k.box(booth, x - 0.07, fl + 0.4, back, x + 0.07, fl + 1.15, back + 1.2, k.hi ? 'bn' : 'bnt');
        if (k.hi) k.box(iron, x - 0.05, fl, back + 1.0, x + 0.05, fl + 0.4, back + 1.1, 'bt');
      }
      if (i === n) break;
      const c = x + w / 2;
      k.box(tabletop, c - 0.38, fl + 0.73, back, c + 0.38, fl + 0.78, back + 1.15, k.hi ? 'nb' : 'nbewt');
      if (!k.hi) continue;
      k.box(inner(0xa89a70, 0.8), c - 0.3, fl + 0.78, back + 0.2, c + 0.3, fl + 0.785, back + 1.05, 'nsewb');
      for (const s of [-1, 1]) k.box(seat, c + s * (w / 2), fl + 0.38, back, c + s * (w / 2 - 0.48), fl + 0.48, back + 1.2, k.hi ? 'bn' : 'bnt');
    }
  }
  cafeTable(k, ARCHES[0][0] - 0.55, -T - 0.85, fl); cafeTable(k, ARCHES[0][0] + 1.2, -T - 0.85, fl);
  for (const x of [ARCHES[1][0] - 0.6, ARCHES[1][0] + 1.4, ARCHES[2][0] - 0.6, ARCHES[2][0] + 1.6, ARCHES[3][0] - 1.2, ARCHES[3][0] + 0.8]) picnic(k, x, -T - 1.9, -T - 0.2, fl);
  if (!k.hi) return;
  const y0 = H - 1.0, legs = 12;
  for (let i = 0; i < legs; i++) {
    const xa = 1 + ((L - 2) * i) / legs, xb = 1 + ((L - 2) * (i + 1)) / legs, za = i % 2 ? back + 0.1 : -T - 0.1, zb = i % 2 ? -T - 0.1 : back + 0.1;
    const P = (t: number): V3 => [xa + (xb - xa) * t, y0 - Math.sin(t * Math.PI) * 0.3, za + (zb - za) * t];
    for (let j = 0; j < 3; j++) { const A = P(j / 3), B = P((j + 1) / 3); k.quad2(iron, A, B, [B[0], B[1] - 0.02, B[2]], [A[0], A[1] - 0.02, A[2]]); }
    for (let j = 0; j < 6; j++) {
      const [x, y, z] = P((j + 0.5) / 6);
      k.quad2(M.lamp, [x - 0.035, y - 0.12, z], [x + 0.035, y - 0.12, z], [x + 0.035, y - 0.03, z], [x - 0.035, y - 0.03, z]);
      k.quad2(M.lamp, [x, y - 0.12, z - 0.035], [x, y - 0.12, z + 0.035], [x, y - 0.03, z + 0.035], [x, y - 0.03, z - 0.035]);
    }
  }
  for (let z = -DEEP + 0.6; z < -T - 0.1; z += 0.3) k.quad(seam, [T, H - 0.61, z], [L - T, H - 0.61, z], [L - T, H - 0.61, z + 0.025], [T, H - 0.61, z + 0.025]);
  for (const x of [ARCHES[0][0] + GAP, ARCHES[2][0] + GAP]) {
    k.box(dark, x - 0.5, 2.5, -T - 0.25, x + 0.5, 2.55, -T, 's');
    [0xc8a040, 0x3a6aa0, 0xa83a30, 0x4a8a5a].forEach((col, i) => k.cbox(inner(col), x - 0.33 + i * 0.22, 2.55, -T - 0.12, 0.1, 0.18 + (i % 2) * 0.1, 0.1));
  }
}

const seam = inner(0xa88a68, 1.1), doorwood = inner(0x6a4630);

function porchWalls(k: Kit) {
  const back = -DEEP + 0.32;
  k.at(0, 0, back, 0, () => {
    for (const [c] of ARCHES) {
      k.panel(trimIn, c - 0.7, 1.3, c + 0.7, 3.0, 0.03);
      k.panel(pane, c - 0.5, 1.45, c + 0.5, 2.7, 0.05);
      if (k.hi) k.panel(dark, c - 0.04, 1.45, c + 0.04, 2.7, 0.06);
    }
    k.panel(trimIn, ENTRY - 1.15, 0, ENTRY + 1.15, 2.55, 0.03);
    k.archPanel(trimIn, ENTRY, 2.3, 1.7, 1.5, 0.035);
    k.panel(doorwood, ENTRY - 0.85, 0, ENTRY + 0.85, 2.3, 0.05);
    k.panel(pane, ENTRY - 0.68, 1.0, ENTRY - 0.15, 2.12, 0.06); k.panel(pane, ENTRY + 0.15, 1.0, ENTRY + 0.68, 2.12, 0.06);
    if (k.hi) {
      k.archPanel(inner(0xc8b098, 0.8), ENTRY, 2.45, 1.2, 1.1, 0.05);
      k.panel(dark, ENTRY - 0.02, 0, ENTRY + 0.02, 2.3, 0.07);
      k.box(inner(0xd0a830), ENTRY - 1.55, 0, 0.6, ENTRY - 1.0, 1.1, 1.05, 'b');
    }
  });
  k.face(L - T - 0.02, 0, -1, 0, () => {
    const c = -(DEEP + T) / 2;
    k.panel(porchEnd, -DEEP, 0, -T, H - 0.6, 0);
    k.panel(trimIn, -DEEP, 0, -T, 0.75, 0.02);
    k.archPanel(trimIn, c, 0.7, 2.6, 2.5, 0.02); k.archPanel(porchEnd, c, 0.75, 2.2, 2.25, 0.04);
    k.panel(glass, c - 0.45, 1.0, c + 0.45, 2.5, 0.06);
    if (k.hi) { k.panel(dark, c - 0.03, 1.0, c + 0.03, 2.5, 0.07); k.panel(dark, c - 0.45, 1.6, c + 0.45, 1.66, 0.07); }
  });
}

export default {
  key: 'fiesta_cafe',
  name: 'Fiesta Cafe',
  ref: [-974.3, -816.3, -948.6, -798.8],
  match: /(?!)/,
  ids: ['osm:way/245340111'],
  ownsStorefronts: ['fiesta-cafe'],
  doors: [{ at: [X0 + 16.1, Z1 + PROJ], main: true }],
  doorStyle: { w: 1.2, h: 2.2, trim: white, leaf: viga, lamps: false, double: false },
  view: [-0.5, 1],
  range: 0.7,
  height: BACK,
  ownCollision: true,
  build(k, s) {
    for (const d of s.doors) if (d.main || d.edge.side === 'S') d.done = true;
    const zb = Z1 - DEEP;
    k.box(clay, X0, -3, Z0, X1, BACK, zb + 0.2, 'b', deck);
    k.parapet(clay, rect(X0, Z0, X1, zb), BACK, 0.25, 0.3);
    k.hvac(X0 + 4.5, BACK, Z0 + 2.2, 2.2, 1.5, 1.0); k.hvac(X0 + 14.5, BACK, Z0 + 6.5, 1.5, 1.5, 0.9); k.hvac(X0 + 19, BACK, Z0 + 7.2, 1.8, 1.8, 1.0);
    if (k.hi) {
      k.hvac(X0 + 17, BACK, Z0 + 4.8, 1.3, 1.2, 0.8); k.hvac(X0 + 21.8, BACK, Z0 + 9, 1.3, 1.3, 0.8); k.hvac(X0 + 13, BACK, Z0 + 10.5, 1.2, 1.2, 0.7);
      for (const [x, z] of [[9, 2], [6, 6.5], [9.5, 6.5], [23, 3]]) k.cyl(M.steel, X0 + x, BACK, Z0 + z, 0.18, 0.5, 6);
    }

    const front = sides(X0, zb, X1, Z1).S;
    k.box(clay, X0, -3, zb, X1, H - 0.4, zb + 0.3, 'bs');
    k.panel(k.mid ? porch : shade, X0, -1, X1, H - 0.4, zb + 0.32);
    k.solid(X0, -3, Z0, X1, BACK, zb + 0.3);
    k.solid(X0, H - 0.6, zb, X1, H, Z1);

    k.on(front, () => {
      k.at(0, 0, -DEEP, -Math.PI / 2, () => {
        opening(k, 0, DEEP - T, 2.4, 1.6, 0, H, -T, 0, 1.7);
        belt(k, 0, 1.4, 0.7); belt(k, 3.4, DEEP, 0.7);
        beam(k, 2.4, 4.3, 0);
      });
      k.box(clay, L - T, -3, -DEEP, L, H, -T, 'bs');
      k.box(boards, T, H - 0.6, -DEEP, L - T, H - 0.35, -T, 'nsew', tar);

      const cuts = [0, ARCHES[0][0] + GAP, ENTRY - EW / 2, ENTRY + EW / 2, ARCHES[2][0] + GAP, L];
      ARCHES.forEach(([c, w], i) => { const j = i < 2 ? i : i + 1; opening(k, cuts[j], cuts[j + 1], c, w, SILL, H, -T, 0); });
      opening(k, ENTRY - EW / 2, ENTRY + EW / 2, ENTRY, ER * 2, 0, H, -T, PROJ, ES);

      k.solid(0, -3, -T, ENTRY - 0.85, H, 0); k.solid(ENTRY + 0.85, -3, -T, L, H, 0);
      k.solid(0, -3, -DEEP, T, H, -DEEP + 1.6); k.solid(0, -3, -DEEP + 3.2, T, H, -T); k.solid(L - T, -3, -DEEP, L, H, -T);

      belt(k, 0, ENTRY - EW / 2); belt(k, ENTRY + EW / 2, L);
      belt(k, ENTRY - EW / 2, ENTRY - ER - 0.2, SILL - 0.2, PROJ); belt(k, ENTRY + ER + 0.2, ENTRY + EW / 2, SILL - 0.2, PROJ);

      if (k.mid) {
        porchWalls(k);
        let fl = 0.05;
        for (let x = 1; x < L; x += 3) for (const z of [-1, -3.5]) fl = Math.max(fl, Math.min(0.3, k.terrain(x, z) + 0.05));
        k.box(floor, T, -0.4, -DEEP, L - T, fl, -T, 'bn');
        k.box(M.concrete, ENTRY - ER, -0.4, -T, ENTRY + ER, fl, PROJ, 'bnew');
        k.box(M.concrete, 0, -0.4, -DEEP + 1.6, T, fl, -DEEP + 3.2, 'bens');
        for (const [c, w] of ARCHES) railing(k, c, w, -0.3);
        furnish(k, fl);
      } else k.panel(shade, ENTRY - 1, 0, ENTRY + 1, 2.4, -0.8);
      for (const d of [2.3, 4.75, 7.2, 9.65, 12.0]) for (const s of [-1, 1]) beam(k, ENTRY + s * d, 4.3, 0);
      for (const u of [ENTRY - 1.05, ENTRY, ENTRY + 1.05]) beam(k, u, 4.3, PROJ);
      sconce(k, ARCHES[0][0] + GAP, 1.9); sconce(k, ARCHES[2][0] + GAP, 1.9);
      sconce(k, ENTRY - 1.3, 1.95, PROJ); sconce(k, ENTRY + 1.3, 1.95, PROJ);
      if (k.mid) {
        arcText(k, 'FIESTA CAFE', ENTRY, ES, ER + 0.47, 0.24, PROJ + 0.02, 0.72);
        arcText(k, '· ARRACHERAS · TORTAS ·', ARCHES[0][0], SPRING, ARCHES[0][1] / 2 + 0.42, 0.2, 0.02, 0.9);
        arcText(k, 'TAMALES · ANTOJITOS · FAJITAS', ARCHES[3][0], SPRING, ARCHES[3][1] / 2 + 0.42, 0.2, 0.02, 0.85);
      }
      if (k.hi) {
        k.at(0, 0, PROJ, 0, () => {
          for (const f of [-1, 1]) tendril(k, ENTRY + f * 0.86, ES + 0.5, 0.6, f, 0.1, -0.1, 0.14, 0.02, 0.08, 0.12, 0.12, 0.22, 0.2, 0.2, 0.18, 0.14);
          const x = ENTRY - 1.32;
          k.panel(white, x - 0.14, 1.4, x + 0.14, 1.85, 0.015);
          k.panel(paint(0x2a5aa8), x - 0.08, 1.5, x + 0.08, 1.66, 0.02);
          k.panel(paint(0xb83a34), x - 0.07, 1.7, x + 0.07, 1.8, 0.02);
          k.panel(paint(0x4a8a6a), x - 0.14, 1.2, x + 0.14, 1.34, 0.015);
        });
        k.light([ENTRY, 3.2, -2], 0xffc98a, 1, 12); k.light([5.5, 3.2, -2], 0xffc98a, 0.8, 12); k.light([20, 3.2, -2], 0xffc98a, 0.8, 12);
      }
    });

    const hall = sides(X0, Z0, X1, zb);
    k.on(hall.W, () => {
      const len = zb - Z0, by = 0.7;
      belt(k, 0, 1.0, by); belt(k, 3.6, len, by);
      blindArch(k, stable, 2.3, 0.15, 2.2, 2.85, 0.26);
      blindArch(k, curtain, 6.8, 1.25, 1.6, 1.75);
      blindArch(k, glass, 10.2, 1.3, 1.05, 1.55);
      if (k.mid) {
        stableMural(k, 2.3, 0.15, 2.2, 2.85);
        windowMural(k, 6.8, 1.25, 1.6, 1.75);
        k.panel(viga, 9.68, 1.95, 10.72, 2.02, 0.05);
      }
      flower(k, 0.6, 1.15); flower(k, 4.0, 1.15, -1);
      sconce(k, 5.0, 1.95); sconce(k, 8.7, 1.95); sconce(k, 11.6, 1.95);
      for (let u = 2.4; u < len; u += 2.8) beam(k, u, 3.7, 0);
    });

    s.adopt([hall.E, hall.N]);
    for (const [e, spots] of [[hall.E, [2.8, 10.6]], [hall.N, [5, 12.8, 20.5]]] as const) k.on(e, () => {
      const gaps = e.doors.map((d) => d.u).sort((a, b) => a - b);
      let a = 0;
      for (const g of gaps) { belt(k, a, g - 0.95, 0.7); a = g + 0.95; }
      belt(k, a, e.len, 0.7);
      for (const u of spots) if (e.clear(u, 1.4, 0.8)) {
        k.panel(white, u - 0.8, 1.15, u + 0.8, 2.75, 0.03);
        k.panel(glass, u - 0.6, 1.35, u + 0.6, 2.55, 0.05);
        if (k.hi) { k.panel(viga, u - 0.04, 1.35, u + 0.04, 2.55, 0.07); k.relief(white, u - 0.85, 1.1, u + 0.85, 1.22, 0.1); }
      }
      for (let u = 1.2; u < e.len - 0.5; u += 2.9) beam(k, u, 3.7, 0);
    });
    k.on(sides(X0, zb, X1, Z1).E, () => { belt(k, 0, DEEP, 0.7); beam(k, 2.4, 4.3, 0); });
  },
} satisfies Model;
