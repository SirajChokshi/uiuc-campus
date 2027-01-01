import { Edge, M, edgesOf, mat, sides, tint, type Kit, type Mat, type P2, type Side, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { dentils, disc, doors, lerpPt, shift } from './_dc.ts';

const OX = -1354.8, OZ = -998.6;
const brick = mat('brick', 0xbba07a);
const brickD = tint(brick, 0.84);
const stone = mat('plain', 0xcbbd9f);
const stoneD = tint(stone, 0.82);
const ashlar = mat('stone', 0xc4b697);
const lit1 = mat('brick', 0xbba07a, { glow: 0.12 }), lit2 = mat('plain', 0xcbbd9f, { glow: 0.16 });
const teal = mat('plain', 0x4a6f6c, { r: 0.5 });
const glass = mat('glass', 0x3b5358, { r: 0.2 });
const farGlass = mat('glass', 0x3f6f70, { glow: 0.3 });
const doorGlass = mat('glass', 0x2c3236, { glow: 1.1 });
const copper = mat('metal', 0x5a9a8c, { r: 0.65, m: 0.2, glow: 0.1 });
const roof = mat('concrete', 0x5d5a5c);
const brown = mat('plain', 0x7a5c4a);
const slot = mat('plain', 0x8a7f6c);
const louverM = mat('plain', 0x8f8a80);

const X0 = -25.75, X1 = -12.15, Z0 = -2.95, Z1 = 10.4, CW = 3.65, PJ = 0.42, HL = 10, HB = 13.6;
const CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;
const FL: P2[] = [[6.25, 3], [10.65, 2.35], [14.05, 2.35], [17.35, 2.25]];

function win(k: Kit, u: number, w: number, h: number, y: number, jamb: Mat = brick) {
  const a = u - w / 2, b = u + w / 2;
  if (k.lo) return k.panel(farGlass, a, y, b, y + h, 0.06);
  k.panel(teal, a, y, b, y + h, 0.03);
  const g = k.glassFor({ glass, lit: 0.3 }), f = 0.07, tr = y + h * 0.26;
  if (!k.hi) return k.panel(g, a + f, y + f, b - f, y + h - f, 0.05);
  k.panel(g, a + f, y + f, b - f, tr - 0.04, 0.045);
  k.panel(g, a + f, tr + 0.04, u - 0.025, y + h - f, 0.045);
  k.panel(g, u + 0.025, tr + 0.04, b - f, y + h - f, 0.045);
  const j = 0.14, d = 0.13;
  k.box(jamb, a - j, y, 0, a, y + h, d, 'nbt');
  k.box(jamb, b, y, 0, b + j, y + h, d, 'nbt');
  k.box(jamb, a - j, y + h, 0, b + j, y + h + j, d, 'n');
  k.relief(stone, a - j, y - 0.1, b + j, y, d + 0.04);
}

function louver(k: Kit, u: number, w: number, h: number, y: number) {
  if (k.lo) return k.panel(louverM, u - w / 2, y, u + w / 2, y + h, 0.06);
  k.panel(M.shadow, u - w / 2, y, u + w / 2, y + h, 0.03);
  if (k.hi) for (let v = y + 0.08; v < y + h - 0.12; v += 0.2) k.panel(louverM, u - w / 2 + 0.04, v, u + w / 2 - 0.04, v + 0.12, 0.06);
  else k.panel(tint(louverM, 0.8), u - w / 2 + 0.04, y, u + w / 2 - 0.04, y + h, 0.05);
}

function slots(k: Kit, a: number, b: number, y0: number, y1: number, pitch = 0.42) {
  k.panel(slot, a, y0, b, y1, 0.03);
  if (!k.hi) return;
  const n = Math.max(1, Math.round((b - a) / pitch)), p = (b - a) / n;
  for (let i = 0; i <= n; i++) k.box(stone, a + i * p - 0.05, y0, 0, a + i * p + 0.05, y1, 0.08, 'nbt');
  k.relief(stone, a - 0.05, y1, b + 0.05, y1 + 0.08, 0.1);
  k.relief(stone, a - 0.05, y0 - 0.08, b + 0.05, y0, 0.1);
}

function triple(k: Kit, c: number, y: number, h: number, w = 1.12, gap = 1.42, cap = 0) {
  if (k.lo) return k.panel(farGlass, c - gap - w / 2, y, c + gap + w / 2, y + h, 0.06);
  for (const d of [-gap, 0, gap]) {
    win(k, c + d, w, h, y);
    if (cap) k.panel(brown, c + d - w / 2, y + h + 0.05, c + d + w / 2, y + h + cap, 0.03);
  }
}

const line = (k: Kit, L: number, y: number, h = 0.14, u0 = 0, d = 0.07) => { if (k.mid) k.relief(stone, u0, y, L, y + h, d); };

function flutes(k: Kit, a: number, b: number, y0: number, y1: number, n: number, m: Mat = stone, d = 0.08) {
  if (k.lo) return;
  k.relief(k.hi ? tint(m, 0.86) : m, a, y0, b, y1, d);
  if (!k.hi) return;
  const w = (b - a) / n;
  for (let i = 0; i < n; i++) k.box(m, a + (i + 0.2) * w, y0, d, a + (i + 0.8) * w, y1, d + 0.06, 'nb');
}

function spandrel(k: Kit, u: number, w: number, y0: number, y1: number, roundel = false) {
  if (k.lo) return;
  k.panel(brickD, u - w / 2, y0, u + w / 2, y1, 0.02);
  if (!k.hi) return;
  const c = (y0 + y1) / 2;
  if (roundel) { disc(k, stoneD, u, c, 0.34, 0.05, 14); disc(k, stone, u, c, 0.24, 0.07, 12); return; }
  for (const s of [-1, 1]) k.relief(brick, u + s * 0.16 - 0.04, c - 0.3, u + s * 0.16 + 0.04, c + 0.22, 0.06);
  k.relief(brick, u - 0.2, c + 0.16, u + 0.2, c + 0.25, 0.06);
}

function leaves(k: Kit, u: number, y0: number, y1: number, n: number) {
  if (k.lo) return;
  k.panel(brickD, u - 0.4, y0, u + 0.4, y1, 0.02);
  if (!k.hi) return k.panel(stone, u - 0.14, y0 + 0.1, u + 0.14, y1 - 0.1, 0.04);
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    for (const s of [-1, 1]) k.polyTo(stoneD, [[u, y + 0.04, 0.04], [u + s * 0.2, y + h * 0.45, 0.04], [u + s * 0.14, y + h * 0.85, 0.04], [u, y + h, 0.04]], [0, 0, 1]);
  }
}

