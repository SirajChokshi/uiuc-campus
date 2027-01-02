
import { guard, handrail as grip } from '../realism/mf-craft-rails.ts';
import { SURF, pt2, type Edge } from './_api.ts';
import { bars, IRON } from './_food-service-building-facade.ts';
import { L, R, T, frame, hash, host, paint, type Pen, type Plan } from './_food-service-building-kit.ts';

export const FLOOR = -3.38;
export const NORTH = { s0: 14.6, s1: 21.0, land: 2.0, run: 3.96, n: 12, top: -1.41,   east: 3.7 };
export const COURT = { x0: 453, x1: 481.4, x2: 481.623, z0: -246.8, z1: -230.9, door: [483, -245.4, -242.4] };
export const WEST = { z1: -244, run: 1.98, n: 6, land: 1.6, mid: -2.44, top: -1.5 };
const TIERS: [number, number, number][] = [[454.2, 452.2, -2.93], [452.2, 450.2, -2.48], [450.2, 448, -2.03]];
const TIER_Z: [number, number] = [-243.75, -236.4];
const TREES: [number, number][] = [[461.1, -241.6], [468, -241.6], [474, -241.6]];

const WALK = paint(0xc2bfb7, SURF.concrete), TREAD = paint(0xb4b1aa, SURF.concrete), RISER = paint(0x8a8781, SURF.concrete), NOSE = paint(0x55575a), CAST = paint(0xbebbb3, SURF.concrete);
const JOINT = paint(0x8f8c85, SURF.concrete), SOIL = paint(0x4a3a2e);
const PAVERS = [0xa89a8c, 0x9d9187, 0xb3a596, 0x958b83, 0xa8948c, 0xa39a92].map((c) => paint(c, SURF.concrete)), BED = paint(0x6f675f, SURF.concrete);
const LIP = 0.06, THICK = 0.25;
type Pt = [number, number, number];
type Grade = (x: number, z: number) => number;

export const inCourt = (x: number, z: number) => x > COURT.x0 && x < 481.7 && z > COURT.z0 && z < COURT.z1;

function rail(g: Pen, run: Pt[]) {
  if (g.close) grip(host(g), run, { fill: 'low', ends: 'down', ext: 0.2, surf: IRON }); else bars(g, run, 0.9);
}
function fence(g: Pen, run: Pt[]) {
  if (g.close) guard(host(g), run, { kind: 'picket', h: 1.05, surf: IRON }); else bars(g, run, 1.05);
}
function screen(g: Pen, a: Pt, b: Pt, h: number) {
  const q = [a[0], a[1] - 0.3, a[2], b[0], b[1] - 0.3, b[2], b[0], b[1] + h, b[2], a[0], a[1] + h, a[2]], ds = a[2] - b[2], dO = b[0] - a[0];
  g.quad(q, ds, 0, dO); g.quad(q, -ds, 0, -dO);
}

function flight(g: Pen, s0: number, s1: number, o0: number, run: number, y0: number, y1: number, n: number) {
  if (g.lod > 1) { g.use(TREAD).ramp(s0, s1, y0, y1, o0, o0 + run); return; }
  const d = run / n, h = (y1 - y0) / n, N = 0.06;
  for (let i = 0; i < n; i++) {
    const a = o0 + i * d, b = a + d, y = y0 + i * h, top = y + h;
    g.use(TREAD).flat(s0, s1, y, i ? a + N : a, b, 1, 1, 0.72);
    if (i) g.use(NOSE).flat(s0, s1, y, a, a + N);
    g.use(RISER).quad([s0, y, b, s1, y, b, s1, top - 0.03, b, s0, top - 0.03, b], 0, 0, -1, 0.7, 1);
    g.use(NOSE).quad([s0, top - 0.03, b, s1, top - 0.03, b, s1, top, b, s0, top, b], 0, 0, -1);
  }
  g.use(NOSE).flat(s0, s1, y1 + 0.035, o0 + run, o0 + run + N);
  g.use(NOSE).quad([s0, y1, o0 + run, s1, y1, o0 + run, s1, y1 + 0.035, o0 + run, s0, y1 + 0.035, o0 + run], 0, 0, -1);
}

