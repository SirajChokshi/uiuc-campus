import { SURF, at, edgeAB, shade, type Edge, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf0eee8 };
const GLASS = { s: SURF.glass, c: 0x34404a };
type Q = [number, number];
const fr = (x: number, z: number, nx: number, nz: number): Edge => edgeAB([x, z], [x + nz, z - nx]);
const flat = (k: MassSite, e: Edge, p: Q[], o: number) => k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const slab = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number) => {
  if (k.lod === 2 && !k.col) rect(k, e, a, b, y0, y1, o1); else k.m.ebox(e, a, b, y0, y1, o0, o1, k.lod ? 1 : 0);
};
const solid = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 1) => {
  const p = at(e, (a + b) / 2, y0, (o0 + o1) / 2);
  k.m.box(p[0], y0, p[2], b - a, y1 - y0, o1 - o0, e.tx, e.tz, open);
};
function bar(k: MassSite, e: Edge, p: Q, q: Q, t: number, o: number) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = (-(q[1] - p[1]) / l) * t / 2, v = ((q[0] - p[0]) / l) * t / 2;
  flat(k, e, [[p[0] - u, p[1] - v], [q[0] - u, q[1] - v], [q[0] + u, q[1] + v], [p[0] + u, p[1] + v]], o);
}
function strokes(k: MassSite, e: Edge, y: number, t: number, segs: number[][], o = 0) {
  if (k.lod === 2) return;
  for (const [a, b, c, d] of segs) {
    const l = Math.hypot(c - a, d - b), u = ((c - a) / l) * t * 0.3, v = ((d - b) / l) * t * 0.3;
    bar(k, e, [a - u, y + b - v], [c + u, y + d + v], t, o + 0.06);
    if (k.lod === 0) bar(k, e, [a - u, y + b - v], [c + u, y + d + v], t, o + 0.03);
  }
}

const STONE = { s: SURF.dressed, c: 0xd4ccb8 };
const FRAME = { s: SURF.plain, c: 0xeeeae0 };
const IRON = { s: SURF.metal, c: 0x26272a };
const W = fr(704, 444.7, -1, 0);
const BAY = fr(702.6, 455.4, -1, 0);
const S = fr(709.5, 458.8, 0, 1);
const FACES = [[703.55, 453.1, -0.4061, -0.9138, 0.98], [702.85, 453.725, -0.8619, -0.507, 0.99], [702.85, 457.075, -0.8619, 0.507, 0.99], [703.55, 457.7, -0.4061, 0.9138, 0.98]].map(([x, z, nx, nz]) => fr(x, z, nx, nz));

function glaze(k: MassSite, e: Edge, c: number, hw: number, y0: number, y1: number, rows: number, o = 0.1) {
  const m = k.m;
  m.paint(STONE); slab(k, e, c - hw - 0.08, c + hw + 0.08, y0 - 0.08, y1 + 0.08, 0, o);
  m.paint(GLASS); rect(k, e, c - hw, c + hw, y0, y1, o + 0.01);
  m.paint(FRAME);
  const f = o + 0.02, t = 0.04;
  rect(k, e, c - hw, c - hw + t, y0, y1, f); rect(k, e, c + hw - t, c + hw, y0, y1, f);
  rect(k, e, c - hw, c + hw, y0, y0 + t, f); rect(k, e, c - hw, c + hw, y1 - t, y1, f);
  if (!k.lod) for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; rect(k, e, c - hw, c + hw, y - 0.015, y + 0.015, f); }
}

