import type { Kit } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import { rng } from '../../util.ts';
import { registerLooks } from '../../terrainfix/bridges/track-wear.ts';
import { GAUGE, PLATE, SECTION, TIE_L, TIE_W } from './dims.ts';
import { Frame, quad, tint, tri } from './shape.ts';

export type TieKind = 'clip' | 'clip2' | 'spike' | 'old' | 'concrete';
export const TIES: Record<TieKind, { pitch: number; half: number; width: number; col: [number, number, number] }> = {
  clip: { pitch: 0.495, half: TIE_L, width: TIE_W, col: [0.3, 0.32, 0.37] },
  clip2: { pitch: 0.495, half: TIE_L, width: TIE_W, col: [0.43, 0.48, 0.57] },
  spike: { pitch: 0.55, half: TIE_L, width: TIE_W, col: [0.56, 0.58, 0.63] },
  old: { pitch: 0.55, half: TIE_L, width: TIE_W, col: [0.85, 0.9, 1.0] },
  concrete: { pitch: 0.61, half: 1.295, width: 0.26, col: [0.5, 0.5, 0.51] },
};
const NEAR = 28;
const FOOT = 0.076, SEAT = 0.18;
const F = new Frame();

export function tiePaint(k: Kit, kind: TieKind, m = 1, wear = 0.4) {
  const c = TIES[kind].col;
  k.paint(kind === 'concrete' ? 'concrete' : 'timber', 0xffffff, 1, wear);
  tint(k, c[0] * m, c[1] * m, c[2] * m);
}
export function iron(k: Kit, m = 1, r = 1, b = 1) { k.paint('rail_iron', 0xffffff, 1, 0); tint(k, r * m, m, b * m); }

type Ring = number[][];

function loft(k: Kit, xs: number[], rings: Ring[], tone: (x: number, j: number) => number[], uo: number, vo: number) {
  const c = k.c, n = rings[0].length - 1;
  let prev: number[] = [];
  xs.forEach((x, i) => {
    let run = 0;
    const row = rings[i].map(([z, y, ny, nz, sh, dx = 0], j) => {
      if (j) run += Math.hypot(z - rings[i][j - 1][0], y - rings[i][j - 1][1]);
      const t = tone(Math.abs(x), j);
      k.c = [c[0] * sh * t[0], c[1] * sh * t[1], c[2] * sh * t[2]];
      return k.v(x + dx, y, z, 0, ny, nz, x + uo, run + vo);
    });
    if (i) for (let j = 0; j < n; j++) quad(k, prev[j], prev[j + 1], row[j + 1], row[j]);
    prev = row;
  });
  for (const g of [-1, 1]) {
    const i = g < 0 ? 0 : xs.length - 1;
    k.c = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55];
    const ids = rings[i].map(([z, y, , , , dx = 0]) => k.v(xs[i] + dx, y, z, g, 0, 0, z * 3 + uo, y * 3 + vo));
    for (let j = 1; j < n; j++) tri(k, ids[0], ids[j], ids[j + 1]);
  }
  k.c = c;
}

const ring = (w: number, top: number, c0: number, c1: number, batter = 0, dx = () => 0): Ring => [
  [-w - batter, -0.08, 0, -1, 0.3, dx()], [-w, top - c0, 0.35, -0.94, 0.7, dx()], [-w + c0, top, 1, -0.1, 1.05, dx()], [0, top + 0.001, 1, 0, 0.95, dx()],
  [w - c1, top, 1, 0.1, 1.05, dx()], [w, top - c1, 0.35, 0.94, 0.7, dx()], [w + batter, -0.08, 0, 1, 0.3, dx()],
];

const seatTone = (seat: number) => (x: number) => {
  const d = Math.abs(x - GAUGE), near = Math.max(0, 1 - Math.max(0, d - seat) / 0.14), mid = x < 0.3 ? 0.85 : 1, v = mid * (1 - 0.62 * near);
  return [v, v * (1 - 0.1 * near), v * (1 - 0.18 * near)];
};
const stationsOf = (half: number, seat: number) => { const h = [0.22, GAUGE - seat - 0.13, GAUGE - seat, GAUGE + seat, GAUGE + seat + 0.12, half]; return [...h.map((v) => -v).reverse(), ...h]; };

