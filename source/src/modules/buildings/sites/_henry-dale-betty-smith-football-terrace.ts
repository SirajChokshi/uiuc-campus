import type { P3, SiteKit, Surf, XZ } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import type { Brush } from '../realism/mf-parts-core.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { SURF } from './_api.ts';
import { boulder, cube, glow, hash, host, level, mesh, metal, paint, patch, ribbon, world } from './_henry-dale-betty-smith-football-kit.ts';

const Y = 5.8, G = 6.2;
const STEEL = metal(0xa4a7aa), DARK = metal(0x2c2e31), WHITE = paint(0xe4e1da), LAMP = glow(0xffd9a8);

function blk(g: Brush, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, under = false) {
  level(g, x0, z0, x1, z1, y1);
  g.quad([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1, 0.85, 1);
  g.quad([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0], 0, 0, -1, 0.85, 1);
  g.quad([x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], -1, 0, 0, 0.85, 1);
  g.quad([x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0], 1, 0, 0, 0.85, 1);
  if (under) level(g, x0, z0, x1, z1, y0, -1, 0.8);
}

export function pavers(g: Brush, sf: Surf, x0: number, z0: number, x1: number, z1: number, y: number, size: number) {
  g.use(sf); level(g, x0, z0, x1, z1, y);
  if (!g.hi) return;
  const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const v = hash(i + Math.round(x0), j, 31);
    if (v > (g.close ? 0.55 : 0.8)) { g.use(sf, v > 0.9 ? 0.93 : v > 0.72 ? 1.04 : 0.97); level(g, x0 + i * dx, z0 + j * dz, x0 + (i + 1) * dx, z0 + (j + 1) * dz, y + 0.005); }
  }
  if (!g.close) return;
  g.use(paint(sf.c), 0.78);
  for (let i = 1; i < nx; i++) level(g, x0 + i * dx - 0.008, z0, x0 + i * dx + 0.008, z1, y + 0.01);
  for (let j = 1; j < nz; j++) level(g, x0, z0 + j * dz - 0.008, x1, z0 + j * dz + 0.008, y + 0.01);
}

const X0 = -599, BAY = 7.5, Z0 = 825.5, Z1 = 834, TOP = Y + 3.5;

function pergola(g: Brush) {
  g.use(STEEL);
  blk(g, X0 - 0.6, Z0 - 0.14, X0 + 4 * BAY + 0.6, Z0 + 0.14, TOP, TOP + 0.5, true);
  blk(g, X0 - 0.6, Z1 - 0.25, X0 + 4 * BAY + 0.6, Z1, TOP, TOP + 0.5, true);
  for (let i = 0; i <= 4; i++) {
    const x = X0 + i * BAY;
    g.use(STEEL);
    blk(g, x - 0.14, Z0 + 0.14, x + 0.14, Z1 - 0.25, TOP, TOP + 0.5, true);
    blk(g, x - 0.16, Z0 - 0.16, x + 0.16, Z0 + 0.16, Y, TOP);
    if (g.close) {
      g.use(STEEL, 0.9);
      for (const y of [TOP, TOP + 0.46]) blk(g, x - 0.2, Z0 + 0.14, x + 0.2, Z1 - 0.25, y, y + 0.04, true);
      blk(g, x - 0.24, Z0 - 0.24, x + 0.24, Z0 + 0.24, Y, Y + 0.03);
    }
    if (i === 4) continue;
    for (const d of [1.9, 3.75, 5.6]) {
      g.use(DARK); blk(g, x + d - 0.07, Z0 + 0.14, x + d + 0.07, Z1 - 0.25, TOP + 0.12, TOP + 0.42, true);
      if (g.close) for (let z = Z0 + 1.2; z < Z1 - 1; z += 1.6) {
        g.use(DARK); g.cyl(x + d, z, TOP - 0.06, TOP + 0.12, 0.05, 6, 0.05, false);
        g.use(LAMP); level(g, x + d - 0.04, z - 0.04, x + d + 0.04, z + 0.04, TOP - 0.06, -1);
      } else if (g.hi) { g.use(LAMP); level(g, x + d - 0.04, Z0 + 1, x + d + 0.04, Z1 - 1, TOP + 0.11, -1); }
    }
  }
  if (!g.hi) return;
  for (let i = 1; i < 4; i++) {
    const x = X0 + i * BAY;
    g.use(DARK);
    cube(g, x - 0.04, Z0 + 0.3, x + 0.04, Z0 + 1.7, TOP - 1.05, TOP - 0.25, 0.01);
    g.bar([x, TOP - 0.25, Z0 + 1], [x, TOP, Z0 + 1], 0.05);
    cube(g, x + 0.16, Z0 - 0.15, x + 0.46, Z0 + 0.15, TOP - 0.75, TOP - 0.2, 0.01);
    g.use(paint(0x10151c, SURF.glass));
    for (const s of [-1, 1]) g.quad([x + s * 0.05, TOP - 1.0, Z0 + 0.35, x + s * 0.05, TOP - 1.0, Z0 + 1.65, x + s * 0.05, TOP - 0.3, Z0 + 1.65, x + s * 0.05, TOP - 0.3, Z0 + 0.35], s, 0, 0);
  }
}

