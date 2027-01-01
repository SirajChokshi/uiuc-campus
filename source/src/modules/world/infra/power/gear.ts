import { rng } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { ALU, ANSI, BLACK, BROWN, COPPER, Frame, GALV, GREEN, JUMPER, POLYMER, PORCELAIN, blk, bow, cable, column, drum, groundShade, insulator, lead, member, pier, placard, spin, stick, strung, truss, up3, type Detail } from './geom.ts';

export interface Class { kv: number;   s: number;   bus: number;   ins: number;   gantry: number;   w: number }
export function classOf(kv: number): Class {
  if (kv >= 200) return { kv, s: 4.2, bus: 6.5, ins: 2.3, gantry: 17, w: 0.3 };
  if (kv >= 100) return { kv, s: 3, bus: 5, ins: 1.45, gantry: 14, w: 0.26 };
  if (kv >= 50) return { kv, s: 2.1, bus: 4.2, ins: 0.95, gantry: 10.5, w: 0.22 };
  return { kv, s: 1.05, bus: 3.5, ins: 0.42, gantry: 7, w: 0.18 };
}

export type Gear = { f: Frame; c: Class; seed: number;   paint?: number } & (
  | { kind: 'gantry'; w: number; h: number; bays: number; lattice: boolean }
  | { kind: 'switch'; l: number }
  | { kind: 'breaker'; l: number }
  | { kind: 'bus'; l: number }
  | { kind: 'xfmr'; m: number; color: number }
  | { kind: 'cage'; w: number; d: number; h: number }
  | { kind: 'lineup'; l: number; color: number }
  | { kind: 'house'; w: number; d: number; h: number; color: number }
  | { kind: 'mast'; h: number }
  | { kind: 'regs'; n: number }
  | { kind: 'caps' }
  | { kind: 'pad'; m: number }
);

export interface Brush { k: Kit; fine: Kit | null; lv: Detail; o: Sink; P: (x: number, y: number, z: number) => V }

const CONC = 0.85, CABINET = 0xb3a588;
let frame = 0x8e979e;
const steel = (k: Kit, kk = 1) => (frame === GALV ? k.paint('steel', 0x9aa3aa, kk, 0.15) : k.paint('painted', frame, kk, 0.12));
const painted = (k: Kit, c: number, kk = 1) => k.paint('painted', c, kk, 0.14);

function brush(o: Sink, f: Frame, body: Kit): Brush {
  const lv = o.lod ? 0 : 1, k = f.on(body);
  return { k, fine: o.near ? f.on(o.fine(f.x, f.z)) : null, lv, o, P: (x, y, z) => f.P(x, y, z) };
}

export function sizeOf(g: Gear): [number, number, number] {
  switch (g.kind) {
    case 'gantry': return [g.w / 2 + 0.8, g.lattice ? 2.2 : 0.6, 0];
    case 'switch': case 'breaker': return [g.c.s + 0.6, g.l / 2, g.c.bus];
    case 'bus': return [g.l / 2, g.c.s + 0.4, 0];
    case 'xfmr': { const q = XF(g.m); return [q.pw / 2, q.pd / 2, q.T]; }
    case 'cage': return [g.w / 2, g.d / 2, 0];
    case 'lineup': return [g.l / 2, 1.3, 2.8];
    case 'house': return [g.w / 2, g.d / 2, g.h];
    case 'mast': return [0.4, 0.4, g.h];
    case 'regs': return [g.n * 0.9, 1, 2.6];
    case 'caps': return [1.8, 1.2, 3];
    case 'pad': return [0.9 * g.m, 0.8 * g.m, 1.5 * g.m];
    default: { const n: never = g; throw n; }
  }
}

const phases = (c: Class) => [-c.s, 0, c.s];
const stack = (c: Class) => c.bus - c.ins - 0.25;

function stand(b: Brush, c: Class, z: number, y = c.bus, dropIns = c.ins): V[] {
  const { k, lv, P } = b, top = y - dropIns - 0.12, leg = c.s * 0.62;
  steel(k);
  for (const x of [-leg, leg]) { column(k, x, 0.2, z, top - 0.2, c.w, lv); }
  member(k, P(-c.s - 0.3, top - 0.08, z), P(c.s + 0.3, top - 0.08, z), 0.18, lv, 0.2);
  if (lv) {
    for (const x of [-leg, leg]) pier(k, x, z, c.w * 1.3, 0.35, lv);
    if (b.fine) {
      steel(b.fine, 0.9);
      for (const x of [-leg, leg]) { const s = x < 0 ? -1 : 1; b.fine.rod(x, top - 0.9, z, x + s * 0.7, top - 0.15, z, 0.035, 4); b.fine.box(x, 0.35, z, c.w * 1.6, 0.03, c.w * 1.6); }
      b.fine.paint('matte', COPPER, 0.8, 0.4).rod(leg + c.w * 0.55, 0, z, leg + c.w * 0.55, 1.6, z, 0.012, 3);
    }
  }
  return phases(c).map((x) => { insulator(k, P(x, top, z), P(x, y - 0.06, z), c.ins > 0.6 ? 0.13 : 0.09, lv, PORCELAIN); return P(x, y, z); });
}

function pipeBus(b: Brush, a: V, e: V) {
  b.k.paint('steel', ALU, 1, 0.05);
  if (b.lv) b.k.tube(a, e, 0.055, 6); else stick(b.k, a, e, 0.16);
}

function bolts(k: Kit, x: number, y: number, z: number, r: number, n = 4) {
  steel(k, 0.75);
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + 0.78; k.cyl(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.025, 0.025, 0.07, 4); }
}

