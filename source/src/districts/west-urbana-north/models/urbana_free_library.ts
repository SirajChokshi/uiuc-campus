import { Edge, M, edgesOf, mat, rect, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const CX = 1510, CZ = -425.4, YAW = 0.0114;
const C = Math.cos(YAW), S = Math.sin(YAW);
const toW = (x: number, z: number): P2 => [CX + x * C + z * S, CZ - x * S + z * C];
const toL = (x: number, z: number): P2 => { x -= CX; z -= CZ; return [x * C - z * S, x * S + z * C]; };

const old = mat('stone', 0xbfb4a0);
const oldT = mat('plain', 0xc3b9a6);
const oldD = mat('plain', 0x958b79);
const neu = mat('stone', 0xc6bfb0);
const neuT = mat('plain', 0xcac3b4);
const neuD = mat('stone', 0xaaa292);
const roof = mat('concrete', 0xc4c6c9);
const paving = mat('pavers', 0xaaa598);
const stair = mat('concrete', 0x9a968c);
const glass = mat('glass', 0x34403e);
const lampGlass: Mat = { ...glass, glow: 1 };
const green = mat('plain', 0x283f34, { r: 0.5, m: 0.3 });
const canopy = mat('plain', 0xc3c9be, { r: 0.5, m: 0.15 });
const plant = mat('stone', 0xb9b2a3);
const plaque = mat('bronze', 0x4a4433);
const walk = mat('concrete', 0xa9a397);
const ivy = [0x3f5a2c, 0x4d6a33, 0x35502a].map((c) => mat('foliage', c));
const teal = mat('plain', 0x1f5f6e, { r: 0.9 });
const planter = mat('plain', 0x5f9a82, { r: 0.7 });
const mulch = mat('soil', 0x54443a);
const curb = mat('concrete', 0xb8b2a6);
const brick = mat('pavers', 0x8c7568);
const leaves = [0x3f5a2c, 0x4a6632, 0x385128, 0x56703a].map((c) => mat('foliage', c));
const grasses = [0x6e7d42, 0x84884e, 0x5f7039].map((c) => mat('foliage', c));
const gold = [0x66773a, 0x5c6e36].map((c) => mat('foliage', c));
const clay = mat('plain', 0xa8684a, { r: 0.85 });
const bloom = [0xc9c2d8, 0xd8b84a, 0xb85a6a].map((c) => mat('plain', c, { r: 0.9 }));

const XW = -35.7, SPLIT = 19.2, XE = 34, ZN = -13.3, ZS = 13.5, ZSW = 12.8;
const PX = -6.5, PW = 7.05, PZ = 17.7, EZ = 0.1;
const FL = 1.4, ENT = 6.8, TOP = 8.1, ATTIC = 9.1;
const WBASE = 1.5, WENT = 8.4, WTOP = 9.5, WATTIC = 10.9;
const D = 0.26, FAR = 0.1;

const box2 = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const span = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const gz = (k: Kit) => k.pick(-D + 0.02, 0.05, FAR);

const mould = (k: Kit, m: Mat, L: number, y0: number, y1: number, d: number, e0: number, e1: number, back = -D) =>
  k.box(m, -d * e0, y0, back, L + d * e1, y1, d, k.hi ? '' : 'n');

function skin(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, holes: P2[][], back: Mat) {
  if (!k.hi) return k.panel(m, x0, y0, x1, y1, 0);
  k.panel(back, x0, y0, x1, y1, -D);
  k.extrude(m, box2(x0, y0, x1, y1), -D, 0, holes);
}

interface Glaze { arch?: boolean; cols?: number; rows?: number; z?: number; g?: Mat; t?: number; lit?: number }
function glazing(k: Kit, c: number, y: number, w: number, h: number, o: Glaze = {}) {
  const z = o.z ?? gz(k), x0 = c - w / 2, x1 = c + w / 2, g = o.g ?? k.glassFor({ glass, lit: o.lit ?? 0.55 });
  const top = o.arch ? y + h - w / 2 : y + h;
  if (o.arch) k.archPanel(g, c, y, w, h, z); else k.panel(g, x0, y, x1, y + h, z);
  if (k.lo) return;
  const t = o.t ?? 0.055, f = z + 0.03;
  if (!k.hi) {
    k.panel(green, c - 0.07, y, c + 0.07, top, f);
    if (o.arch) k.panel(green, x0, top - 0.08, x1, top + 0.05, f + 0.01);
    return;
  }
  const b = 0.13;
  k.panel(green, x0, y, x0 + b, top, f); k.panel(green, x1 - b, y, x1, top, f);
  k.panel(green, x0 + b, y, x1 - b, y + b, f); k.panel(green, x0 + b, top - b, x1 - b, top + (o.arch ? 0.03 : 0), f);
  const cols = o.cols ?? 2, rows = o.rows ?? 3;
  for (let i = 1; i < cols; i++) {
    const dx = -w / 2 + (w * i) / cols;
    k.panel(green, c + dx - t, y + b, c + dx + t, o.arch ? top + Math.sqrt(w * w / 4 - dx * dx) - 0.02 : top, f + 0.01);
  }
  for (let i = 1; i < rows; i++) { const yy = y + ((top - y) * i) / rows; k.panel(green, x0 + b, yy - t, x1 - b, yy + t, f + 0.02); }
  if (o.arch) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const p = (j: number, r: number): V3 => { const a = (Math.PI * j) / n; return [c + Math.cos(a) * r, top + Math.sin(a) * r, f]; };
      k.quad(green, p(i, w / 2 - b), p(i, w / 2), p(i + 1, w / 2), p(i + 1, w / 2 - b));
    }
  }
}

function surround(k: Kit, m: Mat, c: number, y: number, ys: number, r: number, t: number, d: number) {
  if (!k.hi) return;
  k.archRing(m, c, ys, r, t, d);
  k.box(m, c - r - t, y, 0, c - r, ys, d, 'nt'); k.box(m, c + r, y, 0, c + r + t, ys, d, 'nt');
}

interface Style { wall: Mat; trim: Mat; base: number; ent: number; top: number; attic: number; classic: boolean }
const CLASSIC: Style = { wall: old, trim: oldT, base: FL, ent: ENT, top: TOP, attic: ATTIC, classic: true };
const LATER: Style = { wall: neu, trim: neuT, base: WBASE, ent: WENT, top: WTOP, attic: WATTIC, classic: false };

function plinth(k: Kit, st: Style, L: number, e0: number, e1: number, gaps: P2[] = []) {
  let a = 0;
  const y = st.base;
  for (const [g0, g1] of [...[...gaps].sort((p, q) => p[0] - q[0]), [L, L]]) {
    if (g0 > a + 0.01) {
      const p = a === 0 ? e0 : 0, q = g1 === L ? e1 : 0;
      if (k.lo) k.panel(tint(st.wall, 0.88), a, -3, g0, y, 0.06);
      else {
        k.box(tint(st.wall, 0.92), a - 0.1 * p, -3, -D, g0 + 0.1 * q, y - 0.2, 0.1, 'bnt');
        k.box(st.trim, a - 0.16 * p, y - 0.2, -D, g0 + 0.16 * q, y, 0.16, k.hi ? 'n' : 'nb');
        if (k.hi && !st.classic) for (const o of [0.45, 0.8]) k.panel(tint(st.wall, 0.68), a, y - o, g0, y - o + 0.04, 0.11);
      }
    }
    a = g1;
  }
}

