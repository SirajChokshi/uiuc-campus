import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x9e5440);
const brickD = mat('brick', 0x8a4736);
const white = mat('plain', 0xe9e6de, { r: 0.6 });
const whiteD = mat('plain', 0xcfcbc2, { r: 0.65 });
const stone = mat('plain', 0xcdbfa3);
const stoneD = mat('plain', 0xb3a68c);
const paving = mat('concrete', 0xa39c90);
const slate = mat('slate', 0x5c6668, { r: 0.8 });
const plinth = mat('plain', 0x8f8577);
const slateD = mat('plain', 0x4f585b, { r: 0.6 });
const deck = mat('concrete', 0x8f918f);
const glass = mat('glass', 0x46505a, { m: 0.35, r: 0.15 });
const farGlass = mat('plain', 0x6d7276, { r: 0.4, glow: 0.35 });

const C = 386.15, CC = 386.2;
const FRONT = 192.75, BACK = FRONT + 2.6, COURT = 203.3, END = 224.9;
const BAY = 3.58, DOOR = 11.75, HALF = 13.85;
const F1 = 0.75;
const S1 = 1.55, S2 = 5.05, S3 = 8.05;
const LOW = 10.45, HIGH = 12.4, ENTAB = 10.65;

type Opt = { key?: boolean; sill?: boolean; ac?: boolean; rows?: number };

const glassNow = (k: Kit) => k.glassFor({ glass, lit: 0.4 });

function sash(k: Kit, cx: number, y: number, w: number, h: number, units = 2, o: Opt = {}, z = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
  if (k.lo) return k.panel(farGlass, x0, y, x1, y1, z + 0.08);
  const g = glassNow(k);
  k.panel(white, x0, y, x1, y1, z + 0.04);
  if (!k.hi) {
    k.panel(g, x0 + 0.12, y + 0.1, x1 - 0.12, y1 - 0.1, z + 0.08);
    if (units > 1) k.panel(white, cx - 0.07, y, cx + 0.07, y1, z + 0.12);
    return;
  }
  const zz = z + 0.07, zb = z + 0.1, gap = 0.07, uw = (w - gap) / units;
  const rows = o.rows ?? 4, cols = 2;
  for (let i = 0; i < units; i++) {
    const a = x0 + gap + i * uw, b = a + uw - gap, c = y + 0.08, d = y1 - 0.08;
    k.panel(g, a, c, b, d, zz);
    for (let m = 1; m < cols; m++) { const x = a + ((b - a) * m) / cols; k.panel(whiteD, x - 0.018, c, x + 0.018, d, zb); }
    for (let m = 1; m < rows; m++) {
      const yy = c + ((d - c) * m) / rows, t = m * 2 === rows ? 0.04 : 0.018;
      k.panel(m * 2 === rows ? white : whiteD, a, yy - t, b, yy + t, zb + 0.005);
    }
    if (o.ac && i === 0) k.panel(whiteD, a, c, b, c + 0.34, zb + 0.02);
  }
  k.box(white, x0 - 0.03, y1, z, x1 + 0.03, y1 + 0.07, z + 0.12, 'n');
  if (o.sill !== false) k.box(stone, x0 - 0.08, y - 0.1, z, x1 + 0.08, y, z + 0.16, 'n');
  if (o.key) keystone(k, cx, y1 + 0.03, z);
}

function keystone(k: Kit, cx: number, y: number, z = 0) {
  k.extrude(stone, [[cx - 0.09, y], [cx + 0.09, y], [cx + 0.14, y + 0.36], [cx - 0.14, y + 0.36]], z, z + 0.1);
}

function quoins(k: Kit, x: number, dir: number, y0: number, y1: number, s = 1) {
  const d = 0.05;
  if (!k.hi) return k.mid ? k.panel(stone, Math.min(x, x + dir * 0.35), y0, Math.max(x, x + dir * 0.35), y1, 0.08) : undefined;
  const n = Math.floor((y1 - y0) / 0.36);
  for (let i = 0; i < n; i++) { const e = x + dir * (i % 2 ? 0.24 : 0.42) * s; k.panel(stone, Math.min(x, e), y0 + i * 0.36, Math.max(x, e), y0 + i * 0.36 + 0.33, d); }
}

function strip(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, d: number) {
  if (k.lo) return k.panel(m, x0, y0, x1, y1, 0.1);
  k.box(m, x0, y0, 0, x1, y1, d, 'n');
}

function cornice(k: Kit, len: number, top: number, h: number, out: number, ext0 = 0, ext1 = 0, blocks = false) {
  if (k.lo) return k.panel(white, 0, top - h, len, top, 0.12);
  const y0 = top - h;
  k.box(white, -ext0 * 0.1, y0, 0, len + ext1 * 0.1, top - h * 0.35, 0.1, 'nt');
  k.box(white, -ext0 * out, top - h * 0.35, -0.02, len + ext1 * out, top, out, 'n', slateD);
  if (blocks && k.hi) {
    k.box(whiteD, 0, y0 - 0.02, 0, len, y0 + 0.08, 0.14, 'nt');
    for (let x = 0.3; x < len - 0.2; x += 0.55) k.box(white, x, top - h * 0.35 - 0.16, 0.1, x + 0.18, top - h * 0.35, out - 0.08, 'nt');
  }
}

