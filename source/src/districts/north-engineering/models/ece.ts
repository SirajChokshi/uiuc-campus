import type { XZ } from '../../../core/data.ts';
import { Edge, M, cross, mat, rect, shade, sub, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const RED = 0x96402c, ORANGE = 0xbb6c42;
const red = mat('stone', RED, { r: 0.75 });
const orange = mat('stone', ORANGE, { r: 0.75 });
const redP = mat('plain', RED, { r: 0.75 });
const orangeP = mat('plain', ORANGE, { r: 0.75 });
const rod = mat('plain', 0x8a3826, { r: 0.6 });
const rodFar = mat('plain', 0x743024, { r: 0.7 });
const rodFarOpen = mat('plain', 0x5e3d38, { r: 0.5, glow: 0.25 });
const backing = mat('plain', 0x6a3024, { r: 0.8 });
const reveal = mat('plain', 0xc9b2a2, { r: 0.6 });
const granite = mat('concrete', 0xbdbfc0, { r: 0.55 });
const apron = mat('concrete', 0x4a4b4e, { r: 0.7 });
const glass = mat('glass', 0x46596a, { r: 0.12, m: 0.5 });
const glassD = mat('glass', 0x34444f, { r: 0.12, m: 0.5 });
const glassLit = mat('glass', 0x4d6070, { r: 0.12, m: 0.45, glow: 0.6 });
const spandrel = mat('plain', 0x2b3138, { r: 0.4, m: 0.3 });
const alu = mat('plain', 0x959a9e, { r: 0.4, m: 0.4 });
const aluD = mat('plain', 0x5c6064, { r: 0.45, m: 0.4 });
const steel = mat('plain', 0x46494d, { r: 0.5, m: 0.4 });
const hood = mat('plain', 0x3b4754, { r: 0.45, m: 0.4 });
const canopyM = mat('plain', 0x8f959c, { r: 0.55, m: 0.35 });
const beamM = mat('plain', 0x80868c, { r: 0.5, m: 0.35 });
const clad = mat('metal', 0x9a9fa5, { r: 0.5, m: 0.25 });
const deck = mat('plain', 0xbdbfc2);
const deckM = mat('plain', 0xb4b7ba);
const precast = mat('concrete', 0xb9b6ae);
const white = mat('plain', 0xe4e4df, { r: 0.55 });
const pv = mat('glass', 0x2a3248, { r: 0.3, m: 0.35 });
const pvBack = mat('plain', 0x73777e, { r: 0.6, m: 0.2 });

const OX = -88.85, OZ = -825.35, YAW = 0.0128, CS = Math.cos(YAW), SN = Math.sin(YAW);
const toW = (x: number, z: number): XZ => [OX + x * CS + z * SN, OZ - x * SN + z * CS];

const N0 = -33.2, N1 = -20.2, M1 = -5.2, C0 = 18.4, C1 = 33.0;
const AW = -41.6, AE = 42.3, BW = -37.15, BE = 37.9, CE = 37.0, CW = -39.3;
const FL = [0, 5.3, 10.0, 14.7, 19.4, 24.0];
const TOP_A = 30, ROOF_A = 29.5, ROOF_B = 23.9, TOP_B = 25.0, ROOF_C = 14.8, TOP_C = 15.9;
const SCR = 38.7, SCR_TOP = 16.6;
const CAN0 = -38.6, CAN1 = 43.6, COLZ = 40.3;
const PZ = 2.1, PW = 5.3, PT = 0.65, PH = 9.3, PG = 38.6, PF = 40.6;
const NOTCH = 34.6, NZ1 = PZ + PW + PT;
const V0 = -41.8, V1 = -35.6, VZ0 = 30.6, VZ1 = 35.2, VH = 3.85;

const S = (x0: number, x1: number, z: number) => new Edge([x0, z], [x1, z]);
const N = (x0: number, x1: number, z: number) => new Edge([x1, z], [x0, z]);
const E = (x: number, z0: number, z1: number) => new Edge([x, z1], [x, z0]);
const W = (x: number, z0: number, z1: number) => new Edge([x, z0], [x, z1]);

let G: (x: number, z: number) => number = () => 0;

function face(k: Kit, m: Mat, p: V3[], to: V3, su: number, sv: number) {
  const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0) p = [...p].reverse();
  const flat = Math.abs(to[1]) > 0.7;
  const uv = p.map((q): P2 => (flat ? [q[0] / su, -q[2] / sv] : [(Math.abs(to[0]) > Math.abs(to[2]) ? q[2] : q[0]) / su, q[1] / sv]));
  k.poly(m, p, uv);
}
const courses = (m: Mat): [number, number] => (m.s === 'stone' ? [6, 2.4] : m.s === 'concrete' ? [2.4, 2.4] : [4, 4]);

function blk(k: Kit, m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top: Mat = m) {
  if (k.lo || m.s === 'plain' || m.s === 'metal') return k.box(m, x0, y0, z0, x1, y1, z1, skip, top);
  const [su, sv] = courses(m), h = (c: string) => !skip.includes(c);
  const side = (a: V3, b: V3, to: V3) => {
    if (y0 < 1 && y1 > 4) {
      const ym = Math.max(0, y0) + 3;
      face(k, m, [[a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], ym, b[2]], [a[0], ym, a[2]]], to, su, sv);
      face(k, m, [[a[0], ym, a[2]], [b[0], ym, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]]], to, su, sv);
    } else face(k, m, [a, b, [b[0], y1, b[2]], [a[0], y1, a[2]]], to, su, sv);
  };
  if (h('s')) side([x0, y0, z1], [x1, y0, z1], [0, 0, 1]);
  if (h('n')) side([x1, y0, z0], [x0, y0, z0], [0, 0, -1]);
  if (h('e')) side([x1, y0, z1], [x1, y0, z0], [1, 0, 0]);
  if (h('w')) side([x0, y0, z0], [x0, y0, z1], [-1, 0, 0]);
  if (h('t')) face(k, top, rect(x0, z0, x1, z1).map(([x, z]): V3 => [x, y1, z]), [0, 1, 0], su, sv);
  if (h('b')) face(k, m, rect(x0, z0, x1, z1).map(([x, z]): V3 => [x, y0, z]), [0, -1, 0], su, sv);
}
const solidBlk = (k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y1: number, skip = 'b', top: Mat = deck) => {
  blk(k, m, x0, -3, z0, x1, y1, z1, skip, top);
  k.solid(x0, -3, z0, x1, y1, z1);
};