function crown(k: Kit, st: Style, L: number, e0: number, e1: number, y0 = st.ent, y1 = st.top) {
  const m = st.trim;
  if (k.lo) return k.panel(tint(m, 0.7), 0, y1 - 0.45, L, y1, 0.06);
  k.panel(m, 0, y0, L, y1 - 0.3, 0);
  const a = y0 + (y1 - y0) * 0.27;
  mould(k, m, L, y0, a, 0.07, e0, e1);
  if (k.hi) mould(k, m, L, a, a + 0.07, 0.13, e0, e1);
  mould(k, tint(m, 0.96), L, y1 - 0.52, y1 - 0.38, 0.18, e0, e1);
  mould(k, m, L, y1 - 0.38, y1 - 0.2, 0.44, e0, e1);
  mould(k, m, L, y1 - 0.2, y1, 0.6, e0, e1);
  if (!k.hi || L < 1.2) return;
  const w = st.classic ? 0.2 : 0.16;
  for (const u of span(Math.max(1, Math.round(L / (st.classic ? 0.95 : 1.5))), 0, L)) {
    k.box(m, u - w, a + 0.07, 0, u + w, y1 - 0.52, 0.06, 'nbt');
    if (!st.classic) continue;
    for (const o of [-0.09, 0.09]) k.panel(oldD, u + o - 0.025, a + 0.12, u + o + 0.025, y1 - 0.57, 0.07);
    k.box(m, u - 0.12, y1 - 0.5, 0.15, u + 0.12, y1 - 0.38, 0.4, 'nt');
  }
}

interface Run { e: Edge; st: Style; e0: number; e1: number; bays: number[]; blank?: number[]; doors: { u: number; g: number; exit?: boolean }[] }

const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function creeper(k: Kit, c: number, y0: number, y1: number, w: number, seed: number, z = 0.1) {
  if (k.lo) return;
  const h = y1 - y0, X = (t: number) => c + Math.sin(t * 5 + seed) * w * 0.15;
  const Wd = (t: number, s: number) => w * (0.55 - 0.38 * t) * (0.7 + 0.6 * (0.5 + 0.5 * Math.sin(t * 17 + seed * (s + 1.3))));
  const n = k.hi ? 12 : 4, f = k.hi ? 0.6 : 0.85;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    k.quad(ivy[2], [X(a) - Wd(a, 0) * f, y0 + h * a, z], [X(a) + Wd(a, 1) * f, y0 + h * a, z], [X(b) + Wd(b, 1) * f, y0 + h * b, z], [X(b) - Wd(b, 0) * f, y0 + h * b, z]);
  }
  if (!k.hi) return;
  const count = Math.round(h * w * 18);
  for (let i = 0; i < count; i++) {
    const q = seed * 97 + i, t = Math.pow(hash(q, 1.1), 1.2), off = hash(q, 2.3) * 2 - 1;
    const x = X(t) + off * Wd(t, off > 0 ? 1 : 0) * 1.2, y = y0 + h * t;
    const r = 0.09 + 0.08 * hash(q, 3.7), zz = z + 0.03 + 0.13 * (1.2 - Math.abs(off)) * (0.4 + 0.6 * hash(q, 4.1)), an = hash(q, 5.9) * 3, dx = Math.cos(an) * r, dy = Math.sin(an) * r, tl = 0.06;
    k.quad(i % 4 ? ivy[i % 3] : leaves[3], [x - dx, y - dy, zz], [x + dy, y - dx, zz + tl], [x + dx, y + dy, zz], [x - dy, y + dx, zz + tl]);
  }
}

function facade(k: Kit, { e, st, e0, e1, bays, blank = [], doors }: Run) {
  const L = e.len, open = (u: number) => doors.every((d) => Math.abs(d.u - u) > 2.3);
  const us = bays.filter(open);
  k.on(e, () => {
    if (k.lo) k.panel(st.wall, 0, -3, L, st.attic, 0);
    plinth(k, st, L, e0, e1, doors.map((d): P2 => [d.u - 1.1, d.u + 1.1]));
    crown(k, st, L, e0, e1);
    if (k.mid) {
      k.box(st.wall, 0, st.top, -0.45, L, st.attic - 0.14, 0, 'bt');
      mould(k, st.trim, L, st.attic - 0.14, st.attic, 0.08, e0, e1, -0.5);
      if (!st.classic && k.hi) k.box(st.trim, 0, st.top, -0.05, L, st.top + 0.22, 0.06, 'nb');
    }
    for (const { u, g, exit } of doors) {
      if (k.mid) k.panel(st.wall, u - 1.1, -3, u + 1.1, st.base, 0);
      if (exit) {
        k.panel(green, u - 0.9, g - 0.3, u + 0.9, g + 2.3, k.mid ? 0.06 : FAR);
        if (k.hi) {
          k.panel(M.shadow, u - 0.02, g, u + 0.02, g + 2.3, 0.07);
          for (const s of [-1, 1]) k.panel(lampGlass, u + s * 0.45 - 0.12, g + 1.2, u + s * 0.45 + 0.12, g + 1.9, 0.07);
        }
      } else glazing(k, u, g, 1.8, 2.3, { z: k.mid ? 0.06 : FAR, rows: 1, g: lampGlass });
      if (k.mid) {
        k.relief(st.trim, u - 1.15, g + 2.3, u + 1.15, g + 2.6, 0.18);
        k.relief(st.trim, u - 1.1, -3, u - 0.9, g + 2.3, 0.14); k.relief(st.trim, u + 0.9, -3, u + 1.1, g + 2.3, 0.14);
      }
    }

    if (st.classic) {
      const w = 1.85, h = 3.9, y = FL + 0.95;
      if (k.mid) skin(k, old, 0, L, FL, ENT, us.map((u) => k.archPts(u, y, w, h)), oldD);
      for (const u of us) {
        glazing(k, u, y, w, h, { arch: true, cols: 3, rows: 3, t: 0.05, lit: 0.8 });
        surround(k, oldT, u, y, y + h - w / 2, w / 2, 0.22, 0.08);
        if (k.mid) k.relief(oldT, u - w / 2 - 0.26, y - 0.15, u + w / 2 + 0.26, y, 0.15);
        if (k.hi) k.relief(oldT, u - 0.13, y + h - 0.04, u + 0.13, y + h + 0.3, 0.13);
      }
      return;
    }

    const w = 1.7, y0 = WBASE + 0.12, H = 6.45, top = y0 + H, s0 = 4.25, s1 = 5.45, bw = 0.75;
    const blanks = blank.filter(open);
    if (k.mid) skin(k, neu, 0, L, WBASE, WENT, [...us.map((u) => k.archPts(u, y0, w, H)), ...blanks.map((u) => box2(u - bw, y0, u + bw, top))], neuD);
    for (const u of blanks) {
      if (k.hi) {
        k.panel(tint(neu, 0.93), u - bw, y0, u + bw, top, -0.12);
        for (const x of [u - bw - 0.16, u + bw]) k.box(neuT, x, WBASE, 0, x + 0.16, top, 0.06, 'nbt');
        k.box(neuT, u - bw - 0.16, top, 0, u + bw + 0.16, top + 0.2, 0.07, 'n');
      } else if (k.mid) k.panel(tint(neu, 0.9), u - bw, y0, u + bw, top, 0.02);
    }
    for (const u of us) {
      glazing(k, u, y0, w, s0 - y0, { cols: 3, rows: 2, t: 0.04 });
      glazing(k, u, s1, w, top - s1, { arch: true, cols: 3, rows: 2, t: 0.04 });
      if (k.hi) {
        k.box(neu, u - w / 2, s0, -D, u + w / 2, s1, -0.1, 'new');
        k.relief(neuT, u - w / 2, s1 - 0.1, u + w / 2, s1, 0.08, -0.1);
        surround(k, neuT, u, WBASE, top - w / 2, w / 2, 0.24, 0.08);
        k.relief(neuT, u - w / 2 - 0.3, WBASE, u + w / 2 + 0.3, y0, 0.14);
      } else if (k.mid) {
        k.archRing(tint(neuT, 1.06), u, top - w / 2, w / 2, 0.24, 0.06);
        for (const x of [u - w / 2 - 0.24, u + w / 2]) k.panel(tint(neuT, 1.06), x, WBASE, x + 0.24, top - w / 2, 0.04);
      }
    }
  });
}