function recess(k: Kit, m: Mat, c: number, w: number, h: number, d: number, back: Mat = M.shadow) {
  k.panel(back, c - w / 2, -0.3, c + w / 2, h, 0.03);
  if (k.lo) return;
  k.box(m, c - w / 2 - 0.25, -1, 0, c - w / 2, h, d, 'nb');
  k.box(m, c + w / 2, -1, 0, c + w / 2 + 0.25, h, d, 'nb');
  k.box(m, c - w / 2 - 0.25, h, 0, c + w / 2 + 0.25, h + 0.25, d, 'n');
}

function blindBay(k: Kit, c: number, w: number, y: number, h: number) {
  if (k.lo) return;
  k.panel(tint(brick, 0.86), c - w / 2, y, c + w / 2, y + h, 0.025);
  k.relief(stone, c - w / 2 - 0.1, y + h, c + w / 2 + 0.1, y + h + 0.18, 0.07);
  if (!k.hi) return;
  for (const s of [-1, 1]) k.box(brick, c + s * (w / 2 + 0.08) - 0.08, y - 0.2, 0, c + s * (w / 2 + 0.08) + 0.08, y + h, 0.1, 'nbt');
  for (const t of [-1, 1]) k.relief(brick, c + t * w / 6 - 0.06, y, c + t * w / 6 + 0.06, y + h, 0.05);
  k.relief(brick, c - w / 2, y + h * 0.72, c + w / 2, y + h * 0.72 + 0.1, 0.06);
  dentils(k, stone, c - w / 2, c + w / 2, y + h + 0.18, 0.14, 0.05, 0.3);
}

function trimWall(k: Kit, e: Edge, h: number, base: number, scallop = false) {
  k.wall(brick, e, -3, h);
  k.on(e, () => {
    const L = e.len;
    k.relief(stone, -0.05, k.lo ? 0 : -1, L + 0.05, base, 0.08);
    k.relief(stone, -0.06, h - 0.12, L + 0.06, h + 0.06, 0.09, k.lo ? 0 : -0.4);
    line(k, L, h - 0.95, 0.26);
    dentils(k, stoneD, 0, L, h - (scallop ? 1.08 : 0.95), 0.18, scallop ? 0.03 : 0.08, 0.42);
    if (h > 11) { line(k, L, 9.75); line(k, L, 4.7); }
  });
}