function arc(cx: number, ys: number, r: number, rise: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => { const a = (Math.PI * i) / n; return [cx + Math.cos(a) * r, ys + Math.sin(a) * rise]; });
}
function flat(k: Kit, m: Mat, pts: P2[], z: number) { k.poly(m, pts.map(([a, b]): V3 => [a, b, z])); }
function ring(k: Kit, m: Mat, cx: number, ys: number, r: number, rise: number, t: number, n: number, z0: number, z1: number) {
  const i = arc(cx, ys, r, rise, n), o = arc(cx, ys, r + t, rise + t, n);
  const v = (p: P2, z: number): V3 => [p[0], p[1], z];
  for (let j = 0; j < n; j++) {
    k.quad(m, v(i[j], z1), v(o[j], z1), v(o[j + 1], z1), v(i[j + 1], z1));
    if (z1 - z0 > 0.03) {
      k.quad(m, v(o[j], z0), v(o[j + 1], z0), v(o[j + 1], z1), v(o[j], z1));
      k.quad(m, v(i[j], z1), v(i[j + 1], z1), v(i[j + 1], z0), v(i[j], z0));
    }
  }
}

function frenchWindow(k: Kit, cx: number) {
  const r = 0.98, y = F1 + 0.2, ys = y + 2.35, rise = 0.62;
  if (k.lo) return flat(k, whiteD, [[cx - r, y], [cx + r, y], ...arc(cx, ys, r, rise, 4)], 0.08);
  const g: Mat = { ...glass, glow: k.rnd() < 0.6 ? 0.9 : 0 };
  const n = k.hi ? 10 : 5;
  flat(k, white, [[cx - r - 0.12, y - 0.1], [cx + r + 0.12, y - 0.1], ...arc(cx, ys, r + 0.12, rise + 0.12, n)], 0.04);
  if (!k.hi) return flat(k, g, [[cx - r + 0.05, y + 0.1], [cx + r - 0.05, y + 0.1], ...arc(cx, ys, r - 0.05, rise - 0.05, n)], 0.08);
  flat(k, g, arc(cx, ys + 0.06, r - 0.1, rise - 0.12, n), 0.07);
  for (const [a, b] of [[-0.86, -0.66], [-0.5, -0.07], [0.07, 0.5], [0.66, 0.86]]) {
    k.panel(g, cx + a, y + 0.35, cx + b, ys - 0.16, 0.07);
    for (let i = 1; i < 5; i++) { const yy = y + 0.35 + ((ys - 0.51 - y) * i) / 5; k.panel(whiteD, cx + a, yy - 0.02, cx + b, yy + 0.02, 0.1); }
  }
  ring(k, white, cx, ys, r - 0.02, rise - 0.02, 0.14, n, 0, 0.13);
  ring(k, brickD, cx, ys, r + 0.12, rise + 0.12, 0.3, 8, 0.03, 0.03);
  for (const s of [-1, 1]) {
    k.box(white, cx + s * (r - 0.02), y, 0, cx + s * (r + 0.12), ys, 0.13, 'ntb');
    k.box(stone, cx + s * (r + 0.12), ys - 0.06, 0, cx + s * (r + 0.45), ys + 0.1, 0.1, 'n');
  }
  k.box(stone, cx - r - 0.15, y - 0.22, 0, cx + r + 0.15, y - 0.08, 0.25, 'n');
  keystone(k, cx, ys + rise + 0.06);
}

function capital(k: Kit, x: number, z: number, round: boolean) {
  const y = ENTAB - 1.1, r0 = round ? 0.43 : 0.4, sq = round ? 1 : 0.65;
  if (round) k.lathe(whiteD, x, y, z, [[0.42, -0.08], [0.47, 0], [0.42, 0.06], [0.5, 0.92]], 14);
  else k.box(whiteD, x - 0.42, y - 0.05, 0, x + 0.42, y + 0.92, 0.27, 'nbt');
  const leaf = (a: number, y0: number, h: number, ra: number, rb: number) => {
    const P = (o: number, r: number, yy: number): V3 => [x + (Math.sin(a) * r + Math.cos(a) * o) * (round ? 1 : 0.9), y + yy, z + (Math.cos(a) * r - Math.sin(a) * o) * sq];
    const l0 = P(-0.1, ra, y0), q0 = P(0.1, ra, y0), l1 = P(-0.14, rb, y0 + h * 0.7), q1 = P(0.14, rb, y0 + h * 0.7), T = P(0, rb + 0.1, y0 + h), B = P(0, ra, y0 + h);
    k.quad(white, l0, q0, q1, l1);
    k.poly(white, [l1, q1, T]);
    k.polyTo(white, [l1, T, B], [-Math.cos(a), 1, Math.sin(a)]);
    k.polyTo(white, [q1, T, B], [Math.cos(a), 1, -Math.sin(a)]);
  };
  const sp = round ? 1.9 : 1.25;
  for (let i = 0; i < 5; i++) leaf(-sp + (sp * i) / 2, 0.06, 0.4, r0, r0 + 0.12);
  for (let i = 0; i < 4; i++) leaf(-sp * 0.8 + (sp * 1.6 * i) / 3, 0.32, 0.48, r0 + 0.03, r0 + 0.15);
  const vz = z + (round ? 0.46 : 0.34);
  for (const s of [-1, 1]) {
    k.ball(white, x + s * 0.44, y + 0.76, vz, 0.14, 0.14, 0.11, 8);
    k.ball(whiteD, x + s * 0.44, y + 0.76, vz + 0.1, 0.06, 0.06, 0.03, 6);
  }
  k.box(white, x - (round ? 0.64 : 0.56), y + 0.9, 0, x + (round ? 0.64 : 0.56), ENTAB, z + (round ? 0.64 : 0.5), 'nt');
}