function entry(k: MassSite) {
  const m = k.m, b = k.model.base, wall = k.detail.style.wall, d = k.doors[0];
  if (!d) return;
  const f = d.ground + d.rise, dep = 1.3, hw = 1.15, top = b + 3.4;
  m.paint({ s: SURF.concrete, c: 0xb0aa9e });
  if (k.col || k.lod < 2) solid(k, W, -hw - 0.3, hw + 0.3, f - 1, Math.max(f, d.ground + 0.12), -dep, 1.4);
  if (k.col) return;
  const ys = top - 1.0, n = k.lod === 0 ? 6 : k.lod === 1 ? 4 : 2;
  const arch = (w: number, r: number): Q[] => { const R: Q[] = []; for (let i = 0; i <= n; i++) { const t = i / n; R.push([w * (1 - t), ys + r * (1 - (1 - t) ** 1.8)]); } return [...R, ...R.slice(0, n).reverse().map(([s, h]): Q => [-s, h])]; };
  const A = arch(hw, 1.0);
  const dim = { s: wall.s, c: shade(wall.c, 0.6) };
  for (let i = 0; i < A.length - 1; i++) {
    const [p, q] = [A[i], A[i + 1]];
    m.paint(wall);
    flat(k, W, [p, q, [q[0], top + 0.02], [p[0], top + 0.02]], 0.01);
    if (k.lod < 2) { m.paint(dim); m.faceTo([at(W, p[0], p[1], 0.01), at(W, q[0], q[1], 0.01), at(W, q[0], q[1], -dep), at(W, p[0], p[1], -dep)], 0, -1, 0); }
  }
  if (k.lod === 2) return;
  const B = arch(hw + 0.32, 1.32);
  m.paint(STONE);
  for (let i = 0; i < A.length - 1; i++) {
    const [p, q, r, t] = [A[i], A[i + 1], B[i + 1], B[i]];
    flat(k, W, [p, q, r, t], 0.1);
    if (!k.lod) {
      m.faceTo([at(W, p[0], p[1], 0), at(W, q[0], q[1], 0), at(W, q[0], q[1], 0.1), at(W, p[0], p[1], 0.1)], 0, -1, 0);
      m.faceTo([at(W, t[0], t[1], 0), at(W, r[0], r[1], 0), at(W, r[0], r[1], 0.1), at(W, t[0], t[1], 0.1)], 0, 1, 0);
    }
  }
  for (const s of [-1, 1]) {
    slab(k, W, Math.min(s * hw, s * (hw + 0.32)), Math.max(s * hw, s * (hw + 0.32)), f - 0.3, ys, 0, 0.1);
    if (!k.lod) solid(k, W, Math.min(s * hw, s * (hw - 0.25)), Math.max(s * hw, s * (hw - 0.25)), f + 0.4, f + 0.5, -0.9, -0.2, 0);
  }
  slab(k, W, -0.48, 0.48, b + 3.85, b + 4.85, 0, 0.16);
  m.paint({ s: SURF.dressed, c: shade(STONE.c, 0.72) });
  flat(k, W, [[-0.28, b + 4.68], [0.28, b + 4.68], [0.28, b + 4.32], [0, b + 4.02], [-0.28, b + 4.32]], 0.18);
  m.paint(STONE);
  flat(k, W, [[-0.2, b + 4.6], [0.2, b + 4.6], [0.2, b + 4.34], [0, b + 4.12], [-0.2, b + 4.34]], 0.2);
  for (const s of [-1, 1]) slab(k, W, s * 1.4 - 0.08, s * 1.4 + 0.08, b + 4.4, b + 4.62, 0, 0.14);
  m.paint({ s: SURF.dressed, c: shade(STONE.c, 0.85) });
  for (const s of [-1, 1]) {
    let p: Q = [s * 0.45, b + 4.5];
    for (let i = 1; i <= (k.lod ? 2 : 5); i++) {
      const t = i / (k.lod ? 2 : 5), q: Q = [s * (0.45 + 0.95 * t), b + 4.5 - 0.3 * Math.sin(t * Math.PI)];
      bar(k, W, p, q, 0.12, 0.1); bar(k, W, p, q, 0.12, 0.06); p = q;
    }
  }
  m.paint({ s: SURF.lamp, c: 0xffd890 }); solid(k, W, -0.08, 0.08, top - 0.4, top - 0.2, -0.7, -0.54, 0);
}