function timber(k: Kit, kind: TieKind, rough: number, r: () => number) {
  const { half, width } = TIES[kind], c = k.c, uo = r() * 3, vo = r() * 3, xs = stationsOf(half, SEAT);
  const rings = xs.map((x, i) => {
    const end = i === 0 || i === xs.length - 1, ch = () => 0.006 + r() * rough + (end ? rough * 0.5 : 0);
    return ring(width / 2 - r() * rough * (end ? 0.4 : 0.2), 0, ch(), ch(), 0, end ? () => -Math.sign(x) * r() * rough : undefined);
  });
  loft(k, xs, rings, seatTone(SEAT), uo, vo);
  k.c = [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3];
  for (let i = 0; i < (rough > 0.02 ? 4 : 2); i++) {
    const seg = [[-half + 0.03, -GAUGE - SEAT - 0.02], [-GAUGE + SEAT + 0.02, GAUGE - SEAT - 0.02], [GAUGE + SEAT + 0.02, half - 0.03]][(i + 1) % 3];
    const len = seg[1] - seg[0], x0 = seg[0] + r() * len * 0.3, l = Math.min(len, 0.3 + r() * 0.7), z = (r() - 0.5) * 0.12, w = 0.0025 + r() * rough * 0.2;
    let a = -1, b = -1;
    for (let q = 0; q <= 3; q++) {
      const x = Math.min(seg[1], x0 + (l * q) / 3), zz = z + (r() - 0.5) * 0.012, ww = w * Math.sin((q / 3) * Math.PI) + 0.0005;
      const u = k.v(x, 0.0025, zz - ww, 0, 1, 0, x, zz), v = k.v(x, 0.0025, zz + ww, 0, 1, 0, x, zz + 0.01);
      if (q) quad(k, a, b, v, u);
      a = u; b = v;
    }
  }
  k.c = c;
}

function concrete(k: Kit, r: () => number) {
  const { half, width } = TIES.concrete;
  const h = [[0.1, -0.006, 0.1], [0.3, -0.006, 0.1], [0.52, 0, 0.122], [GAUGE - 0.1, 0, 0.125], [GAUGE + 0.1, 0, 0.128], [1.0, 0, width / 2], [1.12, -0.002, width / 2], [half - 0.05, -0.004, width / 2], [half, -0.03, 0.125]];
  const st = [...h.map(([x, y, w]) => [-x, y, w]).reverse(), ...h];
  loft(k, st.map((q) => q[0]), st.map(([, y, w]) => ring(w, y, 0.012, 0.012, 0.012)), seatTone(0.1), r() * 3, r() * 3);
}

const bit = (k: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, inset = 0) => F.slab(k, Math.min(x0, x1), Math.max(x0, x1), -Math.max(z0, z1), -Math.min(z0, z1), y0, y1, inset, 0.6);

function eclip(k: Kit, x: number, d: number, y: number, flip: number, r: () => number) {
  const o0 = (r() - 0.5) * 0.03, P = (o: number, h: number, z: number) => [x + d * o, y + h, z * flip + o0];
  iron(k, 0.6 + r() * 0.35, 1 + r() * 0.2, 0.9);
  k.pipe([P(0.16, 0.024, 0.02), P(0.158, 0.04, -0.078), P(0.125, 0.04, -0.07), P(0.125, 0.036, 0.06), P(0.088, 0.038, 0.085), P(0.066, 0.026, 0.04), P(0.068, 0.026, -0.04)], 0.012, 3);
  iron(k, 0.45 + r() * 0.2);
  bit(k, x + d * 0.1, x + d * 0.155, o0 - 0.045, o0 + 0.04, y - 0.005, y + 0.036, 0.008);
}

function spike(k: Kit, x: number, d: number, z: number, y: number, m: number, lift = 0) {
  iron(k, m, 1.1, 0.9);
  const h = y + 0.02 + lift;
  bit(k, x + d * (FOOT - 0.014), x + d * (FOOT + 0.024), z - 0.018, z + 0.018, y, h, 0.007);
}