function giantColumn(k: Kit, x: number) {
  const r = 0.46, z = 0.44, b = F1 + 0.4;
  if (k.lo) return k.box(white, x - r, F1 - 1, 0, x + r, ENTAB, z + r, 'nbt');
  k.box(plinth, x - 0.6, -1.5, 0, x + 0.6, b, z + 0.6, 'nb', stone);
  if (!k.hi) {
    k.cyl(white, x, b, z, r, ENTAB - b, 10, r * 0.9);
    return k.box(white, x - 0.6, ENTAB - 0.8, 0, x + 0.6, ENTAB, z + 0.6, 'nt');
  }
  const foot = b + 0.5, neck = ENTAB - 1.1, N = 40;
  k.box(white, x - 0.58, b, 0, x + 0.58, b + 0.2, z + 0.58, 'nb');
  k.lathe(white, x, b, z, [[0.58, 0.2], [0.58, 0.3], [0.5, 0.36], [0.52, 0.42], [r, 0.5]], 16);
  const row = (yy: number, rr: number) => Array.from({ length: N + 1 }, (_, i): V3 => { const a = (i / N) * Math.PI * 2, q = i % 2 ? rr : rr - 0.04; return [x + Math.cos(a) * q, yy, z - Math.sin(a) * q]; });
  k.grid(white, [row(foot, r), row(foot + 3, r * 0.98), row(neck, r * 0.92)], { flat: true });
  capital(k, x, z, true);
}

function pilaster(k: Kit, x: number, w: number) {
  const a = x - w / 2, b = x + w / 2, y = F1 + 0.4;
  if (k.lo) return k.panel(white, a, F1, b, ENTAB, 0.14);
  k.box(plinth, a - 0.08, -1.5, 0, b + 0.08, y, 0.4, 'nb', stone);
  if (!k.hi) {
    k.box(white, a, y, 0, b, ENTAB, 0.24, 'nbt');
    return k.box(white, a - 0.1, ENTAB - 0.8, 0, b + 0.1, ENTAB, 0.4, 'nt');
  }
  k.box(white, a, y + 0.5, 0, b, ENTAB - 1.0, 0.24, 'nbt');
  k.box(white, a - 0.08, y, 0, b + 0.08, y + 0.25, 0.36, 'nb');
  k.box(white, a - 0.04, y + 0.25, 0, b + 0.04, y + 0.5, 0.3, 'nb');
  for (let i = -2; i <= 2; i++) k.panel(whiteD, x + i * w * 0.18 - 0.03, y + 0.65, x + i * w * 0.18 + 0.03, ENTAB - 1.25, 0.26);
  capital(k, x, 0, false);
}

function hoodY(t: number) { return 0.14 * (1 + Math.cos(Math.min(1, Math.abs(t) / 0.75) * Math.PI)); }

