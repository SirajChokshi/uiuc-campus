import { SURF, edgeAB, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const FRONT: XZ[] = [[153.7, 1116.2], [153.6, 1134.2], [155.4, 1140.4], [160.8, 1145.8], [167.0, 1147.25], [185.7, 1147.5]];
const BACK: XZ[] = [[145.6, 1116.1], [145.7, 1136.1], [147.5, 1145.0], [155.7, 1153.1], [164.8, 1155.4], [185.9, 1155.5]];
const WALL: XZ[] = [[153.62, 1129.0], [155.9, 1129.1], [155.8, 1135.4], [157.1, 1140.3], [160.9, 1144.1], [165.6, 1145.2], [171.7, 1145.4], [171.7, 1147.3]];
const APRON: XZ[] = [...WALL, [167.0, 1147.25], [160.8, 1145.8], [155.4, 1140.4], [153.6, 1134.2]];

const LOW = 0.45, HIGH = 2.6, ROWS = 10, AISLE = 1.3;
const WALK = 0.07, TOPWALK = 0.1;

const surf = (s: number, c: number): Surf => ({ s, c });
const TREAD = surf(SURF.concrete, 0xb4b1aa), RISER = surf(SURF.plain, 0x5c5e62), STEP = surf(SURF.plain, 0x8e9296), SHADE = surf(SURF.plain, 0x55575b);
const SIDE = surf(SURF.concrete, 0xa9a59d), BENCH = surf(SURF.plain, 0xe6e9ec), BENCH_EDGE = surf(SURF.plain, 0xc2c6ca);
const GRASS = surf(SURF.foliage, 0x567020), NET = surf(SURF.plain, 0x5e6166);
const NAVY = surf(SURF.plain, 0x26324a), NAVY_TOP = surf(SURF.plain, 0x323f5a), SEAM = surf(SURF.plain, 0x18202f);
const STEEL = surf(SURF.plain, 0x2a2c30), POLE = surf(SURF.plain, 0xc8cacc), ORANGE = surf(SURF.plain, 0xe84a27), WHITE = surf(SURF.plain, 0xf2f2f0);
const FLAGS = [0xc8102e, 0x007a33, 0x990000, 0x111111, 0xbb0000, 0x4e2683, 0x041e42, 0x7a0019, 0x18453b, 0x00274c, 0xe84a27, 0xc5050c];
const TRIM = [0xffcd00, 0xf1b82d, 0xedebeb, 0xffcd00, 0xa7b1b7, 0xf2f2f0, 0xf2f2f0, 0xffcc33, 0xf2f2f0, 0xffcb05, 0x13294b, 0xf2f2f0];

const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const p3 = (p: XZ, y: number): P3 => [p[0], y, p[1]];
const pt = (i: number, u: number, v: number) => mix(mix(FRONT[i], FRONT[i + 1], u), mix(BACK[i], BACK[i + 1], u), v);
const dist = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const rowAt = (r: number) => WALK + ((1 - WALK - TOPWALK) * r) / ROWS;

const GLYPHS: Record<string, [number, number[], number[], number[]]> = {
  '1': [97, [68,22,68,100,15,84,15,68,39,68,39,22,15,22,15,0,91,0,91,22], [8,9,0,1,2,3,1,3,4,1,4,5,5,6,7,5,7,8,5,8,0,5,0,1], [10]],
  'B': [113, [100,90,86,99,11,100,11,0,81,0,98,6,106,18,107,34,88,52,102,63,105,75,43,40,74,36,70,24,43,23,43,78,72,74,68,62,43,61], [3,18,15,3,14,11,13,14,3,13,3,4,13,4,5,13,5,6,13,6,7,13,7,8,8,9,10,8,10,0,8,0,1,2,3,15,2,15,16,18,3,11,18,11,12,12,13,8,12,8,1,1,2,16,1,16,17,17,18,12,17,12,1], [11,15,19]],
  'G': [121, [105,85,87,97,61,102,34,97,16,83,9,68,11,24,25,7,38,0,65,-1,92,10,95,0,112,0,112,56,59,56,59,35,81,35,76,26,62,22,43,31,39,55,45,72,58,78,73,75,81,64,112,64], [24,25,0,24,0,1,24,1,2,2,3,4,2,4,5,2,5,6,6,7,8,6,8,9,6,9,10,10,11,12,10,12,13,13,14,15,13,15,16,13,16,17,23,24,2,10,13,17,10,17,18,22,23,2,6,10,18,6,18,19,6,19,20,6,20,21,21,22,2,21,2,6], [26]],
};

function letters(m: MeshBuf, e: Edge, text: string, s: number, y: number, cap: number, o: number, depth: number, fit = 1e9, track = 0.04) {
  const adv = (ch: string) => (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) + track;
  let w = -track;
  for (const ch of text) w += adv(ch);
  const k = Math.min(cap, fit / w);
  let x = s - (w * k) / 2;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) {
      const [, P, T, E] = g, n = P.length / 2, i0 = m.nv;
      for (let i = 0; i < n; i++) {
        const u = x + (P[2 * i] / 100) * k, v = y + (P[2 * i + 1] / 100) * k;
        m.v(e.a[0] + e.tx * u + e.nx * o, v, e.a[1] + e.tz * u + e.nz * o, e.nx, 0, e.nz, u, v);
      }
      for (let i = 0; i < T.length; i += 3) m.tri(i0 + T[i], i0 + T[i + 1], i0 + T[i + 2]);
      if (depth > 0) {
        let a = 0;
        for (const b of E) {
          for (let i = a; i < b; i++) {
            const j = i + 1 < b ? i + 1 : a;
            const u0 = x + (P[2 * i] / 100) * k, v0 = y + (P[2 * i + 1] / 100) * k, u1 = x + (P[2 * j] / 100) * k, v1 = y + (P[2 * j + 1] / 100) * k;
            const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = dv / l, nv = -du / l;
            const nx = e.tx * nu, nz = e.tz * nu, q = m.nv;
            for (const [u, v, d] of [[u0, v0, o - depth], [u1, v1, o - depth], [u1, v1, o], [u0, v0, o]]) m.v(e.a[0] + e.tx * u + e.nx * d, v, e.a[1] + e.tz * u + e.nz * d, nx, nv, nz, u, v);
            m.q(q, q + 1, q + 2, q + 3);
          }
          a = b;
        }
      }
    }
    x += adv(ch) * k;
  }
}