export function terminals(g: Gear): { in: V[]; out: V[] } {
  const c = g.c, f = g.f;
  switch (g.kind) {
    case 'gantry': { const xs = gantryX(g), side = (s: number) => xs.map((x) => f.P(x, g.h - 0.68, s * (c.ins + 0.3))); return { in: side(-1), out: side(1) }; }
    case 'switch': case 'breaker': return { in: phases(c).map((x) => f.P(x, c.bus, -g.l / 2 + 0.6)), out: phases(c).map((x) => f.P(x, c.bus, g.l / 2 - 0.6)) };
    case 'xfmr': { const { W, D, T } = XF(g.m), H = bushH(c, g.m), t = T + 0.4 * g.m + 0.08; return { in: [-1, 0, 1].map((i) => f.P(i * W * 0.3, t + H * 0.97, -D * 0.33 - H * 0.22)), out: [-1, 0, 1].map((i) => f.P(i * W * 0.25, T + 0.75 + g.m * 0.2, D * 0.36)) }; }
    case 'cage': { const nx = Math.max(1, Math.round(g.w / 7)), xm = -g.w / 2 + (g.w / nx) * (Math.floor(nx / 2) + 0.5), sp = Math.min(c.s, (g.w / nx) * 0.3); return { in: [-1, 0, 1].map((i) => f.P(xm + i * sp, g.h + c.ins, -g.d / 2)), out: [-1, 0, 1].map((i) => f.P(xm + i * sp, g.h + c.ins, g.d / 2)) }; }
    case 'lineup': return { in: [-1, 0, 1].map((i) => f.P(i * 0.6, 3.25, -0.4)), out: [] };
    case 'bus': case 'house': case 'mast': case 'regs': case 'caps': case 'pad': return { in: [], out: [] };
    default: { const n: never = g; throw n; }
  }
}
function gantryX(g: { w: number; bays: number }) {
  const bw = g.w / g.bays, out: number[] = [];
  for (let i = 0; i < g.bays; i++) for (const j of [-1, 0, 1]) out.push(-g.w / 2 + bw * (i + 0.5) + j * bw * 0.28);
  return out;
}

function gantry(b: Brush, g: Gear & { kind: 'gantry' }) {
  const { k, lv, P } = b, c = g.c, y = g.h - 0.6, bw = g.w / g.bays;
  steel(k);
  const legs = Array.from({ length: g.bays + 1 }, (_, i) => -g.w / 2 + i * bw);
  for (const x of legs) {
    steel(k);
    if (g.lattice) {
      const spread = Math.min(4, g.h * 0.2);
      for (const s of [-1, 1]) {
        truss(k, P(x, 0.3, s * spread), P(x, y, s * 0.35), 0.75, 0.75, lv, 0.1, 0.7, [k.cs, 0, -k.sn]);
        pier(k, x, s * spread, 0.6, 0.4, lv); steel(k);
      }
      member(k, P(x, y * 0.42, -spread * 0.62), P(x, y * 0.42, spread * 0.62), 0.14, lv);
      truss(k, P(x, y + 0.4, 0), P(x, y + 4, 0), 0.7, 0.7, lv, 0.07, 0.25);
    } else {
      pier(k, x, 0, 0.45, 0.35, lv);
      steel(k);
      column(k, x, 0.3, 0, y - 0.1, 0.36, lv ? 2 : 0);
      k.tube(P(x, y, 0), P(x, y + 2.6, 0), 0.09, lv ? 6 : 3, 0.04);
      if (b.fine) bolts(b.fine, x, 0.35, 0, 0.3, 8);
    }
  }
  steel(k);
  if (g.lattice) truss(k, P(-g.w / 2, y, 0), P(g.w / 2, y, 0), 1.1, 1.1, lv, 0.1);
  else {
    member(k, P(-g.w / 2, y, 0), P(g.w / 2, y, 0), 0.3, lv, 0.36);
    if (lv) for (let i = 0; i < g.bays; i++) for (const s of [0, 1]) {
      const x = legs[i + s], d = s ? -1 : 1;
      k.strut(P(x, y - 1.6, 0), P(x + d * 1.4, y - 0.15, 0), 0.1, 0.1);
    }
  }
  if (lv) for (const x of gantryX(g)) for (const s of [-1, 1]) insulator(k, P(x, y, s * 0.3), P(x, y - 0.08, s * (c.ins + 0.3)), c.ins > 0.6 ? 0.12 : 0.07, lv, c.kv > 100 ? PORCELAIN : POLYMER, c.kv > 100);
  if (lv && c.kv >= 50) {
    const low = Math.min(y - 4, c.bus + 1);
    steel(k); member(k, P(-g.w / 2, low, 0), P(g.w / 2, low, 0), 0.22, 1, 0.26);
    if (g.lattice) { const z = Math.min(4, g.h * 0.2) * (1 - low / y) + 0.3; for (const x of legs) member(k, P(x, low, -z), P(x, low, z), 0.14, 1); }
    for (const x of gantryX(g)) {
      const top = P(x, low + 0.15 + c.ins, 0.2);
      insulator(k, P(x, low + 0.15, 0.2), top, 0.1, 1, POLYMER);
      strung(b.o, top, P(x, y - 0.08, c.ins + 0.3), 0.4, JUMPER, 5);
    }
  }
}

