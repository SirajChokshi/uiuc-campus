
import * as craft from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { SURF, mixc, type P3, type Surf } from './_api.ts';
import { ball, block, faceted, lines, noise, paving, smooth, tube } from './_university-of-illinois-college-o-form.ts';
import { NO, dim, faceOn, type Build, type Pen } from './_university-of-illinois-college-o-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const DECK = 0.62;
const LIFT = 0.07, EDGE = -367.8, WEST = -374, HEAD = 688.5, NORTH = 681.6, LOW = -1.4;
const TREAD = 0.34, UPPER = 3, LOWER = 4, REST = 1.1;
const Z2 = HEAD - UPPER * TREAD, Z3 = Z2 - REST, Z4 = Z3 - LOWER * TREAD;

const BAND = S(0xc9bcae, SURF.brick3);
const SOIL = S(0x3d4a26), IRON = S(0x26282b, SURF.metal), GLOBE = S(0xffdcae, SURF.lamp);
let TAN: Surf, WALK: Surf, STEP: Surf;
const WORN = { worn: 0.8, damp: 0.1, c: 0.04 };

const BEDS = [[-358.0, 683.2, -354.2, 692.4], [-358.0, 697.4, -354.2, 701.2]];
const PLANTERS = [[684.4, 689.4, 0.72], [689.4, 700.2, 0.92]];
const SCULPT: [number, number] = [-364.6, 702.6];

export function floorOf(B: Build) {
  return (x: number, z: number) => {
    const g = B.ground(x, z);
    const flat = g + (z < NORTH + 1.2 ? 0.035 + ((LIFT - 0.035) * Math.max(0, z - NORTH)) / 1.2 : LIFT);
    if (x > EDGE + 1e-3 || z < HEAD - 1e-3) return flat;
    return Math.max(flat, DECK - Math.max(0, WEST - x) * 0.055 - Math.max(0, z - 694.2) * 0.04);
  };
}

const inside = (r: number[], x: number, z: number, m = 0) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m;