function seats(k: Kit, kind: TieKind, r: () => number) {
  for (const g of [-1, 1]) {
    const x = g * GAUGE, j = (v: number) => (r() - 0.5) * v;
    if (kind === 'concrete') {
      k.paint('matte', 0x2a2826, 0.8 + r() * 0.4, 0);
      bit(k, x - FOOT - 0.02, x + FOOT + 0.02, -0.085, 0.085, -0.004, PLATE, 0.004);
      for (const d of [-1, 1]) eclip(k, x, d, PLATE, d * g, r);
      continue;
    }
    iron(k, (kind === 'old' ? 1.1 : 0.8) * (0.85 + r() * 0.3), 1 + r() * 0.15, 0.9 + r() * 0.15);
    bit(k, x - SEAT, x + SEAT, -0.095 + j(0.01), 0.095 + j(0.01), -0.006, PLATE, 0.008);
    for (const d of [-1, 1]) {
      iron(k, 0.6 + r() * 0.25);
      bit(k, x + d * (FOOT + 0.002), x + d * (FOOT + 0.03), -0.093, 0.093, PLATE - 0.004, PLATE + 0.012, 0.004);
      if (kind === 'clip' || kind === 'clip2') eclip(k, x, d, PLATE + 0.004, d * g, r);
      else {
        const z = d * g * 0.05 + j(0.025), old = kind === 'old';
        spike(k, x + j(0.006), d, z, PLATE, 0.65 + r() * 0.4, old ? r() * 0.02 : r() * 0.005);
        if (d === g) spike(k, x + d * (0.055 + r() * 0.02), d, -z + j(0.02), PLATE - 0.008, 0.65 + r() * 0.4);
      }
    }
  }
}

function buildTie(k: Kit, kind: TieKind, seed = 1, body?: (k: Kit) => void) {
  const r = rng(seed * 977 + kind.length * 31 + (kind.charCodeAt(0) % 7));
  tiePaint(k, kind);
  if (kind === 'concrete') concrete(k, r); else timber(k, kind, kind === 'old' ? 0.03 : kind === 'clip2' || kind === 'spike' ? 0.018 : 0.01, r);
  body?.(k);
  seats(k, kind, r);
}

export function plainTie(k: Kit, f: Frame, kind: TieKind, m: number, u0 = -TIES[kind].half + 0.1, u1 = TIES[kind].half - 0.1, fit = true) {
  const w = TIES[kind].width / 2 - (fit ? (kind === 'concrete' ? 0.035 : 0.02) : 0), top = fit ? (kind === 'concrete' ? -0.008 : -0.004) : 0;
  tiePaint(k, kind, m * (fit ? 0.95 : 1));
  f.slab(k, u0, u1, -w, w, -0.06, top, 0, 0.5, u0 * 7 + f.x * 0.37, f.z * 0.21, !fit);
}

export function jointBar(k: Kit, bolts: number, insulated = false) {
  const L = bolts === 6 ? 0.46 : 0.31, y0 = 0.028, y1 = SECTION - 0.05;
  for (const d of [-1, 1]) {
    iron(k, 1.05, 1.1, 0.95);
    const sec = [[0.012, y0 - 0.004], [0.05, y0 - 0.006], [0.05, y0 + 0.01], [0.036, y0 + 0.02], [0.036, y1 - 0.022], [0.046, y1 - 0.012], [0.044, y1 + 0.002], [0.012, y1 + 0.004]].map(([a, b]) => [a * d, b]);
    k.extrude(sec, [0, 0, -L], [0, 0, L], { caps: true });
    if (insulated) { k.paint('matte', 0x5a6a78, 0.8, 0); F.box(k, d * 0.04, (y0 + y1) / 2, 0, 0.004, (y1 - y0) / 2 - 0.016, L - 0.03); }
    for (let i = 0; i < bolts; i++) {
      const z = -L + 0.07 + ((2 * L - 0.14) * i) / (bolts - 1), y = (y0 + y1) / 2, nut = (i + (d > 0 ? 1 : 0)) % 2;
      iron(k, 0.85);
      F.box(k, d * 0.05, y, -z, 0.012, 0.02, 0.02);
      if (nut) { F.box(k, d * 0.07, y, -z, 0.01, 0.01, 0.01); }
    }
    if (!insulated && d > 0) { k.paint('steel', 0x8a6a50, 0.8, 0.3); k.pipe([[0.012, SECTION * 0.5, -L - 0.25], [0.07, y0 + 0.005, -L - 0.02], [0.075, y0, 0], [0.07, y0 + 0.005, L + 0.02], [0.012, SECTION * 0.5, L + 0.25]], 0.005, 3); }
  }
  k.paint('matte', 0x0c0a08, 1, 0);
  F.box(k, 0, SECTION - 0.02, 0, 0.0385, 0.0208, 0.005);
}