function mass(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, i = D + 0.03) {
  if (k.hi) k.box(neuD, x0 + i, -3, z0 + i, x1 - i, y - 0.3, z1 - i, 'bt');
  k.cap(roof, rect(x0, z0, x1, z1), y);
  k.solid(x0, -3, z0, x1, y, z1);
}

function lantern(k: Kit, x: number, y: number, z: number, s = 1) {
  k.lathe(M.lamp, x, y, z, [[0.1 * s, -0.3 * s], [0.2 * s, 0.25 * s]], 6, { flat: true });
  k.lathe(M.iron, x, y, z, [[0, -0.45 * s], [0.13 * s, -0.29 * s]], 6, { flat: true });
  k.lathe(M.iron, x, y, z, [[0.25 * s, 0.24 * s], [0.2 * s, 0.32 * s], [0.04 * s, 0.5 * s], [0, 0.62 * s]], 6, { flat: true });
  if (k.hi) for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, c = Math.cos(a), n = -Math.sin(a);
    k.beam(M.iron, [x + c * 0.11 * s, y - 0.3 * s, z + n * 0.11 * s], [x + c * 0.21 * s, y + 0.25 * s, z + n * 0.21 * s], 0.025);
  }
}

const on = (k: Kit, a: P2, b: P2, fn: (L: number) => void) => { const e = new Edge(a, b); k.on(e, () => fn(e.len)); };

function pavilion(k: Kit, g: number) {
  const cw = 3.6, f = 0.6, back = ZSW - PZ, depth = -back, T = g + 6.15, A = g + 7.1, AT = g + 9.0;
  const st: Style = { ...LATER, base: g + 1.25, ent: T, top: A, attic: A };
  mass(k, -PW, back, PW, 0, A, 0.6);
  const low = (L: number, e0: number, e1: number, gap?: P2) => {
    if (k.lo) k.panel(neu, 0, -3, L, A + 0.45, 0);
    plinth(k, st, L, e0, e1, gap ? [gap] : []);
    crown(k, st, L, e0, e1);
    if (k.lo) return;
    if (!gap || !k.hi) k.panel(neu, 0, st.base, L, T, 0);
    k.box(neu, 0.05 * e0, A, -0.4, L - 0.05 * e1, A + 0.4, -0.05, 'bt');
    mould(k, neuT, L, A + 0.4, A + 0.5, 0.02, e0, e1, -0.45);
  };
  on(k, [-PW, 0], [-cw, 0], (L) => low(L, 1, 0));
  on(k, [cw, 0], [PW, 0], (L) => low(L, 0, 1));
  on(k, [-PW, back], [-PW, 0], (L) => low(L, 0, 1));
  on(k, [PW, 0], [PW, back], (L) => {
    const u = depth / 2 + 0.5, w = 1.9, r = w / 2, ys = g + 2.9, y = g + 0.05;
    low(L, 1, 0, [u - r, u + r]);
    if (k.hi) {
      const arc: P2[] = Array.from({ length: 11 }, (_, i): P2 => { const a = Math.PI - (Math.PI * i) / 10; return [u + Math.cos(a) * r, ys + Math.sin(a) * r]; });
      k.extrude(neu, [[0, st.base], [u - r, st.base], ...arc, [u + r, st.base], [L, st.base], [L, T], [0, T]], -0.5, 0);
      k.quad(neu, [u - r, -3, -0.5], [u - r, -3, 0], [u - r, st.base, 0], [u - r, st.base, -0.5]);
      k.quad(neu, [u + r, -3, 0], [u + r, -3, -0.5], [u + r, st.base, -0.5], [u + r, st.base, 0]);
      k.archPanel(tint(neu, 0.8), u, -1, w, ys + r + 1, -0.5);
      k.archRing(neuT, u, ys, r + 0.3, 0.12, 0.04);
    }
    glazing(k, u, y, 1.3, ys - y + 0.65, { arch: true, z: k.hi ? -0.47 : k.pick(0, 0.05, FAR), cols: 2, rows: 3 });
    surround(k, neuT, u, g - 0.5, ys, r, 0.3, 0.1);
    if (k.mid && !k.hi) k.archRing(tint(neuT, 1.06), u, ys, r, 0.3, 0.06);
    creeper(k, L - 0.35, g + 0.3, g + 5.8, 0.6, 11, 0.16);
  });
  if (k.hi) {
    const x = cw + 1.6, seat = mat('wood', 0x8a6a48);
    for (let i = 0; i < 4; i++) k.box(seat, x - 0.85, g + 0.42, 0.32 + i * 0.12, x + 0.85, g + 0.47, 0.41 + i * 0.12, 'b');
    for (let i = 0; i < 3; i++) k.box(seat, x - 0.85, g + 0.58 + i * 0.13, 0.27, x + 0.85, g + 0.68 + i * 0.13, 0.31, 'n');
    for (const s of [-0.8, 0.8]) { k.box(M.iron, x + s - 0.03, g - 0.2, 0.28, x + s + 0.03, g + 0.95, 0.34, 'b'); k.box(M.iron, x + s - 0.03, g - 0.2, 0.72, x + s + 0.03, g + 0.68, 0.78, 'b'); k.box(M.iron, x + s - 0.03, g + 0.65, 0.3, x + s + 0.03, g + 0.7, 0.78, ''); }
    const bx = cw + 2.95;
    k.cyl(M.iron, bx, g - 0.1, 0.55, 0.27, 0.95, 10);
    for (const s of [-0.22, 0.22]) k.beam(M.iron, [bx + s, g + 0.85, 0.55], [bx + s, g + 1.05, 0.55], 0.04);
    k.cone(M.iron, bx, g + 1.03, 0.55, 0.33, 0.14, 10);
  }
  if (k.mid) for (const s of [-1, 1]) {
    const x = s * (cw + 1.7);
    k.relief(M.iron, x - 0.13, g + 3.55, x + 0.13, g + 4.45, 0.06);
    k.beam(M.iron, [x, g + 3.75, 0.05], [x, g + 4.0, 0.5], 0.07);
    lantern(k, x, g + 4.5, 0.5, 1.1);
    k.light([x, g + 4.4, 1.6], 0xffc98a, 0.6, 10);
  }

  const R = 0.4;
  k.box(neu, -cw, g - 1, back, cw, AT, k.hi ? f - 0.45 : f, 'bs', roof);
  k.solid(-cw, -3, -0.5, cw, AT, f);
  k.at(0, 0, f, 0, () => {
    const dw = 1.7, dh = g + 2.7, base = g + 3.3, r = 2.0, ys = g + 3.7, z = k.hi ? -R : k.pick(0, 0.04, FAR);
    if (k.hi) {
      for (const s of [-1, 1]) {
        k.box(neu, s * r, -3, -0.45, s * cw, T, 0, 'bnt');
        k.box(neu, s * r, -3, -0.45, s * dw, dh, 0, 'bn' + (s > 0 ? 'e' : 'w'));
      }
      k.cap(paving, rect(-dw, -0.45, dw, 0), g);
      const arc: P2[] = Array.from({ length: 13 }, (_, i): P2 => { const a = Math.PI - (Math.PI * i) / 12; return [Math.cos(a) * r, ys + Math.sin(a) * r]; });
      k.extrude(neu, [...arc, [r, T], [-r, T]], -0.45, 0);
      k.box(neu, -cw, T, -0.45, cw, AT, 0, 'bnt');
    } else k.panel(neu, -cw, -3, cw, AT, 0);
    k.at(-cw, 0, 0, 0, () => { plinth(k, st, 2 * cw, 1, 1, [[cw - dw, cw + dw]]); crown(k, st, 2 * cw, 1, 1); });

    glazing(k, 0, g, dw * 2, dh - g, { z, cols: 4, rows: 1, g: lampGlass, t: 0.07 });
    if (k.hi) {
      k.panel(green, -dw, g + 2.2, dw, g + 2.34, z + 0.06);
      k.panel(green, -dw, g, dw, g + 0.28, z + 0.06);
      for (const s of [-1, 1]) {
        const [a, b] = [Math.min(s * 3.25, s * cw), Math.max(s * 3.25, s * cw)];
        k.box(neuT, a, st.base, 0, b, T, 0.05, 'nbt');
        k.box(neuT, s < 0 ? -3.25 : r + 0.3, T - 0.35, 0, s < 0 ? -r - 0.3 : 3.25, T - 0.3, 0.03, 'nbt');
        const bx = s * 2.2;
        k.box(canopy, bx - 0.08, dh - 0.75, 0, bx + 0.08, dh, 0.1, 'nt');
        k.beam(canopy, [bx, dh - 0.7, 0.08], [bx, dh - 0.02, 0.9], 0.1);
      }
    }
    glazing(k, 0, base, r * 2, ys - base + r, { arch: true, cols: 4, rows: 1, z, g: lampGlass, t: 0.06 });
    surround(k, neuT, 0, base, ys, r, 0.3, 0.07);
    if (k.mid && !k.hi) k.archRing(tint(neuT, 1.06), 0, ys, r, 0.3, 0.06);
    if (k.hi) for (const s of [-1, 1]) {
      k.relief(M.steel, s * 0.3 - 0.02, g + 0.9, s * 0.3 + 0.02, g + 1.4, 0.12, z);
      k.relief(plaque, s * 2.85 - 0.28, g + 1.5, s * 2.85 + 0.28, g + 2.15, 0.04);
    }
    if (k.mid) for (const s of [-1, 1]) {
      const x = s * 2.2, zz = 0.75;
      k.lathe(clay, x, g - 0.1, zz, k.hi ? [[0.3, 0], [0.36, 0.2], [0.5, 0.75], [0.54, 0.82], [0.54, 0.92], [0.46, 0.92]] : [[0.32, 0], [0.54, 0.92]], 12);
      k.lathe(leaves[2], x, g + 0.78, zz, k.hi ? [[0.3, 0], [0.42, 0.2], [0.36, 0.5], [0.26, 0.85], [0.14, 1.15], [0, 1.35]] : [[0.4, 0], [0, 1.3]], 10);
    }

    const hw = 2.75, cd = 2.0;
    k.box(canopy, -hw, dh, k.hi ? -R - 0.05 : 0, hw, base, cd, 'n');
    if (k.hi) k.box(tint(canopy, 0.9), -hw - 0.04, base - 0.08, 0, hw + 0.04, base, cd + 0.04, 'n');
    if (k.mid) for (const s of [-1, 1]) {
      const x = s * 2.5;
      k.beam(M.white, [x, base, cd - 0.25], [x, g + 4.7, 0.03], 0.06);
      if (k.hi) {
        k.beam(M.white, [x, base, 0.12], [x, g + 4.7, 0.08], 0.06);
        k.relief(mat('plain', 0xa7aba4), x - 0.11, g + 4.55, x + 0.11, g + 4.9, 0.08);
      }
    }
    k.light([0, dh - 0.2, 1.5], 0xffd6a0, 1.3, 14);

    if (k.mid) {
      k.panel(tint(neuT, 0.88), -3.15, A + 0.55, 3.15, A + 1.3, 0.02);
      if (k.hi) {
        k.relief(neuT, -3.27, A + 0.43, 3.27, A + 0.55, 0.07); k.relief(neuT, -3.27, A + 1.3, 3.27, A + 1.42, 0.07);
        k.relief(neuT, -3.27, A + 0.55, -3.15, A + 1.3, 0.07); k.relief(neuT, 3.15, A + 0.55, 3.27, A + 1.3, 0.07);
      }
      k.sign({ text: 'THE URBANA FREE LIBRARY', fg: 0x756b59, bg: null, font: 'serif' }, 0, A + 0.92, 6.2, 0.6, 0.05);
      k.sign({ text: 'THE URBANA FREE LIBRARY', fg: 0x3a2a22, bg: null, font: 'serif' }, 0, (dh + base) / 2 - 0.03, 4.6, 0.4, cd + 0.03);
      k.box(neuT, -cw - 0.1, AT - 0.18, back - f, cw + 0.1, AT + 0.02, 0.1, 'bn', roof);
    }
    on(k, [cw, 0], [cw, -f], (L) => { plinth(k, st, L, 1, 0); crown(k, st, L, 1, 0); });
    on(k, [-cw, -f], [-cw, 0], (L) => { plinth(k, st, L, 0, 1); crown(k, st, L, 0, 1); });
  });
}