function pavilion(k: SiteKit, tones: Surf[]) {
  const x0 = -605, x1 = -599.6, z0 = 815.6, z1 = 824.4, eave = Y + 3.5;
  world(k, (g) => {
    g.use(tones[1]); blk(g, x0, z0, x1, z1, Y, eave);
    g.use(metal(0x8d9296));
    const e = 0.3, r = eave + 0.75, m = (x0 + x1) / 2, A: P3 = [x0, eave, z0 - e], B: P3 = [x1 + e, eave, z0 - e], C: P3 = [x1 + e, eave, z1 + e], D: P3 = [x0, eave, z1 + e];
    const R0: P3 = [m, r, z0 + 2.2], R1: P3 = [m, r, z1 - 2.2];
    g.q(B, C, R1, R0, [1, 3, 0]); g.q(D, A, R0, R1, [-1, 3, 0]); g.face([A, B, R0], [0, 3, -1]); g.face([C, D, R1], [0, 3, 1]);
    level(g, x0, z0 - e, x1 + e, z1 + e, eave - 0.01, -1, 0.7);
    if (!g.hi) return;
    if (g.close) {
      g.use(metal(0x7c8185));
      for (let z = z0 + 2.4; z < z1 - 2.3; z += 0.5) g.bar([x1 + e, eave + 0.02, z], [m, r + 0.02, z], 0.03);
    }
    g.use(metal(0xc9ccce));
    for (let i = 0; i <= 6; i++) { const z = 816.8 + i * 1.0667; blk(g, x1, z - 0.035, x1 + 0.07, z + 0.035, Y + 0.05, Y + 3.0); }
    for (let j = 0; j <= 4; j++) { const y = Y + 0.08 + j * 0.725; blk(g, x1, 816.8, x1 + 0.06, 823.2, y - 0.035, y + 0.035); }
  });
  k.pane([x1 + 0.02, 823.2], [x1 + 0.02, 816.8], Y + 0.08, Y + 2.98, { frame: '#c9ccce' });
  P.roofVent(k, -602.3, 818.6, { y: eave + 0.6, kind: 'stack', h: 0.7 });
  P.roofVent(k, -602.3, 821.4, { y: eave + 0.6, kind: 'stack', h: 0.7 });
}

type Lane = [number, number, number][];
const LANES: Lane[] = [
  [[-569.3, 822.7, 0.55], [-571.5, 822.4, 0.6], [-573.6, 821.2, 0.55], [-575.6, 821.6, 0.95]],
  [[-569.4, 816.4, 0.5], [-570.6, 818.2, 0.6], [-572.4, 819.0, 0.9]],
  [[-573.0, 816.0, 0.5], [-575.0, 816.3, 0.55], [-576.2, 817.6, 0.85]],
  [[-578.0, 822.9, 0.5], [-579.6, 821.6, 0.6], [-579.0, 819.8, 0.9]],
  [[-581.2, 816.0, 0.45], [-581.7, 817.6, 0.5], [-581.7, 819.4, 0.75]],
  [[-581.9, 822.9, 0.45], [-581.6, 821.4, 0.65]],
];
const BUNKERS: Lane[] = [
  [[-571.0, 820.9, 0.22], [-572.2, 820.6, 0.3], [-572.9, 820.2, 0.18]],
  [[-574.6, 823.1, 0.2], [-575.8, 823.2, 0.28], [-576.8, 822.8, 0.18]],
  [[-577.6, 817.2, 0.2], [-577.7, 816.6, 0.22]],
  [[-574.6, 817.6, 0.2], [-575.2, 818.6, 0.24]],
  [[-580.2, 820.9, 0.18], [-580.5, 821.5, 0.2]],
];
const ROCKS: [number, number, number][] = [[-568.9, 820.2, 0.55], [-569.2, 821.0, 0.35], [-573.6, 823.2, 0.4], [-574.4, 819.6, 0.5], [-574.9, 819.9, 0.3], [-571.6, 816.0, 0.45], [-578.4, 815.7, 0.45], [-577.8, 815.5, 0.28], [-580.3, 823.2, 0.45], [-582.4, 820.4, 0.35], [-579.6, 816.2, 0.4], [-577.4, 821.2, 0.35]];