class Pen {
  m: MeshBuf;
  constructor(m: MeshBuf) { this.m = m; }
  flat(s: Surf, q: XZ[], y: number) { this.m.paint(s).faceTo(q.map((p) => p3(p, y)), 0, 1, 0); }
  up(s: Surf, a: XZ, b: XZ, y0: number, y1: number, inside: XZ, y1b = y1) {
    const mx = (a[0] + b[0]) / 2 - inside[0], mz = (a[1] + b[1]) / 2 - inside[1];
    this.m.paint(s).faceTo([p3(a, y0), p3(b, y0), p3(b, y1b), p3(a, y1)], mx, 0, mz);
  }
  both(s: Surf, a: XZ, b: XZ, y0: number, y1: number, y1b = y1, y0b = y0) {
    const q = [p3(a, y0), p3(b, y0b), p3(b, y1b), p3(a, y1)];
    this.m.paint(s).face(q); this.m.face([...q].reverse());
  }
}

function facing(a: XZ, b: XZ, inside: XZ): Edge {
  const e = edgeAB(a, b), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  return (mx - inside[0]) * e.nx + (mz - inside[1]) * e.nz >= 0 ? e : edgeAB(b, a);
}

function terraces(k: MassSite, pen: Pen, solid: boolean) {
  const B = k.model.base, lo = B + LOW, hi = B + HIGH, rise = (hi - lo) / ROWS, foot = B - 2;
  const n = FRONT.length - 1;
  for (let i = 0; i < n; i++) {
    const back = pt(i, 0.5, 3);
    if (k.lod === 2 && !solid) {
      const a = pt(i, 0, 0), b = pt(i, 1, 0), c = pt(i, 1, 1 - TOPWALK), d = pt(i, 0, 1 - TOPWALK);
      const Y = (v: number) => lo + ((hi - lo) * v) / (1 - TOPWALK);
      for (let r = 0; r < 8; r++) {
        const v0 = ((1 - TOPWALK) * r) / 8, v1 = ((1 - TOPWALK) * (r + 1)) / 8;
        pen.m.paint(r % 2 ? BENCH : SHADE).faceTo([p3(pt(i, 0, v0), Y(v0)), p3(pt(i, 1, v0), Y(v0)), p3(pt(i, 1, v1), Y(v1)), p3(pt(i, 0, v1), Y(v1))], 0, 1, 0);
      }
      pen.flat(TREAD, [d, c, pt(i, 1, 1), pt(i, 0, 1)], hi);
      pen.up(SIDE, a, b, foot, lo, back);
      pen.up(SIDE, pt(i, 0, 1), pt(i, 1, 1), foot, hi, pt(i, 0.5, 0));
      if (i === 0) pen.up(SIDE, a, d, foot, lo, pt(i, 1, 0.5), hi), pen.up(SIDE, d, pt(i, 0, 1), foot, hi, pt(i, 1, 0.5));
      if (i === n - 1) pen.up(SIDE, b, c, foot, lo, pt(i, 0, 0.5), hi), pen.up(SIDE, c, pt(i, 1, 1), foot, hi, pt(i, 0, 0.5));
      continue;
    }
    pen.flat(TREAD, [pt(i, 0, 0), pt(i, 1, 0), pt(i, 1, WALK), pt(i, 0, WALK)], lo);
    pen.up(SIDE, pt(i, 0, 0), pt(i, 1, 0), foot, lo, back);
    pen.up(SIDE, pt(i, 0, 1), pt(i, 1, 1), foot, hi, pt(i, 0.5, 0));
    for (let r = 0; r <= ROWS; r++) {
      const v0 = r === 0 ? 0 : rowAt(r - 1), v1 = r === ROWS ? 1 : rowAt(r), y = lo + r * rise;
      if (r > 0) {
        pen.flat(r < ROWS ? SHADE : TREAD, [pt(i, 0, v0), pt(i, 1, v0), pt(i, 1, v1), pt(i, 0, v1)], y);
        pen.up(RISER, pt(i, 0, v0), pt(i, 1, v0), y - rise, y, back);
      }
    }
  }
  pen.m.paint(TREAD).cap([APRON], lo);
}