function retain(g: Pen, s: number, dir: number, o0: number, o1: number, lo: number, hi: (o: number) => number, lip = 0, noseFrom = 0) {
  const n = g.lod > 1 ? 1 : Math.max(1, Math.ceil((o1 - o0) / 1.5)), back = s - dir * THICK, nose = s + dir * lip;
  for (let i = 0; i < n; i++) {
    const a = o0 + ((o1 - o0) * i) / n, b = o0 + ((o1 - o0) * (i + 1)) / n, ya = hi(a) + LIP, yb = hi(b) + LIP;
    g.use(CAST, 0.92).quad([s, lo, a, s, lo, b, s, yb, b, s, ya, a], dir, 0, 0, 0.8, 1);
    g.use(CAST, 1.05).quad([nose, ya, a, nose, yb, b, back, yb, b, back, ya, a], 0, 1, 0);
    if (lip && b > noseFrom) {
      const k = Math.max(a, noseFrom), yk = hi(k) + LIP;
      g.use(CAST, 0.92).quad([nose, yk - 0.12, k, nose, yb - 0.12, b, nose, yb, b, nose, yk, k], dir, 0, 0, 0.9, 1);
    }
    if (g.lod < 2) g.use(CAST).quad([back, ya - 0.4, a, back, yb - 0.4, b, back, yb, b, back, ya, a], -dir, 0, 0);
  }
  if (g.lod < 2) { g.use(CAST).front(Math.min(nose, back), Math.max(nose, back), hi(o1) - 0.4, hi(o1) + LIP, o1); }
}

function head(g: Pen, s0: number, s1: number, o: number, y: number, a: number, b: number) {
  g.use(CAST, 0.9);
  g.quad([s0, y - 0.5, o, s1, y - 0.5, o, s1, y, o, s0, y, o], 0, 0, 1);
  g.quad([s0, y - 0.5, o - 0.01, s1, y - 0.5, o - 0.01, s1, Math.max(y, b) + 0.02, o - 0.01, s0, Math.max(y, a) + 0.02, o - 0.01], 0, 0, -1);
}

function pave(g: Pen, x0: number, x1: number, z0: number, z1: number, y: number) {
  if (!g.hi) { g.use(PAVERS[0]).flat(x0, x1, y, z0, z1); return; }
  g.use(BED).flat(x0, x1, y - 0.012, z0, z1);
  const L0 = g.close ? 0.6 : 1.2, nz = Math.round((z1 - z0) / (L0 / 2)), d = (z1 - z0) / nz, J = 0.008, m = g.m;
  for (let j = 0; j < nz; j++) {
    const c = z0 + j * d + J, f = c + d - 2 * J;
    for (let i = 0, a = x0 - (j % 2) * (L0 / 2); a < x1 - 0.01; i++, a += L0) {
      const p = Math.max(x0, a) + J, q = Math.min(x1, a + L0) - J;
      g.use(PAVERS[Math.floor(hash(i * 1.7, j * 2.3) * PAVERS.length)]);
      m.q(g.v(p, y, c, 0, 1, 0), g.v(p, y, f, 0, 1, 0), g.v(q, y, f, 0, 1, 0), g.v(q, y, c, 0, 1, 0));
    }
  }
}