const rel = (k: Kit, m: Mat, u0: number, y0: number, u1: number, y1: number, d: number) => {
  if (k.lo) return k.panel(m, u0, y0, u1, y1, Math.max(d, 0.1));
  blk(k, m, u0, y0, 0, u1, y1, d, k.hi ? 'n' : 'nb');
};

const glz = (k: Kit, g: Mat, lit: number): Mat => ({ ...g, c: shade(g.c, 0.93 + k.rnd() * 0.14), glow: k.rnd() < lit ? 0.35 + k.rnd() * 0.6 : 0 });

interface GlazeO { upper?: Mat; g?: Mat; f?: Mat; bay?: number; tr?: number[]; d?: number; lit?: number; group?: number; deep?: boolean }
function glaze(k: Kit, u0: number, y0: number, u1: number, y1: number, o: GlazeO = {}) {
  const w = u1 - u0;
  if (w < 0.2 || y1 - y0 < 0.2) return;
  const g = o.g ?? glass, f = o.f ?? aluD, n = Math.max(1, Math.round(w / (o.bay ?? 1.5))), d = o.d ?? 0.05, lit = o.lit ?? 0.4, bw = w / n;
  if (!k.hi) {
    const cm: Mat = { s: 'curtain', c: shade(g.c, 1.02), glow: lit * 1.4 };
    k.panel(cm, u0, y0, u1, y1, d + (k.lo ? 0.1 : 0.02), [[0, 0], [n, 0], [n, 1], [0, 1]]);
    return;
  }
  const grp = o.group ?? 2;
  for (let i = 0; i < n; i += grp) {
    const j = Math.min(n, i + grp);
    const m = g.glow ? g : glz(k, g, lit), split = o.upper ? o.tr![0] : y1;
    k.panel(m, u0 + i * bw, y0, u0 + j * bw, split, d);
    if (o.upper) k.panel({ ...o.upper, glow: (m.glow ?? 0) * 0.6 }, u0 + i * bw, split, u0 + j * bw, y1, d);
  }
  if (o.deep) {
    for (let i = 0; i <= n; i++) { const u = u0 + i * bw; k.box(f, u - 0.04, y0, d, u + 0.04, y1, d + 0.1, 'nbt'); }
    for (const y of [y0 + 0.05, y1 - 0.05, ...(o.tr ?? [])]) k.box(f, u0, y - 0.05, d, u1, y + 0.05, d + 0.06, 'new');
  } else {
    for (let i = 0; i <= n; i++) { const u = u0 + i * bw; k.panel(f, u - 0.05, y0, u + 0.05, y1, d + 0.04); }
    for (const y of o.tr ?? []) k.panel(f, u0, y - 0.05, u1, y + 0.05, d + 0.07);
  }
}

function strip(k: Kit, u0: number, y0: number, u1: number, y1: number, o: GlazeO = {}) {
  if (k.hi) {
    k.panel(spandrel, u0 - 0.08, y0 - 0.06, u1 + 0.08, y1 + 0.1, 0.04);
    k.box(aluD, u0 - 0.1, y0 - 0.12, 0, u1 + 0.1, y0 - 0.03, 0.16, 'n');
  }
  glaze(k, u0, y0, u1, y1, { group: 3, ...o, d: 0.08 });
}

function rodRun(k: Kit, m: Mat, u0: number, u1: number, y: number, d: number, r: number, open: boolean) {
  if (!k.hi) {
    const a: V3[] = [[u0, y - r, d], [u1, y - r, d], [u1, y + r, d], [u0, y + r, d]];
    k.poly(m, a);
    if (open) k.poly(m, [...a].reverse());
    return;
  }
  const f = d + r * 0.7, bk = d - r * 0.7;
  k.panel(m, u0, y - r, u1, y + r, f);
  k.quad(tint(m, 0.9), [u0, y + r, f], [u1, y + r, f], [u1, y + r, bk], [u0, y + r, bk]);
  k.quad(m, [u0, y - r, bk], [u1, y - r, bk], [u1, y - r, f], [u0, y - r, f]);
  if (open) k.quad(m, [u1, y - r, bk], [u0, y - r, bk], [u0, y + r, bk], [u1, y + r, bk]);
}
function rods(k: Kit, u0: number, u1: number, y0: number, y1: number, d: number, pitch = 0.3, r = 0.055, open = false) {
  const dense = r * 2 > pitch * 0.5;
  if (k.lo) {
    const m = !dense && (open || pitch > 0.3) ? rodFarOpen : rodFar;
    k.panel(m, u0, y0, u1, y1, d);
    if (open) k.quad(m, [u1, y0, d], [u0, y0, d], [u0, y1, d], [u1, y1, d]);
    return;
  }
  if (dense) {
    k.panel(backing, u0, y0, u1, y1, d - 0.12);
    if (open) k.quad(backing, [u1, y0, d - 0.16], [u0, y0, d - 0.16], [u0, y1, d - 0.16], [u1, y1, d - 0.16]);
    open = false;
    pitch *= 1.5; r *= 1.55;
  }
  const mul = k.hi ? 1 : 2.4, n = Math.max(1, Math.round((y1 - y0) / (pitch * mul)));
  for (let i = 0; i < n; i++) {
    const m = k.hi ? tint(rod, 0.94 + k.rnd() * 0.12) : rod;
    rodRun(k, m, u0, u1, y0 + ((i + 0.5) * (y1 - y0)) / n, d, r * (k.hi ? 1 : 2.2), open);
  }
}
function carriers(k: Kit, u0: number, u1: number, y0: number, y1: number, d: number, step = 1.5, m: Mat = steel) {
  if (k.lo) return;
  const n = Math.max(1, Math.round((u1 - u0) / (k.hi ? step : step * 2)));
  for (let i = 0; i <= n; i++) {
    const u = u0 + 0.1 + ((u1 - u0 - 0.2) * i) / n;
    if (k.hi) k.box(m, u - 0.035, y0, d - 0.2, u + 0.035, y1, d - 0.03, 'tb');
    else k.panel(m, u - 0.06, y0, u + 0.06, y1, d - 0.05);
  }
}
function coping(k: Kit, e: Edge, top: number, c: number, drop = 0) {
  if (k.lo) return;
  const m = mat('plain', shade(c, 0.8), { r: 0.5, m: 0.3 });
  k.on(e, () => {
    if (drop > 0) k.box(tint(m, 1.15), 0.3, top - drop, -0.35, e.len - 0.3, top, 0, 'bsew');
    k.box(m, -0.04, top - 0.14, -0.4, e.len + 0.04, top + 0.04, 0.05, k.hi ? '' : 'bnew');
  });
}