function court(B: Build, i: number, H: (x: number, z: number) => number) {
  const W = 0.18;
  const BX = [-361.8, -359.4, -352.8], BZ = [682.6, 694.8, 701.6, 706.6];
  const within = (x: number, z: number) => {
    if (x < EDGE && z < Z4) return x > WEST && z > NORTH;
    if (z < 690.4) return x > (z > HEAD ? WEST : EDGE) && x < -349.6 && z > NORTH;
    if (z < 694.2 && x > WEST) return x < -349.6;
    if (x < WEST) return z < 694.2 && x > -451.4;
    if (x < -371) return false;
    return x < -347.5 && z < 709.5;
  };
  const cell = (x: number, z: number) => {
    if (!within(x, z) || BEDS.some((b) => inside(b, x, z))) return undefined;
    if (x > EDGE && x < -362.9 && z > 684.4 && z < 700.2) return undefined;
    if (x < EDGE) return WALK;
    return BX.some((b) => Math.abs(x - b) < W) || BZ.some((b) => Math.abs(z - b) < W) ? BAND : TAN;
  };
  const kx = [WEST, -371, EDGE, -362.9, -349.6, -347.5, ...BEDS.flatMap((b) => [b[0], b[2]])], kz = [NORTH, NORTH + 1.2, 684.4, Z4, HEAD, 690.4, 694.2, 700.2, 709.5, ...BEDS.flatMap((b) => [b[1], b[3]])];
  const xs = lines([...kx, ...BX.flatMap((b) => [b - W, b + W])], 1.6), zs = lines([...kz, ...BZ.flatMap((b) => [b - W, b + W])], 1.6);
  const xs1 = lines(kx, 6), zs1 = lines(kz, 6);
  const wx = lines([-451.4, -420, -390, WEST], 4), wz = [690.4, 692.3, 694.2];
  const tone = (x: number, z: number) => 0.97 + 0.05 * noise(x * 0.35, z * 0.35);

  const skirt = (g: Pen, pts: number[][], n: P3) => {
    for (let j = 0; j + 1 < pts.length; j++) {
      const [a, b] = pts[j], [c, d] = pts[j + 1];
      g.poly([[a, LOW, b], [c, LOW, d], [c, H(c, d), d], [a, H(a, b), b]], n);
    }
  };
  const along = (vs: number[], a: number, b: number) => vs.filter((v) => v >= a - 1e-3 && v <= b + 1e-3);
  B.solid(i, (g) => {
    paving(g, lines([WEST, -371, EDGE], 4), lines([HEAD, 690.4, 694.2, 704], 2.5), H, (x, z) => (z < 694.2 || x > -371 ? WALK : undefined));
    paving(g, lines([-392, WEST], 3), [690.4, 694.2], H, () => WALK);
    skirt(g, lines([-392, WEST], 3).map((x) => [x, 690.4]), [0, 0, -1]);
  });
  B.on(i, (g) => {
    if (g.lod > 1) return;
    const X = g.lod ? xs1 : xs, Z = g.lod ? zs1 : zs;
    if (g.lod) {
      paving(g, X, Z, H, (x, z) => (cell(x, z) ? (x < EDGE ? WALK : TAN) : undefined));
      g.use(BAND);
      const strip = (x0: number, z0: number, x1: number, z1: number) => g.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]): P3 => [x, H(x, z) + 0.04, z]), [0, 1, 0]);
      for (const b of BX) for (let z = NORTH; z < 709; z += 7) strip(b - W, z, b + W, Math.min(709.5, z + 7));
      for (const b of BZ) strip(b > 700 || b < 684 ? EDGE : -362.9, b - W, b > 690.4 ? -347.5 : -349.6, b + W);
    } else paving(g, X, Z, H, cell, tone);
    paving(g, wx, wz, H, () => WALK, g.lod ? undefined : tone);
    g.use(STEP);
    skirt(g, wx.map((x) => [x, 690.4]), [0, 0, -1]);
    skirt(g, wz.map((z) => [-451.4, z]), [-1, 0, 0]);
    skirt(g, along(Z, 700.2, 709.5).map((z) => [EDGE, z]), [1, 0, 0]);
    skirt(g, along(Z, NORTH, Z4).map((z) => [WEST, z]), [-1, 0, 0]);
    skirt(g, along(Z, HEAD, 690.4).map((z) => [WEST, z]), [-1, 0, 0]);
    skirt(g, along(Z, NORTH, 690.4).map((z) => [-349.6, z]), [1, 0, 0]);
    skirt(g, along(Z, 690.4, 699.5).concat(699.5).map((z) => [-347.5, z]), [1, 0, 0]);
    skirt(g, along(X, -349.6, -347.5).map((x) => [x, 690.4]), [0, 0, -1]);
    skirt(g, along(X, WEST, -349.6).map((x) => [x, NORTH]), [0, 0, -1]);
    if (!g.lod) for (const [x0, z0, x1, z1] of BEDS) {
      const t = 0.14, up = 0.05;
      const edge = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.6);
        for (let j = 0; j < n; j++) {
          const P = (u: number, d: number, y: number): P3 => { const x = ax + (bx - ax) * u, z = az + (bz - az) * u; return [x + nx * d, H(x, z) + y, z + nz * d]; };
          const u0 = j / n, u1 = (j + 1) / n;
          g.use(STEP).poly([P(u0, 0, up), P(u1, 0, up), P(u1, t, up), P(u0, t, up)], [0, 1, 0]);
          g.poly([P(u0, t, -0.3), P(u1, t, -0.3), P(u1, t, up), P(u0, t, up)], [nx, 0, nz]);
          g.poly([P(u0, 0, 0), P(u1, 0, 0), P(u1, 0, up), P(u0, 0, up)], [-nx, 0, -nz]);
        }
      };
      edge(x0, z0, x1, z0, 0, 1); edge(x0, z1, x1, z1, 0, -1); edge(x0, z0 + t, x0, z1 - t, 1, 0); edge(x1, z0 + t, x1, z1 - t, -1, 0);
    }
    if (g.lod) return;
    g.use(dim(WALK, 0.78));
    for (let x = g.close ? -448.6 : -388.6; x < -368; x += 2.4) {
      const z0 = x > WEST ? HEAD : 690.4;
      for (let z = z0; z < 694.1; z += 1.9) {
        const e = Math.min(694.2, z + 1.9), P = (a: number, b: number): P3 => [a, H(a, b) + 0.012, b];
        g.poly([P(x - 0.015, z), P(x + 0.015, z), P(x + 0.015, e), P(x - 0.015, e)], [0, 1, 0]);
      }
    }
  });
}