function stones(k: Kit, seed: number, n: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() ** 1.8 * 0.8 - 0.15, z = (r() - 0.5) * 0.8, s = (0.022 + r() * 0.018) * (1.15 - x * 0.4), m = 0.95 + r() * 0.7, h = s * (0.6 + r() * 0.4), a0 = r() * 6.28;
    k.paint('ballast', 0xffffff, 1, 0);
    const P = (j: number, y: number, q: number) => { const a = a0 + j * 1.57 + (r() - 0.5) * 0.9, d = s * q * (0.75 + r() * 0.5); return [x + Math.cos(a) * d, y, z + Math.sin(a) * d]; };
    const lo = [0, 1, 2, 3].map((j) => P(j, -0.025, 1)), hi = [0, 1, 2, 3].map((j) => P(j + 0.3, h * (0.6 + r() * 0.4), 0.6));
    for (let j = 0; j < 4; j++) {
      const a = lo[j], b = lo[(j + 1) % 4], c = hi[(j + 1) % 4], d = hi[j], nx = (a[0] + b[0]) / 2 - x, nz = (a[2] + b[2]) / 2 - z, l = (Math.hypot(nx, nz) || 1) * 1.6;
      const V = (p: number[], q: number) => { tint(k, m * q, m * q, m * q); return k.v(p[0], p[1], p[2], nx / l, 0.8, nz / l, p[0] * 0.2, p[1] * 0.2 + p[2] * 0.2); };
      quad(k, V(a, 0.55), V(b, 0.55), V(c, 0.95), V(d, 0.95));
    }
    tint(k, m * 1.1, m * 1.1, m * 1.1);
    quad(k, ...(hi.map(([px, y, pz]) => k.v(px, y, pz, 0, 1, 0, px * 0.2, pz * 0.2)) as [number, number, number, number]));
  }
}

const LEAF = [[0.13, 0.2, 0.075], [0.17, 0.2, 0.08], [0.25, 0.215, 0.14], [0.2, 0.155, 0.105]];