function entranceBay(k: Kit, cx: number) {
  for (const s of [-1, 1]) pilaster(k, cx + s * 1.63, 0.8);
  const r = 0.95, ys = F1 + 2.6, rise = 0.55, hy = F1 + 3.5, hw = 1.6, hd = 1.15;
  if (k.mid) {
    k.box(stone, cx - 1.25, F1, 0, cx + 1.25, hy + 0.2, 0.1, 'nb');
    flat(k, white, [[cx - r - 0.08, F1], [cx + r + 0.08, F1], ...arc(cx, ys, r + 0.08, rise + 0.08, 8)], 0.13);
    flat(k, { ...glass, glow: 1.1 }, arc(cx, ys + 0.1, r - 0.14, rise - 0.2, 8), 0.15);
    for (const s of [-1, 1]) k.panel({ ...glass, glow: 0.9 }, cx + s * 0.72 - 0.1, F1 + 0.5, cx + s * 0.72 + 0.1, ys - 0.3, 0.15);
    if (k.hi) {
      ring(k, stoneD, cx, ys, r + 0.08, rise + 0.08, 0.2, 10, 0.1, 0.2);
      for (const s of [-1, 1]) k.box(stoneD, cx + s * (r + 0.08), F1, 0.1, cx + s * (r + 0.28), ys, 0.2, 'ntb');
      for (const yy of [0.2, 0.85, 1.5]) for (const s of [-1, 1]) k.panel(whiteD, cx + s * 0.22 - 0.15, F1 + yy, cx + s * 0.22 + 0.15, F1 + yy + 0.52, 0.15);
      for (const s of [-1, 1]) k.panel(whiteD, cx + s * 0.5 - 0.02, F1, cx + s * 0.5 + 0.02, ys - 0.2, 0.15);
      k.box(M.bronze, cx - 0.38, F1 + 0.95, 0.13, cx - 0.33, F1 + 1.15, 0.2);
    }
  } else k.panel(white, cx - 1.2, F1, cx + 1.2, hy, 0.1);
  k.sign({ text: 'BUSEY HALL', fg: 0x7a5a20, bg: white.c, font: 'serif' }, cx, ys - 0.05, 1.1, 0.2, 0.18);
  const n = k.pick(12, 6, 2);
  const P = (i: number, dy: number, z: number): V3 => { const t = -1 + (2 * i) / n; return [cx + t * hw, hy + hoodY(t) + dy, z]; };
  for (let i = 0; i < n; i++) {
    k.quad(white, P(i, 0, hd), P(i + 1, 0, hd), P(i + 1, 0.22, hd), P(i, 0.22, hd));
    k.quad(slateD, P(i, 0.22, hd), P(i + 1, 0.22, hd), P(i + 1, 0.22, 0), P(i, 0.22, 0));
    if (k.mid) k.quad(whiteD, P(i, 0, 0), P(i + 1, 0, 0), P(i + 1, 0, hd), P(i, 0, hd));
  }
  if (k.mid) for (const s of [-1, 1]) {
    k.box(white, cx + s * hw - 0.01, hy, 0, cx + s * hw + 0.01, hy + 0.22, hd, 'n');
    k.at(cx + s * 1.35, hy + 0.04, 0.2, -Math.PI / 2, () => k.extrude(white, [[0, -0.9], [0.12, -0.9], [0.28, -0.5], [0.5, -0.26], [0.82, -0.12], [0.85, 0], [0, 0]], -0.12, 0.12, [], true));
  }
  if (k.hi) {
    const ly = hy - 0.25, lz = 0.75;
    k.cbox(M.iron, cx, ly + 0.4, lz, 0.05, 0.3, 0.05);
    k.cyl(M.iron, cx, ly + 0.28, lz, 0.22, 0.16, 6, 0.05, true);
    k.cyl(mat('plain', 0x6f6450, { glow: 2.6, r: 0.3 }), cx, ly - 0.1, lz, 0.12, 0.38, 6, 0.18, true);
    k.cyl(M.iron, cx, ly - 0.2, lz, 0.02, 0.1, 6, 0.12, true);
  }
  if (k.mid) k.light([cx, hy - 0.4, 1.6], 0xffc98a, 1, 12);

  const sill2 = hy + 1.15;
  if (k.mid) {
    k.box(stone, cx - 0.95, hy + 0.2, 0, cx + 0.95, sill2, 0.18, 'nb');
    k.box(stone, cx - 1.05, sill2 - 0.12, 0, cx + 1.05, sill2, 0.28, 'n');
    if (k.hi) {
      k.panel(stoneD, cx - 0.8, hy + 0.65, cx + 0.8, sill2 - 0.2, 0.2);
      const sw: V3[] = [];
      for (let i = 0; i <= 8; i++) { const t = i / 4 - 1; sw.push([cx + t * 0.6, sill2 - 0.25 - 0.18 * (1 - t * t), 0.24]); }
      k.tube(stone, sw, 0.06, 5);
      for (const s of [-1, 1]) k.cbox(stone, cx + s * 0.65, hy + 0.68, 0.23, 0.12, 0.22, 0.08);
    }
  }
  if (k.hi) flat(k, brickD, [[cx - 0.85, sill2 + 1.65], [cx + 0.85, sill2 + 1.65], [cx + 1.0, sill2 + 2.05], [cx - 1.0, sill2 + 2.05]], 0.03);
  sash(k, cx, sill2, 1.7, 1.65, 2, { key: true, sill: false });
  strip(k, stone, cx - 1.22, cx + 1.22, S3 - 0.05, S3 + 0.35, 0.08);
  if (k.hi) { sash(k, cx, S3 + 0.35, 1.15, 1.6, 2, { sill: false }); for (const s of [-1, 1]) sash(k, cx + s * 0.8, S3 + 0.35, 0.45, 1.6, 1, { sill: false }); }
  else sash(k, cx, S3 + 0.35, 2.05, 1.6, 2, { sill: false });

  for (const s of [-1, 1]) quoins(k, cx + s * 1.23, -s, hy + 0.2, ENTAB, 0.75);
  k.steps(paving, cx, 3.0, F1, 1.0, 0.33);
  if (k.mid) {
    const w = k.world([cx, 0, 3.5]), g = Math.min(0, k.groundAt(w[0], w[2]) - w[1]);
    const run = Math.round((F1 - g) / 0.16) * 0.33;
    for (const s of [-1, 1]) k.rail(whiteD, [cx + s * 1.35, F1, 0.6], [cx + s * 1.35, g, 1.0 + run], 0.9);
  }
}