function steps(B: Build, i: number, stone: Surf) {
  const a = -373.6, b = EDGE, foot = Math.min(B.ground(a, Z4), B.ground(b, Z4)) - 0.02, r = (DECK - foot) / (UPPER + LOWER), mid = DECK - UPPER * r;
  const run = (g: Pen, za: number, ya: number, zb: number, yb: number) => g.poly([[a, ya, za], [b, ya, za], [b, yb, zb], [a, yb, zb]], [0, 1, 0]);
  B.solid(i, (g) => { run(g, HEAD, DECK, HEAD - TREAD, DECK); run(g, HEAD - TREAD, DECK, Z2 - TREAD, mid); run(g, Z2 - TREAD, mid, Z3 - TREAD, mid); run(g, Z3 - TREAD, mid, Z4 - TREAD, foot); });
  const cheeks = [[Z2 - 0.1, 690.4, DECK + 0.42], [Z4 - 0.35, Z2 - 0.1, mid + 0.45]];
  B.solid(i, (g) => { for (const [p, q, t] of cheeks) g.slab(-374.05, p, a, q, LOW, t, NO.under); });
  B.on(i, (g) => {
    if (g.lod > 1) return;
    g.use(WALK).slab(a, Z3, b, Z2, LOW, mid, NO.under | NO.front | NO.lo | NO.hi);
    for (const [z, y, n] of [[HEAD, DECK, UPPER], [Z3, mid, LOWER]]) for (let j = 0; j < n; j++) {
      const t = y - j * r, q = z - j * TREAD, p = q - TREAD;
      g.use(dim(STEP, 0.74)).slab(a, p, b, q, j === n - 1 ? LOW : t - r, t - 0.035, NO.under | NO.top | NO.front | NO.lo | NO.hi);
      g.use(STEP).slab(a, p - 0.025, b, q, t - 0.035, t, NO.front | NO.lo | NO.hi | (g.lod ? NO.under : 0));
    }
    g.use(stone);
    for (const [p, q, t] of cheeks) block(g, -374.05, p, a, q, LOW + 0.8, t, WORN);
    if (g.lod) return;
    for (const [z, y] of [[HEAD + 0.9, DECK], [(Z2 + Z3) / 2, mid]]) g.use(GLOBE).slab(a, z - 0.12, a + 0.015, z + 0.12, y + 0.22, y + 0.28, NO.lo);
    const f = craft.frame(g.k, undefined, { base: g.base });
    for (const x of [a + 0.2, b - 0.2]) craft.handrail(f, [[x, DECK, HEAD - TREAD], [x, mid, Z2 - TREAD], [x, mid, Z3 - TREAD], [x, foot + r, Z4]], { surf: S(0x8e9397, SURF.metal), r: 0.014, ext: [0.3, 0.3], ends: 'post', pitch: 2.2 });
  });
}

function planter(B: Build, i: number, stone: Surf, x0: number, z0: number, x1: number, z1: number, top: number, t = 0.28) {
  const lo = Math.min(B.ground(x0, z0), B.ground(x1, z1), B.ground(x0, z1), B.ground(x1, z0)) - 0.3;
  B.solid(i, (g) => g.slab(x0, z0, x1, z1, lo, top, NO.under));
  B.on(i, (g) => {
    if (g.lod > 1) return;
    g.use(stone);
    block(g, x0, z0, x1, z1, lo, top - 0.12, WORN);
    g.slab(x0, z0, x1, z0 + t, top - 0.15, top, NO.under); g.slab(x0, z1 - t, x1, z1, top - 0.15, top, NO.under);
    g.slab(x0, z0 + t, x0 + t, z1 - t, top - 0.15, top, NO.under | NO.front | NO.back); g.slab(x1 - t, z0 + t, x1, z1 - t, top - 0.15, top, NO.under | NO.front | NO.back);
    g.use(SOIL).flat(x0 + t, z0 + t, x1 - t, z1 - t, top - 0.105);
  });
}

function bench(B: Build, i: number, stone: Surf, x0: number, z0: number, x1: number, z1: number, y: number) {
  B.solid(i, (g) => g.slab(x0, z0, x1, z1, y - 0.3, y + 0.45, NO.under));
  B.on(i, (g) => { if (g.lod < 2) { g.use(stone); block(g, x0, z0, x1, z1, y - 0.3, y + 0.45, { c: 0.03, worn: 0.6, damp: 0.1 }); } });
}

function env(v: number) {
  if (v > 0.5) return 0xffffff;
  if (v > 0.12) return mixc(0xc4d6ec, 0xffffff, (v - 0.12) / 0.38);
  if (v > -0.22) return mixc(0x3b4048, 0x1a1d22, (v + 0.22) / 0.34);
  return mixc(0xa88466, 0xf0dcc0, Math.min(1, (-v - 0.22) / 0.5));
}
function mirror(n: P3, p: P3, id: number) {
  const az = Math.atan2(n[2], n[0]), drift = (noise(p[1] * 0.9, id * 1.3) - 0.5) * 0.7;
  return env(0.2 + n[1] * 1.1 + 0.5 * Math.sin(az * 3 + p[1] * 0.8) + drift);
}
const orbTint = (n: P3) => env(n[1] * 1.1 + 0.1 + 0.08 * Math.sin(Math.atan2(n[2], n[0]) * 3));