function disconnect(b: Brush, g: Gear & { kind: 'switch' }) {
  const { k, lv, P } = b, c = g.c, top = stack(c) + 0.1, half = Math.min(g.l / 2 - 0.6, 0.6 + c.ins * 0.75);
  steel(k);
  const leg = c.s * 0.62;
  for (const x of [-leg, leg]) { column(k, x, 0.2, 0, top - 0.2, c.w * 1.2, lv); pier(k, x, 0, c.w * 1.5, 0.35, lv); steel(k); }
  member(k, P(-c.s - 0.35, top - 0.1, 0), P(c.s + 0.35, top - 0.1, 0), 0.25, lv, 0.22);
  for (const x of phases(c)) {
    steel(k);
    if (lv) member(k, P(x, top + 0.05, -half - 0.2), P(x, top + 0.05, half + 0.2), 0.16, lv, 0.12);
    for (const s of [-1, 1]) insulator(k, P(x, top + 0.1, s * half), P(x, c.bus - 0.1, s * half), c.ins > 0.6 ? 0.12 : 0.08, lv, PORCELAIN);
    k.paint('steel', 0xd0d2d2, 1, 0.05);
    if (lv) { k.tube(P(x, c.bus - 0.05, -half), P(x, c.bus - 0.05, half), 0.035, 5); k.box(x, c.bus - 0.14, -half, 0.12, 0.16, 0.16); k.box(x, c.bus - 0.14, half, 0.14, 0.14, 0.2); }
    for (const s of [-1, 1]) if (g.l / 2 - 0.6 > half + 0.05 && lv) lead(b.o, P(x, c.bus - 0.05, s * half), P(x, c.bus, s * (g.l / 2 - 0.6)), 0.05, JUMPER);
  }
  if (lv) {
    steel(k, 0.85);
    k.tube(P(-c.s, top - 0.3, -half), P(c.s, top - 0.3, -half), 0.025, 4);
    k.tube(P(leg + 0.25, 1.1, -0.2), P(leg + 0.25, top - 0.3, -0.2), 0.025, 4);
    if (b.fine) {
      painted(b.fine, 0xb03020).box(leg + 0.25, 1.0, -0.25, 0.05, 0.35, 0.05);
      steel(b.fine, 0.7).box(leg + 0.3, 0, -0.9, 1.2, 0.05, 1.0);
      placard(b.fine, -leg, 1.5, -c.w * 0.6 - 0.01);
    }
  }
}

function breaker(b: Brush, g: Gear & { kind: 'breaker' }) {
  const { k, lv, P } = b, c = g.c;
  if (c.kv < 50) {
    steel(k); for (const x of [-0.7, 0.7]) column(k, x, 0, 0, 2.4, 0.15, lv);
    painted(k, ANSI); blk(k, lv ? 2 : 0, 0, 2.2, 0, 2.4, 0.6, 0.7, 0.04);
    for (const x of phases(c)) for (const s of [-1, 1]) insulator(k, P(x, 2.8, s * 0.2), P(x, c.bus, s * (g.l / 2 - 0.6)), 0.07, lv, POLYMER);
    if (lv) { painted(k, CABINET); blk(k, 2, 1.6, 0.8, 0, 0.5, 0.8, 0.4); }
    return;
  }
  const y = 1.75 + c.ins * 0.45, tank = 0.55 + c.ins * 0.45, r = 0.24 + c.ins * 0.08, sp = c.s * 0.62;
  const i0 = k.n;
  k.paint('concrete', 0xe0dcd4, CONC, 0.5); if (lv) k.box(0, -0.3, 0, sp * 2 + 1.6, 0.48, tank * 2 + 1.4); groundShade(k, i0, g.f.y, 0.2, 0.7);
  for (const i of [-1, 0, 1]) {
    const x = i * sp;
    painted(k, ANSI, 0.85);
    for (const s of [-1, 1]) { member(k, P(x - r, 0.15, s * tank * 0.6), P(x - r * 0.6, y, s * tank * 0.6), 0.12, lv); member(k, P(x + r, 0.15, s * tank * 0.6), P(x + r * 0.6, y, s * tank * 0.6), 0.12, lv); }
    painted(k, ANSI);
    if (lv) spin(k, P(x, y, -tank), P(x, y, tank), [[0, 0], [r * 0.8, 0], [r, 0.1], [r, tank * 2 - 0.1], [r * 0.8, tank * 2], [0, tank * 2]], 12);
    else k.tube(P(x, y, -tank), P(x, y, tank), r, 4);
    for (const s of [-1, 1]) {
      const base = P(x, y + r * 0.6, s * tank * 0.55), mid = P(x + i * 0.1, y + r + 0.35, s * (tank * 0.55 + 0.15)), tip = P(i * c.s, c.bus, s * (g.l / 2 - 0.6));
      painted(k, ANSI, 0.92); if (lv) drum(k, base, mid, r * 0.72, 10);
      insulator(k, mid, tip, 0.15 + c.ins * 0.03, lv, PORCELAIN);
      if (lv) { k.paint('steel', ALU).box(i * c.s, c.bus - 0.02, s * (g.l / 2 - 0.6), 0.1, 0.16, 0.1, true); }
    }
  }
  painted(k, CABINET);
  blk(k, lv ? 2 : 0, sp + 0.95, 0.8, -0.2, 0.6, 1.3, 1.1, 0.03);
  if (lv) {
    painted(k, ANSI, 0.85).box(0, y - r - 0.25, -tank * 0.95, sp * 2 + 1.4, 0.2, 0.2, true);
    painted(k, ANSI, 0.8); for (const z of [-0.6, 0.2]) k.box(sp + 0.95, 0.15, z, 0.1, 0.7, 0.1);
    if (b.fine) {
      painted(b.fine, 0x55595c).box(sp + 1.255, 0.95, -0.2, 0.01, 1.0, 0.015);
      b.fine.paint('glass').box(sp + 1.255, 1.6, -0.45, 0.01, 0.12, 0.16);
      for (const i of [-1, 0, 1]) { steel(b.fine, 0.8); for (const z of [-tank * 0.6, tank * 0.6]) spin(b.fine, P(i * sp, y, z), P(i * sp, y, z + 0.05), [[0, 0], [r * 1.1, 0], [r * 1.1, 0.04], [0, 0.04]], 12); }
      steel(b.fine).rod(sp + 0.95, 0.1, 0.1, sp + 0.95, 0.85, 0.1, 0.04, 6);
    }
  }
}