function pediment(k: Kit, cx: number, half: number, y: number, rise: number, z: number, depth: number) {
  flat(k, whiteD, [[cx - half, y], [cx + half, y], [cx, y + rise]], z - 0.2);
  k.quad(slate, [cx - half - 0.3, y - 0.1, z + 0.35], [cx, y + rise + 0.12, z + 0.35], [cx, y + rise + 0.12, z - depth], [cx - half - 0.3, y - 0.1, z - depth]);
  k.quad(slate, [cx, y + rise + 0.12, z + 0.35], [cx + half + 0.3, y - 0.1, z + 0.35], [cx + half + 0.3, y - 0.1, z - depth], [cx, y + rise + 0.12, z - depth]);
  k.polyTo(white, [[cx - half, y, z - depth], [cx - half, y, z - 0.2], [cx, y + rise, z - 0.2]], [-1, 0.5, 0]);
  k.polyTo(white, [[cx + half, y, z - depth], [cx + half, y, z - 0.2], [cx, y + rise, z - 0.2]], [1, 0.5, 0]);
  if (k.lo) return;
  for (const s of [-1, 1]) k.beam(white, [cx + s * (half + 0.2), y - 0.08, z + 0.1], [cx, y + rise, z + 0.1], 0.55, 0.3);
  if (k.hi) flat(k, tint(whiteD, 0.9), [[cx - half * 0.62, y + 0.14], [cx + half * 0.62, y + 0.14], [cx, y + rise - 0.28]], z - 0.17);
}

function dormer(k: Kit, cx: number, y: number, w: number, h: number, depth: number) {
  const a = cx - w / 2, b = cx + w / 2, t = y + h, rise = w * 0.3;
  k.box(k.hi ? white : whiteD, a, y - 1, -depth, b, t, 0, 'nbt');
  flat(k, white, [[a - 0.1, t], [b + 0.1, t], [cx, t + rise]], 0.12);
  k.quad(slate, [a - 0.18, t - 0.06, 0.18], [cx, t + rise + 0.08, 0.18], [cx, t + rise + 0.08, -depth], [a - 0.18, t - 0.06, -depth]);
  k.quad(slate, [cx, t + rise + 0.08, 0.18], [b + 0.18, t - 0.06, 0.18], [b + 0.18, t - 0.06, -depth], [cx, t + rise + 0.08, -depth]);
  if (k.lo) return k.panel(farGlass, a + 0.3, y + 0.15, b - 0.3, t - 0.15, 0.08);
  k.box(white, a - 0.1, t - 0.12, 0, b + 0.1, t, 0.14, 'nt');
  if (!k.hi) return k.panel(glassNow(k), a + 0.28, y + 0.12, b - 0.28, t - 0.25, 0.06);
  k.box(white, a - 0.05, y - 0.05, 0, b + 0.05, y + 0.1, 0.14, 'n');
  sash(k, cx, y + 0.1, w - 0.5, h - 0.35, 1, { sill: false, rows: 4 });
  flat(k, whiteD, [[a + 0.35, t + 0.08], [b - 0.35, t + 0.08], [cx, t + rise - 0.18]], 0.15);
}

function front(k: Kit) {
  k.face(C, FRONT, 0, -1, () => {
    const edge = 2.5 * BAY;
    k.box(plinth, -edge, -2, 0, edge, F1 - 0.05, 0.75, 'nb', paving);
    k.solid(-edge, -2, 0, edge, F1 - 0.05, 0.75);
    strip(k, stone, -edge, edge, S3 + 0.0, S3 + 0.4, 0.07);
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * BAY;
      frenchWindow(k, x);
      sash(k, x, S2 + 0.15, 1.8, 1.8, 2);
      sash(k, x, S3 + 0.4, 1.8, 1.6, 2, { sill: false });
    }
    for (let i = 0; i < 6; i++) if (i % 5 === 0) pilaster(k, (i - 2.5) * BAY, 0.85); else giantColumn(k, (i - 2.5) * BAY);
    const o = 1.08, cap = HIGH;
    if (k.lo) k.box(white, -HALF - 0.3, ENTAB, 0, HALF + 0.3, cap, 0.5, 'n', slate);
    else {
      k.box(white, -HALF, ENTAB, 0, HALF, cap, 0.4, 'nt', slate);
      if (k.hi) k.box(whiteD, -HALF, ENTAB + 0.45, 0.4, HALF, ENTAB + 0.55, 0.46, 'n');
      k.box(white, -HALF - 0.45, cap - 0.45, -0.1, HALF + 0.45, cap, 0.9, 'n', slate);
      if (k.hi) for (let x = -HALF; x < HALF; x += 0.6) if (Math.abs(x) > edge + 0.1) k.box(white, x, cap - 0.65, 0.4, x + 0.2, cap - 0.45, 0.8, 'nt');
    }
    k.box(white, -edge, ENTAB, 0, edge, cap, o, 'nt', slate);
    if (k.mid) {
      k.box(white, -edge - 0.4, cap - 0.45, 0.5, edge + 0.4, cap, o + 0.45, 'n', slateD);
      if (k.hi) {
        k.box(whiteD, -edge, ENTAB + 0.45, o, edge, ENTAB + 0.55, o + 0.06, 'n');
        for (let x = -edge; x < edge - 0.1; x += 0.6) k.box(white, x, cap - 0.65, o, x + 0.2, cap - 0.45, o + 0.36, 'nt');
      }
    }
    for (const s of [-1, 1]) {
      entranceBay(k, s * DOOR);
      pediment(k, s * (DOOR - 0.1), 2.45, cap, 0.95, 0.6, 3.2);
    }
  });
  k.face(C, FRONT + 0.9, 0, -1, () => { for (let i = 0; i < 5; i++) dormer(k, (i - 2) * BAY, HIGH + 0.45, 1.9, 1.55, 3.4); });
}