function balustrade(k: Kit, x0: number, x1: number, y: number, z: number) {
  if (!k.hi) return k.balustrade(oldT, x0, x1, y, z, 0.9);
  k.box(oldT, x0, y + 0.74, z - 0.18, x1, y + 0.9, z + 0.18, '');
  k.box(oldT, x0, y, z - 0.16, x1, y + 0.14, z + 0.16);
  for (const x of span(Math.max(1, Math.round((x1 - x0) / 0.34)), x0, x1)) k.lathe(oldT, x, y, z, [[0.1, 0.14], [0.12, 0.3], [0.06, 0.58], [0.1, 0.74]], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + 2 * Math.PI });
}

function portal(k: Kit, g: number) {
  const hw = 4.2, P = 1.9, Q = 1.5, R = 1.5, ys = FL + 3.55, AT = TOP + 1.8;
  k.box(old, -hw, -3, -2.6, hw, AT, 0, 'bs', roof);
  k.solid(-hw, -3, -2.6, hw, AT, 0.2);
  k.at(0, 0, Q, 0, () => {
    const cr = 2.1;
    if (k.lo) {
      k.box(old, -hw, -3, -Q, hw, AT, P - Q, 'bn', roof);
      k.archPanel(tint(oldD, 0.7), 0, FL, R * 2, ys - FL + R, P - Q + FAR);
      k.panel(green, -0.8, FL, 0.8, FL + 2.7, P - Q + 2 * FAR);
      k.at(-hw, 0, P - Q, 0, () => crown(k, CLASSIC, 2 * hw, 1, 1));
      return;
    }
    const n = k.pick(16, 8, 4);
    const arc = (i: number): P2 => { const a = Math.PI - (Math.PI * i) / n; return [Math.cos(a) * R, ys + Math.sin(a) * R]; };
    const inner = k.hi ? cr : hw;
    k.extrude(old, [[-inner, FL], [-R, FL], [-R, ys], [-inner, ys]], -Q, 0);
    k.extrude(old, [[R, FL], [inner, FL], [inner, ys], [R, ys]], -Q, 0);
    k.extrude(old, [...Array.from({ length: n + 1 }, (_, i) => arc(i)), [inner, ys], [inner, ENT], [-inner, ENT], [-inner, ys]], -Q, 0);
    for (const s of [-1, 1]) k.solid(s * R, -3, -Q, s * hw, ENT, P - Q);
    k.cap(paving, rect(-hw, -Q, hw, 0), FL);
    if (k.hi) {
      const cnt = 7;
      for (let j = 0; j < 2; j++) for (let i = 0; i < cnt; i++) {
        const z0 = -Q + 0.25 + j * 0.55, z1 = z0 + 0.4;
        const q = (t: number, z: number): V3 => { const a = ((i + t) / cnt) * Math.PI; return [Math.cos(a) * (R - 0.04), ys + Math.sin(a) * (R - 0.04), z]; };
        k.polyTo(tint(old, 0.72), [q(0.15, z0), q(0.85, z0), q(0.85, z1), q(0.15, z1)], [-q(0.5, 0)[0], ys - q(0.5, 0)[1], 0]);
      }
      k.at(R, 0, -Q * 0.5, -Math.PI / 2, () => k.panel(plaque, -0.28, FL + 1.6, 0.28, FL + 2.1, 0.02));
      k.at(-R, 0, -Q * 0.5, Math.PI / 2, () => k.panel(plaque, -0.28, FL + 1.6, 0.28, FL + 2.1, 0.02));
    }
    k.archRing(oldT, 0, ys, R, 0.28, 0.08);
    for (const s of [-1, 1]) {
      k.box(oldT, s * (R - 0.06), ys - 0.22, -Q, s * (R + 0.36), ys, 0.12, 'n');
      if (k.hi) k.box(oldT, s * R, FL, 0, s * (R + 0.25), ys - 0.22, 0.05, 'ntb');
    }
    if (k.hi) k.relief(oldT, -0.16, ys + R - 0.05, 0.16, ys + R + 0.4, 0.14);

    k.at(0, 0, -Q, 0, () => {
      if (k.hi) k.panel(tint(old, 0.92), -R, FL, R, ys + R, 0.01);
      glazing(k, 0, FL, 1.7, 2.75, { z: 0.04, cols: 2, rows: 1, g: lampGlass, t: 0.09 });
      for (const s of [-1, 1]) {
        k.relief(oldT, Math.min(s * 0.85, s * 1.1), FL, Math.max(s * 0.85, s * 1.1), FL + 2.75, 0.14);
        if (k.hi) k.relief(green, s < 0 ? -0.85 : 0.7, FL, s < 0 ? -0.7 : 0.85, FL + 2.75, 0.08);
      }
      if (k.hi) {
        k.relief(green, -0.85, FL, 0.85, FL + 0.55, 0.09);
        k.relief(green, -0.85, FL + 2.2, 0.85, FL + 2.32, 0.09);
        for (const s of [-1, 1]) k.relief(M.bronze, s * 0.16 - 0.02, FL + 0.95, s * 0.16 + 0.02, FL + 1.45, 0.14);
        for (const u of span(11, -1.15, 1.15)) k.box(oldT, u - 0.05, FL + 3.2, 0.18, u + 0.05, FL + 3.28, 0.24, 'nt');
      }
      k.relief(oldT, -1.2, FL + 2.75, 1.2, FL + 3.3, 0.18);
      k.extrude(oldD, [[-1.1, FL + 3.4], [1.1, FL + 3.4], [0, FL + 3.95]], 0, 0.12);
      k.box(oldT, -1.25, FL + 3.28, 0, 1.25, FL + 3.4, 0.26, 'n');
      for (const s of [-1, 1]) k.beam(oldT, [s * 1.22, FL + 3.38, 0.13], [0, FL + 3.99, 0.13], 0.26, 0.13);
    });
    k.beam(M.iron, [0, ys + R, -0.45], [0, FL + 3.95, -0.45], 0.03);
    lantern(k, 0, FL + 3.65, -0.45, 0.85);
    k.light([0, FL + 3.4, -0.6], 0xffc98a, 0.9, 14);

    const d = P - Q;
    for (const s of [-1, 1]) {
      const pier = 3.05, cx = s * 2.58;
      k.box(oldT, cx - 0.5, FL, 0, cx + 0.5, FL + 0.85, d, 'bn');
      k.box(tint(oldT, 0.95), cx - 0.5, FL + 0.8, 0, cx + 0.5, FL + 0.95, d + 0.05, 'n');
      k.column(oldT, cx, FL + 0.95, d - 0.32, 0.37, ENT - FL - 0.95, 'doric');
      if (k.hi) {
        k.panel(tint(old, 0.8), Math.min(s * cr, s * pier), FL, Math.max(s * cr, s * pier), ENT, -0.1);
        k.polyTo(old, [[s * cr, FL, -0.1], [s * cr, FL, 0], [s * cr, ENT, 0], [s * cr, ENT, -0.1]], [s, 0, 0]);
        k.box(old, s * pier, FL, -Q, s * hw, ENT, d, 'bn');
        k.box(oldT, s * cr, ENT - 0.25, -0.1, s * hw, ENT, P - Q + 0.05, 'n');
        k.box(oldT, s * pier, FL, -Q, s * (hw + 0.05), FL + 0.95, d + 0.05, 'bn');
      }
    }
    k.box(old, -hw, ENT, -Q, hw, AT, d, 'nt', roof);
    on(k, [-hw, d], [hw, d], (L) => crown(k, CLASSIC, L, 1, 1));
    on(k, [hw, d], [hw, -Q], (L) => crown(k, CLASSIC, L, 1, 0));
    on(k, [-hw, -Q], [-hw, d], (L) => crown(k, CLASSIC, L, 0, 1));
    k.box(oldT, -hw - 0.1, AT - 0.18, -2.6 - Q - 0.1, hw + 0.1, AT + 0.02, d + 0.1, 'b', roof);
    if (k.hi) {
      k.relief(oldT, -3.4, TOP + 0.1, 3.4, TOP + 0.2, 0.05, d); k.relief(oldT, -3.4, TOP + 1.44, 3.4, TOP + 1.54, 0.05, d);
      for (const s of [-1, 1]) k.relief(oldT, s * 3.35 - 0.05, TOP + 0.2, s * 3.35 + 0.05, TOP + 1.44, 0.05, d);
    }
    k.sign({ text: 'THE SAMVEL T. BVSEY\nLIBRARY', fg: 0x6e614c, bg: null, font: 'serif' }, 0, TOP + 0.82, 6.0, 1.15, d + 0.04);
  });

  const TD = 2.6, TE = 13.0, sw = 2.9, s0 = P + 0.4, s1 = 4.35;
  const rise = Math.max(0.5, FL - g), n = clamp(Math.round(rise / 0.165), 4, 9), tr = (s1 - s0) / n;
  k.box(stair, -hw - 0.1, -3, -0.3, hw + 0.1, FL, s0, 'b', paving);
  k.solid(-sw, -3, 0, sw, FL, s0);
  if (k.lo) {
    k.quad(stair, [-sw, g, s1], [sw, g, s1], [sw, FL, s0], [-sw, FL, s0]);
    for (const s of [-1, 1]) k.polyTo(stair, [[s * sw, g - 1, s0], [s * sw, g - 1, s1], [s * sw, g, s1], [s * sw, FL, s0]], [s, 0, 0]);
  } else for (let i = 0; i < n; i++) k.box(stair, -sw, -3, s0 + i * tr, sw, FL - (rise * (i + 1)) / (n + 1), s0 + (i + 1) * tr, 'bn');
  k.ramp(-sw, sw, s0, s1 + 0.2, FL, FL - rise - 0.05);
  for (const x of [-2.6, 0, 2.6]) k.rail(M.steel, [x, FL, s0], [x, g, s1], 0.9);

  for (const s of [-1, 1]) {
    const a = Math.min(s * sw, s * TE), b = Math.max(s * sw, s * TE);
    k.box(tint(old, 0.9), a, -3, -0.3, b, FL, TD, 'b', paving);
    k.solid(a, -3, 0, b, FL + 0.9, TD);
    const c0 = Math.min(s * sw, s * (sw + 1.3)), c1 = c0 + 1.3;
    k.box(tint(old, 0.9), c0, -3, TD, c1, FL, TD + 0.5, 'bn', paving);
    k.box(tint(old, 0.9), c0, -3, TD + 0.5, c1, g + 1.0, s1 - 0.1, 'bn');
    k.solid(c0, -3, TD, c1, FL, TD + 0.5); k.solid(c0, -3, TD + 0.5, c1, g + 1.0, s1 - 0.1);
    if (k.mid) k.box(oldT, a - 0.06, FL - 0.18, TD - 0.4, b + 0.06, FL, TD + 0.07, 'n', paving);

    const bz = TD - 0.2;
    balustrade(k, a, b, FL, bz);
    k.at(s * (TE - 0.2), 0, 0, s * Math.PI / 2, () => balustrade(k, s > 0 ? 0 : -bz, s > 0 ? bz : 0, FL, 0));
    if (k.mid) for (const u of [sw + 0.3, TE - 0.3, 6.5, 9.7]) k.cbox(oldT, s * u, FL, bz, 0.6, 0.95, 0.46);
    for (const [p, q] of [[sw + 0.75, 6.1], [6.9, 9.3], [10.1, TE - 0.75]]) {
      const x0 = Math.min(s * p, s * q), x1 = Math.max(s * p, s * q);
      if (k.lo) continue;
      k.box(planter, x0, FL + 0.9, bz - 0.17, x1, FL + 1.14, bz + 0.17, 'b', ivy[1]);
      if (k.hi) span(Math.round((x1 - x0) / 0.45), x0, x1).forEach((u, i) => {
        mound(k, leaves[i % 4], u, FL + 1.12, bz, 0.26, 0.22 + 0.1 * hash(u, 3), u);
        if (i % 2) k.cone(bloom[(i >> 1) % 3], u + 0.08, FL + 1.3, bz + 0.1, 0.09, 0.1, 5);
      });
    }
    if (k.mid) {
      const f0 = sw + 1.7, f1 = TE - 0.3, d0 = TD + 0.02, d1 = TD + 1.0;
      const gy = (u: number, d: number) => k.terrain(s * u, d);
      const N = k.hi ? 6 : 3;
      for (let i = 0; i < N; i++) {
        const u0 = f0 + ((f1 - f0) * i) / N, u1 = f0 + ((f1 - f0) * (i + 1)) / N;
        k.polyTo(mulch, [[s * u0, gy(u0, d0) + 0.1, d0], [s * u1, gy(u1, d0) + 0.1, d0], [s * u1, gy(u1, d1) + 0.06, d1], [s * u0, gy(u0, d1) + 0.06, d1]], [0, 1, 0]);
      }
      span(k.hi ? 13 : 6, f0, f1).forEach((u, i) => {
        const v = hash(u, s), d = TD + 0.5, y = gy(u, d);
        if (i % 2) tuft(k, s * u, y, d, 0.8 + v * 0.3, i);
        else mound(k, i % 4 ? leaves[i % 4] : gold[0], s * u, y, d, 0.38 + v * 0.1, 0.45 + v * 0.2, u);
      });
    }
    for (const u of s > 0 ? [9.0, 11.6] : [5.6, 11.2]) umbrella(k, s * u, FL, 1.2);
  }
  creeper(k, -TE + 0.25, FL, ENT - 0.1, 0.5, 3, 0.16);
  creeper(k, TE - 0.25, FL, ENT - 0.1, 0.5, 8, 0.16);
}