function bus(b: Brush, g: Gear & { kind: 'bus' }) {
  const c = g.c, n = Math.max(1, Math.ceil(g.l / (c.kv > 50 ? 9 : 6)));
  for (let i = 0; i <= n; i++) {
    const x = -g.l / 2 + 0.4 + ((g.l - 0.8) * i) / n;
    const f = g.f.child(x, 0, 0, Math.PI / 2), sb: Brush = { ...b, P: (u, v, w) => f.P(u, v, w) };
    f.on(b.k); if (b.fine) f.on(b.fine);
    stand(sb, c, 0);
  }
  g.f.on(b.k); if (b.fine) g.f.on(b.fine);
  for (const z of phases(c)) pipeBus(b, b.P(-g.l / 2, c.bus, z), b.P(g.l / 2, c.bus, z));
  if (b.fine) { steel(b.fine, 0.9); for (let i = 0; i <= n; i++) for (const z of phases(c)) b.fine.box(-g.l / 2 + 0.4 + ((g.l - 0.8) * i) / n, c.bus - 0.1, z, 0.16, 0.18, 0.14, true); }
}

const XF = (m: number) => { const W = 3.9 * m, D = 2.5 * m, H = 2.9 * m, y0 = 0.55; return { W, D, H, y0, T: y0 + H, R: 1.25 * m, pw: W + 2.5 * m + 1.3, pd: D + 2.4 }; };
const bushH = (c: Class, m: number) => 0.45 * m + c.ins * 1.15;

function stain(k: Kit, x: number, y: number, z: number, r: number, seed: number, rim: number) {
  const R = rng(seed), n = 12, c = k.P(x, y, z), i0 = k.n;
  k.v(c[0], c[1], c[2], 0, 1, 0, c[0], c[2]);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, l = r * (0.65 + R() * 0.5);
    for (const [f, kk] of [[0.55, 1.15], [1, rim]]) {
      const p = k.P(x + Math.cos(a) * l * f, y, z + Math.sin(a) * l * f * 0.8), j = k.v(p[0], p[1], p[2], 0, 1, 0, p[0], p[2]);
      for (let q = 0; q < 3; q++) k.col[j * 4 + q] = Math.min(255, k.col[j * 4 + q] * kk);
    }
  }
  for (let i = 0; i < n; i++) { const a = i0 + 1 + i * 2, b = i0 + 1 + ((i + 1) % n) * 2; k.up(i0, a, b); k.up(a, a + 1, b + 1); k.up(a, b + 1, b); }
}