function fireStair(k: MassSite) {
  const m = k.m, b = k.model.base, g = k.groundY(711, 461);
  const y2 = b + 7.0, y1 = b + 3.6, o = 2.3;
  m.paint(IRON);
  if (k.lod === 2 && !k.col) { rect(k, S, -1.2, 1.2, g, y2, o); return; }
  for (const s of [-1.2, 1.2, 3.6, 4.8]) for (const q of [0.25, o]) solid(k, S, s - 0.07, s + 0.07, g - 0.5, (s < 2 ? y2 : y1) + 1.0, q - 0.07, q + 0.07, 3);
  if (k.col) return;
  solid(k, S, -1.2, 1.2, y2 - 0.2, y2, 0, o, 0);
  solid(k, S, 3.6, 4.8, y1 - 0.2, y1, 0, o, 0);
  if (k.lod === 2) return;
  m.paint(WHITE); slab(k, S, -0.48, 0.48, y2, y2 + 2.2, 0, 0.1);
  for (const c of [-2.05, -1.4, 1.4, 2.05]) glaze(k, S, c, 0.26, b + 7.8, b + 9.0, 3);
  m.paint(IRON);
  const rail = (s0: number, h0: number, q0: number, s1: number, h1: number, q1: number) => {
    m.beam(at(S, s0, h0 + 1, q0), at(S, s1, h1 + 1, q1), 0.06);
    if (!k.lod) m.beam(at(S, s0, h0 + 0.5, q0), at(S, s1, h1 + 0.5, q1), 0.04);
  };
  rail(-1.2, y2, o, 1.2, y2, o); rail(-1.2, y2, 0.25, -1.2, y2, o); rail(1.2, y2, 1.3, 1.2, y2, o);
  rail(3.6, y1, o, 4.8, y1, o); rail(4.8, y1, 0.25, 4.8, y1, o);
  for (const [s0, h0, s1, h1, q0, q1] of [[1.2, y2, 3.6, y1, 0.3, 1.2], [3.6, y1, 0.6, g, 1.35, 2.25]]) {
    for (const q of [q0, q1]) m.beam(at(S, s0, h0 - 0.1, q), at(S, s1, h1 - 0.1, q), 0.16);
    rail(s0, h0, q1, s1, h1, q1);
    if (!k.lod) for (let i = 1; i < 16; i++) { const t = i / 16, s = s0 + (s1 - s0) * t, y = h0 + (h1 - h0) * t; solid(k, S, s - 0.12, s + 0.12, y - 0.05, y, q0, q1, 0); }
  }
  for (const [lo, hi] of [[g, y1], [y1, y2]]) {
    m.beam(at(S, -1.2, lo, o), at(S, 1.2, hi, o), 0.07); m.beam(at(S, 1.2, lo, o), at(S, -1.2, hi, o), 0.07);
    m.beam(at(S, -1.2, lo, 0.25), at(S, -1.2, hi, o), 0.07);
  }
  m.beam(at(S, -1.2, y1, o), at(S, 1.2, y1, o), 0.1);
  m.beam(at(S, 3.6, g, o), at(S, 4.8, y1, o), 0.07);
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, b = k.model.base;
  entry(k);
  fireStair(k);
  if (k.col || k.lod === 2) return;
  for (const e of FACES) {
    glaze(k, e, 0, 0.25, b + 1.15, b + 3.15, 5);
    glaze(k, e, 0, 0.25, b + 5.05, b + 6.45, 4);
    m.paint(STONE); rect(k, e, -0.26, 0.26, b + 2.5, b + 2.62, 0.13);
  }
  m.paint({ s: SURF.plain, c: 0xa8781e }); strokes(k, BAY, b + 3.7, 0.15, [[-1.01, 0.065, -1.01, 0.735], [-1.01, 0.346, -0.53, 0.735], [-0.866, 0.467, -0.53, 0.065], [-0.24, 0.065, -0.24, 0.735], [-0.24, 0.346, 0.24, 0.735], [-0.096, 0.467, 0.24, 0.065], [0.53, 0.065, 0.53, 0.735], [0.53, 0.735, 1.01, 0.735]], 0.06);
  m.paint({ s: SURF.plain, c: 0x5a4026 }); strokes(k, fr(704, 437.9, -1, 0), b + 3.75, 0.09, [[-0.754, 0.045, -0.754, 0.505], [-0.754, 0.505, -0.875, 0.422], [-0.241, 0.045, -0.241, 0.505], [-0.241, 0.505, -0.362, 0.422], [0.408, 0.275, 0.379, 0.41], [0.379, 0.41, 0.303, 0.494], [0.303, 0.494, 0.21, 0.494], [0.21, 0.494, 0.134, 0.41], [0.134, 0.41, 0.105, 0.275], [0.105, 0.275, 0.134, 0.14], [0.134, 0.14, 0.21, 0.056], [0.21, 0.056, 0.303, 0.056], [0.303, 0.056, 0.379, 0.14], [0.379, 0.14, 0.408, 0.275], [0.633, 0.404, 0.678, 0.482], [0.678, 0.482, 0.769, 0.505], [0.769, 0.505, 0.86, 0.482], [0.86, 0.482, 0.905, 0.404], [0.905, 0.404, 0.89, 0.321], [0.89, 0.321, 0.633, 0.045], [0.633, 0.045, 0.92, 0.045]], 0.06);
  m.paint({ s: SURF.terracotta, c: 0xa8603e });
  for (const x of [708.9, 710.1]) m.cyl(x, b + 13.4, 458.1, 0.3, 0.22, 1.3, k.lod ? 6 : 8);
  D.budget(k, [4000, 600, 0]);
  D.head(k, D.windows(k, D.wallsFacing(k, 'W'), { where: (w) => w.mode === 1 && w.width > 1 && w.y1 < b + 7 }), { kind: 'label', color: STONE });
}

export default {
  id: 'osm:way/406509766',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw: build,
  collide: build,
} satisfies Site;