const aisles = (i: number) => (i === 0 || i === 4 ? [0, 0.5, 1] : [0, 1]);

function seating(k: MassSite, pen: Pen) {
  const B = k.model.base, lo = B + LOW, rise = (HIGH - LOW) / ROWS, dv = rowAt(1) - rowAt(0);
  for (let i = 0; i < FRONT.length - 1; i++) {
    const A = aisles(i), back = pt(i, 0.5, 3);
    for (let r = 1; r < ROWS; r++) {
      const v0 = rowAt(r - 1), y = lo + r * rise, L = dist(pt(i, 0, v0), pt(i, 1, v0)), h = AISLE / 2 / L;
      for (let j = 0; j < A.length - 1; j++) {
        const u0 = A[j] + h, u1 = A[j + 1] - h, a = v0 + dv * 0.45, b = v0 + dv * 0.95;
        const q = [pt(i, u0, a), pt(i, u1, a), pt(i, u1, b), pt(i, u0, b)], top = y + (k.lod ? 0.22 : 0.42);
        pen.flat(BENCH, q, top);
        const under = top - (k.lod ? 0.22 : 0.1);
        pen.up(BENCH_EDGE, q[0], q[1], under, top, back);
        if (!k.lod) {
          pen.up(BENCH_EDGE, q[3], q[2], under, top, q[0]);
          pen.up(BENCH_EDGE, q[0], q[3], under, top, q[1]);
          pen.up(BENCH_EDGE, q[1], q[2], under, top, q[0]);
          pen.up(SHADE, pt(i, u0 + 0.01, v0 + dv * 0.75), pt(i, u1 - 0.01, v0 + dv * 0.75), y, under, back);
        }
      }
      if (k.lod === 0) for (const c of A) {
        const u0 = Math.max(0, c - h), u1 = Math.min(1, c + h), a = v0 - dv * 0.5, yy = y - rise / 2;
        const q = [pt(i, u0, a), pt(i, u1, a), pt(i, u1, v0), pt(i, u0, v0)];
        pen.flat(STEP, q, yy);
        pen.flat(STEP, [pt(i, u0, v0), pt(i, u1, v0), pt(i, u1, v0 + dv), pt(i, u0, v0 + dv)], y + 0.015);
        pen.up(RISER, q[0], q[1], y - rise, yy, back);
        if (u0 > 0) pen.up(RISER, q[0], q[3], y - rise, yy, q[1]);
        if (u1 < 1) pen.up(RISER, q[1], q[2], y - rise, yy, q[0]);
      }
    }
    for (const c of A) {
      if (k.lod) {
        const u0 = Math.max(0, c - AISLE / 2 / dist(pt(i, 0, 0.5), pt(i, 1, 0.5))), u1 = Math.min(1, c + AISLE / 2 / dist(pt(i, 0, 0.5), pt(i, 1, 0.5)));
        const v0 = rowAt(0), v1 = rowAt(ROWS - 1), y0 = lo + 2 * rise, y1 = lo + (ROWS + 1) * rise - rise;
        pen.m.paint(STEP).faceTo([p3(pt(i, u0, v0), y0), p3(pt(i, u1, v0), y0), p3(pt(i, u1, v1), y1), p3(pt(i, u0, v1), y1)], 0, 1, 0);
      }
      if (c === 1 && i < FRONT.length - 2) continue;
      const u = c === 0 && i === 0 ? 0.04 : c === 1 ? 0.96 : c;
      const a = pt(i, u, rowAt(1)), b = pt(i, u, rowAt(ROWS - 2)), ya = lo + 2 * rise, yb = lo + (ROWS - 1) * rise;
      if (k.lod) { pen.both(STEEL, a, b, ya + 0.8, ya + 0.9, yb + 0.9, yb + 0.8); continue; }
      pen.m.paint(STEEL).beam(p3(a, ya + 0.85), p3(b, yb + 0.85), 0.05);
      for (const t of [0, 0.5, 1]) { const p = mix(a, b, t), y = ya + (yb - ya) * t; pen.m.box(p[0], y - 0.3, p[1], 0.05, 1.15, 0.05, 1, 0, 3); }
    }
  }
}