function xfmr(b: Brush, g: Gear & { kind: 'xfmr' }) {
  const { k, lv, P, fine: F } = b, m = g.m, c = g.c, col = g.color, { W, D, H, y0, T, R, pw, pd } = XF(m);
  const rich = lv && b.o.quality !== 'low', big = m >= 0.75;
  k.paint('concrete', 0xd9d4cb, CONC, 0.45).box(0, -0.4, 0, pw, 0.62, pd);
  if (lv) {
    let i = k.n;
    for (const s of [-1, 1]) { k.box(0, 0.2, (s * pd) / 2, pw + 0.22, 0.3, 0.22); k.box((s * pw) / 2, 0.2, 0, 0.22, 0.3, pd - 0.2); }
    groundShade(k, i, g.f.y + 0.2, 0.3, 0.7);
    for (let q = 0; q < 5; q++) {
      const h = ((g.seed >>> (q * 3)) & 255) / 255, sx = (q % 2 ? 1 : -1) * (W * 0.2 + h * W * 0.45), sz = (q < 3 ? -1 : 1) * (D / 2 + 0.45);
      k.paint('concrete', 0x8a8070, CONC * 0.32, 0); stain(k, sx, 0.232 + q * 0.004, sz, 0.55 + h * 0.35, g.seed + q, 2.9);
    }
    i = k.n; k.paint('concrete', 0xcfcac2, CONC * 0.9, 0.5).box(0, 0.2, 0, W + 0.5, 0.2, D + 0.5); groundShade(k, i, g.f.y + 0.2, 0.25, 0.6);
  }
  painted(k, 0x34373a); for (const s of [-1, 1]) k.box(0, 0.38, s * D * 0.3, W, y0 - 0.38, 0.24 * m + 0.05);

  let i0 = k.n;
  painted(k, col); blk(k, lv ? 2 : 0, 0, y0, 0, W, H, D, 0.07, false);
  groundShade(k, i0, g.f.y + y0, H * 0.7, 0.72);
  painted(k, col, 1.08).box(0, T - 0.04, 0, W + 0.16, 0.1, D + 0.16, lv > 0);
  if (lv) {
    painted(k, col, 0.84);
    const ribs = big ? 6 : 3;
    for (let i = 0; i < ribs; i++) for (const s of [-1, 1]) k.box(-W / 2 + (W * (i + 0.5)) / ribs, y0 + 0.06, s * (D / 2 + 0.06), 0.1, H - 0.12, 0.12);
    for (const y of [0.04, 0.5]) k.box(0, y0 + H * y, 0, W + 0.07, 0.08, D + 0.07, true);
    painted(k, col, 0.75); for (const s of [-1, 1]) for (const t of [-1, 1]) k.box(s * (W / 2 - 0.25), T - 0.5, t * (D / 2 + 0.14), 0.06, 0.3, 0.3, true);
  }

  const nR = m > 1.4 ? 4 : big ? 3 : 2, rh = H * 0.74, ry = y0 + H * 0.13, fins = !lv ? 0 : b.o.quality === 'low' ? 4 : b.o.quality === 'medium' ? 7 : 11;
  for (const s of [-1, 1]) {
    const x0 = s * (W / 2 + 0.4 * m + 0.1), x1 = s * (W / 2 + 0.1 + R), xm = (x0 + x1) / 2, depth = (D + 0.2) / nR, fw = Math.abs(x1 - x0);
    for (let j = 0; j < nR; j++) {
      const z = -(D + 0.2) / 2 + depth * (j + 0.5);
      painted(k, col, 0.8);
      if (!lv) { k.box(xm, ry, z, fw, rh, depth * 0.75); continue; }
      i0 = k.n;
      for (let q = 0; q < fins; q++) { painted(k, col, 0.92 + ((q * 5) % 3) * 0.03); k.box(x0 + (x1 - x0) * ((q + 0.5) / fins), ry, z, (fw / fins) * 0.42, rh, depth * 0.8, true); }
      groundShade(k, i0, g.f.y + ry, rh, 0.7);
      painted(k, col, 0.8);
      for (const y of [ry + 0.04, ry + rh - 0.04]) k.rod(s * (W / 2), y, z, x1, y, z, 0.07 * Math.max(0.7, m), 6);
      if (rich) k.box(s * (W / 2 + 0.16), ry + rh - 0.14, z, 0.06, 0.2, 0.2, true);
      if (big && (j === 0 || j === nR - 1)) {
        const fr = 0.3 * Math.min(1.3, m + 0.1), fy = ry + rh * 0.42, fx = x1 + s * 0.16;
        painted(k, col, 0.75); spin(k, P(fx - s * 0.1, fy, z), P(fx + s * 0.1, fy, z), [[fr, 0], [fr * 1.06, 0.2], [fr * 0.95, 0.2], [fr * 0.95, 0.04]], 14);
        k.paint('matte', BLACK, 1, 0); spin(k, P(fx, fy, z), P(fx + s, fy, z), [[fr * 0.96, 0], [fr * 0.3, 0.04], [0, 0.08]], 10);
        if (F) { steel(F, 0.7); for (const t of [-0.5, 0, 0.5]) { const e = fr * Math.sqrt(1 - t * t); F.rod(fx + s * 0.11, fy + t * fr, z - e, fx + s * 0.11, fy + t * fr, z + e, 0.01, 3); F.rod(fx + s * 0.11, fy - e, z + t * fr, fx + s * 0.11, fy + e, z + t * fr, 0.01, 3); } }
      }
    }
    if (rich && big) painted(k, col, 0.75).box(x1, ry + rh + 0.06, 0, 0.08, 0.1, D + 0.2, true);
  }

  if (m >= 0.55) {
    const cr = 0.1 * D + 0.1, cy = T + 0.7 * m + cr, cons = W * 0.6, za = D * 0.06;
    painted(k, col, 1.02);
    if (lv) spin(k, P(-cons / 2, cy, za), P(cons / 2, cy, za), [[0, -cr * 0.35], [cr * 0.75, -cr * 0.2], [cr, 0], [cr, cons], [cr * 0.75, cons + cr * 0.2], [0, cons + cr * 0.35]], 14, true);
    else k.tube(P(-cons / 2, cy, za), P(cons / 2, cy, za), cr, 6);
    if (lv) {
      painted(k, col, 0.78);
      for (const s of [-1, 1]) {
        const x = s * cons * 0.32;
        for (const t of [-1, 1]) k.strut(P(x, T, za + t * cr * 1.0), P(x, cy - cr * 0.6, za + t * cr * 0.6), 0.08, 0.08);
        k.box(x, cy - cr - 0.02, za, 0.12, cr * 0.5, cr * 1.7, true);
        if (rich) spin(k, P(x + s * 0.3, cy, za), P(x + s * 0.3 + 1, cy, za), [[cr * 1.03, 0], [cr * 1.03, 0.06]], 14);
      }
      k.pipe([P(0.2, cy - cr * 0.8, za), P(0.2, cy - cr - 0.3, za), P(0.7, T + 0.3, za), P(0.7, T, za)], 0.045, 6);
      painted(k, 0x3f4447).box(0.45, (cy - cr + T) / 2 - 0.12, za, 0.22, 0.24, 0.2, true);
      painted(k, col, 0.8).pipe([P(-cons / 2 + 0.2, cy - cr * 0.8, za + 0.1), P(-cons / 2 + 0.2, T + 0.25, za + 0.1), P(-cons / 2 + 0.2, T + 0.25, -D / 2 - 0.25), P(-cons / 2 + 0.2, y0 + 1.1, -D / 2 - 0.25)], 0.025, 5);
      painted(k, 0xb8642a).cyl(-cons / 2 + 0.2, y0 + 0.8, -D / 2 - 0.25, 0.08, 0.08, 0.32, 8);
      if (F) { F.paint('matte', 0xd8d8d0, 1, 0); spin(F, P(cons / 2 + cr * 0.3, cy, za), P(cons, cy, za), [[0.16, 0], [0.16, 0.05], [0, 0.05]], 10); }
    } else { steel(k, 0.7).box(0, T, za, cons * 0.7, cy - T, 0.2); }
  }

  const t = terminals(g), glaze = c.kv >= 50 && (g.seed >>> 5) % 3 ? BROWN : PORCELAIN;
  t.in.forEach((tip, i) => {
    const x = (i - 1) * W * 0.3, z = -D * 0.33;
    painted(k, col, 0.95); k.cyl(x, T, z, 0.24 * m + 0.06, 0.2 * m + 0.05, 0.4 * m + 0.1, lv ? 12 : 5);
    insulator(k, P(x, T + 0.4 * m + 0.08, z), tip, 0.11 + 0.07 * m, rich ? 3 : lv, glaze);
    if (!lv) return;
    k.paint('steel', ALU, 1, 0).tube(up3(tip, -0.08), up3(tip, 0.2), 0.06, 6);
    if (c.kv >= 50) {
      const az = -D / 2 - 0.45, ay = T - 0.1, atop = ay + c.ins * 1.05;
      painted(k, col, 0.75).strut(P(x, ay - 0.05, -D / 2), P(x, ay - 0.05, az - 0.1), 0.12, 0.1);
      insulator(k, P(x, ay, az), P(x, atop, az), 0.075 + 0.02 * m, rich ? 2 : 1, POLYMER);
      lead(b.o, up3(tip, 0.15), P(x, atop, az), 0.18, JUMPER);
    }
  });
  t.out.forEach((tip, i) => {
    painted(k, col, 0.95); k.box((i - 1) * W * 0.25, T + 0.06, D * 0.36, 0.4, 0.14, 0.4);
    insulator(k, [tip[0], g.f.y + T + 0.18, tip[2]], tip, 0.1 + 0.02 * m, rich ? 2 : lv, PORCELAIN);
  });
  if (!lv) return;
  painted(k, col, 0.9); blk(k, 2, W * 0.22, y0 + H * 0.3, D / 2 + 0.35, Math.min(1.3, W * 0.36), H * 0.6, 0.6, 0.04, true);
  painted(k, CABINET); blk(k, 2, -W * 0.25, y0 + 0.2, D / 2 + 0.42, Math.min(1.1, W * 0.3), 1.5, 0.4, 0.03);
  steel(k, 0.8);
  for (const x of [-0.32, -0.18]) k.rod(x * W, 0.2, D / 2 + 0.45, x * W, y0 + 0.2, D / 2 + 0.45, 0.05, 5);
  if (big) for (const s of [-0.2, 0.2]) k.rod(W * 0.3 + s, y0, -D / 2 - 0.3, W * 0.3 + s, T + 0.9, -D / 2 - 0.3, 0.02, 4);
  placard(k, W * 0.02, y0 + Math.min(1.5, H * 0.6), -D / 2 - 0.125, 0.5, 0.36);
  if (F) {
    if (big) { steel(F, 0.8); for (let y = 0.3; y < H + 0.8; y += 0.3) F.rod(W * 0.3 - 0.2, y0 + y, -D / 2 - 0.3, W * 0.3 + 0.2, y0 + y, -D / 2 - 0.3, 0.014, 3); }
    F.paint('matte', 0xd8d8d0, 1, 0);
    for (const q of [-0.14, -0.24]) spin(F, P(q * W, y0 + H * 0.72, -D / 2 - 0.12), P(q * W, y0 + H * 0.72, -D), [[0.1, -0.14], [0.1, 0.02], [0, 0.02]], 10);
    painted(F, 0x2e3134).box(-W * 0.25, y0 + 0.3, D / 2 + 0.625, 0.015, 1.3, 0.01);
    for (let q = 0; q <= 10; q++) for (const s of [-1, 1]) bolts(F, -W / 2 + (W * q) / 10, T + 0.06, s * (D / 2 + 0.04), 0, 1);
    F.paint('matte', COPPER, 0.8, 0.2).pipe([P(-W * 0.1, y0 + 0.3, -D / 2), P(-W * 0.1, y0 + 0.3, -D / 2 - 0.15), P(-W * 0.1, 0.4, -D / 2 - 0.15)], 0.015, 4);
    painted(F, 0x9a2e22, 0.9); drum(F, P(0.12 * W, y0 + 0.3, -D / 2 - 0.2), P(0.12 * W, y0 + 0.3, -D / 2 - 0.24), 0.1, 8);
    painted(F, col, 0.8); drum(F, P(0.12 * W, y0 + 0.3, -D / 2), P(0.12 * W, y0 + 0.3, -D / 2 - 0.2), 0.06, 8);
  }
}