function towerFace(k: Kit, e: Edge, side: Side) {
  const L = e.len, low = side === 'N' ? HL - 0.6 : side === 'E' ? HB - 0.6 : -3, open = low < 0;
  k.wall(brick, e, low, 19.95);
  const floors = FL.map((f, j) => ({ y: f[0], h: f[1], j })).filter((f) => f.y > low + 0.3);
  k.on(e, () => {
    [CW / 2, L - CW / 2].forEach((u, i) => {
      if (k.lo) { const f0 = floors[0]; k.panel(farGlass, u - 0.6, f0.y, u + 0.6, 19.6, 0.06); if (open) win(k, u, 1.2, 2.5, 1.95); return; }
      for (const f of floors) {
        if (side === 'S' && i === 1) louver(k, u, 1.16, f.h, f.y);
        else win(k, u, 1.2, f.h, f.y);
        if (f.j) spandrel(k, u, 1.2, FL[f.j - 1][0] + FL[f.j - 1][1], f.y, f.j === 1);
      }
      if (open) { if (side === 'S' && i === 1) louver(k, u, 1.16, 2.5, 1.95); else win(k, u, 1.2, 2.5, 1.95); }
      const a = i ? L - CW : 0;
      if (open) { k.relief(stone, a - 0.05, -1, a + CW, 0.95, 0.09); line(k, a + CW, 5, 0.14, a); line(k, a + CW, 5.75, 0.14, a); }
      if (k.hi) for (const s of [-0.78, 0.7]) k.relief(brick, u + s, Math.max(low, 6), u + s + 0.08, 19.6, 0.05);
      slots(k, a + 0.12, a + CW - 0.12, 20.12, 20.62);
    });
  });

  const span: [number, number] = [CW, L - CW], c = (L - 2 * CW) / 2, W = 2 * c, us = [c - 1.78, c, c + 1.78];
  k.on(e, () => {
    if (open) k.box(ashlar, span[0], -3, -0.1, span[1], 5.25, PJ);
    k.box(brick, span[0], open ? 5.25 : low, -0.1, span[1], 19.95, PJ);
    k.box(lit1, span[0], 19.95, -2.2, span[1], 22.4, PJ);
    if (k.mid) k.box(lit2, span[0] - 0.04, 22.4, -2.2, span[1] + 0.04, 22.52, PJ + 0.04);
  });
  k.on(shift(e, span[0], span[1], PJ), () => {
    if (k.lo) {
      for (const u of us) k.panel(farGlass, u - 0.6, floors[0].y, u + 0.6, 19.6, 0.06);
      if (side === 'W') k.panel(M.shadow, c - 1.35, 0, c + 1.35, 3.6, 0.06);
      if (side === 'S') k.panel(farGlass, c - 2.2, 1.95, c + 2.2, 4.6, 0.06);
      return;
    }
    for (const f of floors) for (const u of us) {
      win(k, u, 1.22, f.h, f.y);
      if (f.j) spandrel(k, u, 1.22, FL[f.j - 1][0] + FL[f.j - 1][1], f.y);
    }
    for (const s of [-1, 1]) {
      k.relief(brick, c + s * 0.89 - 0.14, Math.max(low, 5.95), c + s * 0.89 + 0.14, 19.95, 0.12);
      k.relief(brick, c + s * 2.58 - 0.1, Math.max(low, 5.95), c + s * 2.58 + 0.1, 19.95, 0.1);
      for (const d of [0.89, 2.58]) {
        k.relief(lit1, c + s * d - 0.14, 19.9, c + s * d + 0.14, 22.6, 0.16);
        k.relief(lit2, c + s * d - 0.06, 20.2, c + s * d + 0.06, 22.75, 0.22);
      }
    }
    flutes(k, 0.05, 0.4, 20, 22.3, 2, lit2, 0.05); flutes(k, W - 0.4, W - 0.05, 20, 22.3, 2, lit2, 0.05);
    for (const u of us) leaves(k, u, 19.85, 22.3, 4);
    if (!open) return;

    if (side === 'S') { for (const u of us) win(k, u, 1.05, 2.7, 1.95); k.relief(stone, -0.04, -1, W + 0.04, 0.95, 0.12); }
    else {
      for (const [a, b] of [[-0.04, c - 1.35], [c + 1.35, W + 0.04]]) {
        k.box(stone, a, -1, 0, b, 4.75, 0.45, 'nb');
        if (k.hi) for (let y = 1.1; y < 4.6; y += 0.65) k.panel(stoneD, a === -0.04 ? a : c + 1.6, y, a === -0.04 ? c - 1.6 : b, y + 0.04, 0.46);
      }
      doors(k, doorGlass, teal, c, 2.7, 3.55, 4, 0.04);
      if (k.hi) for (const s of [-0.13, 0.1]) k.box(M.steel, c + s, 0.95, 0.1, c + s + 0.03, 1.7, 0.16);
      k.box(stone, c - 1.35, 3.55, 0, c + 1.35, 4.75, 0.45, 'new');
      if (k.hi) {
        for (let i = 0; i < 16; i++) { const x = c - 1.5 + i * 0.1875; k.poly(stoneD, [[x, 3.62, 0.46], [x + 0.09, 3.62, 0.46], [x + 0.18, 3.86, 0.46], [x + 0.09, 3.86, 0.46]]); }
        k.panel(stoneD, c - 1.6, 3.98, c + 1.6, 4.02, 0.46);
        k.panel(stoneD, c - 1.6, 4.6, c + 1.6, 4.64, 0.46);
        for (const s of [-1, 1]) for (let y = 0.3; y < 3.5; y += 0.25) { const x = c + s * 1.48; k.poly(stoneD, [[x - 0.09, y, 0.46], [x + 0.09, y + 0.08, 0.46], [x + 0.09, y + 0.18, 0.46], [x - 0.09, y + 0.1, 0.46]]); }
      }
      k.sign({ text: 'CITY BUILDING', fg: 0x6f6450, bg: null, font: 'serif' }, c, 4.3, 3.3, 0.62, 0.47);
      k.light([c, 3.2, 1.2], 0xffc98a, 1, 10);
    }
    k.box(stone, c - 2.65, 5.02, 0, c + 2.65, 5.3, 1, 'n');
    k.box(stone, c - 2.65, 5.3, 0.82, c + 2.65, 6, 0.98, 'bt');
    k.box(stone, c - 2.72, 6, 0.75, c + 2.72, 6.14, 1.05, '');
    for (const u of [c - 2.65, c + 2.49]) k.box(stone, u, 5.3, 0, u + 0.16, 6.14, 0.85, 'nb');
    if (k.hi) {
      for (let i = 0; i < 11; i++) { const u = c - 2.3 + i * 0.46; k.box(stone, u - 0.1, 4.78, 0.3, u + 0.1, 5.02, 0.8, 'nt'); }
      for (let i = 0; i < 5; i++) for (let q = -1; q <= 1; q++) k.panel(stoneD, c - 2 + i + q * 0.14 - 0.04, 5.38, c - 2 + i + q * 0.14 + 0.04, 5.92, 0.99);
    }
  });
}