function course(g: Brush) {
  const rough = paint(0x3f6a2e), fair = paint(0x5d8c40), green = paint(0x6f9c4a), sand = paint(0xe2d8c0), rock = paint(0xa39a8c, SURF.concrete);
  g.use(rough); level(g, -583, 814.8, -568, 824, G + 0.01);
  g.use(WHITE);
  blk(g, -583.4, 824, -567.6, 824.4, Y, G + 0.3);
  blk(g, -568, 814.8, -567.6, 824, Y, G + 0.3);
  blk(g, -583.4, 814.8, -583, 820.6, Y, G + 0.3);
  blk(g, -583.4, 822.2, -583, 824, Y, G + 0.3);
  g.use(WHITE, 0.9); blk(g, -583.5, 820.6, -583, 822.2, Y, Y + 0.2);
  if (g.close) { g.use(paint(0xb8b5ae)); for (let x = -581; x < -568; x += 2.4) g.front(x, x + 0.015, Y, G + 0.3, 824.405); }
  const steps = g.close ? 5 : g.hi ? 3 : 2;
  LANES.forEach((l, i) => {
    if (g.hi) { g.use(rough, 0.8); ribbon(g, l, G + 0.02, 0.12, steps); }
    g.use(fair); ribbon(g, l, G + 0.03, 0, steps);
    const [x, z, r] = l[l.length - 1];
    if (g.hi) {
      g.use(green); patch(g, oval(x, z, r * 0.8, r * 0.8, 0, 14), [x, z], G + 0.04);
      g.use(paint(0x181818)); patch(g, oval(x + 0.15, z, 0.07, 0.07, 0, 8), [x + 0.15, z], G + 0.05);
      if (i === 4) {
        g.use(paint(0xeeeeee)); g.bar([x + 0.15, G, z], [x + 0.15, G + 1.5, z], 0.02);
        g.use(paint(0xe8621c)); g.sheet([[x + 0.15, G + 1.2], [x + 0.55, G + 1.35], [x + 0.15, G + 1.5]], z); g.sheet([[x + 0.15, G + 1.2], [x + 0.55, G + 1.35], [x + 0.15, G + 1.5]], z - 0.005, -1);
      }
    }
  });
  const dx = -577.3, dz = 819.0;
  g.use(paint(0x8a6a48)).lathe(dx, dz, [[1.25, G], [1.3, G + 0.18]], 20);
  g.use(paint(0xeeede8)).lathe(dx, dz, [[1.35, G + 0.18], [1.3, G + 0.26], [0.9, G + 0.42], [0.4, G + 0.5], [0, G + 0.52]], 20);
  if (!g.hi) return;
  for (const b of BUNKERS) { g.use(rough, 0.75); ribbon(g, b, G + 0.022, 0.08, 3); g.use(sand); ribbon(g, b, G + 0.032, 0, 3); }
  ROCKS.forEach(([x, z, r], i) => {
    boulder(g, rock, x, z, G - 0.03, r, r * 1.05, i + 3);
    if (i % 3 === 0) { g.use(LAMP); g.ball(x + r * 0.2, G + r * 0.55, z + r * 0.72, 0.06, 6); }
  });
  [[-570.3, 819.6, 0.4], [-570.9, 820.0, 1.9], [-576.6, 823.5, 0.2], [-572.0, 823.4, 2.6]].forEach(([x, z, t]) => football(g, x, z, t));
  helmet(g, -572.6, 817.2, 0.9);
  g.use(WHITE);
  blk(g, -582.6, 822.0, -582.35, 822.25, G, G + 0.9); blk(g, -581.15, 822.0, -580.9, 822.25, G, G + 0.9); blk(g, -582.7, 821.95, -580.8, 822.3, G + 0.9, G + 1.12, true);
}

