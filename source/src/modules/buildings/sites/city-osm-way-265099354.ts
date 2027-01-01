import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const DARK: Surf = { s: SURF.brick, c: 0x7a4034 }, CAP: Surf = { s: SURF.plain, c: 0x4e4642 }, SOFFIT: Surf = { s: SURF.siding, c: 0xeee6d2 };
const WALK: Surf = { s: SURF.concrete, c: 0xaba69c }, DECK: Surf = { s: SURF.membrane, c: 0xb9b4ad }, SOIL: Surf = { s: SURF.plain, c: 0x4a3a2c };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe6c0 }, IRON: Surf = { s: SURF.plain, c: 0x3a3a3c };

const E = edgeAB([1351.7, -547.4], [1351.3, -590.8]);
const S = edgeAB([1334.9, -547.2], [1351.7, -547.4]);
const OUT = 4, Ne = edgeAB(pt2(E, E.len, OUT), E.b), TOWER = 6.4, BACK = -2.4, SOFF = 3.6, TOP = 5.4, EAVE = 8.4;
const PIERS = [6.05, 11.8, 17.6, 24.0, 28.8, 33.6, 38.3, 43.05];
const OPEN = new Set([0, 2, 3]);

const F_FRONT = 1, F_BACK = 2, F_L = 4, F_R = 8, F_TOP = 16, F_BOT = 32, SIDES = 15, SOLID = 31, HUNG = 47;

function box(k: MassSite, p: Surf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, f = SOLID) {
  const m = k.m.paint(p), P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (f & F_FRONT) m.wall(e, a, b, y0, y1, a, y0, o1);
  if (f & F_BACK) m.faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y1, o0), P(a, y1, o0)], -e.nx, 0, -e.nz);
  if (f & F_L) m.faceTo([P(a, y0, o0), P(a, y0, o1), P(a, y1, o1), P(a, y1, o0)], -e.tx, 0, -e.tz);
  if (f & F_R) m.faceTo([P(b, y0, o0), P(b, y0, o1), P(b, y1, o1), P(b, y1, o0)], e.tx, 0, e.tz);
  if (f & F_TOP) m.faceTo([P(a, y1, o0), P(b, y1, o0), P(b, y1, o1), P(a, y1, o1)], 0, 1, 0);
  if (f & F_BOT) m.faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y0, o1), P(a, y0, o1)], 0, -1, 0);
}
const gnd = (k: MassSite, e: Edge, s: number, o: number) => { const p = at(e, s, 0, o); return k.groundY(p[0], p[2]); };
const brick = (k: MassSite): Surf => k.model.detail![0].style.wall;

function course(k: MassSite, p: Surf, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.03, o = 0) {
  if (k.lod === 2) return;
  box(k, p, e, a, b, y0, y1, o, o + d, k.lod === 0 ? HUNG & ~F_BACK : F_FRONT);
}
function soldiers(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  if (!k.close) return;
  const n = Math.floor((b - a) / 0.3), w = (b - a) / n, c: Surf = { s: SURF.plain, c: shade(DARK.c, 0.7) };
  for (let i = 1; i < n; i++) box(k, c, e, a + i * w - 0.012, a + i * w + 0.012, y0 + 0.02, y1 - 0.02, o, o + 0.008, F_FRONT);
}

function pier(k: MassSite, s: number, half: number, top: number) {
  const g = gnd(k, E, s, OUT - 0.3);
  box(k, brick(k), E, s - half, s + half, g - 0.5, top, OUT - 0.7, OUT, k.lod === 2 ? F_FRONT | F_L | F_R : SIDES);
}

function run(k: MassSite, p: Surf, a: number, b: number, y0a: number, y0b: number, y1a: number, y1b: number, o0: number, o1: number, f: number) {
  const m = k.m.paint(p), P = (s: number, y: number, o: number) => at(E, s, y, o);
  if (f & F_FRONT) m.wall(E, a, b, y0a, y1a, a, y0a, o1, y1b, y0b);
  if (f & F_BACK) m.faceTo([P(a, y0a, o0), P(b, y0b, o0), P(b, y1b, o0), P(a, y1a, o0)], -E.nx, 0, -E.nz);
  if (f & F_TOP) m.faceTo([P(a, y1a, o0), P(b, y1b, o0), P(b, y1b, o1), P(a, y1a, o1)], 0, 1, 0);
}