function door(k: Kit, u: number, y: number, w = 1.9, h = 2.4, d = 0.08, leaves = 2, head = 0) {
  const u0 = u - w / 2, u1 = u + w / 2;
  if (k.lo) return k.panel({ ...glassD, glow: 0.8 }, u0, y, u1, y + h, d + 0.15);
  k.panel({ ...glassD, glow: 1.1 }, u0, y, u1, y + h + head, d);
  const f = 0.1, lw = w / leaves, z = d + 0.06;
  k.box(alu, u0 - 0.08, y, d - 0.05, u0, y + h + head, z + 0.03, 'nb');
  k.box(alu, u1, y, d - 0.05, u1 + 0.08, y + h + head, z + 0.03, 'nb');
  k.box(alu, u0 - 0.08, y + h, d - 0.05, u1 + 0.08, y + h + 0.1, z + 0.02, 'nb');
  if (head) k.box(alu, u0 - 0.08, y + h + head, d - 0.05, u1 + 0.08, y + h + head + 0.1, z, 'nb');
  for (let i = 0; i < leaves; i++) {
    const a = u0 + i * lw, b = a + lw;
    k.panel(alu, a, y, a + f, y + h, z); k.panel(alu, b - f, y, b, y + h, z);
    k.panel(alu, a, y, b, y + 0.22, z); k.panel(alu, a, y + h - 0.1, b, y + h, z);
    if (k.hi) {
      const hx = i === 0 ? b - 0.18 : a + 0.18;
      k.box(M.steel, hx - 0.02, y + 0.85, z, hx + 0.02, y + 1.45, z + 0.07, 'n');
    }
  }
}
 
function framedEnd(k: Kit, e: Edge) {
  const L = e.len, T = 0.6, D = 1.6;
  k.on(e, () => {
    blk(k, red, 0, -3, -D, T, TOP_A, 0, 'n');
    blk(k, red, L - T, -3, -D, L, TOP_A, 0, 'n');
    blk(k, red, T, TOP_A - T, -D, L - T, TOP_A, 0, 'new');
    k.panel(spandrel, T, -3, L - T, TOP_A - T, -D);
    glaze(k, T, 0, L - T, 3.8, { g: glassLit, d: -D + 0.05, tr: [2.9], deep: true, bay: 1.47 });
    if (k.lo) glaze(k, T, 3.8, L - T, 22.2, { d: -D, lit: 0.5 });
    else for (let f = 1; f < 5; f++) glaze(k, T, FL[f] + 0.3, L - T, FL[f + 1] - 0.2, { d: -D + 0.05, tr: [FL[f] + 3.1], lit: 0.5, bay: 1.47 });
    const d = -0.35;
    for (let f = 1; f < 5; f++) rods(k, T, L - T, FL[f] - 1.6, FL[f] + 1.3, d, 0.32, 0.07);
    rods(k, T, L - T, FL[4] + 2.9, TOP_A - T, d, 0.28, 0.085);
    carriers(k, T, L - T, 3.8, TOP_A - T, d, 1.5);
    if (k.hi) for (let f = 1; f < 6; f++) k.box(steel, T, FL[f] - 0.05, -D, L - T, FL[f], d - 0.1, 'new');
  });
}