function blockI(k: MassSite, e: Edge, s: number, y: number, h: number) {
  const shape = (c: Surf, g: number, o: number) => {
    const w = h * 0.34 + g, st = h * 0.15 + g, bar = h * 0.2;
    k.m.paint(c);
    k.m.wall(e, s - w, s + w, y + h / 2 - bar - g, y + h / 2 + g, 0, 0, o);
    k.m.wall(e, s - w, s + w, y - h / 2 - g, y - h / 2 + bar + g, 0, 0, o);
    k.m.wall(e, s - st, s + st, y - h / 2 + bar, y + h / 2 - bar, 0, 0, o);
  };
  const o = k.lod ? 0.05 : 0.02; shape(WHITE, 0.05, o); shape(ORANGE, 0, o + 0.02);
}

function padding(k: MassSite, pen: Pen) {
  const lo = k.model.base + LOW, top = lo + 0.55, foot = k.model.base - 2;
  for (let i = 0; i < WALL.length - 1; i++) {
    const a = WALL[i], b = WALL[i + 1], mid = mix(a, b, 0.5);
    const inside: XZ = i === 0 ? [mid[0], mid[1] + 3] : i === WALL.length - 2 ? [mid[0] - 3, mid[1]] : [150, 1152];
    const e = facing(a, b, inside);
    pen.up(NAVY, a, b, foot, top, inside);
    if (k.lod === 2) continue;
    k.m.paint(NAVY_TOP).ebox(e, 0, e.len, lo, top, -0.18, -0.01, 1);
    if (k.lod === 0) for (let s = 1.8; s < e.len - 0.5; s += 1.8) k.m.paint(SEAM).wall(e, s - 0.025, s + 0.025, lo - 1.2, top, 0, 0, 0.012);
    const g = Math.min(lo, k.groundY(mid[0] + e.nx * 0.4, mid[1] + e.nz * 0.4)), y = (top + g) / 2, h = Math.min(0.9, (top - g) * 0.6);
    if (i === 3 || i === 1 || i === 5) letters(k.m.paint(WHITE), e, 'B1G', e.len / 2, y - h * 0.33, h * 0.66, k.lod ? 0.06 : 0.03, 0, e.len - 1, -0.02);
    if (i === 2 || i === 4) blockI(k, e, e.len / 2, y, h);
  }
}