function blade(k: Kit, x: number, z: number, y0: number, a: number, len: number, lean: number, w: number, col: number[], dry: number, up = 1) {
  const dx = Math.cos(a), dz = Math.sin(a), roll = Math.sin(a * 7.3) * 0.8, m = 0.8 + 0.4 * Math.abs(Math.sin(a * 13.1));
  const sx = -dz * Math.cos(roll) + dx * Math.sin(roll) * 0.5, sz = dx * Math.cos(roll) + dz * Math.sin(roll) * 0.5;
  const P = (f: number) => [x + dx * lean * f ** 1.5, y0 + len * (f - 0.3 * (lean / len) * f * f) * up, z + dz * lean * f ** 1.5];
  const nx = -dx * 0.35, nz = -dz * 0.35, ny = 0.94;
  const end = LEAF[2], tip = (i: number) => col[i] + (end[i] - col[i]) * dry;
  const set = (f: number, c: number) => tint(k, (col[0] + (tip(0) - col[0]) * f) * c * m, (col[1] + (tip(1) - col[1]) * f) * c * m, (col[2] + (tip(2) - col[2]) * f) * c * m);
  const [px, py, pz] = P(0), [qx, qy, qz] = P(0.5), [tx, ty, tz] = P(1), wm = w * (up < 0.8 ? 1.2 : 0.75);
  set(0, 0.55);
  const a0 = k.v(px - sx * w, py - 0.02, pz - sz * w, nx, ny, nz, 0, 0), b0 = k.v(px + sx * w, py - 0.02, pz + sz * w, nx, ny, nz, 0.05, 0);
  set(0.3, 0.9);
  const a1 = k.v(qx - sx * wm, qy, qz - sz * wm, nx, ny, nz, 0, 0.3), b1 = k.v(qx + sx * wm, qy, qz + sz * wm, nx, ny, nz, 0.04, 0.3);
  set(1, 1);
  const t = k.v(tx, ty, tz, nx, ny, nz, 0.02, 0.6);
  k.idx.push(a0, b0, b1, a0, b1, a1, a1, b1, t, a0, b1, b0, a0, a1, b1, a1, t, b1);
}
const pick = (r: () => number, dead: number) => { const q = r(); return q < dead ? LEAF[q < dead * 0.45 ? 3 : 2] : LEAF[r() < 0.55 ? 0 : 1]; };

function weeds(k: Kit, seed: number) {
  const r = rng(seed);
  k.paint('cloth', 0xffffff, 1, 0);
  for (const [cx, cz, n, H, spread] of [[0, 0, 14, 0.34, 0.07], [0.2, 0.1, 8, 0.2, 0.06], [-0.16, -0.14, 6, 0.25, 0.05]]) for (let i = 0; i < n; i++) {
    const a = r() * 6.283, len = H * (0.35 + r() ** 1.5 * 1.1), flop = r() < 0.25;
    blade(k, cx + (r() - 0.5) * spread * 2, cz + (r() - 0.5) * spread * 2, 0, a, len, len * (flop ? 0.9 + r() * 0.3 : 0.1 + r() * 0.5), 0.008 + r() * 0.007, pick(r, 0.3), r() * 0.6);
  }
  const col = pick(r, 0.1);
  for (let i = 0; i < 6; i++) blade(k, -0.05, 0.2, 0, i * 1.05 + r() * 0.5, 0.12, 0.11 + r() * 0.05, 0.016, col, 0.2, 0.45);
}

function stalks(k: Kit, seed: number) {
  const r = rng(seed);
  k.paint('cloth', 0xffffff, 1, 0);
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283, len = 0.1 + r() * 0.14;
    blade(k, (r() - 0.5) * 0.12, (r() - 0.5) * 0.12, 0, a, len, len * (0.4 + r() * 0.6), 0.008 + r() * 0.006, pick(r, 0.45), r() * 0.7);
  }
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.283, len = 0.25 + r() * 0.25, lean = len * (0.1 + r() * 0.4), x = (r() - 0.5) * 0.1, z = (r() - 0.5) * 0.1, col = pick(r, 0.75);
    blade(k, x, z, 0, a, len, lean, 0.006, col, 0.6);
    for (let j = 1; j < 4; j++) {
      const f = j * 0.22, d = lean * f ** 1.5;
      blade(k, x + Math.cos(a) * d, z + Math.sin(a) * d, len * f + 0.01, a + j * 2.4, 0.1, 0.08, 0.01, LEAF[col === LEAF[0] || col === LEAF[1] ? 1 : 3], 0.5, 0.7);
    }
  }
}

export function registerTies(p: InfraPlan, kinds: Set<TieKind>, jointed: boolean) {
  let i = 0;
  for (const kind of kinds) registerLooks(p, kind, NEAR, ++i, (k, s, body) => buildTie(k, kind, s, body));
  p.proto('rail.stones', { reach: 20, build: (k) => stones(k, 5, 12) });
  p.proto('rail.weeds', { reach: 30, build: (k) => weeds(k, 3) });
  p.proto('rail.stalks', { reach: 26, build: (k) => stalks(k, 8) });
  if (jointed) p.proto('rail.joint', { reach: 40, build: (k) => jointBar(k, 4) });
}