function cage(b: Brush, g: Gear & { kind: 'cage' }) {
  const { k, lv, P } = b, c = g.c, nx = Math.max(1, Math.round(g.w / 7)), nz = Math.max(1, Math.round(g.d / 6));
  const X = (i: number) => -g.w / 2 + (g.w * i) / nx, Z = (j: number) => -g.d / 2 + (g.d * j) / nz, levels = g.h > 6 ? [g.h * 0.55, g.h] : [g.h];
  const boxy = c.kv >= 50;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    if (i > 0 && i < nx && j > 0 && j < nz && !lv) continue;
    pier(k, X(i), Z(j), 0.4, 0.3, lv);
    steel(k);
    if (boxy && (i === 0 || i === nx) && (j === 0 || j === nz)) truss(k, P(X(i), 0.3, Z(j)), P(X(i), g.h + 0.4, Z(j)), 0.6, 0.6, lv, 0.07);
    else column(k, X(i), 0.3, Z(j), g.h - 0.2, 0.28, lv);
    if (lv && (i === 0 || i === nx) && (j === 0 || j === nz)) k.tube(P(X(i), g.h, Z(j)), P(X(i), g.h + 2.5, Z(j)), 0.07, 5, 0.03);
  }
  steel(k);
  for (const y of levels) {
    const topL = y === g.h;
    for (let j = 0; j <= nz; j++) {
      if (boxy && topL) truss(k, P(X(0), y, Z(j)), P(X(nx), y, Z(j)), 0.5, 0.5, lv, 0.06);
      else member(k, P(X(0), y, Z(j)), P(X(nx), y, Z(j)), 0.2, lv, 0.28);
    }
    for (let i = 0; i <= nx; i++) member(k, P(X(i), y, Z(0)), P(X(i), y, Z(nz)), 0.2, lv, 0.28);
    if (lv && topL) for (let i = 0; i < nx; i++) for (const j of [0, nz]) for (const s of [0, 1]) k.strut(P(X(i + s), y - 1.3, Z(j)), P(X(i + s) + (s ? -1.2 : 1.2), y - 0.2, Z(j)), 0.08, 0.08);
  }
  const low = levels[0];
  for (let i = 0; i < nx; i++) {
    const xm = (X(i) + X(i + 1)) / 2, sp = Math.min(c.s, (g.w / nx) * 0.3);
    for (const q of [-1, 0, 1]) {
      const x = xm + q * sp;
      pipeBus(b, P(x, g.h + c.ins, Z(0)), P(x, g.h + c.ins, Z(nz)));
      for (let j = 0; j <= nz; j++) insulator(k, P(x, g.h + 0.15, Z(j)), P(x, g.h + c.ins - 0.04, Z(j)), c.ins > 0.6 ? 0.11 : 0.08, lv, PORCELAIN);
      if (lv && levels.length > 1) {
        for (let j = 0; j < nz; j++) {
          if ((i + j) % 2 && nx * nz > 4) continue;
          const zm = (Z(j) + Z(j + 1)) / 2;
          steel(k, 0.9); member(k, P(x, low + 0.2, Z(j)), P(x, low + 0.2, Z(j + 1)), 0.12, 1);
          for (const s of [-0.7, 0.7]) insulator(k, P(x, low + 0.25, zm + s), P(x, low + 0.25 + c.ins, zm + s), 0.09, 1, POLYMER);
          k.paint('steel', ALU).tube(P(x, low + 0.28 + c.ins, zm - 0.7), P(x, low + 0.28 + c.ins, zm + 0.7), 0.03, 4);
          cable(b.o, bow(P(x, low + 0.3 + c.ins, zm - 0.7), P(x, low + 0.2 + c.ins, zm - 1.6), P(x, g.h + c.ins, zm - 1.4)), JUMPER);
        }
      }
    }
  }
}