function football(g: Brush, x: number, z: number, turn: number) {
  const c: P3 = [x, G + 0.15, z], ca = Math.cos(turn), sa = Math.sin(turn), n = g.close ? 10 : 6, m = g.close ? 8 : 5;
  const at = (t: number, a: number, grow = 0): P3 => {
    const r = 0.16 * Math.pow(Math.max(0, 1 - t * t), 0.75) + grow, u = t * 0.28, v = Math.cos(a) * r;
    return [x + ca * u - sa * v, c[1] + Math.sin(a) * r, z + sa * u + ca * v];
  };
  g.use(paint(0x6e4028));
  mesh(g, Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => at(-1 + (2 * i) / m, (j / n) * 6.2832))), c);
  if (g.close) { g.use(paint(0xd8d0c0)); g.bar(at(-0.35, 1.57, 0.005), at(0.35, 1.57, 0.005), 0.035, 0.02); }
}

function helmet(g: Brush, x: number, z: number, turn: number) {
  const c: P3 = [x, G + 0.42, z], ca = Math.cos(turn), sa = Math.sin(turn);
  const put = (f: number, s: number, y: number): P3 => [x + ca * f - sa * s, c[1] + y, z + sa * f + ca * s];
  const on = (a: number, e: number, k = 1): P3 => put(Math.cos(a) * Math.cos(e) * 0.66 * k, Math.sin(a) * Math.cos(e) * 0.56 * k, Math.sin(e) * 0.6 * k);
  const n = g.close ? 20 : 12, m = g.close ? 8 : 5;
  const low = (a: number) => { const f = Math.cos(a); return f > 0.55 ? 0.12 : -0.72; };
  g.use(metal(0xcfa84c));
  mesh(g, Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => { const a = (j / n) * 6.2832, e0 = low(a); return on(a, e0 + ((1.56 - e0) * i) / m); })), c);
  g.use(paint(0x1a1c20));
  mesh(g, [0, 1, 2, 3].map((i) => Array.from({ length: 9 }, (_, j) => on((j / 8) * 6.2832, -0.7 + i * 0.45, 0.9))), c);
  g.use(paint(0x16284a));
  const stripe = (s: number) => Array.from({ length: 13 }, (_, i) => { const t = 0.2 + (i / 12) * 3.5; return put(Math.cos(t) * 0.665, s, Math.sin(t) * 0.61); });
  const A = stripe(-0.07), B = stripe(0.07);
  mesh(g, A.map((p, i) => [p, B[i]]), c);
  g.use(metal(0x8a8d92));
  for (const y of [-0.08, -0.22, -0.34]) g.tube([put(0.42, -0.42, y), put(0.72, -0.26, y), put(0.8, 0, y), put(0.72, 0.26, y), put(0.42, 0.42, y)], 0.025, 5);
  for (const s of [-0.2, 0, 0.2]) g.tube([put(0.64, s, 0.1), put(0.8 - Math.abs(s) * 0.3, s, -0.08), put(0.8 - Math.abs(s) * 0.3, s, -0.34)], 0.022, 5);
}

function oval(x: number, z: number, rx: number, rz: number, turn: number, n: number): XZ[] {
  return Array.from({ length: n }, (_, i): XZ => { const a = turn + (i / n) * 6.2832; return [x + Math.cos(a) * rx, z + Math.sin(a) * rz]; });
}

function highTable(g: Brush, x: number, z: number, cloth: Surf) {
  g.use(cloth).lathe(x, z, g.close ? [[0.34, Y], [0.12, Y + 0.55], [0.14, Y + 0.7], [0.4, Y + 1.04], [0.4, Y + 1.08], [0, Y + 1.08]] : [[0.32, Y], [0.12, Y + 0.6], [0.4, Y + 1.08], [0, Y + 1.08]], 12);
}

function stool(g: Brush, x: number, z: number) {
  g.use(DARK);
  if (g.close) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar([x + a * 0.2, Y, z + b * 0.2], [x + a * 0.15, Y + 0.75, z + b * 0.15], 0.025);
    blk(g, x - 0.18, z - 0.18, x + 0.18, z + 0.18, Y + 0.28, Y + 0.3);
  } else g.bar([x, Y, z], [x, Y + 0.75, z], 0.05);
  g.use(paint(0x7d7a74)); blk(g, x - 0.2, z - 0.2, x + 0.2, z + 0.2, Y + 0.74, Y + 0.8, true);
  g.use(DARK); blk(g, x - 0.2, z + 0.17, x + 0.2, z + 0.21, Y + 0.8, Y + 1.1);
}