function crown(k: Kit) {
  const at = (sx: number, sz: number, a: number, b: number): P2 => [CX + sx * a, CZ + sz * b];
  const oct = (o: number, cut: number): P2[] => [at(1, 1, o - cut, o), at(1, 1, o, o - cut), at(1, -1, o, o - cut), at(1, -1, o - cut, o), at(-1, -1, o - cut, o), at(-1, -1, o, o - cut), at(-1, 1, o, o - cut), at(-1, 1, o - cut, o)];
  const O = 6.55, CUT = 2.9, TOP = 25.6;
  const ring = oct(O, CUT);
  k.prism(lit1, ring, 20.8, TOP, null);
  for (const e of edgesOf(ring)) k.on(e, () => {
    const c = e.len / 2;
    if (e.len > 5) {
      for (const d of [-1.78, 0, 1.78]) {
        if (e.side === 'E' && d === 0) louver(k, c, 0.72, 1.6, 22.85); else win(k, c + d, 0.72, 1.6, 22.85, lit1);
        leaves(k, c + d, 24.65, 25.45, 1);
      }
      if (k.mid) for (const d of [-2.58, -0.89, 0.89, 2.58]) k.relief(lit2, c + d - 0.06, 22.4, c + d + 0.06, TOP, 0.1);
      flutes(k, 0.15, 0.85, 23.6, 25.4, 4, lit2, 0.03); flutes(k, e.len - 0.85, e.len - 0.15, 23.6, 25.4, 4, lit2, 0.03);
    } else {
      flutes(k, c - 0.75, c + 0.75, 22.6, 25.2, 6, lit2, 0.06);
      k.box(lit2, c - 0.6, 21, 0, c + 0.6, 23.1, 0.35, 'nb');
      if (k.mid) { k.box(lit2, c - 1, 21, 0, c + 1, 22.5, 0.6, 'nb'); k.box(stoneD, c - 1.3, 21, 0, c + 1.3, 21.95, 0.85, 'nb'); }
      if (k.hi) for (const d of [-0.36, -0.12, 0.12, 0.36]) k.panel(slot, c + d - 0.05, 22.55, c + d + 0.05, 23, 0.37);
    }
  });
  k.prism(copper, oct(O + 0.08, CUT), TOP - 0.05, TOP + 0.25, null, k.mid);
  const N = k.pick(7, 4, 1), R0 = O + 0.05, R = R0 - 1.05, Y0 = TOP + 0.25, Y = (d: number) => Y0 + 5.2 * (d / R);
  const skin = (d0: number, y0: number, d1: number, y1: number, m: Mat) => {
    const A = oct(R0 - d0, CUT * (R0 - d0) / R0), B = oct(R0 - d1, CUT * (R0 - d1) / R0);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      k.polyTo(m, [[A[i][0], y0, A[i][1]], [A[j][0], y0, A[j][1]], [B[j][0], y1, B[j][1]], [B[i][0], y1, B[i][1]]], [A[i][0] + A[j][0] - 2 * CX, 2, A[i][1] + A[j][1] - 2 * CZ]);
    }
  };
  for (let i = 0; i < N; i++) {
    const d0 = (i * R) / N, d1 = ((i + 1) * R) / N;
    if (k.mid) { const lip = (d1 - d0) * 0.12; skin(d0, Y(d0), d0 + lip, Y(d0) + (Y(d1) - Y(d0)) * 0.3, tint(copper, 0.72)); skin(d0 + lip, Y(d0) + (Y(d1) - Y(d0)) * 0.3, d1, Y(d1), copper); }
    else skin(d0, Y(d0), d1, Y(d1), copper);
  }
  if (k.hi) {
    const A = oct(R0, CUT), B = oct(R0 - R, CUT * (R0 - R) / R0);
    for (let i = 0; i < 8; i++) k.beam(tint(copper, 0.85), [A[i][0], Y0 + 0.05, A[i][1]], [B[i][0], Y(R) + 0.05, B[i][1]], 0.12);
  }
  const L0 = Y(R) - 0.4;
  for (const [w, a, b] of [[1.0, L0, L0 + 1.5], [0.7, L0 + 1.5, L0 + 2.8], [0.45, L0 + 2.8, L0 + 3.9]]) {
    k.cbox(copper, CX, a, CZ, 2 * w, b - a, w * 1.24);
    k.cbox(copper, CX, a, CZ, w * 1.24, b - a + 0.01, 2 * w);
    if (k.mid) k.cbox(tint(copper, 0.85), CX, a, CZ, w * 1.6, b - a + 0.14, w * 1.6);
    if (k.hi) for (const e of Object.values(sides(CX - w, CZ - w, CX + w, CZ + w))) k.on(e, () => k.panel(M.shadow, w - 0.14, a + 0.35, w + 0.14, b - 0.25, 0.02));
  }
  const T = L0 + 3.9;
  k.cbox(copper, CX, T - 0.05, CZ, 0.6, 0.4, 0.6);
  k.cyl(M.steel, CX, T + 0.3, CZ, 0.1, 9, 6, 0.05);
  if (k.mid) for (const [y, w] of [[T + 0.9, 1.1], [T + 1.5, 1.1]]) {
    k.beam(M.steel, [CX - w, y, CZ], [CX + w, y, CZ], 0.07);
    k.beam(M.steel, [CX, y, CZ - w], [CX, y, CZ + w], 0.07);
  }
  if (k.mid) for (const [dx, dz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) k.beam(M.steel, [CX + dx, T + 0.6, CZ + dz], [CX + dx, T + 2.4, CZ + dz], 0.08);
  for (const [dx, dz] of [[0, 9], [-9, 0], [0, -9]]) k.light([CX + dx, 24, CZ + dz], 0xdde6ff, 2.5, 22);
}