function umbrella(k: Kit, x: number, y: number, z: number) {
  if (k.lo) return;
  const r = 1.2, top = y + 2.95, rim = y + 2.45;
  k.lathe(teal, x, rim, z, [[r, 0], [0, top - rim]], 8, { flat: true });
  k.lathe(tint(teal, 0.7), x, rim, z, [[0, top - rim - 0.03], [r, -0.02]], 8, { flat: true });
  k.beam(M.iron, [x, y, z], [x, top + 0.1, z], 0.05);
  if (k.hi) {
    k.cyl(M.iron, x, y + 0.72, z, 0.45, 0.04, 10);
    for (const s of [-1, 1]) { k.cbox(M.iron, x + s * 0.75, y + 0.42, z, 0.42, 0.05, 0.42, ''); k.cbox(M.iron, x + s * 0.95, y + 0.45, z, 0.04, 0.45, 0.42); k.cbox(M.iron, x + s * 0.75, y, z, 0.05, 0.42, 0.05, 'bt'); }
  }
}

function forecourt(k: Kit) {
  const step = k.pick(2.5, 4, 8), lift = 0.13;
  const slab = (x0: number, x1: number, z0: number, edge: (x: number) => number) => {
    const grid = (st: number, each: (q: [V3, V3, V3, V3]) => void) => {
      const nx = Math.max(1, Math.ceil((x1 - x0) / st)), nz = Math.max(2, Math.ceil(12 / st));
      const p = (i: number, j: number): V3 => {
        const x = x0 + ((x1 - x0) * i) / nx, end = edge(x), z = j > nz ? end + 0.5 : z0 + ((end - z0) * j) / nz;
        return [x, k.terrain(x, z) + (j > nz ? -0.04 : lift), z];
      };
      for (let i = 0; i < nx; i++) for (let j = 0; j <= nz; j++) each([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]);
    };
    grid(step, (q) => k.polyTo(walk, q, [0, 1, 0]));
    grid(6, ([a, b, c, d]) => k.solidQuad(a, b, c, d));
    for (const [x, dir] of [[x0, -1], [x1, 1]]) {
      const e = edge(x), a = k.terrain(x, z0) + lift, b = k.terrain(x, e) + lift;
      k.polyTo(tint(walk, 0.8), [[x, a, z0], [x, b, e], [x, b - 0.5, e], [x, a - 0.5, z0]], [dir, 0, 0]);
    }
  };
  const edge = (x: number) => {
    const d = x - PX, full = 25.6;
    if (d < -9) return Math.max(ZSW + 3.2, full - (-9 - d) * 0.9);
    if (d > 11) return Math.max(ZSW + 5.2, full - (d - 11) * 0.8);
    return full;
  };
  slab(XW, 16, ZSW - 0.2, edge);
}