function knee(k: MassSite, a: number, b: number) {
  const g0 = gnd(k, E, a, OUT), g1 = gnd(k, E, b, OUT), ta = g0 + 0.65, tb = g1 + 0.65;
  run(k, brick(k), a, b, g0 - 0.5, g1 - 0.5, ta, tb, OUT - 0.45, OUT - 0.08, k.lod === 2 ? F_FRONT : F_FRONT | F_BACK | F_TOP);
  if (k.col || k.lod > 0) return;
  run(k, DARK, a, b, ta - 0.02, tb - 0.02, ta + 0.1, tb + 0.1, OUT - 0.49, OUT - 0.04, F_FRONT | F_BACK | F_TOP);
  const c = (a + b) / 2, t = (ta + tb) / 2;
  box(k, IRON, E, c - 0.16, c + 0.16, t - 0.32, t - 0.14, OUT - 0.08, OUT - 0.03, HUNG & ~F_BACK);
}

function planter(k: MassSite, a: number, b: number) {
  const o0 = OUT + 0.1, o1 = OUT + 1.7, g = Math.min(gnd(k, E, a, o1), gnd(k, E, b, o1)), t = Math.max(gnd(k, E, a, o0), gnd(k, E, b, o0)) + 0.8;
  box(k, brick(k), E, a, b, g - 0.5, t, o0, o1, k.lod === 2 ? F_FRONT | F_L | F_R | F_TOP : SOLID);
  if (k.col || k.lod === 2) return;
  const r = 0.25;
  box(k, SOIL, E, a + r, b - r, t, t + 0.02, o0 + r, o1 - r, F_TOP);
  if (k.lod === 0) for (const [p, q, u, v] of [[a, b, o0, o0 + r], [a, b, o1 - r, o1], [a, a + r, o0 + r, o1 - r], [b - r, b, o0 + r, o1 - r]]) box(k, DARK, E, p, q, t, t + 0.1, u, v);
}

function arcade(k: MassSite) {
  const B = k.model.base, lo = B + SOFF, hi = B + TOP, end = E.len;
  for (let i = 1; i < PIERS.length; i++) {
    const s = PIERS[i];
    pier(k, s, 0.35, lo);
    if (!OPEN.has(i - 1)) knee(k, PIERS[i - 1] + 0.35, s - 0.35);
    if (k.lod === 0 && !k.col) {
      const y = lo - 0.75, o = OUT;
      box(k, IRON, E, s - 0.14, s + 0.14, y, y + 0.3, o, o + 0.16, HUNG & ~F_BACK);
      box(k, LAMP, E, s - 0.1, s + 0.1, y - 0.02, y, o + 0.02, o + 0.14, F_BOT);
    }
  }
  planter(k, 26.8, 29.7);
  planter(k, 36.8, 39.6);
  if (k.col) return;

  if (k.lod < 2) {
    k.m.paint(WALK);
    const P = (s: number, o: number) => at(E, s, gnd(k, E, s, o) + 0.04, o);
    for (let s = 17.4; s < 26; s += 2.15) for (const [u, v] of [[0, 3.4], [3.4, 6.9]]) k.m.faceTo([P(s, u), P(s + 2.15, u), P(s + 2.15, v), P(s, v)], 0, 1, 0);
  }
  if (k.lod === 2) return;
  box(k, SOFFIT, E, TOWER, end - 0.02, lo - 0.03, lo, 0, OUT - 0.02, F_BOT);
  if (k.lod === 0) for (let i = 1; i < PIERS.length; i++) {
    const c = (PIERS[i - 1] + PIERS[i]) / 2;
    box(k, LAMP, E, c - 0.14, c + 0.14, lo - 0.05, lo, 1.7, 1.98, F_BOT);
  }
  for (const [y0, y1] of [[lo, lo + 0.2], [hi - 0.2, hi]]) { course(k, DARK, E, TOWER, end + 0.03, y0, y1, 0.03, OUT); soldiers(k, E, TOWER, end, y0, y1, OUT + 0.03); }
  for (const [y0, y1] of [[lo, lo + 0.2], [hi - 0.2, hi]]) course(k, DARK, Ne, -0.03, OUT, y0, y1);
  box(k, CAP, E, TOWER, end + 0.06, hi - 0.02, hi + 0.06, OUT - 0.3, OUT + 0.06, k.lod === 0 ? HUNG : F_FRONT | F_TOP);
  box(k, CAP, Ne, -0.06, OUT, hi - 0.02, hi + 0.06, -0.3, 0.06, k.lod === 0 ? HUNG : F_FRONT | F_TOP);
}