function sculpture(B: Build, i: number, x: number, z: number, y: number) {
  const hx = 0.72, hz = 0.68, foot = y + 0.18, top = foot + 1.42;
  const RUST = S(0xa35c34, SURF.dressed), RIBBON = S(0x9a5430), STEEL = S(0xffffff), PLINTH = S(0xc9c2b4, SURF.dressed);
  B.solid(i, (g) => g.post(x, z, hx * 2 + 0.24, hz * 2 + 0.24, y - 0.4, top, NO.under));
  const at = (rows: number[][]) => rows.map(([u, h, f, r1, r2, tw = 0]) => [x - u, top + h, z - f, r1, r2, tw]);
  const side: P3 = [-1, 0, 0];
  const legs = [
    [[-0.26, -0.02, 0.1, 0.1, 0.16, 0], [-0.22, 0.22, 0.04, 0.055, 0.065, 0.15], [-0.18, 0.8, 0.0, 0.075, 0.08, 0.35], [-0.15, 1.35, 0.06, 0.065, 0.075, 0.5], [-0.12, 1.95, 0.04, 0.095, 0.1, 0.65], [-0.08, 2.55, 0.0, 0.11, 0.11, 0.8]],
    [[0.24, -0.02, -0.04, 0.1, 0.16, 0.3], [0.24, 0.22, -0.1, 0.055, 0.065, 0.45], [0.24, 0.8, -0.12, 0.075, 0.08, 0.65], [0.21, 1.35, -0.06, 0.065, 0.075, 0.8], [0.18, 1.95, -0.04, 0.095, 0.1, 0.95], [0.13, 2.55, -0.02, 0.11, 0.11, 1.1]],
  ];
  const body = [[0.03, 2.2, 0, 0.06, 0.07, 0], [0.03, 2.5, 0, 0.22, 0.14, 0.15], [0.02, 2.95, 0.03, 0.12, 0.1, 0.45], [0.04, 3.35, 0.04, 0.18, 0.12, 0.7], [0.07, 3.72, 0.02, 0.25, 0.11, 0.9], [0.09, 3.9, 0, 0.14, 0.09, 1.0], [0.1, 3.98, 0, 0.06, 0.06, 1.05], [0.13, 4.1, 0.02, 0.11, 0.11, 1.2], [0.15, 4.24, 0.02, 0.03, 0.03, 1.3]];
  const arms = [
    [[-0.06, 3.68, 0.1, 0.08, 0.08, 0], [-0.17, 4.05, 0.14, 0.065, 0.065, 0.4], [-0.22, 4.45, 0.16, 0.055, 0.055, 0.8], [-0.2, 4.8, 0.16, 0.05, 0.05, 1.1], [-0.15, 5.05, 0.15, 0.045, 0.045, 1.4]],
    [[0.2, 3.72, -0.1, 0.08, 0.08, 0.4], [0.2, 4.15, -0.14, 0.065, 0.065, 0.8], [0.14, 4.6, -0.15, 0.055, 0.055, 1.2], [0.16, 5.0, -0.15, 0.05, 0.05, 1.5], [0.2, 5.3, -0.14, 0.045, 0.045, 1.8]],
  ];
  const ribbon = [[-0.56, -0.02, -0.1, 0.1, 0.016, 0.2], [-0.54, 0.55, -0.06, 0.09, 0.016, 0.6], [-0.46, 1.1, 0.02, 0.075, 0.015, 1.1], [-0.5, 1.6, 0.1, 0.065, 0.014, 1.7], [-0.42, 2.0, 0.16, 0.055, 0.013, 2.3], [-0.45, 2.28, 0.18, 0.045, 0.012, 2.9], [-0.3, 2.42, 0.22, 0.035, 0.011, 3.3], [-0.02, 2.5, 0.22, 0.025, 0.01, 3.6], [0.28, 2.66, 0.14, 0.008, 0.008, 3.9]];
  B.on(i, (g) => {
    if (g.lod > 1) return;
    const far = g.lod > 0, n = far ? 4 : g.close ? 8 : 6;
    g.use(PLINTH); block(g, x - hx - 0.12, z - hz - 0.12, x + hx + 0.12, z + hz + 0.12, y - 0.4, foot, { c: 0.02 });
    g.use(RUST); block(g, x - hx, z - hz, x + hx, z + hz, foot, top, { c: 0.012, worn: 1.1, damp: 0.12 });
    g.use(STEEL);
    const sweep = (rows: number[][], m = n) => faceted(g, g.close ? smooth(at(rows), 2) : at(rows), m, side, mirror, g.close ? 2 : 1);
    for (const l of legs) sweep(l);
    sweep(body);
    for (const a of arms) sweep(a, far ? 3 : n - 2);
    const orb = (u: number, h: number, f: number, r: number) => ball(g, [x - u, top + h, z - f], r, far ? 6 : g.close ? 20 : 12, orbTint);
    orb(-0.14, 5.22, 0.15, 0.23); orb(0.21, 5.47, -0.14, 0.23);
    g.use(RIBBON); tube(g, far ? at(ribbon) : smooth(at(ribbon), g.close ? 4 : 2), far ? 4 : 6, side);
    if (far) return;
    const words = ['"Let reverence for', 'the laws ... be', 'taught in schools,', 'in seminaries, and', 'in colleges."'];
    for (const [d, line, c] of [['N', z - hz, x], ['E', x + hx, z]] as const) {
      if (d === 'E' && !g.close) continue;
      const F = faceOn(d, line, g.base, c - 0.65, c + 0.65), on = Signs.frame(g.k, F.e);
      Signs.lettering(on, words, F.s(c), foot + 0.9, { face: 'bold', style: 'flat', w: 1.12, box: 0.82, lead: 1.5, color: 0x140a05, on: RUST });
      if (g.close) Signs.lettering(on, 'Abraham Lincoln', F.s(c), foot + 0.26, { face: 'italic', style: 'flat', w: 0.7, color: 0x140a05, on: RUST });
    }
  });
}