function northBar(k: Kit) {
  const D = 1.6, x0 = AW + D, x1 = AE - D;
  k.solid(AW, -3, N0, AE, TOP_A, N1);
  blk(k, red, x0, -3, N0, x1, TOP_A, N1, 'bewt');
  framedEnd(k, E(AE, N0, N1));
  framedEnd(k, W(AW, N0, N1));
  const rim = 0.6;
  for (const [a, b] of [[x0, -31.5], [22, x1]]) {
    blk(k, red, a, ROOF_B, N0, b, TOP_A, N0 + rim, 'nbew');
    blk(k, red, a, ROOF_B, N1 - rim, b, TOP_A, N1, 'sbew');
    const xi = b < 0 ? a : b;
    blk(k, red, Math.min(xi, xi + (b < 0 ? 0.4 : -0.4)), ROOF_B, N0 + rim, Math.max(xi, xi + (b < 0 ? 0.4 : -0.4)), TOP_A, N1 - rim, 'bns');
    k.cap(deckM, rect(a, N0, b, N1), ROOF_B + 0.1);
  }
  k.box(precast, -31.5, ROOF_B, N0 + rim, 22, ROOF_A - 0.02, N1 - rim, 'bns', deck);
  blk(k, red, -34, ROOF_B, -27, -31.5, ROOF_A - 0.02, N1 - rim, 'bes', deck);
  blk(k, red, -31.5, ROOF_A - 3, N0, 22, TOP_A, N0 + rim, 'nb');
  blk(k, red, -31.5, ROOF_A - 3, N1 - rim, 22, TOP_A, N1, 'sb');
  k.box(clad, 17.8, ROOF_B, -26.8, 24.8, 32.2, -21.4, 'b', deck);
  k.box(aluD, -13, ROOF_A, -30.6, 1, ROOF_A + 0.45, -22.4, 'b', mat('plain', 0x737a80, { r: 0.6 }));
  if (k.hi) for (let z = -30.2; z < -22.6; z += 0.8) k.quad(steel, [-12.7, ROOF_A + 0.5, z + 0.25], [0.7, ROOF_A + 0.5, z + 0.25], [0.7, ROOF_A + 0.5, z], [-12.7, ROOF_A + 0.5, z]);
  coping(k, N(AW, AE, N0), TOP_A, RED); coping(k, S(AW, AE, N1), TOP_A, RED);

  const nf = N(AW, AE, N0);
  k.on(nf, () => {
    const n = 24, p = 3.0, a = (nf.len - n * p) / 2, w = 1.55;
    for (let f = 1; f < 5; f++) {
      const y0 = FL[f] + 1.0, y1 = y0 + 1.85;
      if (k.lo) { k.panel({ s: 'facade', c: glassD.c, r: 0.3, m: 0.3, glow: 0.6 }, a, y0 - 0.7, a + n * p, y1 + 0.63, 0.12, [[0, 0], [n, 0], [n, 1], [0, 1]]); continue; }
      for (let i = 0; i < n; i++) {
        const c = a + (i + 0.5) * p;
        if (k.hi) k.panel(spandrel, c - w / 2 - 0.1, y0 - 0.05, c + w / 2 + 0.1, y1 + 0.12, 0.03);
        k.panel(k.hi ? glz(k, glassD, 0.35) : { ...glassD, glow: 0.2 }, c - w / 2, y0, c + w / 2, y1, 0.07);
      }
      rel(k, tint(redP, 1.08), a + 0.5, y0 - 0.14, a + n * p - 0.5, y0 - 0.04, 0.12);
      if (k.hi) rel(k, tint(redP, 1.08), a + 0.5, y1 + 0.12, a + n * p - 0.5, y1 + 0.22, 0.12);
    }
    k.panel(spandrel, 0.05, -3, nf.len - 0.05, 3.6, k.lo ? 0.12 : 0.05);
    glaze(k, 1.2, 0.4, nf.len - 1.2, 3.3, { g: glassD, d: 0.1, bay: 1.5, lit: 0.35, group: 4 });
    const nd = nf.u(21.5, N0), sd = nf.u(3.6, N0);
    door(k, nd, G(21.5, N0 - 1.5), 1.9, 2.4, 0.22, 2, 0.8);
    door(k, sd, G(3.6, N0 - 1.5), 1.9, 2.4, 0.22, 2, 0);
    if (!k.lo) {
      const y = G(3.6, N0 - 1.5);
      k.panel(mat('plain', 0x6d6a66, { r: 0.5, m: 0.3 }), sd - 0.95, y, sd + 0.95, y + 2.4, 0.3);
      k.panel(aluD, sd - 0.03, y, sd + 0.03, y + 2.4, 0.34);
      k.light([nd, 3.2, 1.5], 0xffd7a8, 0.8, 10);
    }
  });
  const sf = S(AW, AE, N1);
  k.on(sf, () => {
    k.panel(spandrel, sf.len - 4.2, -1, sf.len - 0.1, 3.8, k.lo ? 0.1 : 0.04);
    glaze(k, sf.len - 4.2, 0, sf.len - 0.1, 3.6, { g: glassLit, d: 0.09, tr: [2.9], deep: true });
  });
}

const SL = N1 + 2.0, SWX = BW + 1.45, SEX = BE - 1.4;

function slot(k: Kit, e: Edge, g: number) {
  k.on(e, () => {
    glaze(k, 0.05, 3.0, e.len - 0.05, ROOF_B - 0.3, { g: glassD, f: alu, bay: 2, d: 0.06, deep: true, tr: FL.slice(1, 5), lit: 0.8 });
    door(k, e.len / 2, g, 1.6, 2.4, 0.08, 2);
  });
}

function glassBox(k: Kit) {
  const zn = M1 - 7.2, xw = BE - 3.4, y0 = FL[4] + 0.5, y1 = y0 + 2.7, o = 0.35, pr = 0.95;
  const hoodR: XZ[] = [[BE - 0.1, zn - 0.25], [BE + pr, zn - 0.25], [BE + pr, M1 + pr - 0.15], [xw - 0.25, M1 + pr - 0.15], [xw - 0.25, M1 - 0.1], [BE - 0.1, M1 - 0.1]];
  k.wall(glassLit, E(BE + o, zn, M1 + o), y0, y1);
  k.wall(glassLit, S(xw, BE + o, M1 + o), y0, y1);
  k.prism(hood, hoodR, y1, y1 + 0.22, hood, true);
  k.prism(hood, hoodR, y0 - 0.22, y0, hood, true);
  blk(k, hood, BE - 0.1, y0, zn - 0.25, BE + pr - 0.1, y1, zn, 'bt');
  blk(k, hood, xw - 0.25, y0, M1 - 0.1, xw, y1, M1 + pr - 0.2, 'bt');
  if (k.mid) {
    k.on(E(BE + o, zn, M1 + o), () => { for (let i = 1; i <= 6; i++) k.panel(aluD, i * 1.26 - 0.05, y0, i * 1.26 + 0.05, y1, 0.05); k.panel(aluD, 0, y1 - 0.5, 7.55, y1 - 0.42, 0.06); });
    k.on(S(xw, BE + o, M1 + o), () => { for (let i = 1; i < 3; i++) k.panel(aluD, i * 1.25 - 0.05, y0, i * 1.25 + 0.05, y1, 0.05); k.panel(aluD, 0, y1 - 0.5, 3.75, y1 - 0.42, 0.06); });
  }
}