function lineup(b: Brush, g: Gear & { kind: 'lineup' }) {
  const { k, lv } = b, n = Math.max(2, Math.round(g.l / 1.1)), w = g.l / n;
  k.paint('concrete', 0xd8d4cc, CONC, 0.5).box(0, -0.3, 0, g.l + 0.8, 0.5, 3.2);
  const i0 = k.n;
  painted(k, g.color); blk(k, lv ? 2 : 0, 0, 0.35, 0, g.l, 2.4, 2.3, 0.04); groundShade(k, i0, g.f.y + 0.3, 1.2, 0.7);
  painted(k, g.color, 1.08).box(0, 2.75, 0, g.l + 0.2, 0.1, 2.5, lv > 0);
  for (const p of terminals(g).in) insulator(k, [p[0], g.f.y + 2.85, p[2]], p, 0.09, lv, BROWN);
  if (!lv) return;
  painted(k, 0x3d4043).box(0, 0.2, 0, g.l - 0.1, 0.15, 2.1);
  for (let i = 0; i < n; i++) {
    const x = -g.l / 2 + w * (i + 0.5);
    painted(k, g.color, 0.9 + ((i * 7) % 3) * 0.03).box(x, 0.55, -1.17, w - 0.12, 1.95, 0.04);
    if (b.fine) {
      b.fine.paint('louver', g.color, 0.8, 0.2).box(x, 0.7, -1.195, w * 0.6, 0.35, 0.02);
      steel(b.fine).box(x + w * 0.3, 1.4, -1.21, 0.04, 0.2, 0.05, true);
      if (i % 3 === 0) placard(b.fine, x, 1.9, -1.195, 0.3, 0.22);
    }
  }
}

function house(b: Brush, g: Gear & { kind: 'house' }) {
  const { k, lv, P } = b, { w, d, h } = g;
  k.paint('concrete', 0xd8d4cc, CONC, 0.6); for (const s of [-1, 1]) for (const t of [-0.4, 0, 0.4]) k.box(w * t, -0.4, (s * d) / 3, 0.6, 0.9, 0.6);
  const i0 = k.n;
  k.paint('sheetmetal', g.color, 1, 0.15).box(0, 0.5, 0, w, h, d, true); groundShade(k, i0, g.f.y + 0.5, 1, 0.75);
  k.paint('sheetmetal', 0x505a58, 1, 0.1);
  const r = Math.min(1, d * 0.12), e = 0.2, A = (x: number, y: number, z: number) => P(x, y, z), X = w / 2 + e, Z = d / 2 + e, Y = 0.5 + h;
  for (const s of [-1, 1]) { const tw = P(0, 10, s * 10), o = P(0, 0, 0); k.faceTo(A(-X, Y, s * Z), A(X, Y, s * Z), A(X, Y + r, 0), A(-X, Y + r, 0), tw[0] - o[0], 20, tw[2] - o[2]); }
  k.paint('painted', g.color, 0.92, 0.1);
  for (const s of [-1, 1]) { const o = P(s, 0, 0); k.tri(A((s * w) / 2, Y, -d / 2), A((s * w) / 2, Y, d / 2), A((s * w) / 2, Y + r, 0), [o[0] - g.f.x, 0, o[2] - g.f.z]); }
  if (!lv) return;
  painted(k, 0x3f5870).box(-w * 0.2, 0.5, -d / 2 - 0.03, 1.0, 2.1, 0.06);
  steel(k, 0.8); k.box(-w * 0.2, 0.42, -d / 2 - 0.6, 1.6, 0.08, 1.2, true); k.box(-w * 0.2, 0.18, -d / 2 - 1.35, 1.4, 0.08, 0.3, true);
  painted(k, 0xb8b6ae); blk(k, 2, w * 0.25, 1.1, d / 2 + 0.25, 1.0, 1.8, 0.5);
  k.paint('lamp', 0xffe2b0).box(-w * 0.2, 2.85, -d / 2 - 0.1, 0.3, 0.15, 0.2, true);
  if (b.fine) { placard(b.fine, -w * 0.2, 2.0, -d / 2 - 0.07); b.fine.paint('louver', g.color).box(w * 0.2, 1.0, -d / 2 - 0.02, 0.8, 0.8, 0.04); for (const s of [-1, 1]) { steel(b.fine).rod(-w * 0.2 + s * 0.78, 0.5, -d / 2 - 1.15, -w * 0.2 + s * 0.78, 1.5, -d / 2 - 1.15, 0.025, 5); b.fine.rod(-w * 0.2 + s * 0.78, 1.5, -d / 2 - 1.15, -w * 0.2 + s * 0.78, 1.5, -d / 2, 0.025, 5); } }
}

function mast(b: Brush, g: Gear & { kind: 'mast' }) {
  const { k, lv, P } = b;
  pier(k, 0, 0, 0.45, 0.3, lv);
  steel(k, 0.95); k.tube(P(0, 0, 0), P(0, g.h, 0), 0.22, lv ? 10 : 4, 0.07);
  if (lv) k.tube(P(0, g.h, 0), P(0, g.h + 1.5, 0), 0.02, 4);
}