const NORTH_WEST = 21.11, NORTH_WEST_END = 5.1;
export function northEntry(P: Plan, e: Edge, base: number, grade: Grade, lanes: number[]) {
  const { s0, land, run, n, east } = NORTH, s1 = NORTH_WEST, y0 = FLOOR - base, y1 = NORTH.top - base, end = land + run;
  const G = (s: number, o: number) => grade(...pt2(e, s, o)) - base;
  const sides: [number, number, number][] = [[s0, 1, east], [s1, -1, 0]];
  const tops = sides.map(([s, dir]) => { const k = [0, 1, 2, 3, 4, 5, 6].map((i) => G(s - dir * 0.1, (end * i) / 6));
    return (o: number) => {
      const t = Math.min(5.999, Math.max(0, (o / end) * 6)), i = Math.floor(t); return Math.max(y0 + ((y1 - y0) * Math.max(0, o - land)) / run, k[i] + (k[i + 1] - k[i]) * (t - i));
    };
  });
  const ga = G(s0, end), gb = G(s1, end);
  P.add(0, e, (g) => {
    g.use(WALK).flat(s0, s1, y0, -0.1, land);
    if (g.close) { g.use(JOINT); for (let s = s0 + 1.5; s < s1 - 0.5; s += 1.5) g.flat(s - 0.01, s + 0.01, y0 + 0.005, 0, land); }
    flight(g, s0, s1, land, run, y0, y1, n);
    head(g, s0, s1, end, y1, ga, gb);
    sides.forEach(([s, dir, from], i) => {
      retain(g, s, dir, from, end, y0 - 0.3, tops[i], i ? s - NORTH.s1 : 0, NORTH_WEST_END);
      if (g.lod > 1) return;
      const c = s - (dir * THICK) / 2, a = from + 0.1;
      fence(g, [[c, tops[i](a) + LIP, a], [c, tops[i](end - 0.05) + LIP, end - 0.05]]);
    });
    for (const s of lanes) rail(g, [[s, y0, land], [s, y1, end]]);
  });
  for (const s of lanes) P.block(0, e, (g) => screen(g, [s, y0, land], [s, y1, end], 0.95));
  P.solid(0, e, s0 - THICK, s0, y0 - 0.3, Math.max(tops[0](east), y1) + 1.1, east, end);
}