function lowWing(k: Kit) {
  const XW = -25.45, ZN = -10.6, bend: P2 = [-6.2, -10.8], ne: P2 = [30.2, 0.8];
  const hi = shiftAlong(bend, ne, 4.9), inn = inward(bend, ne, hi, 6);
  const pts: P2[] = [[XW, Z0 + 0.2], [XW, ZN + 1.3], [XW + 1.3, ZN], bend, hi, inn, [X1 - 0.3, Z0 + 0.2]];
  k.cap(roof, pts, HL - 0.5);
  if (k.mid) k.parapet(brick, pts, HL - 0.5, 0.5, 0.35);
  k.solidPrism(pts, -3, HL);

  const plain = (e: Edge, us: number[], paired: boolean, w: number) => {
    trimWall(k, e, HL, 0.95);
    k.on(e, () => {
      line(k, e.len, 4.95); line(k, e.len, 5.6);
      for (const u of us) {
        win(k, u, w, 2, 6.35);
        if (paired && k.mid) for (const d of [-0.42, 0.42]) win(k, u + d, 0.66, 2.75, 1.75); else win(k, u, paired ? 1.5 : w, 2.75, 1.75);
        dentils(k, stoneD, u - 0.55, u + 0.55, 8.6, 0.3, 0.03, 0.24);
        if (paired && k.hi) { k.relief(brick, u - 0.97, 1.5, u - 0.89, 8.95, 0.16); k.relief(brick, u + 0.89, 1.5, u + 0.97, 8.95, 0.16); k.relief(brick, u - 0.97, 8.95, u + 0.97, 9.03, 0.16); }
      }
    });
  };
  const frameBay = (a: number, b: number) => {
    if (k.lo) return;
    flutes(k, a, a + 0.3, 0.55, 8.95, 2); flutes(k, b - 0.3, b, 0.55, 8.95, 2);
    k.relief(stone, a, 8.72, b, 9, 0.07);
  };
  const west = new Edge([XW, ZN + 1.3], [XW, Z0]);
  plain(west, [1.15, west.len / 2, west.len - 1.15], true, 1);
  const ch = new Edge([XW + 1.3, ZN], [XW, ZN + 1.3]);
  plain(ch, [ch.len / 2], false, 0.8);

  const split = lerpPt(pts[2], bend, (XW + 1.3 + 16.7) / (XW + 1.3 - bend[0]));
  const pav = new Edge(split, pts[2]);
  plain(pav, [0.95, pav.len - 0.95], false, 0.85);
  const n = k.pick(7, 5, 3), bow: P2[] = Array.from({ length: n + 1 }, (_, i) => { const t = (2 * i) / n - 1; return pav.at(pav.len / 2 + t * 1.7, 0.95 * (1 - t * t) ** 0.6); });
  for (let i = 0; i < n; i++) {
    const g = new Edge(bow[i], bow[i + 1]), w = Math.min(0.6, g.len * 0.8);
    k.wall(brick, g, -3, 9.05);
    k.on(g, () => {
      if (i === n >> 1) win(k, g.len / 2, w, 2.6, 1.75);
      if (k.lo) return;
      if (n === 7 && i % 2 === 0) flutes(k, 0.04, g.len - 0.04, 5.9, 8.5, 2);
      else if (i % 2 === (n >> 1) % 2 || n === 5) win(k, g.len / 2, w, 2.6, 5.95);
      k.relief(stone, 0, 8.7, g.len, 9.05, 0.08);
      k.relief(stone, 0, -1, g.len, 0.95, 0.08);
    });
  }
  k.cap(stone, bow, 9.05);
  k.solidPrism(bow, -3, 9);

  const st = new Edge(bend, split);
  trimWall(k, st, HL, 0.55, true);
  k.on(st, () => {
    const cb = st.u(-12.9, -10.7), cp = st.u(-8.45, -10.7);
    triple(k, cb, 5.75, 2.1, 1.12, 1.42, 0.8);
    frameBay(cb - 2.5, cb + 2.5);
    recess(k, ashlar, cb, 3.4, 3.1, 0.5, doorGlass);
    if (k.mid) {
      doors(k, doorGlass, teal, cb, 2.4, 2.8, 2, 0.12, 2.2);
      k.box(M.lamp, cb - 1, 3.05, 0.15, cb + 1, 3.1, 0.35, 't');
      win(k, cp, 1, 2.6, 1);
      flutes(k, cp - 0.85, cp - 0.55, 0.6, 8.8, 2); flutes(k, cp + 0.55, cp + 0.85, 0.6, 8.8, 2);
      k.relief(stone, cp - 0.48, 3.9, cp + 0.48, 8.8, 0.04);
    }
    k.light([cb, 2.8, 1.2], 0xffc98a, 0.8, 9);
  });

  const dg = new Edge(hi, bend);
  trimWall(k, dg, HL, 0.55, true);
  k.on(dg, () => {
    triple(k, dg.len / 2, 5.75, 2.1, 1.05, 1.3, 0.8); triple(k, dg.len / 2, 1, 2.35, 1.05, 1.3);
    frameBay(0.05, dg.len - 0.05);
  });
  return { hi, inn, ne, bend };
}