function middleBar(k: Kit) {
  const top = k.lo ? TOP_B : ROOF_B;
  solidBlk(k, spandrel, SWX, N1, SEX, SL, top, 'bns', deck);
  solidBlk(k, orange, BW, SL, BE, M1, top, 'b');
  slot(k, E(SEX, N1, SL), G(SEX + 1, N1 + 1));
  slot(k, W(SWX, N1, SL), G(SWX - 1.5, N1 + 1));
  const sides = [S(BW, BE, M1), E(BE, SL, M1), W(BW, SL, M1), N(BW, SWX, SL), N(SEX, BE, SL)];
  if (k.mid) {
    blk(k, orange, BW, ROOF_B, M1 - 0.4, BE, TOP_B, M1, 'bt');
    blk(k, orange, BW, ROOF_B, SL, BW + 0.4, TOP_B, M1 - 0.4, 'bts');
    blk(k, orange, BE - 0.4, ROOF_B, SL, BE, TOP_B, M1 - 0.4, 'bts');
    blk(k, orange, BW + 0.4, ROOF_B, SL, SWX, TOP_B, SL + 0.4, 'btw');
    blk(k, orange, SEX, ROOF_B, SL, BE - 0.4, TOP_B, SL + 0.4, 'bte');
    for (const e of sides.slice(0, 3)) coping(k, e, TOP_B, ORANGE);
  }

  const ef = sides[1];
  k.on(ef, () => {
    for (let f = 1; f < 4; f++) {
      const y0 = FL[f] + 1.3, y1 = y0 + 1.35, u1 = 7.2;
      strip(k, 0.05, y0, u1, y1, { lit: 0.6, bay: 1.45 });
      for (const y of [y0 - 0.12, y1 + 0.02]) k.panel(reveal, u1, y, ef.len, y + (k.lo ? 0.25 : 0.12), k.lo ? 0.12 : 0.05);
    }
  });
  glassBox(k);

  const sf = sides[0], uc = sf.u(-9, M1), ue = sf.u(5, M1);
  k.on(sf, () => {
    strip(k, 1.2, FL[4] + 1.25, sf.len - 5.6, FL[4] + 2.6, { lit: 0.5 });
    strip(k, 1.2, FL[3] + 1.3, sf.len - 0.05, FL[3] + 2.65, { lit: 0.5 });
    if (k.hi) for (const [y, u1] of [[FL[3] + 2.8, sf.len - 0.1], [FL[4] + 2.75, sf.len - 5.6]]) {
      for (let i = 0; i < 3; i++) k.box(rod, ue, y, 0.15 + i * 0.2, u1, y + 0.08, 0.27 + i * 0.2, 'ew');
      for (let u = ue + 0.2; u < u1; u += 4.5) k.box(steel, u - 0.03, y + 0.08, 0, u + 0.03, y + 0.12, 0.67, 'n');
    }
    for (const f of [1, 2]) strip(k, 1.2, FL[f] + 1.3, f === 2 ? ue - 1 : uc - 0.8, FL[f] + 2.65);
  });
  const wf = sides[2];
  k.on(wf, () => {
    rel(k, precast, 0, -3, wf.len, 4.2, 0.06);
    for (const f of [2, 3, 4]) strip(k, 3.6, FL[f] + 1.2, wf.len - 0.6, FL[f] + 2.8, { bay: 1.3 });
  });
}

const STX = -32.2, STZ = 21.0, STZ1 = VZ0, SW0 = -36.0, XW = 5, CR = -9;