function rails(k: MassSite, pen: Pen) {
  const B = k.model.base, lo = B + LOW, hi = B + HIGH, n = FRONT.length - 1;
  const fence = (a: XZ, b: XZ, ya: number, yb: number, h: number) => {
    if (k.lod === 0) {
      pen.m.paint(STEEL).beam(p3(a, ya + h), p3(b, yb + h), 0.06);
      pen.m.beam(p3(a, ya + h / 2), p3(b, yb + h / 2), 0.04);
      const c = Math.max(1, Math.round(dist(a, b) / 2.5));
      for (let j = 0; j <= c; j++) { const p = mix(a, b, j / c); pen.m.box(p[0], ya + (yb - ya) * (j / c) - 0.2, p[1], 0.07, h + 0.2, 0.07, 1, 0, 3); }
    } else pen.both(STEEL, a, b, ya + h - 0.1, ya + h, yb + h, yb + h - 0.1);
  };
  for (const i of [0, 4]) {
    const a = pt(i, 0, 0.99), b = pt(i, 1, 0.99);
    fence(a, b, hi, hi, 1.8);
    if (k.lod === 0) for (const y of [0.45, 1.35]) pen.both(STEEL, a, b, hi + y, hi + y + 0.03);
  }
  for (const i of [1, 3]) fence(pt(i, 0, 0.99), pt(i, 1, 0.99), hi, hi, 1.05);
  fence(pt(0, 0.006, WALK), pt(0, 0.006, 1 - TOPWALK), lo + CHEEK, hi + CHEEK, 0.8);
  fence(pt(n - 1, 0.994, WALK), pt(n - 1, 0.994, 1 - TOPWALK), lo + CHEEK, hi + CHEEK, 0.8);
  for (let f = 0; f < FLAGS.length; f++) {
    const i = f < 6 ? 0 : 4, p = pt(i, ((f % 6) + 0.5) / 6, 0.97), d: XZ = i === 0 ? [0.3, 1.4] : [1.4, -0.3], q: XZ = [p[0] + d[0], p[1] + d[1]];
    const c = surf(SURF.plain, FLAGS[f]), y = hi + 5;
    if (k.lod === 0) {
      pen.m.paint(POLE).box(p[0], hi, p[1], 0.09, 6, 0.09, 1, 0, 3);
      const m0 = mix(p, q, 0.5), w: XZ = [m0[0] - d[1] * 0.1, m0[1] + d[0] * 0.1];
      const t = surf(SURF.plain, TRIM[f]);
      for (const [a, b, ya, yb] of [[p, w, y, y - 0.04], [w, q, y - 0.04, y - 0.14]] as [XZ, XZ, number, number][]) {
        pen.both(c, a, b, ya, ya + 0.35, yb + 0.35, yb);
        pen.both(t, a, b, ya + 0.35, ya + 0.55, yb + 0.55, yb + 0.35);
        pen.both(c, a, b, ya + 0.55, ya + 0.9, yb + 0.9, yb + 0.55);
      }
    } else {
      pen.both(POLE, [p[0] - 0.06, p[1] - 0.06], [p[0] + 0.06, p[1] + 0.06], hi, hi + 6);
      pen.both(c, p, q, y, y + 0.9, y + 0.75, y - 0.1);
    }
  }
}