const shiftAlong = (a: P2, b: P2, d: number): P2 => lerpPt(a, b, d / Math.hypot(b[0] - a[0], b[1] - a[1]));
function inward(a: P2, b: P2, p: P2, d: number): P2 { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d]; }

function turret(k: Kit, e: Edge) {
  const c = e.len - 0.9, hw = 1.5, d = 0.35;
  k.on(e, () => {
    k.box(brick, c - hw, -3, -3, c + hw, 14.4, d, 'b', stone);
    k.box(brick, c - hw + 0.3, 14.4, -2.7, c + hw - 0.3, 15.6, d - 0.3, 'b', stone);
    k.box(brick, c - hw + 0.55, 15.6, -2.45, c + hw - 0.55, 16.6, d - 0.55, 'b', stone);
    const [x0, x1, z0, z1, y] = [c - 0.9, c + 0.9, -2.4, d - 0.6, 16.6], apex: V3 = [c, 17.4, (z0 + z1) / 2];
    const q: V3[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
    for (let i = 0; i < 4; i++) { const A = q[i], B = q[(i + 1) % 4]; k.polyTo(copper, [A, B, apex], [(A[0] + B[0]) / 2 - c, 1, (A[2] + B[2]) / 2 - apex[2]]); }
  });
  k.on(shift(e, c - hw, c + hw, d), () => {
    const m = hw;
    win(k, m, 1.1, 2.2, 1.5);
    win(k, m, 1.1, 2.3, 6.0);
    k.box(stone, m - 1.05, 5.1, 0, m + 1.05, 5.95, 0.6, 'n');
    if (k.lo) return;
    k.panel(M.shadow, m - 0.3, 9.6, m + 0.3, 12.2, 0.03);
    for (const s of [-1, 1]) {
      k.relief(stone, m + s * 0.55 - 0.12, 9.2, m + s * 0.55 + 0.12, 12.8, 0.14);
      k.relief(brick, m + s * 1.05 - 0.15, 9.4, m + s * 1.05 + 0.15, 12.4, 0.12);
    }
    k.relief(stone, m - 0.7, 9.2, m + 0.7, 9.5, 0.16);
    k.relief(stone, m - 0.2, 12.3, m + 0.2, 13.6, 0.14);
    k.relief(stone, 0, -1, 2 * hw, 0.55, 0.08);
    if (k.hi) for (let y = 9.7; y < 12; y += 0.42) for (const s of [-1, 1]) k.beam(stone, [m - s * 0.28, y, 0.06], [m + s * 0.28, y + 0.42, 0.06], 0.06);
  });
  k.solidPrism([e.at(c - hw, -3), e.at(c + hw, -3), e.at(c + hw, d), e.at(c - hw, d)], -3, 14.4);
}

function mainWing(k: Kit, w: ReturnType<typeof lowWing>) {
  const se: P2 = [27.2, 10.25], a = shiftAlong(w.ne, w.bend, 1.6);
  const end: P2[] = [[se[0] - 1.4, se[1]], [se[0] - 0.4, se[1] - 0.4], [se[0] + 0.4, se[1] - 1.3], [29.95, 2.2], [29.7, 1.2], a];
  const pts: P2[] = [[X1, se[1]], ...end, w.hi, w.inn, [X1, Z0 + 0.2]];
  k.cap(roof, pts, HB - 0.5);
  if (k.mid) k.parapet(brick, pts, HB - 0.5, 0.5, 0.35);
  k.solidPrism(pts, -3, HB);
  for (const [p, q] of [[w.hi, w.inn], [w.inn, [X1, Z0 + 0.2]]] as [P2, P2][]) k.wall(brick, new Edge(p, q), HL - 0.6, HB);

  const n = new Edge(a, w.hi), bw = n.len / 6;
  trimWall(k, n, HB, 0.55, true);
  k.on(n, () => {
    for (let i = 0; i < 6; i++) {
      const c = (i + 0.5) * bw;
      triple(k, c, 10.35, 1.75); triple(k, c, 6.2, 2.1);
      if (i === 1 || i === 4) triple(k, c, 1.2, 2.3); else blindBay(k, c, 3.8, 1, 2.7);
    }
    for (let i = 1; i < 6; i++) flutes(k, i * bw - 0.22, i * bw + 0.22, 0.6, 9.7, 2, brick);
  });
  for (let i = 0; i < end.length - 1; i++) {
    const e = new Edge(end[i], end[i + 1]);
    trimWall(k, e, HB, 0.55);
    if (e.len > 5) k.on(e, () => {
      for (const u of [1.6, 3.7]) {
        win(k, u, 1.15, 1.75, 10.35);
        win(k, u, 0.62, 1.9, 6.5);
        win(k, u, 1.05, 2.2, 1.5);
        if (k.mid) {
          k.panel(brickD, u - 0.6, 3.75, u + 0.6, 6.4, 0.02);
          for (const s of [-1, 1]) k.relief(brick, u + s * 0.72 - 0.1, 0.6, u + s * 0.72 + 0.1, 9.1, 0.14);
          k.relief(brick, u - 0.82, 9.0, u + 0.82, 9.2, 0.14);
        }
      }
    });
  }
  turret(k, new Edge(end[2], end[3]));
  const s = new Edge([X1, se[1]], end[0]), G = [13.9, 18.7, 23.3, 27.6];
  trimWall(k, s, HB, 0.8);
  k.on(s, () => {
    for (const u of [2.85, 8.1, 35.8]) triple(k, u, 10.35, 1.75, 1.02, 1.25);
    for (const u of G) {
      for (const d of [-0.85, 0.85]) { win(k, u + d, 1.05, 1.75, 10.35); win(k, u + d, 1.05, 2.1, 6.2); }
      if (k.mid) { k.relief(stone, u - 1.5, 6.05, u + 1.5, 6.2, 0.12); k.relief(brick, u - 1.5, 4.9, u + 1.5, 6.0, 0.05); }
      blindBay(k, u, 3.6, 1, 2.9);
    }
    for (const d of [-0.7, 0.7]) win(k, 35.8 + d, 1, 2.1, 6.2);
    win(k, 35.1, 1, 2.3, 1.7);
    const du = s.len - 0.85;
    k.panel(doorGlass, du - 0.6, -0.3, du + 0.6, 2.6, 0.1);
    if (k.mid) {
      doors(k, doorGlass, teal, du, 1.2, 2.6, 1, 0.12);
      for (const q of [-0.72, 0.72]) k.relief(stone, du + q - 0.12, -0.5, du + q + 0.12, 2.6, 0.2);
      k.relief(stone, du - 0.84, 2.6, du + 0.84, 3.4, 0.2);
      k.sign({ text: 'C P D', fg: 0x6f6450, bg: null, font: 'serif' }, du, 3.0, 1.2, 0.4, 0.22);
    }
    k.box(brick, 0, -3, 0, 11.2, 9.75, 0.55, 'nb', stone);
    k.box(brick, 30.15, -3, 0, 34.05, 11.6, 0.6, 'nb', stone);
  });
  const P = shift(s, 0, 11.2, 0.55);
  k.on(P, () => {
    const c1 = 2.95, c2 = 8.25;
    for (const c of [c1, c2]) triple(k, c, 6.1, 2.15, 1.1, 1.36, 0.6);
    recess(k, brick, c1, 3.9, 4.3, 0.6, mat('plain', 0x2a2622));
    if (k.mid) {
      k.panel(mat('plain', 0x6b5a48), c1 - 1.95, -0.3, c1 - 0.9, 4.3, 0.04);
      k.panel(mat('concrete', 0x6e6a64), c1 - 1.95, -0.3, c1 + 1.95, 0.5, 0.05);
      doors(k, doorGlass, teal, c1 + 0.4, 1.8, 2.6, 2, 0.06);
      dentils(k, stone, c1 - 1.95, c1 + 1.95, 4.05, 0.2, 0.06, 0.3);
    }
    blindBay(k, c2, 3.8, 1, 3.1);
    line(k, 11.2, 9.5, 0.25);
    for (const [p, q] of [[0.05, 0.75], [5.2, 6], [10.45, 11.15]]) { flutes(k, p, q, 0.85, 9.5, 4, brick, 0.2); if (k.mid) k.relief(stone, p, -1, q, 0.85, 0.3); }
    k.light([c1, 3.8, 0.8]);
  });
  k.solidPrism([s.at(0), s.at(11.2), s.at(11.2, 0.55), s.at(0, 0.55)], -3, 9.75);
  k.solidPrism([s.at(30.15), s.at(34.05), s.at(34.05, 0.6), s.at(30.15, 0.6)], -3, 11.6);
  k.on(shift(s, 30.15, 34.05, 0.6), () => {
    for (const u of [1.25, 2.65]) { win(k, u, 0.95, 2.1, 6.2); win(k, u, 0.95, 2.3, 1.7); }
    line(k, 3.9, 11.3, 0.3); line(k, 3.9, 4.7);
    if (k.mid) k.relief(stone, 0, -1, 3.9, 0.8, 0.08);
  });
  for (const [x0, z0, x1, z1, y] of [[-1.7, 2.8, 1.8, 7, 16.1], [18.2, 4.1, 22.8, 7.2, 15.2]]) k.box(brick, x0, HB - 0.6, z0, x1, y, z1, 'b', stone);
}

export default {
  key: 'champaign_city_building', name: 'City Building', ref: [-1380.6, -1009.4, -1324.6, -988.2],
  ids: ['osm:way/139208787'], match: /(?!)/, doors: [{ at: [-1381, -995], main: true }],
  view: [-1, 0.7], height: 13.6, ownCollision: true,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(OX, 0, OZ, 0, () => {
      const F = sides(X0, Z0, X1, Z1);
      for (const side of ['W', 'S', 'E', 'N'] as Side[]) towerFace(k, F[side], side);
      k.box(roof, X0 + 0.2, 19.9, Z0 + 0.2, X1 - 0.2, 21.2, Z1 - 0.2);
      for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const steps = k.mid ? [[0, 19.95, 20.75], [0.2, 20.75, 21.05], [0.55, 21.05, 21.35], [0.95, 21.35, 21.65]] : [[0, 19.95, 20.8], [0.6, 20.8, 21.5]];
        for (const [i, a, b] of steps) k.box(lit2, sx ? X1 - CW : X0 + i, a, sz ? Z1 - CW : Z0 + i, sx ? X1 - i : X0 + CW, b, sz ? Z1 - i : Z0 + CW);
      }
      k.solid(X0 - PJ, -3, Z0, X1, 21, Z1 + PJ);
      crown(k);
      mainWing(k, lowWing(k));
    });
  },
} satisfies Model;