function lowBlock(k: Kit) {
  const top = k.lo ? TOP_C : ROOF_C, pt = 15.8;
  solidBlk(k, red, STX, C0, CE, C1, top, 'bt');
  k.box(red, STX, top, C0, CE, top, C1, 'bnsew', deck);
  solidBlk(k, red, XW, M1, NOTCH, C0, top, 'bns', deck);
  solidBlk(k, red, NOTCH, NZ1, CE, C0, top, 'bsw', deck);

  if (k.mid) {
    blk(k, red, V1, top, C1 - 0.4, CE, pt, C1);
    blk(k, red, CE - 0.4, top, NZ1 + 0.4, CE, pt, C1 - 0.4, 'bns');
    blk(k, red, NOTCH - 0.4, top, NZ1, CE, pt, NZ1 + 0.4);
    blk(k, red, NOTCH - 0.4, top, M1, NOTCH, pt, NZ1, 'bns');
    blk(k, orange, XW, top, M1, XW + 0.4, pt, C0 + 0.4, 'bn');
    blk(k, orange, SW0, top, C0, XW, pt, C0 + 0.4, 'be');
    blk(k, orange, SW0, top, C0 + 0.4, SW0 + 0.4, pt, STZ, 'bns');
  }
  const o = k.lo ? 0.12 : 0.05, y1 = k.lo ? top : pt;
  const skin = (e: Edge, y0: number) => k.on(e, () => face(k, orange, [[0, y0, o], [e.len, y0, o], [e.len, y1, o], [0, y1, o]], [0, 0, 1], 6, 2.4));
  skin(N(STX, -17.5, C0), -3); skin(N(-17.5, XW, C0), 4.5); skin(W(XW, M1, C0), 9.8);

  solidBlk(k, orange, SW0, C0, STX, STZ, top, 'bse', deck);
  solidBlk(k, red, CW, STZ, STX, STZ1, 17.6, 'b', deck);
  for (const e of [W(CW, STZ, STZ1), S(CW, STX, STZ1), N(CW, STX, STZ1)]) coping(k, e, 17.6, RED);
  k.on(W(CW, STZ, STZ1), () => strip(k, 1.4, 5.4, 4.2, 16.4, { g: glassD, bay: 1.4, tr: [8, 10.8, 13.6], lit: 0.7 }));

  blk(k, red, CW, VH + 0.05, STZ1, STX, top, C1, 'bn', deck);
  k.cap(redP, rect(CW, STZ1, STX, C1), VH + 0.05, true);
  if (k.mid) blk(k, red, CW, top, C1 - 0.4, V1, pt, C1, 'be');

  const sf = S(CW, CE, C1), L = sf.len, u0 = V1 - CW + 0.3;
  k.on(sf, () => {
    glaze(k, u0, -0.3, L, 4.6, { g: glassLit, f: spandrel, tr: [3.4], deep: true });
    glaze(k, 0, 6.0, L, 9.3, { tr: [8.4], upper: glassD, f: alu, deep: true, group: 4, lit: 0.65 });
    glaze(k, 0, 10.7, L, 14.0, { tr: [13.1], upper: glassD, f: alu, deep: true, group: 4, lit: 0.65 });
    for (const [a, b] of [[4.6, 6.0], [9.3, 10.7], [14.0, 15.8]]) rel(k, red, 0, a, L + 0.05, b, 0.22);
    rel(k, spandrel, u0, -3, L, -0.2, 0.15);
  });
  const ef = E(CE, NZ1, C1 + 0.2);
  k.on(ef, () => {
    glaze(k, 0.2, -0.2, ef.len, 4.4, { g: glassLit, f: spandrel, tr: [3.3], deep: true });
    door(k, 1.9, G(CE + 1.5, C1 - 1.7), 1.6, 2.4, 0.2, 2);
    glaze(k, 0.5, 6.0, ef.len - 0.3, 9.5, { lit: 0.6, group: 4 });
    glaze(k, 0.5, 10.7, ef.len - 0.3, 14.2, { lit: 0.6, group: 4 });
  });

  const vR = 10.1, vH = 1.0, n = k.pick(8, 4, 2), cz = (M1 + C0) / 2, hz = (C0 - M1) / 2;
  solidBlk(k, orange, CR, M1, XW, C0, vR, 'betns');
  const arc = (x: number): V3[] => Array.from({ length: n + 1 }, (_, i): V3 => { const t = -1 + (2 * i) / n; return [x, vR + vH * (1 - t * t), cz + t * hz]; });
  const a0 = arc(CR), a1 = arc(XW);
  for (let i = 0; i < n; i++) k.polyTo(deck, [a0[i], a1[i], a1[i + 1], a0[i + 1]], [0, 1, 0]);
  k.polyTo(orangeP, a0, [-1, 0, 0]);

  solidBlk(k, precast, -22, M1, CR, 10.5, 5.2, 'bne', deck);
  solidBlk(k, precast, -17.5, 10.5, CR, C0 - 0.05, 5.2, 'bnes', deck);
  if (k.mid) k.on(W(-22, M1, 10.5), () => { k.panel(aluD, 5, -1, 9, 4, 0.05); k.panel(mat('metal', 0x8d8f90, { r: 0.6, m: 0.3 }), 5.15, -1, 8.85, 3.85, 0.1); });

  k.box(clad, 8, ROOF_C, 12.2, 16, 21.5, 17.6, 'b', deck);
  k.box(clad, 11.6, ROOF_C, 21.4, 16.4, 18.3, 32.4, 'b', deck);
  if (k.hi) { k.box(alu, 10, 21.5, 13.5, 11.2, 21.9, 14.7); k.box(alu, 13, 21.5, 15.2, 14.2, 21.9, 16.4); }
}

function portal(k: Kit) {
  const g = G(PF, PZ), z0 = PZ - PW, z1 = PZ + PW;
  solidBlk(k, red, NOTCH, M1, PG, z0, PH, 'ben', deckM);
  face(k, red, [[PG, -3, z0], [PG, -3, M1], [PG, PH, M1], [PG, PH, z0]], [1, 0, 0], 6, 2.4);
  k.wall(spandrel, E(PG - 0.02, z0, z1), -3, PH);
  k.cap(deckM, rect(NOTCH, z0, PG, z1), PH - 0.05);
  k.solid(NOTCH, -3, z0, PG, PH, z1);
  for (const [a, b] of [[z0 - PT, z0], [z1, z1 + PT]]) {
    blk(k, granite, PG, -3, a, PF, PH, b, 'btw', granite);
    k.solid(PG, -3, a, PF, PH, b);
  }
  blk(k, granite, PG, PH, z0 - PT, PF, PH + PT, z1 + PT, 'w');
  k.solid(PG, PH, z0 - PT, PF, PH + PT, z1 + PT);
  k.box(apron, PG, -3, z0, PF + 1.0, g + 0.08, z1, 'bw');

  const e = E(PG, z0, z1), L = e.len;
  k.on(e, () => {
    const y = g + 0.08, t0 = y + 2.9;
    glaze(k, 0, y, L, t0, { g: { ...glassD, glow: 0.65 }, f: alu, bay: (PW * 2) / 7, d: 0.05 });
    if (k.hi) {
      glaze(k, 0, t0, L, PH, { g: { ...glass, c: 0x5f7478, glow: 0.6 }, f: alu, bay: (PW * 2) / 7, d: 0.05, deep: true, tr: [y + 5.9, PH - 0.75] });
    } else glaze(k, 0, t0, L, PH, { g: { ...glass, c: 0x5f7478 }, bay: (PW * 2) / 7, lit: 1, d: 0.05 });
    for (const c of [1.5, L - 1.5]) door(k, c, y, 1.9, 2.35, 0.14, 2, 0.45);
    if (k.mid) {
      k.box(alu, 0, t0 - 0.08, 0, L, t0 + 0.08, 0.2, 'new');
      k.light([L / 2, 3.5, 2.5], 0xffe2c0, 1.4, 18);
    }
  });
  const nw = E(NOTCH, M1, NZ1);
  k.on(nw, () => glaze(k, 1.5, 10.4, nw.len - 1.8, 14.0, { lit: 0.8, group: 4 }));
}