function rows(k: Kit, e: Edge, n: number, margin = 1.0) {
  const span = e.len - 2 * margin, w = 1.6;
  if (span < 0.8) return;
  const us = Array.from({ length: n }, (_, i) => margin + (span * (i + 0.5)) / n);
  for (const d of e.doors) {
    const i = us.reduce((b, u, j) => (Math.abs(u - d.u) < Math.abs(us[b] - d.u) ? j : b), 0);
    if (Math.abs(us[i] - d.u) < 1.5 && e.len > 4) {
      const v = Math.min(Math.max(d.u, 1.1), e.len - 1.1);
      if (us.every((u, j) => j === i || Math.abs(u - v) > w + 0.3)) us[i] = v;
    }
  }
  k.on(e, () => {
    for (const u of us) {
      if (e.clear(u, w, 1.0)) sash(k, u, S1, w, 1.95, 2);
      sash(k, u, S2, w, 1.8, 2, { ac: k.hi && k.rnd() < 0.2 });
      sash(k, u, S3, w, 1.45, 2, { sill: false, ac: k.hi && k.rnd() < 0.2 });
    }
  });
}

function sideDoor(k: Kit, d: Door, court: boolean) {
  d.done = true;
  const e = d.edge, w = 1.3, u = Math.min(Math.max(d.u, Math.min(1.0, e.len / 2)), Math.max(e.len - 1.0, e.len / 2));
  const [gx, gz] = e.at(u, 1.2), g = Math.min(F1 + 0.6, k.groundAt(gx, gz)), y = Math.max(g + 0.12, court ? g + 0.15 : 0.1);
  k.on(e, () => {
    if (k.lo) return k.panel(white, u - w / 2, y, u + w / 2, y + 2.5, 0.1);
    k.panel(white, u - w / 2 - 0.15, y, u + w / 2 + 0.15, y + 2.95, 0.06);
    k.panel({ ...glass, glow: 0.9 }, u - 0.4, y + 1.0, u + 0.4, y + 2.05, 0.09);
    k.panel({ ...glass, glow: 0.9 }, u - 0.6, y + 2.4, u + 0.6, y + 2.8, 0.09);
    k.box(stone, u - w / 2 - 0.3, y + 2.95, 0, u + w / 2 + 0.3, y + 3.2, 0.3, 'n');
    for (const s of [-1, 1]) k.box(white, u + s * 0.65, y, 0, u + s * 0.85, y + 2.95, 0.16, 'nbt');
    if (court) {
      k.box(paving, u - 1.1, -2, 0, u + 1.1, y, 1.6, 'nb');
      k.box(paving, u - 1.1, -2, 1.6, u + 1.1, y - 0.12, 1.95, 'nb');
      k.ramp(u - 1.1, u + 1.1, 0, 2.2, y, g - 0.05);
      k.light([u, y + 3, 1.2], 0xffc98a, 0.7, 9);
    } else {
      k.box(paving, u - 0.95, -2, 0, u + 0.95, y, 0.6, 'nb');
      k.ramp(u - 0.95, u + 0.95, 0, 1.3, y, g - 0.05);
    }
    if (k.hi) {
      k.box(M.steel, u + 0.38, y + 0.95, 0.06, u + 0.43, y + 1.15, 0.14);
    }
  });
}

function stairWindow(k: Kit, cx: number) {
  const r = 0.85, y = 4.0, ys = 7.75;
  if (k.lo) return flat(k, farGlass, [[cx - r, y], [cx + r, y], ...arc(cx, ys, r, r, 4)], 0.14);
  flat(k, white, [[cx - r - 0.14, y - 0.12], [cx + r + 0.14, y - 0.12], ...arc(cx, ys, r + 0.14, r + 0.14, k.hi ? 10 : 5)], 0.1);
  const g = glassNow(k);
  flat(k, g, arc(cx, ys + 0.05, r - 0.12, r - 0.12, k.hi ? 10 : 5), 0.13);
  k.panel(g, cx - r + 0.05, y + 0.05, cx + r - 0.05, ys - 0.1, 0.13);
  if (!k.hi) return;
  for (let i = 1; i < 5; i++) { const x = cx - r + ((2 * r) * i) / 5; k.panel(white, x - 0.025, y, x + 0.025, ys, 0.16); }
  for (let i = 1; i < 10; i++) { const yy = y + ((ys - 0.1 - y) * i) / 10, t = i === 5 ? 0.07 : 0.025; k.panel(white, cx - r, yy - t, cx + r, yy + t, 0.165); }
  keystone(k, cx, ys + r + 0.05, 0.06);
}

function courtyard(k: Kit) {
  const half = 9.6;
  k.face(CC, COURT, 0, 1, () => {
    if (k.lo) k.panel(white, -half, 7.25, half, 8.0, 0.1);
    else {
      k.box(white, -half, 7.2, 0, half, 7.75, 0.14, 'nt');
      k.box(white, -half, 7.75, 0, half, 8.02, 0.34, 'n');
    }
    k.box(brick, -1.25, -3, 0, 1.25, 17.1, 0.45, 'nb');
    k.box(brick, -1.25, HIGH - 1, -0.9, 1.25, 17.1, 0, 'bs');
    chimneyTop(k, 0, -0.22, 2.5, 1.35, 17.1);
    for (const sg of [-1, 1]) {
      const us = [2.45, 3.95, 5.45, 7.4, 8.8].map((v) => v * sg);
      us.forEach((u, i) => {
        const w = 1.0;
        sash(k, u, 5.4, w, 1.55, 1, { ac: i === 1 });
        sash(k, u, 9.2, w, 1.8, 1, { ac: k.rnd() < 0.5 });
        if (i < 2 || i === 4) sash(k, u, 1.9, w, 1.8, 1);
      });
      if (k.mid) k.box(brickD, sg * 6.42 - 0.06, 4.0, 0.05, sg * 6.42 + 0.06, HIGH - 0.9, 0.2, 'nbt');
    }
    if (k.hi) {
      const z = -1.6, y = HIGH + (2.15 / ((COURT - FRONT) / 2 + 0.55)) * 4.2;
      k.beam(slateD, [-7.2, y + 0.3, z], [7.2, y + 0.3, z], 0.08, 0.2);
    }
  });
}