export function court(P: Plan, base: number, grade: Grade) {
  const W = frame(0, 0), { x0, x1, x2, z0, z1, door } = COURT, y0 = FLOOR - base, lo = y0 - 0.3;
  const edge = (z: number) => x1 + ((x2 - x1) * (z - z0)) / (z1 - z0);
  const slab = (g: Pen, a: number, b: number, c: number, d: number, y = y0) => g.quad([a, y, c, b, y, c, b, y, d, a, y, d], 0, 1, 0);
  const n0 = z0 + 2.4, s0 = z1 - 2.6, e0 = x1 - 2.4;
  P.add(0, W, (g) => {
    g.use(WALK);
    slab(g, x0, x1, z0, n0); slab(g, x0, x1, s0, z1); slab(g, e0, x1, n0, s0);
    g.face([[x1, y0, z0], [x2, y0, z1], [x1, y0, z1]], [0, 1, 0]);
    slab(g, x1, door[0], door[1], door[2]);
    pave(g, x0, e0, n0, s0, y0);
    if (g.lod > 1) return;
    g.use(CAST, 0.85);
    g.quad([x0, lo, z0 - 0.05, x1, lo, z0 - 0.05, x1, 0, z0 - 0.05, x0, 0, z0 - 0.05], 0, 0, 1);
    g.quad([x0, lo, z1 + 0.15, x2, lo, z1 + 0.15, x2, 0.8, z1 + 0.15, x0, 0.8, z1 + 0.15], 0, 0, -1);
    for (const [a, b] of [[z0, door[1]], [door[2], z1]]) g.quad([edge(a) + 0.05, lo, a, edge(b) + 0.05, lo, b, edge(b) + 0.05, 0, b, edge(a) + 0.05, 0, a], -1, 0, 0);
    g.use(SOIL);
    for (const [x, z] of TREES) slab(g, x - 0.75, x + 0.75, z - 0.75, z + 0.75, y0 + 0.015);
    if (g.close) {
      g.use(JOINT);
      for (let x = x0 + 3; x < x1; x += 3) { slab(g, x - 0.01, x + 0.01, z0, n0, y0 + 0.005); slab(g, x - 0.01, x + 0.01, s0, z1, y0 + 0.005); }
      for (let z = n0; z < s0; z += 2.7) slab(g, e0, edge(z), z - 0.01, z + 0.01, y0 + 0.005);
    }
  });

  const { run, n, land } = WEST, ym = WEST.mid - base, y1 = WEST.top - base, F = frame(x0, z0, -Math.PI / 2), w = WEST.z1 - z0;
  const o1 = run, o2 = run + land, o3 = o2 + run;
  const ga = grade(x0 - o3, z0) - base, gb = grade(x0 - o3, WEST.z1) - base;
  P.add(0, F, (g) => {
    flight(g, 0, w, 0, run, y0, ym, n);
    g.use(TREAD).flat(0, w, ym, o1, o2);
    flight(g, 0, w, o2, run, ym, y1, n);
    head(g, 0, w, o3, y1, ga, gb);
    g.use(CAST, 0.85).side(-0.05, lo, 0.3, 0, o3, 1);
    for (const s of [0.3, w - 0.2]) rail(g, [[s, y0, 0], [s, ym, o1], [s, ym, o2], [s, y1, o3]]);
  });
  for (const s of [0.3, w - 0.2]) P.solid(0, F, s - 0.04, s + 0.04, lo, y1 + 0.95, 0, o3);

  const c0 = WEST.z1, c1 = TIER_Z[0], up = 0.15;
  const cheek: [number, number][] = [[x0, y0 + 0.45], [x0 - o1, ym + up], [x0 - o2, ym + up], [x0 - o3, y1 + up]];
  const cheeks = (g: Pen) => {
    for (let i = 0; i + 1 < cheek.length; i++) {
      const [a, ya] = cheek[i], [b, yb] = cheek[i + 1];
      g.quad([a, lo, c0, b, lo, c0, b, yb, c0, a, ya, c0], 0, 0, -1, 0.85, 1);
      g.quad([a, lo, c1, b, lo, c1, b, yb, c1, a, ya, c1], 0, 0, 1, 0.85, 1);
      g.quad([a, ya, c0, b, yb, c0, b, yb, c1, a, ya, c1], 0, 1, 0);
    }
    g.side(x0, lo, cheek[0][1], c0, c1, 1); g.side(x0 - o3, lo, cheek[3][1], c0, c1, -1);
  };
  P.add(0, W, (g) => { g.use(CAST); cheeks(g); });
  P.block(0, W, cheeks);

  const [t0, t1] = TIER_Z, rim = 0.3;
  TIERS.forEach(([e, wst, top], i) => {
    const y = top - base;
    P.add(0, W, (g) => {
      g.use(CAST, 0.97 + hash(i, 3) * 0.05);
      if (!i || g.lod > 1) { g.free(wst, e, lo, y, t0, t1, L | R | T); return; }
      g.free(e - rim, e, lo, y, t0, t1, L | R | T);
      g.free(wst, e - rim, lo, y, t0, t0 + rim, L | R | T);
      g.free(wst, e - rim, lo, y, t1 - rim, t1, L | R | T);
      g.use(CAST, 0.9).free(wst, wst + 0.2, lo, y, t0 + rim, t1 - rim, L | R | T);
      g.use(SOIL).flat(wst + 0.2, e - rim, y - 0.08, t0 + rim, t1 - rim);
    });
    P.solid(0, W, wst, e, lo, y, t0, t1);
  });
  const back = TIERS[TIERS.length - 1][1], kerb = TIERS[TIERS.length - 1][2] - base;
  P.add(0, W, (g) => {
    g.use(CAST).flat(back, x0, y0, TIER_Z[0], t1);
    g.free(back - 0.25, back, lo, kerb + 0.3, t0 - 0.25, t1 + 0.25, L | R | T);
    g.free(back, x0 - 0.3, lo, kerb + 0.3, t1, t1 + 0.25, L | R | T);
    g.free(back, x0 - o3, lo, kerb + 0.3, c0, c1, L | R | T);
  });
  P.solid(0, W, back - 0.25, back, lo, kerb + 0.3, t0 - 0.25, t1 + 0.25);
  P.solid(0, W, back, x0 - 0.3, lo, kerb + 0.3, t1, t1 + 0.25);

  let cap = -Infinity;
  for (let z = t1; z <= z1; z += 1) cap = Math.max(cap, grade(x0 - 0.3, z) - base);
  cap += 0.15;
  P.add(0, W, (g) => {
    g.use(CAST).free(x0 - 0.3, x0 + 0.02, lo, cap, t1, z1, L | R | T);
    if (g.lod < 2) fence(g, [[x0 - 0.14, cap, t1 + 0.1], [x0 - 0.14, cap, z1 - 0.15]]);
  });
  P.solid(0, W, x0 - 0.3, x0 + 0.02, lo, cap + 1.05, t1, z1);
}