function penthouse(k: Kit, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
  k.box(plant, x0, y0, z0, x1, y1, z1, 'b', roof);
  k.solid(x0, y0, z0, x1, y1, z1);
  if (k.lo) return;
  k.band(neuT, rect(x0, z0, x1, z1), y1 - 0.2, y1, 0.08);
  if (k.hi) for (const e of edgesOf(rect(x0, z0, x1, z1))) k.on(e, () => {
    const n = Math.max(1, Math.round(e.len / 2.6));
    for (let i = 1; i < n; i++) { const u = (e.len * i) / n; k.panel(tint(plant, 0.82), u - 0.03, WATTIC, u + 0.03, y1 - 0.2, 0.02); }
  });
}

function mound(k: Kit, m: Mat, x: number, y: number, z: number, r: number, h: number, seed: number) {
  const clump = (c: Mat, cx: number, cy: number, cz: number, cr: number, ch: number, sd: number) => {
    const N = 5, prof: P2[] = k.hi ? [[0.75, 0], [1, 0.5], [0.15, 1]] : [[1, 0], [0.2, 1]];
    const rows = prof.map(([pr, ph], j) => Array.from({ length: N + 1 }, (_, i): V3 => {
      const q = i % N, a = (q * 2 * Math.PI) / N + sd + j * 0.3, w = cr * pr * (0.8 + 0.4 * hash(sd + q, j));
      return [cx + Math.cos(a) * w, cy + ch * ph, cz - Math.sin(a) * w];
    }));
    k.grid(c, rows, { wrap: true });
  };
  if (!k.hi) return clump(m, x, y, z, r, h, seed);
  if (r < 0.3) return clump(m, x, y - 0.03, z, r, h, seed);
  clump(tint(m, 0.85), x, y - 0.03, z, r * 0.8, h * 0.75, seed);
  const n = r < 0.3 ? 0 : 2;
  for (let i = 0; i < n; i++) {
    const a = seed * 5 + i * 2.6 + hash(seed, i), d = r * 0.45;
    clump(i ? m : tint(m, 1.1), x + Math.cos(a) * d, y + h * (0.15 + 0.2 * i), z + Math.sin(a) * d, r * 0.62, h * 0.75, seed + i * 3.1);
  }
}