function chimneyTop(k: Kit, x: number, z: number, w: number, d: number, y: number) {
  if (k.mid) k.cbox(brickD, x, y - 0.35, z, w + 0.16, 0.25, d + 0.16, '');
}
function chimney(k: Kit, x: number, z: number, w: number, d: number, y0: number, y: number) {
  k.box(brick, x - w / 2, y0, z - d / 2, x + w / 2, y, z + d / 2, 'b', slateD);
  chimneyTop(k, x, z, w, d, y);
}

const X0 = 361.6, X1 = 413.1, W0 = 364.25, W1 = 375.1, E0 = 397.6, E1 = 409.55;
const L = C - HALF, R = C + HALF;

const PLAN: XZ[] = [
  [L, FRONT], [R, FRONT], [R, BACK], [X1, BACK], [X1, 204.6], [E1, 204.6], [E1, 221.3], [406, 221.3], [406, END],
  [E0, END], [E0, 207.1], [CC + 9.6, 205.1], [CC + 9.6, COURT], [CC - 9.6, COURT], [CC - 9.6, 205.5], [W1, 207.3],
  [W1, END], [368.6, END], [368.6, 221.7], [W0, 221.7], [W0, 204.6], [X0, 204.6], [X0, BACK], [L, BACK],
];
const CORE: XZ[] = [
  [L, FRONT], [R, FRONT], [R, BACK + 1], [402.5, BACK + 1], [402.5, 207.1], [E0, 207.1], [CC + 9.6, 205.1], [CC + 9.6, COURT],
  [CC - 9.6, COURT], [CC - 9.6, 205.5], [W1, 207.3], [370.5, 207.3], [370.5, BACK + 1], [L, BACK + 1],
];

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

function seat(s: Site, walls: Edge[]) {
  for (const d of s.doors) {
    const [x, z] = d.at;
    if ((z < FRONT + 4 && Math.abs(x - C) < HALF + 1) || (x < X0 + 1.5 && z > 194 && z < 206.5)) { d.done = true; continue; }
    let best: Edge | null = null, bd = 4;
    for (const e of walls) {
      if (e.len < 2.2) continue;
      const q = e.at(Math.min(Math.max(e.u(x, z), 0), e.len)), dd = Math.hypot(q[0] - x, q[1] - z) + (1 - (e.nx * d.home.nx + e.nz * d.home.nz));
      if (dd < bd) { bd = dd; best = e; }
    }
    d.done = true;
    if (!best) continue;
    d.edge = best; d.u = Math.min(Math.max(best.u(x, z), 0), best.len); best.doors.push(d);
  }
}

function lowerWall(k: Kit, e: Edge, prev: Edge, next: Edge) {
  const mx = e.mid[0];
  const ext0 = prev.dx * e.dz - prev.dz * e.dx > 0 ? 1 : 0, ext1 = e.dx * next.dz - e.dz * next.dx > 0 ? 1 : 0;
  const link = e.side === 'W' && near(mx, X0);
  const frontEnd = e.side === 'N';
  k.on(e, () => {
    if (!link) strip(k, plinth, -ext0 * 0.05, e.len + ext1 * 0.05, -3, 0.45, 0.05);
    if (k.mid) strip(k, stone, -ext0 * 0.07, e.len + ext1 * 0.07, S3 - 0.3, S3, 0.07);
    cornice(k, e.len, LOW, 0.85, 0.4, ext0, ext1);
    if (frontEnd) { quoins(k, 0, 1, 0.45, LOW - 0.85); quoins(k, e.len, -1, 0.45, LOW - 0.85); }
  });
  if (e.len < 2.5) return;
  if (link) {
    k.on(e, () => { for (const f of [0.3, 0.72]) sash(k, e.len * f, S3, 1.6, 1.45, 2, { sill: false }); sash(k, e.len / 2, 6.0, 1.4, 1.35, 2); });
    return;
  }
  const n = frontEnd ? (e.len > 11 ? 3 : 2) : e.len > 6 ? Math.max(2, Math.round((e.len - 2) / 3.9)) : 1;
  rows(k, e, n, e.len < 4.5 || frontEnd ? 1.2 : 1.1);
}