function lamp(B: Build, i: number, x: number, z: number, y: number) {
  B.solid(i, (g) => g.post(x, z, 0.3, 0.3, y - 0.3, y + 3));
  B.on(i, (g) => {
    if (g.lod > 1) return;
    g.use(IRON);
    g.cyl(x, z, y - 0.3, y + 0.5, 0.16, 10, 0.11); g.cyl(x, z, y + 0.5, y + 3.3, 0.07, 8, 0.05, false);
    g.cyl(x, z, y + 3.3, y + 3.45, 0.06, 8, 0.13);
    g.use(GLOBE); ball(g, [x, y + 3.68, z], 0.2, g.lod ? 6 : g.close ? 14 : 8, undefined, 1.3);
  });
}

export function entranceCourt(B: Build, i: number, stone: Surf) {
  const H = floorOf(B);
  TAN = { s: stone.s, c: 0xcfb593 }; WALK = { s: stone.s, c: 0xd2bfa2 }; STEP = { s: stone.s, c: 0xd4c4ab };
  court(B, i, H);
  steps(B, i, stone);
  for (const [z0, z1, top] of PLANTERS) planter(B, i, stone, EDGE, z0, -362.9, z1, top);
  planter(B, i, stone, -361.4, 708.0, -357.4, 709.4, 0.7, 0.2);
  for (const [z0, z1] of [[682.5, 688], [688, 693.5]]) {
    const top = Math.max(B.ground(-349.4, z0), B.ground(-349.4, z1)) + 0.45;
    B.solid(i, (g) => g.slab(-349.6, z0, -349.2, z1, LOW, top, NO.under));
    B.on(i, (g) => { if (g.lod < 2) { g.use(stone); block(g, -349.6, z0, -349.2, z1, LOW + 0.6, top, WORN); } });
  }
  bench(B, i, stone, -357.6, 702.4, -354.6, 703.0, H(-356, 702.7));
  bench(B, i, stone, -373.4, 693.3, -371.6, 693.85, DECK);
  sculpture(B, i, SCULPT[0], SCULPT[1], H(...SCULPT));
  lamp(B, i, -348.6, 695.0, H(-348.6, 695.0));
  B.on(i, (g) => { if (g.lod < 2) g.k.castLight([-365.5, g.base + 4.5, 697.5], { color: 0xffdcb0, intensity: 14, range: 20 }); });
  B.craft((k) => Signs.campusSign(Signs.stand(k, -345.5, 687.5, 'N'), ['Law Building', 'College of Law'], { address: '504 Pennsylvania Ave, Champaign', w: 1.8, h: 1.3, clear: 0.5 }));
}