const CHEEK = 0.3;
function cheeks(k: MassSite, pen: Pen) {
  const B = k.model.base, lo = B + LOW, hi = B + HIGH, foot = B - 2, n = FRONT.length - 1;
  for (const [i, u, dir] of [[0, 0, [0, -1]], [n - 1, 1, [1, 0]]] as [number, number, XZ][]) {
    const out = (p: XZ, d: number): XZ => [p[0] + dir[0] * d, p[1] + dir[1] * d];
    const cuts = [0, WALK, 1 - TOPWALK, 1], ys = [lo + CHEEK, lo + CHEEK, hi + CHEEK, hi + CHEEK];
    for (let j = 0; j < 3; j++) {
      const a = pt(i, u, cuts[j]), b = pt(i, u, cuts[j + 1]), ya = ys[j], yb = ys[j + 1];
      const ao = out(a, 0.04), bo = out(b, 0.04), ai = out(a, -0.26), bi = out(b, -0.26);
      pen.up(SIDE, ao, bo, foot, ya, ai, yb);
      pen.up(SIDE, ai, bi, ya - 0.8, ya, ao, yb);
      pen.m.paint(STEP).faceTo([p3(ao, ya), p3(bo, yb), p3(bi, yb), p3(ai, ya)], 0, 1, 0);
      if (j === 0) pen.up(SIDE, ao, ai, foot, ya, bo);
      if (j === 2) pen.up(SIDE, bo, bi, foot, yb, ao);
    }
  }
}

function banks(k: MassSite) {
  const B = k.model.base, lo = B + LOW, hi = B + HIGH, n = FRONT.length - 1, m = k.m.paint(GRASS);
  for (const [i, u, dir] of [[0, 0, [0, -1]], [n - 1, 1, [1, 0]]] as [number, number, XZ][]) {
    const p0 = pt(i, u, 0), p1 = pt(i, u, 1), L = dist(p0, p1), along: XZ = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
    const spokes: [number, number][] = k.lod ? [[0, -1.5], [0, -0.75], [0, 0], [1 - TOPWALK, 0], [1, 0], [1, 0.75], [1, 1.5]]
      : [[0, -1.5], [0, -1], [0, -0.5], [0, 0], [WALK, 0], [0.3, 0], [0.5, 0], [0.7, 0], [1 - TOPWALK, 0], [1, 0], [1, 0.5], [1, 1], [1, 1.5]];
    const rings = k.lod ? [0, 1] : [0, 0.3, 0.65, 1];
    const grid: P3[][] = spokes.map(([v, ang]) => {
      const p = pt(i, u, v), y = lo + ((hi - lo) * Math.min(1, Math.max(0, (v - WALK) / (1 - TOPWALK - WALK)))) + CHEEK - 0.1;
      const c = Math.cos(ang), s = Math.sin(ang), d: XZ = [dir[0] * c + along[0] * s, dir[1] * c + along[1] * s];
      const full = Math.min(6, Math.max(2, (y - k.groundY(p[0], p[1])) * 2.4)), run = full + (Math.min(full, 3) - full) * Math.abs(s);
      const end: XZ = [p[0] + d[0] * run, p[1] + d[1] * run], g = Math.min(y, k.groundY(end[0], end[1])) - 0.25;
      return rings.map((t) => p3([p[0] + d[0] * (0.03 + t * (run - 0.03)), p[1] + d[1] * (0.03 + t * (run - 0.03))], y + (g - y) * (t * 1.25 - 0.25 * t * t)));
    });
    const ids = grid.map((row, j) => row.map((q, r) => {
      const A = grid[Math.max(0, j - 1)][Math.max(1, r)], C = grid[Math.min(grid.length - 1, j + 1)][Math.max(1, r)];
      const D = row[Math.max(0, r - 1)], E = row[Math.min(row.length - 1, r + 1)];
      const ax = C[0] - A[0], ay = C[1] - A[1], az = C[2] - A[2], bx = E[0] - D[0], by = E[1] - D[1], bz = E[2] - D[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
      nx /= l; ny /= l; nz /= l;
      return m.v(q[0], q[1], q[2], nx, ny, nz, q[0], q[2]);
    }));
    const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
      const P = grid[a[0]][a[1]], Q = grid[b[0]][b[1]], R = grid[c[0]][c[1]];
      const up = (Q[2] - P[2]) * (R[0] - P[0]) - (Q[0] - P[0]) * (R[2] - P[2]) > 0;
      const I = (x: [number, number]) => ids[x[0]][x[1]];
      if (up) m.tri(I(a), I(b), I(c)); else m.tri(I(a), I(c), I(b));
    };
    for (let j = 0; j + 1 < grid.length; j++) for (let r = 0; r + 1 < rings.length; r++) {
      tri([j, r], [j + 1, r], [j + 1, r + 1]); tri([j, r], [j + 1, r + 1], [j, r + 1]);
    }
    for (const row of [grid[0], grid[grid.length - 1]]) for (let r = 0; r + 1 < row.length; r++) {
      const q = [row[r], row[r + 1], [row[r + 1][0], B - 2, row[r + 1][2]] as P3, [row[r][0], B - 2, row[r][2]] as P3];
      m.face(q); m.face([...q].reverse());
    }
  }
}