function upperWalls(k: Kit) {
  for (const [x, a, b] of [[L, BACK, FRONT], [R, FRONT, BACK]] as const) {
    const e = new Edge([x, a], [x, b]);
    k.on(e, () => {
      cornice(k, e.len, HIGH, HIGH - ENTAB, 0.4, a < b ? 1 : 0, a > b ? 1 : 0, true);
      strip(k, plinth, 0, e.len, -3, 0.45, 0.05);
      const outer = a > b ? [e.len, -1] : [0, 1];
      quoins(k, outer[0], outer[1], 0.45, ENTAB);
      for (const [y, h] of [[S1, 1.9], [S2, 1.75], [S3, 1.6]]) sash(k, e.len / 2, y, 0.95, h, 1);
    });
  }
  const w = CC - 9.6, east = CC + 9.6;
  const back = new Edge([w, COURT], [east, COURT]);
  k.wall(plinth, back, -3, 0.45, 0.05);
  k.on(back, () => cornice(k, back.len, HIGH, 1.0, 0.4));
  const corners: [Edge, boolean][] = [
    [new Edge([W1, 207.3], [w, 205.5]), true], [new Edge([w, 205.5], [w, COURT]), false],
    [new Edge([east, COURT], [east, 205.1]), false], [new Edge([east, 205.1], [E0, 207.1]), true],
  ];
  for (const [e, diag] of corners) k.on(e, () => {
    cornice(k, e.len, HIGH, 1.0, 0.4, 0.5, 0.5);
    strip(k, plinth, -0.05, e.len + 0.05, -3, 0.45, 0.05);
    strip(k, white, -0.2, e.len + 0.2, 8.85, 9.45, 0.22);
    if (!diag) return strip(k, white, 0, e.len, 7.2, 8.02, 0.16);
    const c = e.len / 2;
    k.panel(stone, 0, 7.3, e.len, 7.75, 0.05);
    stairWindow(k, c);
    sash(k, c, 2.0, 1.4, 1.3, 2);
    sash(k, c, 9.75, 1.05, 1.4, 1);
  });
  for (const [a, b] of [[[W1, 207.3], [370.5, 207.3]], [[402.5, 207.1], [E0, 207.1]]] as [XZ, XZ][]) {
    const e = new Edge(a, b);
    k.on(e, () => { cornice(k, e.len, HIGH, 1.0, 0.4, 0.5, 0.5); strip(k, white, -0.2, e.len + 0.1, 8.85, 9.45, 0.22); });
  }
}

function roofs(k: Kit) {
  k.hip(slate, X0, BACK, X1, 204.6, LOW, 3.6, 0.4);
  k.hip(slate, W0, 195.6, W1, 221.7, LOW, 4.0, 0.4);
  k.hip(slate, E0, 195.6, E1, 221.3, LOW + 0.02, 4.0, 0.4);
  k.hip(slate, 368.6, 212, W1, END, LOW + 0.04, 2.4, 0.4);
  k.hip(slate, E0, 212, 406, END, LOW + 0.06, 2.6, 0.4);
  k.cap(slate, CORE, HIGH);
  const h0 = 2.5 * BAY + 0.6;
  k.hip(slate, C - h0, FRONT, C + h0, COURT, HIGH, 4.2, 0.55);
  for (const [a, b] of [[370.5, C - h0 + 1], [C + h0 - 1, 402.5]]) k.hip(slate, a, 201.5, b, 205.2, HIGH, 0.6, 0, 1.8);
  const zc = (BACK + 204.6) / 2;
  k.face(X0 + 0.7, zc, -1, 0, () => dormer(k, 0, LOW + 0.5, 1.9, 1.6, 4));
  k.face(X1 - 0.7, zc, 1, 0, () => dormer(k, 0, LOW + 0.5, 1.9, 1.6, 4));
  chimney(k, 373.0, 197.4, 1.2, 1.4, HIGH - 0.1, 16.8);
  chimney(k, 399.7, 197.2, 1.1, 1.8, HIGH - 0.1, 16.8);
  for (const x of [372.6, 400.6]) chimney(k, x, 203.2, 0.9, 0.9, HIGH, 14.3);
}

export default {
  key: 'busey_hall',
  name: 'Busey Hall',
  ids: ['osm:way/175628220'],
  match: /(?!)/,
  ref: [361.6, 192.7, 413.2, 224.9],
  height: 12,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [C + DOOR, FRONT], main: true }, { at: [C - DOOR, FRONT] }, { at: [380.2, COURT] }, { at: [392.3, COURT] }],
  build(k, s) {
    const walls = edgesOf(PLAN);
    const core = (e: Edge) => {
      const [x, z] = e.mid; return (z < BACK && x > L - 0.1 && x < R + 0.1) || (x > W1 - 0.1 && x < E0 + 0.1 && z < 207.5);
    };
    const lower = walls.filter((e) => !core(e)), back = walls.find((e) => near(e.mid[1], COURT))!;
    seat(s, [...lower, back]);
    k.prism(brick, PLAN, -3, LOW, null);
    k.prism(brick, CORE, LOW - 0.5, HIGH, null);
    k.solidPrism(PLAN, -3, LOW);
    k.solidPrism(CORE, LOW, HIGH);
    walls.forEach((e, i) => { if (!core(e)) lowerWall(k, e, walls[(i + walls.length - 1) % walls.length], walls[(i + 1) % walls.length]); });
    upperWalls(k);
    front(k);
    courtyard(k);
    roofs(k);
    for (const e of walls) for (const d of e.doors) sideDoor(k, d, e === back);
  },
} satisfies Model;
