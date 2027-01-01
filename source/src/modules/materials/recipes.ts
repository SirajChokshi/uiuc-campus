import type { MaterialKey } from './api.ts';
import { Surf, bake, clamp, fbm, hashStr, hex, mix, mixc, smooth, type Baked, type Block, voronoi, type RGB } from './gen.ts';

export interface Recipe {
  size: [number, number];
  res: 0 | 1 | 2;
  bump?: number;
  draw(s: Surf): void;
}

const pal = (...c: number[]) => c.map(hex);
const pick = <T>(a: T[], t: number) => a[Math.min(a.length - 1, (t * a.length) | 0)];
const rep = (n: number, w = 1) => Array<number>(n).fill(w);
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const P = (s: Surf, v: number) => (v * s.n) / 512;

interface Masonry {
  rows: number;
  layout: (row: number) => { widths: number[]; offset: number; tags?: number[] };
  color: (b: Block) => RGB;
  mortar: RGB;
  joint: number;
  depth: number;
  bevel: number;
  chip?: number;
  rough?: number;
  mortarRough?: number;
  face?: (i: number, b: Block, u: number, v: number, e: number) => void;
  tilt?: number;
}

function masonry(s: Surf, o: Masonry) {
  const cache = new Map<number, RGB>(), half = o.joint / 2, aa = s.px * 0.6, chip = o.chip ?? 0, tilt = o.tilt ?? o.depth * 0.3;
  s.courses(o.rows, o.layout, (i, b, u, v, e0) => {
    let c = cache.get(b.id);
    if (!c) cache.set(b.id, (c = o.color(b)));
    const e = e0 - half + (chip ? (s.hi[i] * 0.6 + s.mid[i] * 0.5) * chip : 0);
    const face = smooth(-aa, aa, e), prof = smooth(-aa, o.bevel, e);
    s.col(i, o.mortar, 1 + s.fine[i] * 0.05 + s.mid[i] * 0.04);
    s.tint(i, c, face);
    s.h[i] = prof * (o.depth + (b.rnd[2] - 0.5) * tilt + ((u - 0.5) * (b.rnd[3] - 0.5) + (v - 0.5) * (b.rnd[1] - 0.5)) * tilt) + (1 - prof) * s.fine[i] * o.depth * 0.06;
    s.rough[i] = mix(o.mortarRough ?? 0.95, (o.rough ?? 0.85) + (b.rnd[3] - 0.5) * 0.08, face);
    if (face > 0.5 && o.face) o.face(i, b, u, v, e);
  });
}

const running = (n: number, shift = 0.5) => (row: number) => ({ widths: rep(n), offset: ((row * shift) % 1) / n });

function brick(colors: RGB[], mortar: RGB, bond: 'flemish' | 'running', dark: RGB, flash: number) {
  return (s: Surf) => {
    const units = 10;
    masonry(s, {
      rows: 30,
      layout: bond === 'flemish'
        ? (row) => ({ widths: Array.from({ length: 14 }, (_, k) => (k % 2 ? 1 : 2)), offset: row % 2 ? 1.5 / 21 : 0, tags: Array.from({ length: 14 }, (_, k) => k % 2) })
        : running(units),
      color: (b) => {
        const c = pick(colors, b.rnd[0]);
        const burn = b.tag ? 0.1 + b.rnd[1] * 0.35 : b.rnd[1] > 0.93 ? 0.4 : 0;
        return scale(mixc(c, dark, burn), 0.93 + b.rnd[2] * 0.14);
      },
      mortar, joint: 0.0095, depth: 0.006, bevel: 0.004, chip: 0.0009, rough: 0.86,
      face: (i, b, u, v, e) => {
        const x = i & s.mask, y = (i / s.n) | 0, j = s.idx(x + b.id * 37, y + b.id * 91);
        const fl = smooth(0.1, 1, b.rnd[3] > 0.5 ? u : 1 - u) * flash * b.rnd[4];
        s.tint(i, dark, fl * 0.6);
        const pit = s.cells2.f1[j] < 0.18 && s.cells2.id[j] > 0.7 ? 1 : 0;
        s.mul(i, 1 + s.mid[j] * 0.05 + s.hi[j] * 0.05 + s.grain[i] * 0.035 - pit * 0.15 + (v - 0.5) * 0.03 - (1 - smooth(0, 0.006, e)) * 0.06);
        s.h[i] += s.hi[j] * 0.0005 + s.fine[i] * 0.00025 + s.mid[j] * 0.0004 - pit * 0.0015;
        s.rough[i] += s.hi[j] * 0.03 - (b.tag ? 0.12 : 0);
      },
    });
    s.grime(0.16, hex(0x2e2622));
    s.aoRadius = 3; s.ao = 0.7; s.aoBake = 0.2;
  };
}

function grainAt(s: Surf, x: number, y: number, b: Block | null, rings = 40) {
  const ox = b ? b.rnd[4] * s.n : 0, oy = b ? b.rnd[5] * s.n : 0;
  const warp = s.at(s.lo2, x + ox, y + oy) * 1.2 + s.at(s.streak, x + ox, y + oy) * 0.25;
  const t = ((y + oy) / s.n) * rings + warp;
  const f = t - Math.floor(t), ring = (((Math.imul((((Math.floor(t) % rings) + rings) % rings) + 1, 0x9e3779b1) >>> 16) & 255) / 255);
  const fibre = s.at(s.streak2, x + ox, y * 2 + oy) * 0.45 + s.at(s.streak, x * 2 + ox, y * 2 + oy) * 0.3;
  return (smooth(0.3, 0.85, f) - smooth(0.85, 1, f)) * (0.25 + ring * 0.5) - 0.15 + fibre;
}