function regs(b: Brush, g: Gear & { kind: 'regs' }) {
  const { k, lv, P } = b;
  k.paint('concrete', 0xd8d4cc, CONC, 0.5).box(0, -0.3, 0, g.n * 1.8 + 0.4, 0.55, 2);
  for (let i = 0; i < g.n; i++) {
    const x = (i - (g.n - 1) / 2) * 1.8, i0 = k.n;
    painted(k, ANSI, 0.95);
    if (lv) spin(k, P(x, 0.25, 0), P(x, 3, 0), [[0, 0], [0.42, 0], [0.42, 1.7], [0.46, 1.7], [0.46, 1.78], [0.3, 1.9], [0, 1.92]], 14); else k.cyl(x, 0.25, 0, 0.42, 0.42, 1.9, 6);
    groundShade(k, i0, g.f.y + 0.25, CONC, 0.6);
    if (lv) { blk(painted(k, CABINET), 2, x, 1.0, -0.55, 0.5, 0.65, 0.28); painted(k, ANSI, 0.9); for (const s of [-1, 1]) k.box(x + s * 0.5, 0.6, 0.1, 0.2, 1.1, 0.3); for (const s of [-1, 1]) insulator(k, P(x + s * 0.15, 2.1, 0.1), P(x + s * 0.2, 2.65, 0.1), 0.08, 1, PORCELAIN); }
  }
}

function caps(b: Brush) {
  const { k, lv, P } = b;
  k.paint('concrete', 0xd8d4cc, CONC, 0.5).box(0, -0.3, 0, 4, 0.5, 2.8);
  steel(k); for (const x of [-1.5, 1.5]) for (const z of [-0.8, 0.8]) column(k, x, 0.2, z, 1.4, 0.14, lv);
  for (const x of [-1.5, 1.5]) for (const z of [-0.8, 0.8]) insulator(k, P(x, 1.6, z), P(x, 2.1, z), 0.09, lv);
  painted(k, 0xb5b9bb);
  if (!lv) return k.box(0, 2.1, 0, 3.2, 1.2, 1.8);
  k.paint('steel', ALU, 1, 0.05);
  for (const y of [2.1, 2.9]) { k.box(0, y, 0, 3.3, 0.08, 1.9, true); for (let i = 0; i < 7; i++) for (const z of [-0.45, 0.45]) { k.paint('painted', 0xc5c8ca, 1, 0.05).box(-1.35 + i * 0.45, y + 0.08, z, 0.16, 0.45, 0.38); } }
}

function pad(b: Brush, g: Gear & { kind: 'pad' }) {
  const { k, lv } = b, m = g.m;
  k.paint('concrete', 0xd8d4cc, CONC, 0.5).box(0, -0.3, 0, 2.1 * m, 0.45, 1.9 * m);
  const i0 = k.n; painted(k, GREEN); blk(k, lv ? 2 : 0, 0, 0.15, 0, 1.7 * m, 1.25 * m, 1.5 * m, 0.05); groundShade(k, i0, g.f.y, 0.7, 0.7);
  if (lv) { painted(k, GREEN, 0.92).box(0, 0.15 + 1.25 * m, -0.05, 1.8 * m, 0.08, 1.65 * m, true); k.paint('louver', GREEN).box(0, 0.3, 0.76 * m, 1.3 * m, 0.8 * m, 0.04); if (b.fine) placard(b.fine, 0.3, 0.9 * m, -0.75 * m - 0.01); }
}

export function lampOf(g: Gear): [number, number, number] | null {
  switch (g.kind) {
    case 'mast': return [1, 6.95, 0];
    case 'cage': return [-g.w / 2 + 0.6, Math.min(g.h - 1.2, 5), -g.d / 2];
    case 'gantry': return [-g.w / 2 + (g.lattice ? 0.9 : 0.6), 6, 0];
    case 'house': return [-g.w * 0.2, 2.85, -g.d / 2 - 0.2];
    case 'switch': case 'breaker': case 'bus': case 'xfmr': case 'lineup': case 'regs': case 'caps': case 'pad': return null;
    default: { const n: never = g; throw n; }
  }
}

export function drawGear(o: Sink, g: Gear) {
  const big = g.kind === 'gantry' || g.kind === 'cage' || g.kind === 'xfmr' || g.kind === 'mast' || g.kind === 'house';
  const b = brush(o, g.f, big ? o.big : o.mid);
  frame = g.paint ?? GALV;
  b.k.u0 = (g.seed % 17) * 0.37;
  switch (g.kind) {
    case 'gantry': gantry(b, g); break;
    case 'switch': disconnect(b, g); break;
    case 'breaker': breaker(b, g); break;
    case 'bus': bus(b, g); break;
    case 'xfmr': xfmr(b, g); break;
    case 'cage': cage(b, g); break;
    case 'lineup': lineup(b, g); break;
    case 'house': house(b, g); break;
    case 'mast': mast(b, g); break;
    case 'regs': regs(b, g); break;
    case 'caps': caps(b); break;
    case 'pad': pad(b, g); break;
    default: { const n: never = g; throw n; }
  }
  const lamp = b.lv && g.kind !== 'house' ? lampOf(g) : null;
  if (lamp) {
    const [x, y, z] = lamp, f = g.f.on(b.k), rail = g.kind === 'gantry' && g.lattice ? Math.min(4, g.h * 0.2) * (1 - y / (g.h - 0.6)) + 0.3 : 0;
    steel(f);
    if (rail) f.rod(x - 0.9, y + 0.2, -rail, x - 0.9, y + 0.2, rail, 0.05, 4);
    f.rod(x - (g.kind === 'mast' ? 1 : g.kind === 'cage' ? 0.45 : rail ? 0.9 : 0.5), y + 0.2, z, x, y + 0.2, z, 0.04, 4);
    painted(f, 0x4c5054).box(x, y + 0.04, z, 0.5, 0.14, 0.35, true);
    f.paint('lamp', 0xffe0b0).box(x, y, z, 0.4, 0.04, 0.28, true);
  }
  b.k.u0 = 0;
}