function lounge(k: SiteKit) {
  const H = host(k), frame = metal(0x3b3631), cloth = paint(0x9a9286), navy = paint(0x2f3d57);
  for (let i = 0; i < 4; i++) {
    const x = X0 + BAY / 2 + i * BAY + (i % 2 ? 0.5 : -0.4), z = 830.6, c = i === 2 ? navy : cloth;
    craft.table(H, [x, Y, z], { kind: 'coffee', surf: frame });
    craft.seat(H, [x, Y, z + 1.25], { kind: 'lounge', width: 2.1, face: [0, -1], cloth: c, surf: frame });
    if (i % 2) {
      craft.seat(H, [x - 1.4, Y, z], { kind: 'lounge', face: [1, 0.1], cloth: c, surf: frame });
      craft.seat(H, [x + 1.4, Y, z + 0.1], { kind: 'lounge', face: [-1, -0.1], cloth: c, surf: frame });
    } else for (const d of [-0.65, 0.65]) craft.seat(H, [x + d, Y, z - 1.25], { kind: 'lounge', face: [-d * 0.3, 1], cloth: c, surf: frame });
  }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) craft.seat(H, [-596.6 + i * 1.3, Y, 818.2 + j * 0.95 + (i % 2) * 0.2], { kind: 'folding', face: [-1, 0], surf: metal(0x6a6d72) });
  world(k, (g) => {
    g.use(DARK); for (let x = -581.8; x < -570; x += 2.3) blk(g, x, 826.4, x + 0.08, 826.9, Y, Y + 1.0);
    blk(g, -581.8, 826.6, -570.2, 826.66, Y + 0.25, Y + 0.3, true);
    g.use(WHITE); blk(g, -582.1, 826.2, -569.9, 827.1, Y + 1.0, Y + 1.06, true);
    for (let x = -581.4; x < -570.2; x += 1.05) stool(g, x + (hash(Math.round(x * 10), 2) - 0.5) * 0.2, 827.5);
    g.use(paint(0x4a4a48)); blk(g, -568.5, 833.2, -563.5, 834, Y, Y + 0.9);
    g.use(WHITE); blk(g, -568.55, 833.15, -563.45, 834, Y + 0.9, Y + 0.96);
    g.use(metal(0xb0b3b5)); blk(g, -566.8, 833.3, -565.6, 833.9, Y + 0.96, Y + 1.2);
    for (const [x, z] of [[-569.2, 827.0], [-584.5, 826.8], [-592.5, 826.6], [-586.5, 821.5], [-588.5, 818.5]]) highTable(g, x, z, paint(0x232427));
  });
}

export function terrace(k: SiteKit, tones: Surf[]) {
  if (k.lod > 1) return;
  world(k, (g) => {
    pavers(g, paint(0xc6c0b6, SURF.dressed), -605, 814.8, -562, 834, Y + 0.012, g.close ? 1.0 : 2.0);
    pergola(g);
    course(g);
    g.use(paint(0x4a4c4e));
    for (const z of [826.5, 830.0]) blk(g, -564.0, z - 0.1, -563.0, z + 2.5, Y, 6.36);
  });
  pavilion(k, tones);
  if (k.lod > 0) return;
  world(k, (g) => {
    const lay = (d: number, y: number) => {
      const cx = -579.6, cz = 818.3, h = 1.3, cap = (0.35 + d) * h, stem = (0.165 + d) * h, t = (0.5 + d) * h, f = (0.31 - d) * h;
      level(g, cx - t, cz - cap, cx - f, cz + cap, y); level(g, cx + f, cz - cap, cx + t, cz + cap, y); level(g, cx - f, cz - stem, cx + f, cz + stem, y);
    };
    g.use(paint(0xf0eee8)); lay(0.04, G + 0.055);
    g.use(paint(0xe8621c)); lay(0, G + 0.062);
  });
  lounge(k);
  for (const [x, z] of [[-566, 817.5], [-564, 817.5], [-566, 820.5], [-564, 820.5]]) P.condenser(k, x, z, { y: Y });
}