function randomWidths(s: Surf, n: number, spread: number) { return Array.from({ length: n }, () => 1 + (s.rand() - 0.5) * spread); }

function shingles(s: Surf, rows: number, layout: Masonry['layout'], colors: RGB[], thick: number, gap: number, rough: number, detail: (i: number, b: Block, u: number, v: number) => void) {
  s.courses(rows, layout, (i, b, u, v) => {
    const eu = Math.min(u, 1 - u) * b.w * s.w, c = pick(colors, b.rnd[0]);
    const slot = 1 - smooth(gap * 0.5, gap * 0.5 + s.px, eu);
    const lip = smooth(0, s.px * 1.5, v * b.h * s.d);
    s.h[i] = ((1 - v) * thick + (b.rnd[2] - 0.5) * thick * 0.3 + (u - 0.5) * (b.rnd[3] - 0.5) * thick * 0.4) * lip * (1 - slot * 0.8);
    s.col(i, c, (0.93 + b.rnd[1] * 0.14) * (1 - 0.22 * smooth(0.7, 1, v)) * (1 - slot * 0.5));
    s.rough[i] = rough + (b.rnd[3] - 0.5) * 0.1;
    detail(i, b, u, v);
  });
}

function seamRoof(s: Surf, pans: number, color: (s: Surf, i: number, b: Block, u: number, v: number) => void) {
  const pw = s.w / pans;
  s.courses(1, () => ({ widths: rep(pans), offset: 0.5 / pans }), (i, b, u, v) => {
    const e = Math.min(u, 1 - u) * pw, seam = 1 - smooth(0.008, 0.016, e);
    s.h[i] = seam * 0.03 + s.lo[i] * 0.0015 + Math.sin(u * Math.PI) * 0.002;
    color(s, i, b, u, v);
    s.mul(i, 1 - 0.25 * (1 - smooth(0.014, 0.05, e)) * (1 - seam));
  });
  s.aoRadius = 4;
}