function tuft(k: Kit, x: number, y: number, z: number, h: number, seed: number) {
  const m = grasses[seed % 3];
  if (!k.hi) return mound(k, m, x, y, z, h * 0.35, h, seed);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + seed, c = Math.cos(a), n = Math.sin(a), w = 0.035, r = h * (0.15 + 0.45 * hash(seed, i)), l = h * (0.7 + 0.4 * hash(i, seed));
    const p: V3[] = [[x + c * 0.08 - n * w, y, z + n * 0.08 + c * w], [x + c * 0.08 + n * w, y, z + n * 0.08 - c * w], [x + c * r, y + l, z + n * r]];
    k.polyTo(grasses[(i + seed) % 3], p, [c, 0.6, n]); k.polyTo(tint(m, 0.85), p, [-c, -0.6, -n]);
  }
}

type Plant = [number, number, number, number];
function bed(k: Kit, outline: P2[], plants: Plant[], H = 0.15, lift = 0.13) {
  const n = outline.length, cx = outline.reduce((t, p) => t + p[0], 0) / n, cz = outline.reduce((t, p) => t + p[1], 0) / n;
  const y = (x: number, z: number) => k.terrain(x, z) + lift;
  const inset = (i: number): P2 => {
    const p = outline[i], a = outline[(i + n - 1) % n], b = outline[(i + 1) % n];
    const nrm = (u: P2, v: P2): P2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); let nx = -(v[1] - u[1]) / l, nz = (v[0] - u[0]) / l; if (nx * (cx - p[0]) + nz * (cz - p[1]) < 0) { nx = -nx; nz = -nz; } return [nx, nz]; };
    const A = nrm(a, p), B = nrm(p, b), f = 0.16 / (1 + A[0] * B[0] + A[1] * B[1]);
    return [p[0] + (A[0] + B[0]) * f, p[1] + (A[1] + B[1]) * f];
  };
  const O = outline.map((p): V3 => [p[0], y(...p) + H, p[1]]), I = outline.map((_, i): V3 => { const p = inset(i); return [p[0], O[i][1], p[1]]; });
  const mid: V3 = [cx, y(cx, cz) + H - 0.03, cz];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = O[i], b = O[j];
    if (k.lo) { k.polyTo(mulch, [mid, a, b], [0, 1, 0]); continue; }
    k.polyTo(mulch, [mid, [I[i][0], I[i][1] - 0.03, I[i][2]], [I[j][0], I[j][1] - 0.03, I[j][2]]], [0, 1, 0]);
    k.polyTo(curb, [a, b, I[j], I[i]], [0, 1, 0]);
    k.polyTo(tint(curb, 0.85), [[a[0], a[1] - 0.5, a[2]], [b[0], b[1] - 0.5, b[2]], b, a], [(a[0] + b[0]) / 2 - cx, 0, (a[2] + b[2]) / 2 - cz]);
  }
  if (k.lo) return;
  plants.forEach(([x, z, kind, size], i) => {
    if (!k.hi && (i % 4 || size < 0.3)) return;
    const g = y(x, z) + H - 0.05, sc = k.hi ? 1 : 1.3;
    if (kind === 0) tuft(k, x, g, z, size, i);
    else mound(k, kind === 1 ? leaves[i % 4] : gold[i % 2], x, g, z, size * sc, size * 1.2, x + z);
  });
}