function backstop(k: MassSite, pen: Pen) {
  const B = k.model.base, y0 = B + LOW + 0.55, y1 = B + 10.5;
  const poles: XZ[] = WALL.slice(1, 7).map((p) => mix(p, [150, 1152], 0.12 / dist(p, [150, 1152])));
  const cable = (t: number) => y1 - 0.15 - 1.6 * t * (1 - t);
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1], L = dist(a, b), c = k.lod ? 2 : 4;
    for (let j = 0; j < c; j++) pen.both(STEEL, mix(a, b, j / c), mix(a, b, (j + 1) / c), cable(j / c) - 0.05, cable(j / c) + 0.05, cable((j + 1) / c) + 0.05, cable((j + 1) / c) - 0.05);
    if (k.lod === 2) continue;
    const step = k.lod ? 2.6 : 0.8, t = k.lod ? 0.035 : 0.02, nv = Math.round(L / step);
    for (let j = 1; j < nv; j++) pen.both(NET, mix(a, b, j / nv - t / 2 / L), mix(a, b, j / nv + t / 2 / L), y0, cable(j / nv));
    for (let y = y0 + step; y < cable(0.5) - 0.2; y += step) pen.both(NET, a, b, y, y + t);
  }
  for (const p of poles) {
    if (k.lod) { pen.both(STEEL, [p[0] - 0.1, p[1] - 0.1], [p[0] + 0.1, p[1] + 0.1], y0, y1 + 0.2); pen.both(STEEL, [p[0] - 0.1, p[1] + 0.1], [p[0] + 0.1, p[1] - 0.1], y0, y1 + 0.2); }
    else k.m.paint(STEEL).cyl(p[0], y0 - 0.2, p[1], 0.12, 0.09, y1 - y0 + 0.4, 8, false);
  }
}

export default {
  id: 'osm:way/856838418',
  draw(k) {
    if (k.index !== 0) return;
    const pen = new Pen(k.m);
    terraces(k, pen, false);
    padding(k, pen);
    cheeks(k, pen);
    banks(k);
    backstop(k, pen);
    if (k.lod === 2) return;
    seating(k, pen);
    rails(k, pen);
  },
  collide(k) {
    if (k.index !== 0) return;
    const pen = new Pen(k.m), B = k.model.base, hi = B + HIGH;
    for (let i = 0; i < FRONT.length - 1; i++) {
      const a = pt(i, 0, 0), b = pt(i, 1, 0), c = pt(i, 1, 1 - TOPWALK), d = pt(i, 0, 1 - TOPWALK), lo = B + LOW + 0.15;
      k.m.faceTo([p3(a, lo), p3(b, lo), p3(c, hi), p3(d, hi)], 0, 1, 0);
      pen.flat(TREAD, [d, c, pt(i, 1, 1), pt(i, 0, 1)], hi);
      const fence = i === 0 || i === 4 ? 1.8 : i === 2 ? 0 : 1.05;
      pen.both(SIDE, pt(i, 0, 1), pt(i, 1, 1), B - 2, hi + fence);
    }
    for (const [i, u] of [[0, 0], [FRONT.length - 2, 1]]) {
      const a = pt(i, u, 0), b = pt(i, u, 1 - TOPWALK);
      pen.both(SIDE, a, b, B - 2, B + LOW + 1, hi + 1);
      pen.both(SIDE, b, pt(i, u, 1), B - 2, hi);
    }
    banks(k);
    k.m.cap([APRON], B + LOW);
    for (let i = 0; i < WALL.length - 1; i++) pen.both(NAVY, WALL[i], WALL[i + 1], B - 2, B + LOW + 0.55);
  },
} satisfies Site;