function tower(k: MassSite) {
  const B = k.model.base, lo = B + SOFF, hi = B + EAVE, W = brick(k);
  for (const s of [0.35, 6.05]) box(k, W, E, s - 0.35, s + 0.35, gnd(k, E, s, OUT - 0.3) - 0.5, lo, OUT - 0.7, OUT, k.lod === 2 ? F_FRONT | F_L | F_R : SIDES);
  if (k.col || k.lod === 2) return;
  box(k, SOFFIT, E, 0.02, TOWER, lo - 0.03, lo, 0, OUT - 0.02, F_BOT);
  if (k.lod === 0) box(k, LAMP, E, 3.05, 3.35, lo - 0.05, lo, 1.85, 2.15, F_BOT);
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len, open = e.nx > 0.5 || e.nz > 0.5;
    if (open) {
      for (const [a, b] of [[-0.08, 0.7], [L - 0.7, L + 0.08]]) box(k, W, e, a, b, lo, hi - 0.5, -0.05, 0.08, k.lod === 0 ? F_FRONT | F_L | F_R | F_BOT : F_FRONT | F_L | F_R);
      course(k, DARK, e, 0.7, L - 0.7, lo, lo + 0.25, 0.03);
      soldiers(k, e, 0.7, L - 0.7, lo, lo + 0.25, 0.03);
    }
    for (const r of w.runs) {
      const a = r.s0 < 0.01 ? -0.1 : r.s0, b = r.s1 > L - 0.01 ? L + 0.1 : r.s1;
      course(k, DARK, e, r.s0, r.s1, hi - 0.85, hi - 0.55, 0.04);
      soldiers(k, e, r.s0, r.s1, hi - 0.85, hi - 0.55, 0.04);
      box(k, DARK, e, a, b, hi - 0.55, hi - 0.2, -0.1, 0.12, k.lod === 0 ? HUNG & ~F_BACK : F_FRONT | F_BOT);
      box(k, CAP, e, a - (a < 0 ? 0.12 : 0), b + (b > L ? 0.12 : 0), hi - 0.2, hi + 0.02, -0.1, 0.24, k.lod === 0 ? HUNG & ~F_BACK : F_FRONT | F_BOT);
      if (k.lod === 0) for (let s = r.s0 + 0.2; s < r.s1 - 0.1; s += 0.4) box(k, DARK, e, s - 0.1, s + 0.1, hi - 0.42, hi - 0.2, 0.12, 0.2, F_FRONT | F_L | F_R | F_BOT);
    }
  }
  if (k.lod === 0) {
    const c = at(E, TOWER / 2, hi + 1.9, (OUT + BACK) / 2), roof: Surf = { s: SURF.plain, c: 0x7a2f22 };
    k.m.paint(roof);
    for (const [s, o] of [[0, BACK], [0, OUT], [TOWER, OUT], [TOWER, BACK]]) k.m.beam(at(E, s, hi + 0.16, o), [c[0], c[1] + 0.04, c[2]], 0.1);
  }
}

function south(k: MassSite) {
  const B = k.model.base, lo = B + SOFF, hi = B + TOP, d = 0.75, end = 14.4, W = brick(k);
  for (const [a, b] of [[0, 0.9], [6.85, 7.75]]) box(k, W, S, a, b, gnd(k, S, a, d) - 0.5, lo, -0.05, d, F_FRONT | F_L | F_R);
  if (k.col) return;
  box(k, W, S, 0, end, lo, hi, -0.05, d, F_FRONT | F_L);
  box(k, SOFFIT, S, 0, end, lo, lo, 0, d, F_BOT);
  box(k, DECK, S, 0, end, hi, hi, 0, d, F_TOP);
  for (const [y0, y1] of [[lo, lo + 0.2], [hi - 0.2, hi]]) { course(k, DARK, S, 0, end, y0, y1, 0.03, d); soldiers(k, S, 0, end, y0, y1, d + 0.03); }
  if (k.lod < 2) box(k, CAP, S, -0.05, end, hi - 0.02, hi + 0.06, d - 0.25, d + 0.06, F_FRONT | F_TOP | F_L);
  if (k.lod === 0) for (const [a, b] of [[1.3, 6.5], [8.1, 13.3]]) course(k, DARK, S, a - 0.1, b + 0.1, B + 0.92, B + 1.05, 0.08);
  if (k.lod < 2) {
    k.m.paint(WALK);
    const P = (s: number, o: number) => at(S, s, gnd(k, S, s, o) + 0.05, o);
    for (let i = 0; i < 4; i++) { const a = (i * 16.8) / 4, b = a + 4.2; k.m.faceTo([P(a, 0), P(b, 0), P(b, 2.1), P(a, 2.1)], 0, 1, 0); }
  }
}

function build(k: MassSite) {
  if (k.mass.part === 0) south(k);
  else if (k.mass.part === 1) tower(k);
  else if (k.mass.part === 2) arcade(k);
}

export default { id: 'osm:way/265099354', keepCorrections: true, draw: build, collide: build } satisfies Site;