function rounded(x0: number, z0: number, x1: number, z1: number, r: number, n = 3): P2[] {
  const out: P2[] = [];
  [[x1 - r, z1 - r], [x0 + r, z1 - r], [x0 + r, z0 + r], [x1 - r, z0 + r]].forEach(([x, z], c) => {
    for (let i = 0; i <= n; i++) { const a = ((c + i / n) * Math.PI) / 2; out.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  });
  return out;
}
const row = (x0: number, x1: number, z: number, pitch = 0.8, off = 0): Plant[] =>
  span(Math.max(1, Math.round((x1 - x0) / pitch)), x0, x1).map((x, i) => {
    const kind = [1, 2, 0, 2, 1, 1][(i + off) % 6], v = hash(x, z);
    return [x + (v - 0.5) * 0.2, z + (v - 0.5) * 0.35, kind, kind ? 0.42 + v * 0.14 : 0.8 + v * 0.3];
  });

function planting(k: Kit) {
  const E = PX + PW, W = PX - PW, z0 = ZSW + 0.12, n = k.pick(2, 1, 1);
  bed(k, rounded(E + 0.1, z0, 8.9, z0 + 1.9, 0.4, n), row(E + 0.4, 8.7, z0 + 0.95));
  bed(k, rounded(11.7, z0, 15.9, z0 + 1.9, 0.4, n), row(11.9, 15.7, z0 + 0.95, 1.05, 2));
  bed(k, rounded(W - 4.4, z0, W - 0.1, z0 + 4.3, 0.6, n), [...row(W - 4.2, W - 0.3, z0 + 1.1, 1.1, 1), ...row(W - 4.2, W - 0.3, z0 + 3.0, 1.1, 4)]);
  bed(k, rounded(XW + 0.2, z0, W - 4.8, z0 + 1.7, 0.4, 1), row(XW + 0.5, W - 5.1, z0 + 0.85, 1.3, 3));
  bed(k, rounded(7.6, 19.6, 17.2, 26.4, 2.2, k.pick(3, 2, 1)), [
    ...row(9.0, 15.8, 20.6, 1.0), ...row(8.4, 16.4, 22.2, 1.3, 2), ...row(8.4, 16.4, 23.9, 1.3, 4), ...row(9.2, 15.6, 25.4, 1.0, 3),
  ], 0.16);
  const sx = 0.1, sz = 20.7, N = k.pick(14, 8, 6);
  const ring = Array.from({ length: N }, (_, i): P2 => { const a = (i * 2 * Math.PI) / N; return [sx + Math.cos(a) * 2.3, sz + Math.sin(a) * 2.0]; });
  bed(k, ring, Array.from({ length: 10 }, (_, i): Plant => { const a = i * 0.628; return [sx + Math.cos(a) * 1.85, sz + Math.sin(a) * 1.58, 1, 0.26]; }), 0.25);
  if (k.mid) {
    const P = (x: number, z: number): V3 => [x, k.terrain(x, z) + 0.16, z];
    for (let i = 0; i < 4; i++) { const a = ZSW + 0.2 + i * 1.6, b = a + 1.6; k.polyTo(brick, [P(9.1, a), P(11.5, a), P(11.5, b), P(9.1, b)], [0, 1, 0]); }
  }
}

function condensers(k: Kit, x: number, z: number, w: number, d: number, fans: number) {
  if (k.lo) return;
  const y = WTOP, h = 1.7;
  k.cbox(mat('metal', 0x8f918c, { m: 0.2, r: 0.6 }), x, y, z, w, h, d);
  if (!k.hi) return;
  for (const sx of [-0.25, 0.25]) for (const fz of span(fans, z - d / 2, z + d / 2)) k.cyl(M.iron, x + sx * w, y + h, fz, Math.min(w / 4, d / fans / 2) * 0.8, 0.06, 8);
}

export default {
  key: 'urbana_free_library',
  name: 'Urbana Free Library',
  ids: ['osm:way/236498127'],
  match: /(?!)/,
  ref: [1474.1, -439.2, 1547.1, -406.9],
  height: 9,
  ownCollision: true,
  view: [1, 0.4],
  doors: [{ at: toW(PX, PZ + 0.6), main: true }, { at: toW(XE + 3, EZ) }],
  doorStyle: { trim: neuT, leaf: green },
  build(k, s) {
    const ground = (x: number, z: number, lo = -1.2, hi = 1) => { const g = s.ground(...toW(x, z)); return Number.isFinite(g) ? clamp(g, lo, hi) : 0; };
    const run = (a: P2, b: P2, st: Style, e0: number, e1: number, bays: (L: number) => number[] = () => [], blank: (L: number) => number[] = () => []): Run => {
      const e = new Edge(a, b);
      return { e, st, e0, e1, bays: bays(e.len), blank: blank(e.len), doors: [] };
    };
    const along = (a: P2, b: P2, st: Style, e0: number, e1: number, xs: number[], blanks: number[] = [], exits: number[] = []): Run => {
      const r = run(a, b, st, e0, e1), u = (x: number) => r.e.u(x, a[1]);
      r.bays = xs.map(u); r.blank = blanks.map(u);
      for (const x of exits) r.doors.push({ u: u(x), g: ground(x, a[1] + r.e.nz), exit: true });
      return r;
    };
    const side = [XE - 5.2, XE - 9.0, XE - 12.6];
    const front = new Edge([XE, ZS], [XE, ZN]), fc = front.len / 2;
    const west = run([XW, ZN], [XW, ZSW], LATER, 1, 1, () => [], () => [8, 13.5, 19]);
    west.doors.push({ u: 2.8, g: ground(XW - 1, ZN + 2.8), exit: true });
    const runs = [
      { e: front, st: CLASSIC, e0: 1, e1: 1, doors: [], bays: [-1, 1].flatMap((d) => [1.7, 4.5, 7.3].map((o) => fc + d * (4.2 + o))) },
      along([SPLIT, ZS], [XE, ZS], CLASSIC, 1, 1, side),
      along([XE, ZN], [SPLIT, ZN], CLASSIC, 1, 1, side),
      along([SPLIT, ZN], [XW, ZN], LATER, 1, 1, [-27.4, -23.8, -20.2, -16.6, -13.0, 15.6], [-31.4, -8.6, -4.2, 0.2, 4.6, 11.6]),
      west,
      along([XW, ZSW], [PX - PW, ZSW], LATER, 1, 0, [-15.6, -22.0, -25.2, -31.6], [-18.8, -28.4]),
      along([PX + PW, ZSW], [SPLIT, ZSW], LATER, 0, 1, [2.3, 7.5], [4.9, 13.4, 16.6], [10.3]),
    ];

    for (const d of s.doors) {
      d.done = true;
      const [x, z] = toL(d.at[0], d.at[1]);
      if ((x > XE - 6 && Math.abs(z - EZ) < 7) || (z > ZSW - 2 && Math.abs(x - PX) < PW + 2)) continue;
      let best = runs[0], bd = Infinity;
      for (const r of runs) {
        const p = r.e.at(clamp(r.e.u(x, z), 0, r.e.len)), dd = Math.hypot(p[0] - x, p[1] - z) - (r.e.nx * d.edge.nx + r.e.nz * d.edge.nz) * 1.5;
        if (dd < bd && r.e.len > 5) { bd = dd; best = r; }
      }
      let u = clamp(best.e.u(x, z), 1.6, best.e.len - 1.6);
      if (best.e === front) u = u < fc ? 2 : front.len - 2;
      if (!best.doors.some((q) => Math.abs(q.u - u) < 3)) best.doors.push({ u, g: ground(...best.e.at(u, 1)) });
    }

    const gS = ground(PX, PZ + 2, -0.4, 0.8), gE = ground(XE + 4.3, EZ, -0.6, 0.9);
    k.at(CX, 0, CZ, YAW, () => {
      mass(k, XW, ZN, SPLIT, ZSW, WTOP);
      mass(k, SPLIT, ZN, XE, ZS, TOP);
      for (const r of runs) facade(k, r);
      on(k, [SPLIT, ZSW], [SPLIT, ZN], (L) => {
        k.panel(neu, 0, TOP - 0.1, L, WENT, 0);
        crown(k, LATER, L, 1, 1);
        if (k.lo) return k.panel(neu, 0, WENT, L, WATTIC, 0);
        k.box(neu, 0, WTOP, -0.45, L, WATTIC - 0.14, 0, 'bt');
        mould(k, neuT, L, WATTIC - 0.14, WATTIC, 0.08, 1, 1, -0.5);
      });
      on(k, [SPLIT, ZSW], [SPLIT, ZS], (L) => {
        k.panel(old, 0, -3, L, k.lo ? ATTIC : ENT, 0);
        plinth(k, CLASSIC, L, 0, 1);
      });

      k.at(PX, 0, PZ, 0, () => pavilion(k, gS));
      k.at(XE, 0, EZ, Math.PI / 2, () => portal(k, gE));

      k.on(runs[1].e, () => creeper(k, 0.7, FL, ENT - 0.1, 1.0, 21, 0.16));
      k.on(runs[2].e, () => creeper(k, runs[2].e.len - 0.7, FL, ENT - 0.1, 1.0, 23, 0.16));
      k.on(runs[5].e, () => { const L = runs[5].e.len; creeper(k, L - 0.4, WBASE, WENT - 0.1, 0.6, 24, 0.12); creeper(k, 1.2, WBASE, WENT - 0.1, 1.2, 25, 0.12); });
      k.on(runs[6].e, () => creeper(k, 14.4, WBASE, WENT - 0.1, 1.2, 26, 0.12));

      forecourt(k);
      planting(k);

      penthouse(k, -31, -3.4, -15.5, 7.2, WTOP, 14.4);
      penthouse(k, 5.2, -6.4, 12.2, 7.2, WTOP, 12.6);
      condensers(k, -11, 1.8, 2.6, 5.2, 5);
      condensers(k, -5.6, 1.6, 2.4, 3.6, 3);
      condensers(k, 1.4, 1.6, 2.4, 3.6, 3);
      if (k.hi) {
        const vent = mat('plain', 0x6e706e);
        for (let x = -21; x < 14; x += 1.1) k.cbox(vent, x, WTOP, 8.6, 0.5, 0.3, 0.5);
        for (let z = -10; z < -5; z += 1.1) k.cbox(vent, -33.4, WTOP, z, 0.5, 0.3, 0.5);
        k.cap(tint(roof, 0.82), rect(-3.6, -2.4, 4.6, 7.6), WTOP + 0.02);
      }
      if (k.mid) k.box(plant, 21.5, TOP, -2, 25.5, TOP + 1.2, 4, 'b', roof);
    });
  },
} satisfies Model;