function eastScreen(k: Kit) {
  const e = E(SCR, M1 - 3.2, CAN1);
  const u = (z: number) => e.u(SCR, z);
  k.on(e, () => {
    const a = u(C1), b = u(NZ1);
    for (const [p, q, open] of [[u(CAN1), a, true], [a, b, false]] as const) {
      rods(k, p, q, 4.0, 6.0, 0, 0.26, 0.07, open);
      rods(k, p, q, 6.0, 9.5, 0, 0.35, 0.055, open);
      rods(k, p, q, 9.5, 10.7, 0, 0.26, 0.07, open);
      rods(k, p, q, 10.7, 14.2, 0, 0.35, 0.055, open);
      rods(k, p, q, 14.2, SCR_TOP, 0, 0.26, 0.07, open);
    }
    carriers(k, 0, b, 3.9, SCR_TOP + 0.1, 0, 1.5, aluD);
    const d = 0.35, c = u(PZ - PW - PT), f = e.len;
    rods(k, b + 0.15, f, PH + PT + 0.3, SCR_TOP, d, 0.32, 0.06, true);
    rods(k, c + 0.1, f, 3.8, PH + PT + 0.3, d, 0.32, 0.06, true);
    carriers(k, b + 0.15, c, PH + PT + 0.3, SCR_TOP + 0.15, d, 1.5, aluD);
    carriers(k, c + 0.1, f, 3.7, SCR_TOP + 0.15, d, 1.6, aluD);
    if (k.mid) {
      k.box(steel, 0, SCR_TOP, -0.16, b, SCR_TOP + 0.12, 0.04, '');
      k.box(steel, b + 0.15, SCR_TOP, d - 0.16, f, SCR_TOP + 0.12, d + 0.04, '');
    }
    if (k.hi) {
      for (let x = a + 0.7; x < b; x += 3) for (const y of [5.0, 10.1, 15.0]) k.box(steel, x - 0.05, y, CE - SCR, x + 0.05, y + 0.1, -0.15, 'ew');
      for (let x = b + 1; x < c; x += 3) k.box(steel, x - 0.05, 15.0, NOTCH - SCR, x + 0.05, 15.1, d - 0.15, 'ew');
      for (const x of [c + 1.2, f - 1]) for (const y of [6, 15]) k.box(steel, x - 0.05, y, BE - SCR, x + 0.05, y + 0.1, d - 0.15, 'ew');
    }
  });
  for (const z of [CAN1 - 0.5, 37.2]) column(k, SCR - 0.4, z, SCR_TOP - 0.4);
}

function column(k: Kit, x: number, z: number, top: number) {
  const g = G(x, z) - 0.5;
  if (k.lo) k.cbox(beamM, x, g, z, 0.42, top - g, 0.42, 'bt');
  else k.lathe(beamM, x, g, z, [[0.2, 0], [0.2, top - g]], 12);
  if (k.hi) k.cbox(aluD, x, g, z, 0.6, 0.6, 0.6);
  k.solid(x - 0.2, -3, z - 0.2, x + 0.2, top, z + 0.2);
}

function canopy(k: Kit) {
  const y = SCR_TOP, z0 = C1 + 0.25, x0 = CAN0 + 1.2, x1 = SCR - 2.6, n = 12, step = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * step;
    column(k, x, COLZ, y - 0.5);
    if (k.mid) k.box(beamM, x - 0.13, y - 0.65, x < V1 ? VZ1 : z0, x + 0.13, y - 0.05, CAN1 - 0.3, 'ns');
    if (k.hi && i < n) k.box(beamM, x + step / 2 - 0.09, y - 0.45, z0, x + step / 2 + 0.09, y - 0.05, CAN1 - 0.3, 'ns');
  }
  k.box(canopyM, CAN0, y - 0.75, CAN1 - 0.3, SCR - 0.1, y + 0.1, CAN1, '');
  k.box(canopyM, CAN0, y - 0.75, z0, CAN0 + 0.3, y + 0.1, CAN1 - 0.3, 's');
  k.box(beamM, SCR - 0.55, y - 0.6, z0, SCR - 0.25, y, CAN1 - 0.3, 'ns');
  if (k.mid) {
    k.box(beamM, CAN0 + 0.3, y - 0.55, COLZ - 0.12, SCR - 0.55, y - 0.25, COLZ + 0.12, 'ew');
    k.box(beamM, V1, y - 0.45, z0, SCR - 0.55, y - 0.15, z0 + 0.25, 'ew');
  }
  const pitch = k.pick(0.7, 1.4, 2.5), cnt = Math.round((CAN1 - z0 - 0.5) / pitch), p = (CAN1 - z0 - 0.5) / cnt, c = p * 0.3;
  for (let i = 0; i < cnt; i++) {
    const z = z0 + 0.2 + (i + 0.5) * p, q: [V3, V3, V3, V3] = [[CAN0 + 0.3, y - 0.5, z + c], [SCR - 0.55, y - 0.5, z + c], [SCR - 0.55, y - 0.12, z - c], [CAN0 + 0.3, y - 0.12, z - c]];
    k.quad2(canopyM, ...q);
  }
  const w = W(CAN0 - 0.15, C1 + 0.1, CAN1);
  k.on(w, () => { rods(k, 0, w.len, 5.2, y, 0.1, 0.32, 0.06, true); carriers(k, 0, w.len, 5.1, y, 0.1, 1.5, aluD); });
}