export const RECIPES: Record<MaterialKey, Recipe> = {
  asphalt: { size: [3, 3], res: 2, draw(s) {
    const base = hex(0x55534f), light = hex(0x8c8880), c = voronoi(s.n, s.n >= 512 ? 192 : s.n / 4, 501);
    s.each((i) => {
      const stone = smooth(0.02, 0.35, c.edge[i]), id = c.id[i];
      s.col(i, base, 0.86 + 0.16 * stone + (id - 0.5) * 0.22 + s.lo[i] * 0.035 + s.mid[i] * 0.035 + s.grain[i] * 0.06);
      if (id > 0.8) s.tint(i, light, stone * (id - 0.8) * 2.5);
      s.h[i] = stone * 0.0012 * (0.5 + id) + s.fine[i] * 0.0004 + s.mid[i] * 0.0006 + s.lo[i] * 0.0015;
      s.rough[i] = 0.9 - stone * 0.08 * id + s.mid[i] * 0.03;
    });
    for (let k = 0; k < 2; k++) s.crack(s.rand() * s.n, s.rand() * s.n, s.rand() * 6.28, P(s, 160 + s.rand() * 160), 0.003, 0.4, P(s, 0.8), 0.5);
    s.grime(0.14, hex(0x35332f), -0.05);
    s.aoRadius = 2; s.ao = 1.2;
  } },

  concrete: { size: [3, 3], res: 1, draw(s) {
    const base = hex(0xa29e95);
    s.each((i, x, y) => {
      const pore = s.cells2.f1[i] < 0.16 && s.cells2.id[i] > 0.82 ? 1 : 0;
      const form = s.at(s.streak, x, y) * 0.015;
      s.col(i, base, 1 + s.lo[i] * 0.035 + s.mid[i] * 0.025 + s.hi[i] * 0.02 + s.grain[i] * 0.03 + form - pore * 0.22);
      s.tint(i, hex(0x8f8a80), smooth(0.5, 2, s.lo2[i]) * 0.3);
      s.h[i] = s.mid[i] * 0.0004 + s.hi[i] * 0.0003 + s.fine[i] * 0.0002 - pore * 0.003;
      s.rough[i] = 0.82 + s.mid[i] * 0.04 + s.lo[i] * 0.03;
    });
    s.grime(0.14, hex(0x5a554c));
    s.aoRadius = 3; s.ao = 0.8;
  } },

  sidewalk: { size: [3.048, 3.048], res: 2, draw(s) {
    const base = hex(0xa6a196);
    masonry(s, {
      rows: 2, layout: running(2, 0), color: (b) => scale(mixc(base, hex(0x9d998f), b.rnd[0]), 0.97 + b.rnd[1] * 0.06),
      mortar: hex(0x6a665e), joint: 0.01, depth: 0.007, bevel: 0.012, rough: 0.88, tilt: 0.003,
      face: (i, b, u, v, e) => {
        const broom = smooth(0.03, 0.06, e), br = (s.streak2[i] * 0.6 + s.fine[i] * 0.6) * broom;
        s.mul(i, 1 + s.lo[i] * 0.035 + s.mid[i] * 0.03 + s.grain[i] * 0.04 + br * 0.012 + (1 - broom) * 0.025);
        s.h[i] += br * 0.0003 + s.fine[i] * 0.00025 + s.mid[i] * 0.0004;
        s.rough[i] -= (1 - broom) * 0.1;
      },
    });
    s.crack(s.n * 0.02, s.n * 0.3, 0.5, P(s, 110), 0.003, 0.35, P(s, 0.7), 0.6);
    s.grime(0.14, hex(0x625d54));
    s.aoRadius = 3; s.ao = 0.7;
  } },

  pavers: { size: [1.6, 1.6], res: 2, draw(s) {
    const colors = pal(0x84503f, 0x7c4b3c, 0x8a5643, 0x784a3c, 0x825446, 0x74483a), sand = hex(0x6a5f55), U = 16, n = s.n;
    s.each((i, x, y) => {
      const fx = ((x + 0.5) / n) * U, fy = ((y + 0.5) / n) * U, cx = Math.floor(fx), cy = Math.floor(fy);
      const k = (cx + cy) & 3;
      let ox = cx, oy = cy, w = 2, h = 1;
      if (k === 1) ox = cx - 1;
      else if (k >= 2) { w = 1; h = 2; if (k === 3) oy = cy - 1; }
      const u = (fx - ox) / w, v = (fy - oy) / h, id = (((ox + U) % U) * 31 + ((oy + U) % U) * 17) * 2654435761;
      const r1 = ((Math.imul(id, 1597334677) >>> 8) & 1023) / 1024, r2 = ((Math.imul(id ^ 0x5bd1e995, 3812015801) >>> 8) & 1023) / 1024;
      const e = Math.min(Math.min(u, 1 - u) * w, Math.min(v, 1 - v) * h) * 0.1 - 0.003 + s.hi[i] * 0.0006;
      const face = smooth(-s.px * 0.5, s.px * 0.5, e), prof = smooth(0, 0.006, e);
      s.col(i, sand, 1 + s.grain[i] * 0.08);
      s.tint(i, colors[(r1 * colors.length) | 0], face, 0.94 + r2 * 0.12 + s.mid[i] * 0.04 + s.grain[i] * 0.04 + s.lo[i] * 0.04);
      s.h[i] = prof * (0.005 + r2 * 0.0015) + s.hi[i] * 0.0003 + s.fine[i] * 0.0002;
      s.rough[i] = mix(0.97, 0.8 + r1 * 0.08, face);
    });
    s.grime(0.18, hex(0x3a302a));
    s.aoRadius = 3;
  } },

  gravel: { size: [1.2, 1.2], res: 1, bump: 0.7, draw(s) {
    const colors = pal(0x948e84, 0x88837a, 0x9e978b, 0x827c74, 0x968b7c, 0xa39d93);
    s.fill(hex(0x6a645b), 0.95);
    s.each((i) => { s.mul(i, 1 + s.hi[i] * 0.1); s.h[i] = -0.006 + s.fine[i] * 0.001; });
    for (let k = 0; k < 6000; k++) {
      const r = P(s, 2.5 + s.rand() * 3.5);
      s.pebble(s.rand() * s.n, s.rand() * s.n, r, r * (0.6 + s.rand() * 0.4), s.rand() * 6.28, scale(pick(colors, s.rand()), 0.93 + s.rand() * 0.14), -0.008 + s.rand() * 0.006, 0.004 + s.rand() * 0.004, 0.8 + s.rand() * 0.15, 2.6, 0.18);
    }
    s.ao = 0.7; s.aoRadius = 3; s.aoBake = 0.3;
  } },

  dirt: { size: [3, 3], res: 1, bump: 0.8, draw(s) {
    const a = hex(0x5a4634), b = hex(0x6f5a44);
    s.each((i) => {
      const clod = smooth(0, 0.5, s.cells.edge[i]) * smooth(-0.5, 1, s.mid2[i]);
      s.col(i, mixc(a, b, clamp(0.5 + s.lo[i] * 0.3 + s.mid[i] * 0.2)), 1 + s.hi[i] * 0.08 + s.grain[i] * 0.08);
      s.h[i] = s.lo[i] * 0.005 + s.mid[i] * 0.003 + s.hi[i] * 0.0015 + s.fine[i] * 0.0008 + clod * 0.004;
      s.rough[i] = 0.95;
    });
    for (let k = 0; k < 500; k++) {
      const x = s.rand() * s.n, y = s.rand() * s.n, r = P(s, 1 + s.rand() * 2.5), stone = s.rand() < 0.3;
      s.pebble(x, y, r, r * 0.8, s.rand() * 6, stone ? hex(0x8a8174) : scale(b, 0.8 + s.rand() * 0.3), s.h[s.idx(x | 0, y | 0)] - 0.002, 0.006, 0.9);
    }
    s.ao = 1.2; s.aoBake = 0.4;
  } },

  grass: { size: [2, 2], res: 2, bump: 0.6, draw(s) {
    const greens = pal(0x53692f, 0x5a7032, 0x4d622d, 0x607337, 0x576c31, 0x66763c), dry = hex(0x7f7a50);
    s.fill(hex(0x3c4a24), 0.95);
    s.each((i) => { s.h[i] = -0.02; s.mul(i, 1 + s.hi[i] * 0.2); });
    for (let k = 0; k < 16000; k++) {
      const x = s.rand() * s.n, y = s.rand() * s.n, i = s.idx(x | 0, y | 0);
      let c = scale(pick(greens, s.rand()), 0.9 + s.rand() * 0.2 + s.lo[i] * 0.04 + s.mid[i] * 0.04);
      if (s.rand() < 0.06 + smooth(0.8, 2, s.lo2[i]) * 0.2) c = mixc(c, dry, 0.7);
      const z = -0.015 + s.rand() * 0.02 + s.mid[i] * 0.004;
      s.stroke(x, y, s.rand() * 6.28, P(s, 8 + s.rand() * 12), P(s, 1.6 + s.rand()), (s.rand() - 0.5) * 1.2, c, z, z + 0.008, 0.75 + s.rand() * 0.15, 0.8, 1.1);
    }
    s.ao = 0.8; s.aoRadius = 3; s.aoBake = 0.3;
  } },

  mulch: { size: [1.5, 1.5], res: 1, bump: 0.6, draw(s) {
    const colors = pal(0x5a4030, 0x634734, 0x51392b, 0x6c503b, 0x5e4636, 0x553e30);
    s.fill(hex(0x33261d), 0.95);
    s.h.fill(-0.02);
    for (let k = 0; k < 4200; k++) {
      const z = -0.015 + s.rand() * 0.02;
      s.stroke(s.rand() * s.n, s.rand() * s.n, s.rand() * 6.28, P(s, 10 + s.rand() * 22), P(s, 3 + s.rand() * 5), (s.rand() - 0.5) * 0.5, scale(pick(colors, s.rand()), 0.88 + s.rand() * 0.24), z, z + (s.rand() - 0.3) * 0.008, 0.92, 0.85, 1.05, true);
    }
    s.each((i) => { s.mul(i, 1 + s.fine[i] * 0.1 + s.hi[i] * 0.06); s.h[i] += s.fine[i] * 0.0006; });
    s.ao = 0.8; s.aoRadius = 4; s.aoBake = 0.35;
  } },

  sand: { size: [3, 3], res: 1, draw(s) {
    const base = hex(0xb9a684);
    s.each((i, x, y) => {
      const rip = Math.sin(((y / s.n) * 18 + (x / s.n) * 4 + s.lo[i] * 0.6) * Math.PI * 2);
      s.col(i, base, 1 + s.lo[i] * 0.04 + s.mid[i] * 0.03 + s.grain[i] * 0.06 + s.fine[i] * 0.03 + rip * 0.015);
      s.h[i] = rip * 0.0012 + s.lo[i] * 0.004 + s.mid[i] * 0.0008 + s.fine[i] * 0.0004 + s.grain[i] * 0.0002;
      s.rough[i] = 0.95;
    });
    s.ao = 0.8;
  } },

  water: { size: [6, 6], res: 1, draw(s) {
    const base = hex(0x34433a), w1 = fbm(s.n, 6, 5, 301, 10, 0.55);
    s.each((i, x, y) => {
      const v = s.at(w1, x + s.lo[i] * P(s, 20), y + s.lo2[i] * P(s, 20));
      s.col(i, base, 1 + s.lo[i] * 0.05);
      s.h[i] = (0.6 - Math.sqrt(v * v + 0.05)) * 0.008 + s.mid[i] * 0.002;
      s.rough[i] = 0.06;
    });
    s.ao = 0;
  } },

  snow: { size: [3, 3], res: 1, draw(s) {
    const base = hex(0xe6eaef);
    s.each((i) => {
      s.col(i, base, 0.98 + s.lo[i] * 0.015 + s.grain[i] * 0.012);
      s.h[i] = s.lo[i] * 0.008 + s.mid[i] * 0.0015 + s.hi[i] * 0.0005 + s.fine[i] * 0.0003;
      s.rough[i] = s.grain[i] > 2.2 ? 0.25 : 0.75 + s.mid[i] * 0.05;
    });
    s.ao = 0.5; s.aoBake = 0.15;
  } },


  brick_red: { size: [2.1336, 2.032], res: 2, draw: brick(pal(0x8a4634, 0x934c37, 0x834231, 0x98523b, 0x874a3a, 0x7e3f30, 0x8f4f3d), hex(0xa69c8d), 'flemish', hex(0x55332c), 0.6) },
  brick_brown: { size: [2.032, 2.032], res: 2, draw: brick(pal(0x6e4e3e, 0x765443, 0x694a3b, 0x7a5a47, 0x6c4c40, 0x72513d), hex(0x958e83), 'running', hex(0x46352e), 0.5) },
  brick_tan: { size: [2.032, 2.032], res: 2, draw: brick(pal(0xb39a7a, 0xbaa080, 0xae9475, 0xbda484, 0xb0987c, 0xab9173), hex(0xb0a898), 'running', hex(0x8f745e), 0.4) },

  limestone: { size: [3.6, 3.6], res: 2, draw(s) {
    const colors = pal(0xcfc4ab, 0xc8bda4, 0xd4cab2, 0xc4bba6, 0xcbbfa3);
    masonry(s, {
      rows: 8, layout: running(4), color: (b) => scale(pick(colors, b.rnd[0]), 0.97 + b.rnd[1] * 0.06),
      mortar: hex(0xa89f8c), joint: 0.008, depth: 0.006, bevel: 0.006, rough: 0.8, chip: 0.0008, tilt: 0.002,
      face: (i, b, u, v) => {
        const j = s.idx((i & s.mask) + b.id * 53, ((i / s.n) | 0) + b.id * 29);
        const shell = s.cells2.f1[j] < 0.2 && s.cells2.id[j] > 0.6 ? 1 : 0;
        s.mul(i, 1 + s.mid[j] * 0.025 + s.streak[j] * 0.018 + s.fine[i] * 0.02 + s.grain[i] * 0.02 - shell * 0.06);
        s.tint(i, hex(0xb0a690), smooth(0.6, 2, s.lo[j]) * 0.25);
        s.h[i] += s.fine[i] * 0.0003 + s.mid[j] * 0.0004 - shell * 0.001;
      },
    });
    s.grime(0.14, hex(0x6e665a));
    s.aoRadius = 3;
  } },

  sandstone: { size: [3, 3], res: 2, draw(s) {
    const colors = pal(0x97806c, 0x8f7866, 0x9e8772, 0x937c69, 0x8a7464, 0x9a8470);
    const rows = Array.from({ length: 8 }, () => ({ widths: randomWidths(s, 4 + ((s.rand() * 2) | 0), 0.9), offset: s.rand() }));
    masonry(s, {
      rows: 8, layout: (r) => rows[r], color: (b) => scale(mixc(pick(colors, b.rnd[0]), hex(0x8a847c), b.rnd[3] * 0.35), 0.93 + b.rnd[1] * 0.14),
      mortar: hex(0x8f8578), joint: 0.016, depth: 0.01, bevel: 0.03, chip: 0.003, rough: 0.9, tilt: 0.006,
      face: (i, b, u, v, e) => {
        const j = s.idx((i & s.mask) + b.id * 71, ((i / s.n) | 0) + b.id * 43), rock = smooth(0, 0.06, e);
        const facet = s.mid[j] * 0.6 + Math.abs(s.mid2[j]) * 0.5 + Math.abs(s.hi[j]) * 0.4 + s.streak[j] * 0.25;
        s.h[i] += rock * (facet * 0.007 + s.fine[i] * 0.0007);
        s.mul(i, 1 + s.streak[j] * 0.04 + s.mid[j] * 0.04 + s.grain[i] * 0.05);
      },
    });
    s.grime(0.14, hex(0x463c33));
    s.ao = 0.8; s.aoBake = 0.3;
  } },

  granite: { size: [2.4, 2.4], res: 1, draw(s) {
    const base = hex(0x8d8986), feld = hex(0x9c918b), mica = hex(0x3a3838), quartz = hex(0xb8b5b0), c = voronoi(s.n, s.n / 4, 502);
    masonry(s, {
      rows: 4, layout: running(2), color: (b) => scale(base, 0.97 + b.rnd[0] * 0.06),
      mortar: hex(0x55524f), joint: 0.008, depth: 0.004, bevel: 0.004, rough: 0.35, tilt: 0.001,
      face: (i, b) => {
        const id = c.id[i];
        s.tint(i, id < 0.3 ? feld : id < 0.5 ? quartz : id < 0.66 ? mica : base, 0.55);
        s.mul(i, 1 + s.grain[i] * 0.05 + s.mid[i] * 0.02);
        s.rough[i] += s.mid[i] * 0.04;
      },
    });
    s.aoRadius = 2; s.ao = 0.7;
  } },

  stucco: { size: [2, 2], res: 1, draw(s) {
    const base = hex(0xd2c8b4);
    s.each((i, x, y) => {
      const trowel = s.at(s.mid, x + s.lo[i] * P(s, 30), y + s.lo2[i] * P(s, 30));
      s.col(i, base, 1 + s.lo[i] * 0.025 + trowel * 0.02 + s.grain[i] * 0.025);
      s.h[i] = smooth(-0.5, 1, trowel) * 0.0015 + s.hi[i] * 0.0006 + s.fine[i] * 0.0005;
      s.rough[i] = 0.9 + s.hi[i] * 0.03;
    });
    s.grime(0.12, hex(0x7a7060));
    s.aoRadius = 3; s.ao = 1.2;
  } },

  siding: { size: [2.4, 2.4], res: 1, draw(s) {
    const base = hex(0xd6d2c6), rows = 16;
    s.courses(rows, () => ({ widths: [1], offset: s.rand() }), (i, b, u, v) => {
      const eu = Math.min(u, 1 - u) * s.w, butt = 1 - smooth(0.001, 0.004, eu);
      const lip = smooth(0, 0.06, v);
      s.h[i] = (1 - v) * 0.01 * lip + s.streak2[i] * 0.00015 - butt * 0.004;
      s.col(i, base, (0.98 + b.rnd[0] * 0.04) * (1 - 0.18 * smooth(0.8, 1, v)) * (1 - butt * 0.15) + s.streak2[i] * 0.01 + s.lo[i] * 0.015);
      s.tint(i, hex(0x8a8272), (1 - smooth(0, 0.25, v)) * 0.1);
      s.rough[i] = 0.55 + s.mid[i] * 0.04;
    });
    s.grime(0.08, hex(0x7a7262));
    s.aoRadius = 4; s.ao = 0.6;
  } },

  metal_panel: { size: [3, 3], res: 1, draw(s) {
    const base = hex(0xa9adb0);
    masonry(s, {
      rows: 2, layout: running(3, 0), color: (b) => scale(base, 0.98 + b.rnd[0] * 0.04),
      mortar: hex(0x2a2c2e), joint: 0.016, depth: 0.015, bevel: 0.005, rough: 0.38, tilt: 0.004,
      face: (i) => {
        s.metal[i] = 0.6;
        s.mul(i, 1 + s.lo[i] * 0.015 + s.grain[i] * 0.01);
        s.h[i] += s.lo[i] * 0.0012;
        s.rough[i] += s.mid[i] * 0.015 + s.lo2[i] * 0.015;
      },
    });
    s.grime(0.08, hex(0x5a5852), 0.2);
    s.aoRadius = 3;
  } },

  terracotta: { size: [2.4, 2.4], res: 1, draw(s) {
    const colors = pal(0xc4a584, 0xc0a07f, 0xc8a988, 0xbfa182);
    masonry(s, {
      rows: 8, layout: running(4), color: (b) => scale(pick(colors, b.rnd[0]), 0.97 + b.rnd[1] * 0.06),
      mortar: hex(0x9a8c7a), joint: 0.008, depth: 0.006, bevel: 0.008, rough: 0.4, tilt: 0.002,
      face: (i, b, u, v, e) => {
        const pool = smooth(0, 0.05, e);
        s.h[i] += pool * 0.002 + s.mid[i] * 0.0004;
        s.mul(i, 1.04 - pool * 0.06 + s.mid[i] * 0.03 + s.lo[i] * 0.03 + s.fine[i] * 0.012);
        s.rough[i] += s.mid[i] * 0.05;
      },
    });
    s.grime(0.14, hex(0x5e5040), 0.3);
    s.aoRadius = 3;
  } },

  glass: { size: [3, 3], res: 0, draw(s) {
    s.each((i) => {
      s.col(i, hex(0x56666c), 1 + s.lo[i] * 0.03);
      s.h[i] = s.lo[i] * 0.0015;
      s.rough[i] = 0.05 + smooth(0.8, 2.2, s.mid[i] + s.lo2[i] * 0.5) * 0.08;
      s.metal[i] = 0.7;
    });
    s.ao = 0;
  } },
  glass_dark: { size: [3, 3], res: 0, draw(s) {
    s.each((i) => {
      s.col(i, hex(0x2c3338), 1 + s.lo[i] * 0.04);
      s.h[i] = s.lo[i] * 0.0015;
      s.rough[i] = 0.07 + smooth(0.8, 2.2, s.mid[i] + s.lo2[i] * 0.5) * 0.08;
      s.metal[i] = 0.7;
    });
    s.ao = 0;
  } },

  roof_slate: { size: [2.4, 2.4], res: 2, draw(s) {
    const colors = pal(0x4f5853, 0x4b5450, 0x545c56, 0x49514f, 0x515752, 0x585d57, 0x4e5153);
    const rows = Array.from({ length: 12 }, (_, r) => ({ widths: randomWidths(s, 9, 0.4), offset: (r % 2) * 0.055 + s.rand() * 0.02 }));
    shingles(s, 12, (r) => rows[r], colors, 0.01, 0.006, 0.62, (i, b) => {
      const j = s.idx((i & s.mask) + b.id * 41, ((i / s.n) | 0) + b.id * 17);
      s.mul(i, 1 + s.mid[j] * 0.05 + s.streak[j] * 0.03 + s.grain[i] * 0.03);
      s.h[i] += s.mid[j] * 0.0006 + s.hi[j] * 0.0003;
      s.rough[i] += s.mid[j] * 0.05;
    });
    s.grime(0.15, hex(0x3a3a30));
    s.aoRadius = 3;
  } },

  roof_shingle: { size: [2.4, 2.4], res: 1, draw(s) {
    const colors = pal(0x55524f, 0x5a5653, 0x504e4c, 0x5d5954, 0x575451);
    const rows = Array.from({ length: 17 }, () => ({ widths: randomWidths(s, 12, 1), offset: s.rand() }));
    shingles(s, 17, (r) => rows[r], colors, 0.005, 0.004, 0.92, (i, b, u, v) => {
      s.mul(i, 1 + s.grain[i] * 0.12 + s.fine[i] * 0.08 - (v < 0.12 && b.rnd[4] > 0.4 ? 0.25 : 0));
      s.h[i] += s.fine[i] * 0.0005 + (b.rnd[4] > 0.5 ? 0.002 : 0);
    });
    s.grime(0.15, hex(0x2e2c28));
    s.aoRadius = 2;
  } },

  roof_membrane: { size: [6, 6], res: 1, draw(s) {
    const base = hex(0x9a9a96);
    s.each((i, x) => {
      const t = ((x / s.n) * 2) % 1, seam = 1 - smooth(0.004, 0.01, Math.abs(t - 0.5));
      s.col(i, base, 1 + s.lo[i] * 0.05 + s.mid[i] * 0.03 + s.grain[i] * 0.02 - seam * 0.08);
      s.h[i] = seam * 0.003 + s.lo[i] * 0.01 + Math.abs(s.mid[i]) * 0.002 + s.fine[i] * 0.0004;
      s.rough[i] = 0.7 + s.lo2[i] * 0.06;
    });
    s.grime(0.22, hex(0x5c5953), 0.3);
    s.ao = 0.6;
  } },

  roof_metal: { size: [2.4, 2.4], res: 1, draw(s) {
    seamRoof(s, 6, (s, i, b) => {
      s.col(i, hex(0x7d8387), 0.97 + b.rnd[0] * 0.06 + s.lo[i] * 0.02 + s.grain[i] * 0.01);
      s.metal[i] = 0.7; s.rough[i] = 0.4 + s.mid[i] * 0.04 + b.rnd[1] * 0.05;
    });
    s.grime(0.12, hex(0x4a4640), 0.4);
  } },

  roof_copper: { size: [2.4, 2.4], res: 1, draw(s) {
    const patina = hex(0x6c9484), light = hex(0x84a898), dark = hex(0x52705f), bare = hex(0x6e5440);
    seamRoof(s, 5, (s, i, b, u, v) => {
      const x = i & s.mask, y = (i / s.n) | 0, run = s.streak[s.idx(y, x + b.id * 50)];
      const cross = ((v * 2 + b.rnd[0]) % 1), lap = 1 - smooth(0, 0.006, Math.abs(cross - 0.5));
      s.col(i, mixc(patina, light, clamp(0.4 + run * 0.3 + s.mid[i] * 0.2 + (b.rnd[1] - 0.5) * 0.5)), 1 + s.grain[i] * 0.03);
      s.tint(i, dark, smooth(0.5, 2, -run + s.lo[i] * 0.5) * 0.6);
      const worn = smooth(1.4, 2.4, s.lo2[i] + s.hi[i] * 0.3);
      s.tint(i, bare, worn * 0.6);
      s.metal[i] = 0.1 + worn * 0.6; s.rough[i] = 0.65 - worn * 0.25 + s.hi[i] * 0.04;
      s.h[i] += lap * 0.004 + s.fine[i] * 0.0002; s.mul(i, 1 - lap * 0.2);
    });
  } },

  wood: { size: [1.2, 1.2], res: 1, draw(s) {
    const a = hex(0x8a6240), b = hex(0x5e3f28);
    s.each((i, x, y) => {
      const g = grainAt(s, x, y, null, 48);
      s.col(i, mixc(a, b, clamp(0.3 + g * 0.32)), 1 + s.lo[i] * 0.05 + s.grain[i] * 0.02);
      s.h[i] = -g * 0.0003; s.rough[i] = 0.55 + g * 0.06;
    });
    s.ao = 0.5;
  } },

  bark: { size: [1, 1], res: 1, draw(s) {
    const ridge = fbm(s.n, 14, 4, 401, 3, 0.55), a = hex(0x5c5248), b = hex(0x2e2823), lichen = hex(0x7d8468);
    s.each((i, x, y) => {
      const v = s.at(ridge, x + s.mid[i] * P(s, 4), y), f = smooth(0.1, 0.9, Math.abs(v) * 1.1 + s.hi[i] * 0.15);
      s.col(i, mixc(b, a, f), 1 + s.fine[i] * 0.1 + s.mid2[i] * 0.06);
      s.tint(i, lichen, smooth(1.2, 2, s.lo[i] + s.hi[i] * 0.4) * f * 0.5);
      s.h[i] = f * 0.015 + s.hi[i] * 0.0015 + s.fine[i] * 0.0006; s.rough[i] = 0.92;
    });
    s.ao = 1; s.aoBake = 0.5;
  } },

  steel: { size: [1, 1], res: 0, draw(s) {
    s.each((i) => {
      s.col(i, hex(0xb4b6b8), 1 + s.streak2[i] * 0.012 + s.lo[i] * 0.015);
      s.metal[i] = 1; s.rough[i] = 0.36 + s.streak2[i] * 0.012 + s.mid[i] * 0.012 + s.lo2[i] * 0.015;
      s.h[i] = s.streak2[i] * 0.00003;
    });
    s.ao = 0;
  } },

  paint: { size: [1, 1], res: 0, draw(s) {
    s.each((i) => {
      s.col(i, hex(0xe4e4e2), 1 + s.lo[i] * 0.006);
      s.rough[i] = 0.35 + s.mid[i] * 0.02 + s.lo[i] * 0.02; s.h[i] = s.hi[i] * 0.00004;
    });
    s.ao = 0;
  } },

  fabric: { size: [0.4, 0.4], res: 1, draw(s) {
    const T = s.n / 4;
    s.each((i, x, y) => {
      const fx = ((x + 0.5) / s.n) * T, fy = ((y + 0.5) / s.n) * T, over = (Math.floor(fx) + Math.floor(fy)) & 1;
      const w = Math.sin((over ? fx : fy) * Math.PI) ** 2 * 0.6 + Math.sin((over ? fy : fx) * Math.PI) ** 2 * 0.4;
      s.col(i, hex(0xa8a49c), 0.93 + w * 0.1 + s.mid[i] * 0.015 + s.grain[i] * 0.03);
      s.h[i] = w * 0.0004 + s.lo[i] * 0.0005; s.rough[i] = 0.95;
    });
    s.ao = 0.5; s.aoRadius = 4;
  } },

  floor_wood: { size: [2.4, 2.4], res: 2, draw(s) {
    const colors = pal(0xa47b52, 0x9e754c, 0xaa8158, 0xa1784f, 0x9a724a);
    const rows = Array.from({ length: 24 }, () => ({ widths: randomWidths(s, 2 + ((s.rand() * 2) | 0), 0.8), offset: s.rand() }));
    masonry(s, {
      rows: 24, layout: (r) => rows[r], color: (b) => scale(pick(colors, b.rnd[0]), 0.95 + b.rnd[1] * 0.1),
      mortar: hex(0x3a2818), joint: 0.002, depth: 0.0015, bevel: 0.003, rough: 0.38, tilt: 0.0005,
      face: (i, b) => {
        const g = grainAt(s, i & s.mask, (i / s.n) | 0, b, 90);
        s.mul(i, 1 - g * 0.1 + s.grain[i] * 0.015);
        s.h[i] -= g * 0.0001; s.rough[i] += g * 0.03 + s.lo[i] * 0.04;
      },
    });
    s.aoRadius = 2; s.ao = 0.6;
  } },

  floor_tile: { size: [2.4, 2.4], res: 1, draw(s) {
    const base = hex(0xc9c4ba);
    masonry(s, {
      rows: 4, layout: running(4, 0), color: (b) => scale(base, 0.97 + b.rnd[0] * 0.06),
      mortar: hex(0x7a756c), joint: 0.005, depth: 0.002, bevel: 0.003, rough: 0.35, tilt: 0.0008,
      face: (i, b) => {
        const j = s.idx((i & s.mask) + b.id * 97, ((i / s.n) | 0) + b.id * 61);
        s.mul(i, 1 + s.mid[j] * 0.02 + s.fine[i] * 0.015 + s.lo[j] * 0.015);
        s.rough[i] += s.lo[i] * 0.04;
      },
    });
    s.aoRadius = 2; s.ao = 0.6;
  } },

  floor_carpet: { size: [2, 2], res: 1, draw(s) {
    const base = hex(0x5f6468);
    s.courses(4, () => ({ widths: rep(4), offset: 0 }), (i, b, u, v, e) => {
      const x = i & s.mask, y = (i / s.n) | 0, q = (b.row + b.col) & 1, st = s.streak2[q ? s.idx(y, x) : i];
      s.col(i, base, 1 + st * 0.04 + s.grain[i] * 0.08 + s.fine[i] * 0.06 + (q ? 0.025 : -0.015) - (1 - smooth(0, 0.004, e)) * 0.12);
      s.h[i] = s.fine[i] * 0.0006 + st * 0.0004; s.rough[i] = 1;
    });
    s.ao = 0.5;
  } },

  floor_terrazzo: { size: [1.2, 1.2], res: 1, draw(s) {
    const chips = pal(0xe4e0d8, 0x9a958e, 0x6a6560, 0xb8a48e, 0xaeaaa2, 0x8c7e70, 0xd8d0c2, 0xe0dcd4);
    s.fill(hex(0xc8c2b6), 0.22);
    s.each((i) => s.mul(i, 1 + s.grain[i] * 0.02 + s.lo[i] * 0.015));
    s.h.fill(-0.01);
    for (let k = 0; k < 9000; k++) {
      const r = P(s, 1.2 + s.rand() ** 3 * 5);
      s.pebble(s.rand() * s.n, s.rand() * s.n, r, r * (0.5 + s.rand() * 0.5), s.rand() * 6.28, pick(chips, s.rand()), -0.005, 0.0001, 0.2, 3, 0.25);
    }
    s.each((i, x, y) => {
      const strip = x < Math.max(1, P(s, 1.5)) || y < Math.max(1, P(s, 1.5));
      s.h[i] = s.lo[i] * 0.0002; s.rough[i] += s.lo2[i] * 0.04;
      if (strip) { s.col(i, hex(0xa88a50)); s.metal[i] = 1; s.rough[i] = 0.35; }
    });
    s.ao = 0;
  } },

  wall_paint: { size: [2, 2], res: 0, draw(s) {
    s.each((i) => {
      s.col(i, hex(0xdcd8ce), 1 + s.lo[i] * 0.008 + s.grain[i] * 0.006);
      s.h[i] = s.hi[i] * 0.00015 + s.fine[i] * 0.0001; s.rough[i] = 0.7 + s.mid[i] * 0.03;
    });
    s.ao = 0;
  } },

  ceiling_tile: { size: [2.44, 2.44], res: 1, draw(s) {
    const base = hex(0xdcdad4);
    s.courses(4, () => ({ widths: rep(4), offset: 0 }), (i, b, u, v, e) => {
      const grid = 1 - smooth(0.011, 0.014, e), fiss = s.cells2.f1[i] < 0.25 && s.cells2.id[i] > 0.5 ? 1 : 0;
      const worm = (1 - smooth(0.02, 0.08, Math.abs(s.hi[i]))) * smooth(0, 1, s.mid[i]);
      s.col(i, base, 1 + s.grain[i] * 0.015 + s.lo[i] * 0.01 - (fiss * 0.15 + worm * 0.12) * (1 - grid));
      s.tint(i, hex(0xe6e6e4), grid);
      s.h[i] = grid * 0.004 - (fiss + worm) * 0.001 * (1 - grid);
      s.rough[i] = mix(0.95, 0.5, grid);
    });
    s.aoRadius = 2; s.ao = 0.6;
  } },
};

export function generate(key: MaterialKey, size: number): Baked {
  const r = RECIPES[key], s = new Surf(size, r.size[0], r.size[1], hashStr(key));
  r.draw(s);
  return bake(s, r.bump ?? 1);
}