function vestibule(k: Kit) {
  const g = G(V0 - 1.5, 32.6), y = g + 0.04;
  k.box(precast, V0 - 3, -3, VZ0, V1 + 0.3, y, VZ1 + 1.5, 'bn');
  solidBlk(k, glassD, V0, VZ0, V1, VZ1, VH - 0.45, 'bnt', white);
  k.on(W(V0, VZ0, VZ1), () => { glaze(k, 0, y, VZ1 - VZ0, VH - 0.45, { g: glassLit, f: alu, tr: [y + 2.6] }); door(k, 1.9, y, 1.9, 2.5, 0.14); });
  k.on(S(V0, V1, VZ1), () => { glaze(k, 0, y, V1 - V0, VH - 0.45, { g: glassLit, f: alu, tr: [y + 2.6] }); door(k, 3.1, y, 1.9, 2.5, 0.14); });
  k.on(E(V1, C1, VZ1), () => glaze(k, 0, y, VZ1 - C1, VH - 0.45, { g: glassLit, f: alu }));
  for (const [x, z] of [[V0, VZ1], [V1, VZ1], [V0, VZ0]]) k.box(precast, x - 0.3, -3, z - 0.3, x + 0.3, VH - 0.45, z + 0.3);
  k.wall(precast, N(V0, CW, VZ0), -3, VH - 0.45);
  k.box(white, V0 - 2.6, VH - 0.45, VZ0 - 0.4, V1 + 0.35, VH, VZ1 + 1.6, '');
  k.solid(V0 - 2.6, VH - 0.45, VZ0 - 0.4, V1 + 0.35, VH, VZ1 + 1.6);
  const px = V0 - 2.2, pz = VZ1 + 1.2;
  if (k.lo) k.cbox(alu, px, y, pz, 0.2, VH - 0.45 - y, 0.2, 'bt');
  else { k.cyl(alu, px, y, pz, 0.1, VH - 0.45 - y, 8); k.light([V0 - 1.3, 3, 33], 0xffe2c0, 0.9, 10); }
}

function pvField(k: Kit, roof: number, x0: number, x1: number, z0: number, rows: number, P = 3.4) {
  const run = P * 0.72, lo = roof + 0.9, hi = lo + run * 0.62;
  if (k.lo) {
    for (let r = 0; r < rows; r++) {
      const a = z0 + r * P, b = a + run;
      k.quad(pv, [x0, lo, b], [x1, lo, b], [x1, hi, a], [x0, hi, a]);
      k.quad(pvBack, [x1, roof, a], [x0, roof, a], [x0, hi, a], [x1, hi, a]);
    }
    return;
  }
  for (let r = 0; r < rows; r++) {
    const a = z0 + r * P, b = a + run;
    if (k.hi) {
      k.quad(pvBack, [x0, lo - 0.04, b - 0.02], [x1, lo - 0.04, b - 0.02], [x1, hi - 0.04, a - 0.02], [x0, hi - 0.04, a - 0.02]);
      const m = Math.max(1, Math.round((x1 - x0) / 2.2)), w = (x1 - x0) / m;
      const pt = (x: number, t: number): V3 => [x, lo + (hi - lo) * t, b + (a - b) * t];
      for (let i = 0; i < m; i++) for (const [t0, t1] of [[0, 0.49], [0.51, 1]]) {
        const xa = x0 + i * w + 0.03, xb = xa + w - 0.06;
        k.quad(pv, pt(xa, t0), pt(xb, t0), pt(xb, t1), pt(xa, t1));
      }
    } else k.quad(pv, [x0, lo, b], [x1, lo, b], [x1, hi, a], [x0, hi, a]);
    k.quad(pvBack, [x0, lo - 0.08, b], [x0, hi - 0.08, a], [x1, hi - 0.08, a], [x1, lo - 0.08, b]);
    const cnt = Math.max(1, Math.round((x1 - x0) / k.pick(5, 12, 12)));
    for (let i = 0; i <= cnt; i++) {
      const x = x0 + 0.3 + ((x1 - x0 - 0.6) * i) / cnt;
      const post = (za: number, ya: number, zb: number, yb: number) => k.quad2(beamM, [x, ya, za - 0.05], [x, ya, za + 0.05], [x, yb, zb + 0.05], [x, yb, zb - 0.05]);
      post(a + 0.2, roof, a + 0.2, hi - 0.15);
      if (k.hi) { post(b - 0.2, roof, b - 0.2, lo + 0.05); post(b - 0.3, roof + 0.1, a + 0.4, hi - 0.3); }
    }
  }
}

function solar(k: Kit) {
  pvField(k, ROOF_B, -35, 35.5, -11.9, 2, 3.1);
  pvField(k, ROOF_B, -34.5, -13.5, -17.7, 2, 2.9);
  pvField(k, ROOF_B, 20.5, 35.5, -17.7, 2, 2.9);
  for (const x of [-12.5, 0.5, 12.5]) k.box(alu, x, ROOF_B, -17.6, x + 6.5, ROOF_B + 0.7, -12.8, 'b', mat('plain', 0x6c737a, { r: 0.5, m: 0.2 }));
  pvField(k, ROOF_C, 6.8, 15.8, -2.8, 4);
  pvField(k, ROOF_C, 17, 33.6, -2.8, 4);
  pvField(k, ROOF_C, 17.5, 36.2, 10.8, 6);
  pvField(k, ROOF_C, -31, 6.2, 19.0, 4);
}

export default {
  key: 'ece',
  name: 'Electrical and Computer Engineering Building',
  ids: ['osm:relation/8840902'],
  match: /(?!)/,
  ref: [-130.9, -859.1, -46.8, -791.6],
  height: 25,
  ownCollision: true,
  view: [1, 0.5],
  doors: [{ at: toW(PG, PZ), main: true }, { at: toW(V0, VZ0 + 1.9) }],
  build(k, s) {
    G = (x, z) => { const g = s.ground(...toW(x, z)); return Number.isFinite(g) ? Math.max(-2, Math.min(2, g)) : 0; };
    for (const d of s.doors) d.done = true;
    k.at(OX, 0, OZ, YAW, () => {
      northBar(k); middleBar(k); lowBlock(k); portal(k); eastScreen(k); canopy(k); vestibule(k); solar(k);
    });
  },
} satisfies Model;
