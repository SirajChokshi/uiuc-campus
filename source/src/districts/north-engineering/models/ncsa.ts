
import { Edge, M, mat, offset, rect, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x5d3f37);
const head = mat('brick', 0x72544a);
const joint = mat('plain', 0x3a2c2a, { r: 0.9 });
const stone = mat('concrete', 0x9c9a95);
const stoneJoint = mat('plain', 0x8a8883, { r: 0.9 });
const plinth = mat('concrete', 0x8d8b86);
const sill = mat('plain', 0xbdbab2);
const alu = mat('plain', 0xb8bec2, { r: 0.45, m: 0.2 });
const aluDark = mat('plain', 0x8d969b, { r: 0.45, m: 0.25 });
const soffitMetal = mat('plain', 0xa4a8aa, { r: 0.6 });
const mullion = mat('plain', 0x4c565c, { r: 0.45, m: 0.25 });
const spandrel = mat('glass', 0x66878f, { r: 0.2, m: 0.3 });
const frost = mat('glass', 0x6a828a, { r: 0.25, m: 0.3 });
const frieze = mat('plain', 0xa9aaa6, { r: 0.7 });
const glass = mat('glass', 0x3f5260, { m: 0.35 });
const sky = mat('glass', 0x567487, { r: 0.18, m: 0.3 });
const lit = mat('glass', 0x4a5d68, { m: 0.3, glow: 1.2 });
const steelDoor = mat('plain', 0x6b6d6e, { r: 0.5, m: 0.3 });
const roof = mat('metal', 0x4c525c, { r: 0.55, m: 0.25 });
const ridgeCap = mat('plain', 0x8a909a, { r: 0.5, m: 0.25 });
const seam = mat('plain', 0x5d636d, { r: 0.55, m: 0.25 });
const deck = mat('concrete', 0x3f4248);
const fascia = mat('plain', 0x303237, { r: 0.55, m: 0.2 });
const soffit = mat('plain', 0x6f6a66, { r: 0.85 });
const rafter = mat('plain', 0x5a5049, { r: 0.75 });
const pipe = mat('plain', 0x2f2c2c, { r: 0.5, m: 0.3 });
const pipeRed = mat('plain', 0x5e3a32, { r: 0.7 });
const paving = mat('concrete', 0xaeaaa2);
const vent = mat('plain', 0xb4b8ba, { r: 0.5, m: 0.3 });

const OX = 147.5, OZ = -834.3, YAW = Math.atan2(0.9, 79.1), C = Math.cos(YAW), S = Math.sin(YAW);
const toWorld = ([x, z]: P2): P2 => [OX + x * C + z * S, OZ - x * S + z * C];
const toLocal = ([x, z]: P2): P2 => [(x - OX) * C - (z - OZ) * S, (x - OX) * S + (z - OZ) * C];
const XE = 79.12, ZS = 29.62, XW = 21.24, ZW = 42.52;
const PLAN: P2[] = [[0, 0], [XE, 0], [XE, ZS], [XW, ZS], [XW, ZW], [0, ZW]];

const BASE = 4.1, ROWS = [6.0, 10.4, 14.8], WW = 1.35, WH = 2.15;
const G0 = 14.5, GT = 17.15, G1 = 17.95;

const OV = 2.8, DOV = 2.4, HALF = XW / 2 + OV;
const EAVE = 19.1, RIDGE = 25.0, PITCH = (RIDGE - EAVE) / HALF;
const TOP = 18.5, DECK = 18.9;

const BAY = 53.2, BW = 7.4, B0 = BAY - BW / 2, B1 = BAY + BW / 2, MOD = (XE - B1) / 3, W0 = B0 - 3 * MOD;

type Rect = [x0: number, y0: number, x1: number, y1: number];

function pierced(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, holes: Rect[], d: number, silled = false) {
  if (d <= 0) { k.panel(m, x0, y0, x1, y1, 0); return; }
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
  for (let j = 0; j < ys.length - 1; j++) {
    const mid = (ys[j] + ys[j + 1]) / 2;
    let x = x0;
    for (const h of holes.filter((q) => q[1] < mid && q[3] > mid).sort((a, b) => a[0] - b[0])) {
      if (h[0] > x + 1e-3) k.panel(m, x, ys[j], h[0], ys[j + 1], 0);
      x = h[2];
    }
    if (x1 > x + 1e-3) k.panel(m, x, ys[j], x1, ys[j + 1], 0);
  }
  const side = tint(m, 0.88);
  for (const [a, b, c, e] of holes) reveal(k, side, a, b, c, e, d, silled);
}
function reveal(k: Kit, m: Mat, a: number, b: number, c: number, e: number, d: number, silled: boolean) {
  jambs(k, m, a, c, b, e, d);
  k.quad(m, [a, e, -d], [c, e, -d], [c, e, 0], [a, e, 0]);
  if (!silled) k.quad(m, [a, b, 0], [c, b, 0], [c, b, -d], [a, b, -d]);
}
function jambs(k: Kit, m: Mat, a: number, c: number, b: number, e: number, d: number) {
  k.quad(m, [a, b, 0], [a, b, -d], [a, e, -d], [a, e, 0]);
  k.quad(m, [c, b, -d], [c, b, 0], [c, e, 0], [c, e, -d]);
}
const bar = (k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, d = 0.08) => {
  if (k.hi) k.box(m, x0, y0, z, x1, y1, z + d, y1 - y0 > x1 - x0 ? 'ntb' : 'new'); else k.panel(m, x0, y0, x1, y1, z + d);
};
function frameOf(k: Kit, m: Mat, [a, b, c, e]: Rect, t: number, z: number) {
  k.panel(m, a, b, a + t, e, z); k.panel(m, c - t, b, c, e, z);
  k.panel(m, a + t, b, c - t, b + t, z); k.panel(m, a + t, e - t, c - t, e, z);
}
const coated = (k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, z: number) =>
  k.panel(m, x0, y0, x1, y1, z, [[x0 / 8, y0 / 8], [x1 / 8, y0 / 8], [x1 / 8, y1 / 8], [x0 / 8, y1 / 8]]);
const depth = (k: Kit, d: number) => k.pick(-d, 0.06, 0.12);

const hole = (u: number, y: number): Rect => [u - WW / 2, y, u + WW / 2, y + WH];
function punched(k: Kit, u: number, y: number) {
  const h = hole(u, y), [a, b, c, e] = h, z = depth(k, 0.22), t = y + WH * 0.72;
  k.panel(k.glassFor({ glass: k.lo ? tint(glass, 1.12) : glass, lit: 0.35 }), a, b, c, e, z);
  if (k.lo) return;
  if (k.hi) {
    frameOf(k, alu, h, 0.08, z + 0.05);
    k.panel(alu, a + 0.08, t - 0.055, c - 0.08, t + 0.055, z + 0.08);
    k.panel(alu, u - 0.045, t + 0.05, u + 0.045, e - 0.08, z + 0.06);
    k.box(sill, a - 0.1, b - 0.12, -0.22, c + 0.1, b + 0.01, 0.1, 'n');
    const w = 0.2;
    k.box(head, a - w, e, 0, c + w, e + 0.3, 0.04, 'ntew');
    k.panel(head, a - w, b, a, e, 0.03);
    k.panel(head, c, b, c + w, e, 0.03);
  } else {
    k.panel(head, a - 0.2, b, c + 0.2, e + 0.3, 0.03);
    k.panel(alu, a, t - 0.07, c, t + 0.07, z + 0.09);
    k.panel(sill, a - 0.08, b - 0.15, c + 0.08, b + 0.06, z + 0.09);
  }
}

function grouped(k: Kit, h: Rect) {
  const [a, b, c, e] = h, z = depth(k, 0.3), w = c - a, mid = a + w / 2, t = e - 1.15;
  for (let i = 0; i < 2; i++) k.panel(k.glassFor({ glass, lit: 0.55 }), a + (w * i) / 2, b, a + (w * (i + 1)) / 2, t, z);
  coated(k, { ...frost, glow: 0.25 }, a, t, c, e, z);
  if (k.lo) return;
  bar(k, alu, mid - 0.11, b, mid + 0.11, e, z, 0.12);
  if (k.hi) for (const f of [0.25, 0.75]) k.panel(aluDark, a + w * f - 0.045, b, a + w * f + 0.045, e, z + 0.07);
  const rows = k.hi ? [e - 0.55, t, t - 0.5, b + 0.55] : [t];
  for (const y of rows) {
    if (k.hi) k.box(aluDark, a, y - 0.04, z, c, y + 0.04, z + 0.06, 'new');
    else k.panel(aluDark, a, y - 0.045, c, y + 0.045, z + 0.085);
  }
  if (k.hi) {
    frameOf(k, aluDark, h, 0.08, z + 0.09);
    k.box(sill, a - 0.04, b - 0.1, z, c + 0.04, b, 0.06, 'nb');
  }
  bar(k, aluDark, a - 0.05, e, c + 0.05, BASE + 0.14, 0, k.hi ? 0.05 : 0.04);
}
function small(k: Kit, h: Rect) {
  const z = depth(k, 0.3);
  k.panel(tint(glass, 0.85), ...h, z);
  if (k.hi) frameOf(k, aluDark, h, 0.08, z + 0.04);
}

function leaves(k: Kit, u: number, y: number, n: number, z: number) {
  const lw = 0.95, lh = 2.4, x0 = u - (n * lw) / 2, x1 = u + (n * lw) / 2;
  k.panel(lit, x0, y, x1, y + lh, z);
  if (k.lo) return;
  if (n < 4) bar(k, alu, x0 - 0.08, y + lh, x1 + 0.08, y + lh + 0.16, z - 0.03, 0.14);
  for (let i = 0; i <= n; i++) {
    if (!k.hi && i % 2) continue;
    bar(k, alu, x0 + i * lw - 0.07, y, x0 + i * lw + 0.07, y + lh, z - 0.03, 0.11);
  }
  if (!k.hi) return;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * lw, pull = i % 2 ? a + 0.2 : a + lw - 0.2;
    k.box(alu, a + 0.07, y + 0.05, z, a + lw - 0.07, y + 0.28, z + 0.06, 'newb');
    k.box(alu, a + 0.07, y + 0.98, z, a + lw - 0.07, y + 1.07, z + 0.06, 'new');
    k.panel(alu, a + 0.07, y + lh - 0.1, a + lw - 0.07, y + lh, z + 0.05);
    k.box(M.steel, pull - 0.02, y + 0.85, z + 0.12, pull + 0.02, y + 1.45, z + 0.16, 'ntb');
    for (const v of [0.9, 1.36]) k.box(M.steel, pull - 0.015, y + v, z + 0.06, pull + 0.015, y + v + 0.03, z + 0.12, 'nstb');
  }
}

function ribbon(k: Kit, x0: number, x1: number, n: number, top: number) {
  const posts = Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n), z = k.hi ? -0.12 : 0;
  const rail = G0 + (GT - G0) * 0.55;
  k.panel(frieze, x0, G1, x1, top, z);
  if (k.hi) {
    k.quad(sill, [x0, G0, 0], [x1, G0, 0], [x1, G0, z], [x0, G0, z]);
    k.box(aluDark, x0, rail - 0.04, z, x1, rail + 0.04, z + 0.09, 'newt');
  }
  for (let i = 0; i < n; i++) {
    const a = posts[i], c = posts[i + 1];
    k.panel(k.glassFor({ glass: sky, lit: 0.5 }), a, G0, c, GT, z);
    k.panel(tint(sky, 1.15), a, GT, c, G1, z);
    if (k.hi) { const x = (a + c) / 2; k.panel(aluDark, x - 0.05, G0, x + 0.05, G1, z + 0.07); }
  }
  if (k.lo) { k.panel(alu, x0, GT - 0.13, x1, GT + 0.13, 0.12); return; }
  if (!k.hi) k.panel(aluDark, x0, rail - 0.05, x1, rail + 0.05, 0.05);
  const f = k.hi ? z : 0;
  bar(k, alu, x0, GT - 0.11, x1, GT + 0.11, f, 0.12);
  bar(k, alu, x0, G0 - 0.08, x1, G0 + 0.1, f, k.hi ? 0.18 : 0.1);
  if (k.hi) bar(k, alu, x0, G1 - 0.07, x1, G1 + 0.07, f, 0.1);
  posts.forEach((u, i) => {
    const x = Math.min(Math.max(u, x0 + 0.06), x1 - 0.06), heavy = i % 2 === 0;
    if (heavy) {
      bar(k, alu, x - 0.11, G0 - 0.75, x + 0.11, top, f, k.hi ? 0.28 : 0.16);
      if (k.hi && i > 0 && i < n) k.panel(joint, x - 0.025, BASE, x + 0.025, G0 - 0.75, 0.015);
    } else bar(k, alu, x - 0.08, G0, x + 0.08, GT, f, k.hi ? 0.16 : 0.14);
  });
}

function curtainBay(k: Kit, x0: number, x1: number, z: number, g: number, cols: number, top: number) {
  const w = x1 - x0;
  const lines = [BASE + 0.6, 9.0, 13.4];
  const frosted: P2[] = [[k.mid ? Math.min(Math.max(BASE - 0.5, g + 3.5), lines[0] - 0.3) : BASE - 0.5, lines[0]], [lines[0] + 1.75, lines[1]], [lines[1] + 1.75, lines[2]]];
  if (k.lo) {
    const r = 4, v = (y: number) => ((y - g) / (top - g)) * r;
    k.panel({ s: 'curtain', c: sky.c, m: 0.3, glow: 0.8 }, x0, -3, x1, top, 0, [[0, v(-3)], [cols, v(-3)], [cols, r], [0, r]]);
    for (const [lo, hi] of frosted) coated(k, spandrel, x0, lo, x1, hi, 0.08);
    return;
  }
  jambs(k, stone, x0, x1, -3, BASE, -z);
  jambs(k, tint(spandrel, 0.75), x0, x1, BASE, top, -z);
  k.panel(stone, x0, -3, x1, g, z);
  k.panel({ ...sky, glow: 0.7 }, x0, g, x1, G1, z);
  k.panel(frieze, x0, G1, x1, top, z);
  for (const [lo, hi] of frosted) {
    const n = Math.max(1, Math.round((hi - lo) / 0.85)), step = (hi - lo) / n;
    if (!k.hi) { coated(k, { ...spandrel, glow: 0.15 }, x0, lo, x1, hi, z + 0.04); continue; }
    for (let i = 0; i < n; i++) {
      const y = lo + step * i;
      coated(k, { ...tint(spandrel, 0.94 + 0.04 * ((i + Math.round(lo)) % 3)), glow: 0.15 }, x0, y, x1, y + step, z + 0.04);
      k.box(mullion, x0, y - 0.03, z, x1, y + 0.03, z + 0.1, 'newt');
    }
  }
  for (const y of lines) {
    bar(k, alu, x0, y - 0.1, x1, y + 0.12, z, 0.18);
    if (k.hi) bar(k, aluDark, x0, y + 1.0, x1, y + 1.08, z, 0.08);
  }
  if (k.hi) for (const y of [lines[2] + 2.1, G0 + (GT - G0) * 0.55, GT]) k.panel(aluDark, x0, y - 0.04, x1, y + 0.04, z + 0.08);
  for (let i = 0; i <= cols; i++) {
    const edge = i === 0 || i === cols, t = edge ? 0.1 : 0.05;
    const x = Math.min(Math.max(x0 + (w * i) / cols, x0 + t), x1 - t);
    bar(k, edge ? alu : mullion, x - t, !edge && cols === 4 ? g + 3.4 : g, x + t, G1, z, edge ? 0.22 : 0.13);
    if (edge) k.box(alu, x - 0.12, g, z, x + 0.12, top, 0.1, 'ntb');
  }
}

function canopy(k: Kit, u: number, z: number, g: number) {
  const w = 3.1, y = g + 3.25, out = 3.3, z0 = Math.min(z, 0);
  if (k.lo) k.box(alu, u - w, y, z0, u + w, y + 0.28, out, 'n', deck);
  else if (!k.hi) {
    k.box(alu, u - w, y + 0.08, z0, u + w, y + 0.24, out, 'nb', deck);
    k.quad(soffitMetal, [u - w, y + 0.08, z0], [u + w, y + 0.08, z0], [u + w, y + 0.08, out], [u - w, y + 0.08, out]);
    k.box(aluDark, u - w + 0.3, y - 0.04, out - 0.7, u + w - 0.3, y + 0.08, out - 0.56, 'tn');
  } else {
    const e = 0.1;
    k.box(soffitMetal, u - w + e, y + 0.12, z0, u + w - e, y + 0.18, out - e, 'nsew', deck);
    k.box(alu, u - w, y + 0.08, out - e, u + w, y + 0.24, out, '');
    for (const s of [-1, 1]) k.box(alu, u + s * w, y + 0.08, z0, u + s * (w - e), y + 0.24, out - e, 'ns');
    k.box(aluDark, u - w + 0.3, y - 0.04, out - 0.7, u + w - 0.3, y + 0.12, out - 0.56, 't');
    for (const s of [-1, 1]) k.box(aluDark, u + s * 2.05 - 0.07, y - 0.06, z0, u + s * 2.05 + 0.07, y + 0.12, out - 0.56, 'nt');
  }
  if (k.hi) {
    for (const d of [0.3, 1.45]) k.box(aluDark, u - w + 0.1, y + 0.09, d - 0.025, u + w - 0.1, y + 0.12, d + 0.025, 'tew');
    for (const s of [-1, 1]) for (const d of [0.9, 2.0]) k.box(M.lamp, u + s * 1.1 - 0.16, y + 0.1, d - 0.16, u + s * 1.1 + 0.16, y + 0.12, d + 0.16, 't');
  }
  k.light([u, y - 0.4, 1.6], 0xffd9a8, 1.3, 14);
}

function threshold(k: Kit, x0: number, x1: number, y: number, d: number) {
  if (k.mid) k.box(paving, x0, -3, -d, x1, y, 0.15, 'bnew');
}

function clearSpans(x0: number, x1: number, y0: number, y1: number, holes: Rect[]): P2[] {
  const out: P2[] = [];
  let x = x0;
  for (const h of holes.filter((q) => q[1] < y1 && q[3] > y0).sort((p, q) => p[0] - q[0])) {
    if (h[0] > x + 0.05) out.push([x, h[0]]);
    x = Math.max(x, h[2]);
  }
  if (x1 > x + 0.05) out.push([x, x1]);
  return out;
}

function stoneJoints(k: Kit, x0: number, x1: number, holes: Rect[]) {
  const foot = 0.4, courses = [foot, 1.6, 2.8, BASE - 0.12];
  for (const [a, b] of clearSpans(x0, x1, -1, foot, holes)) bar(k, plinth, a, -1, b, foot, 0, 0.03);
  if (!k.hi) return;
  for (const [a, b] of clearSpans(x0, x1, BASE - 0.12, BASE, holes)) k.box(sill, a, BASE - 0.12, 0, b, BASE, 0.05, 'ntew');
  const n = Math.max(1, Math.round((x1 - x0) / 2.4)), step = (x1 - x0) / n;
  for (let j = 0; j < 3; j++) {
    const lo = courses[j], hi = courses[j + 1];
    for (const [a, b] of clearSpans(x0, x1, lo, hi, holes)) {
      for (let i = 0; i < n; i++) {
        const l = Math.max(a, x0 + i * step), r = Math.min(b, x0 + (i + 1) * step);
        if (r - l < 0.1) continue;
        if (i && l > a + 0.2 && r - l > 0.2) k.panel(stoneJoint, l - 0.015, lo, l + 0.015, hi, 0.014);
      }
      if (j) k.panel(stoneJoint, a, lo - 0.015, b, lo + 0.015, 0.014);
    }
  }
}

interface Run { x0: number; x1: number; wins: number[]; ribbon?: number; groups?: P2[]; smalls?: number[]; pipes?: number[] }
interface Opening { x0: number; x1: number; bay: boolean; door: boolean }
interface DoorSpot { u: number; w: number; solid: boolean }
interface Face { e: Edge; runs: Run[]; open: Opening[]; extra: DoorSpot[]; pipe: Mat; out: number; ends: [boolean, boolean] }

const groundAt = (s: Site, e: Edge, u: number, d = 1.2) => Math.max(-2, Math.min(3, s.ground(...toWorld(e.at(u, d)))));

function drawRun(k: Kit, s: Site, f: Face, r: Run) {
  const { x0, x1 } = r, doors = f.extra.filter((q) => q.u >= x0 && q.u < x1);
  const free = (a: number, b: number) => doors.every((q) => b < q.u - q.w / 2 - 0.4 || a > q.u + q.w / 2 + 0.4);
  const rows = r.ribbon ? ROWS.slice(0, 2) : ROWS;
  const groups = (r.groups ?? []).filter(([a, b]) => free(a, b)).map(([a, b]): Rect => [a, 0.5, b, BASE - 0.2]);
  const smalls = (r.smalls ?? []).filter((u) => free(u - 0.6, u + 0.6)).map((u): Rect => [u - 0.55, 1.4, u + 0.55, 2.9]);
  const gates = doors.map((q): Rect => { const g = groundAt(s, f.e, q.u) - 0.05; return [q.u - q.w / 2, g, q.u + q.w / 2, g + 2.5]; });
  const low = [...groups, ...smalls, ...gates];
  pierced(k, stone, x0, -3, x1, BASE, low, k.hi ? 0.3 : 0);
  if (k.mid) stoneJoints(k, x0, x1, low);
  groups.forEach((h) => grouped(k, h));
  smalls.forEach((h) => small(k, h));
  doors.forEach((q, i) => {
    const h = gates[i], z = depth(k, 0.3);
    if (q.solid) {
      k.panel(steelDoor, ...h, z);
      if (k.hi) { frameOf(k, aluDark, h, 0.08, z + 0.04); k.box(M.steel, h[0] + 0.15, h[1] + 1, z, h[2] - 0.15, h[1] + 1.06, z + 0.1, 'n'); }
    } else {
      k.panel(glass, ...h, z);
      leaves(k, q.u, h[1], 2, z + 0.04);
    }
    if (k.hi) k.box(sill, h[0] - 0.15, h[3], 0, h[2] + 0.15, h[3] + 0.2, 0.04, 'n');
  });
  if (!r.ribbon && k.hi && x1 - x0 > 10) {
    const n = Math.max(2, Math.round((x1 - x0) / 7.4));
    for (let i = 1; i < n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      if (r.wins.every((u) => Math.abs(u - x) > WW / 2 + 0.3)) k.panel(joint, x - 0.025, BASE, x + 0.025, TOP, 0.015);
    }
  }
  pierced(k, brick, x0, BASE, x1, r.ribbon ? G0 : TOP, rows.flatMap((y) => r.wins.map((u) => hole(u, y))), k.hi ? 0.22 : 0, true);
  for (const y of rows) for (const u of r.wins) punched(k, u, y);
  if (r.ribbon) ribbon(k, x0, x1, r.ribbon, TOP);
  if (!k.lo) for (const u of r.pipes ?? []) {
    const w = f.pipe === pipe ? 0.08 : 0.05;
    k.box(f.pipe, u - w, -1, 0.16, u + w, TOP - 0.4, 0.16 + 2 * w, 'nbt');
    if (k.hi) {
      k.beam(f.pipe, [u, TOP - 0.4, 0.16 + w], [u, TOP - 0.25, f.out - 0.2], 2 * w);
      k.box(f.pipe, u - w - 0.06, TOP - 0.85, 0.1, u + w + 0.06, TOP - 0.35, 0.24 + 2 * w, 'nt');
      for (let y = 2.5; y < TOP - 1; y += 4.4) k.box(f.pipe, u - w - 0.02, y, 0, u + w + 0.02, y + 0.06, 0.18 + 2 * w, 'nt');
    }
  }
}

function drawOpening(k: Kit, s: Site, f: Face, o: Opening) {
  const u = (o.x0 + o.x1) / 2, g = groundAt(s, f.e, u), d = o.bay ? 0.8 : 0.6, z = k.lo ? 0.12 : -d;
  curtainBay(k, o.x0, o.x1, z, g, o.bay ? 4 : 2, TOP);
  if (o.door) {
    threshold(k, o.x0, o.x1, g + 0.05, d);
    leaves(k, u, g, o.bay ? 4 : 2, z + 0.05);
    if (o.bay && k.mid) {
      const hw = 2.04, face = z + 0.05, top = g + 3.15;
      for (const side of [-1, 1]) {
        k.box(alu, u + side * hw - 0.07, g, z, u + side * hw + 0.07, g + 3.2, z + 0.26, 'nbt');
        const a = side < 0 ? o.x0 + 0.25 : u + hw + 0.07, b = side < 0 ? u - hw - 0.07 : o.x1 - 0.25;
        k.panel(tint(glass, 0.8), a, g, b, top, face);
        if (k.hi) {
          bar(k, aluDark, a, g, b, g + 0.3, face, 0.06);
          bar(k, aluDark, a, g + 2.4, b, g + 2.5, face, 0.06);
        }
      }
      k.box(alu, u - hw + 0.07, g + 2.4, z, u + hw - 0.07, g + 2.56, z + 0.26, 'new');
      k.panel(lit, u - hw + 0.07, g + 2.56, u + hw - 0.07, top, face);
      if (k.hi) {
        k.box(alu, u - 0.04, g + 2.56, face, u + 0.04, top, face + 0.08, 'ntb');
        k.box(M.iron, u + hw + 0.3, g + 1.05, face, u + hw + 0.42, g + 1.25, face + 0.08, 'n');
        k.box(tint(paving, 0.45), u - 1.9, g + 0.05, z + 0.1, u + 1.9, g + 0.065, 0.1, 'bnsew');
      }
    }
  } else {
    k.panel(tint(glass, 0.6), o.x0 + 0.3, g, o.x1 - 0.3, g + 2.9, z + 0.05);
    if (k.mid && g + 2.9 < BASE - 0.5) coated(k, spandrel, o.x0, g + 2.9, o.x1, BASE - 0.5, z + 0.05);
  }
  if (o.bay) canopy(k, u, z, g);
  else if (o.door) k.light([u, g + 3, 1.2], 0xffd9a8, 0.8, 10);
}

const pairIn = (a: number, m: number) => [a + m * 0.265, a + m * 0.735];
const grid3 = (x0: number, x1: number, pipeAt: number): Run => {
  const m = (x1 - x0) / 3, st = [0, 1, 2].map((i) => x0 + i * m);
  return { x0, x1, ribbon: 6, wins: st.flatMap((a) => pairIn(a, m)), groups: st.map((a): P2 => [a + 0.95, a + m - 0.95]), pipes: [x0 + m * pipeAt] };
};
function remap(r: Run, f: (x: number) => number): Run {
  const o = (v?: number[]) => v?.map(f).sort((a, b) => a - b), span = (a: number, b: number): P2 => [Math.min(f(a), f(b)), Math.max(f(a), f(b))];
  const [x0, x1] = span(r.x0, r.x1);
  return { ...r, x0, x1, wins: o(r.wins)!, smalls: o(r.smalls), pipes: o(r.pipes), groups: r.groups?.map(([a, b]) => span(a, b)) };
}

function faces(): Face[] {
  const mk = (a: P2, b: P2, runs: Run[], o: Partial<Face> = {}): Face => {
    return { e: new Edge(a, b), runs, open: [], extra: [], pipe, out: OV, ends: [true, true], ...o };
  };
  const front = (a: P2, b: P2, f: (x: number) => number, lead: Run[], slot: P2, door: boolean, westPipe: number, o: Partial<Face>) => {
    const open = [{ x0: slot[0], x1: slot[1], bay: false, door }, { x0: B0, x1: B1, bay: true, door: true }]
      .map((q): Opening => ({ ...q, x0: Math.min(f(q.x0), f(q.x1)), x1: Math.max(f(q.x0), f(q.x1)) }));
    const runs: Run[] = [...lead, grid3(W0, B0, westPipe), grid3(B1, XE, 2)];
    if (W0 - slot[1] > 0.01) runs.push({ x0: slot[1], x1: W0, wins: [] });
    return mk(a, b, runs.map((r) => remap(r, f)), { open, ...o });
  };
  const nSlot: P2 = [W0 - 3.6, W0], span = nSlot[0] / 6;
  const nw = Array.from({ length: 6 }, (_, i) => span * (i + 0.5));
  const north = front([XE, 0], [0, 0], (x) => XE - x,
    [{ x0: 0, x1: nSlot[0], wins: nw, smalls: [nw[5], nw[3]], pipes: [span * 2] }], nSlot, false, 2, {});
  const sSlot: P2 = [22.9, 26.3];
  const south = front([XW, ZS], [XE, ZS], (x) => x - XW,
    [{ x0: XW, x1: sSlot[0], wins: [] }], sSlot, true, 1, { pipe: pipeRed, out: DOV, ends: [false, true] });

  const mods = (len: number, n: number) => Array.from({ length: n }, (_, i) => pairIn((i * len) / n, len / n)).flat();
  const ew = mods(ZS, 4), wrap = ZS / 4;
  const east = mk([XE, ZS], [XE, 0], [{ x0: 0, x1: wrap, wins: ew.slice(0, 2), ribbon: 2 }, { x0: wrap, x1: ZS, wins: ew.slice(2), pipes: [ZS / 2] }]);
  const side = ZW - ZS, sw = [1.7, 4.8, 7.9, 11.3];
  const wingE = mk([XW, ZW], [XW, ZS], [{ x0: 0, x1: side, wins: sw, groups: [[1.2, 5.3], [7.4, 11.5]], pipes: [6.35] }], { pipe: pipeRed, ends: [true, false] });
  const wingS = mk([0, ZW], [XW, ZW], [{ x0: 0, x1: XW, wins: mods(XW, 3) }]);
  const west = mk([0, 0], [0, ZW], [{ x0: 0, x1: ZW, wins: [3.6, 7.3, 10.9, 15.0, 21.6, 24.9, 28.8, 32.3, 36.4, 39.8], pipes: [13.6, 27.2] }]);
  return [north, south, east, wingE, wingS, west];
}

function placeDoors(s: Site, fs: Face[]) {
  for (const d of s.doors) {
    d.done = true;
    const [x, z] = toLocal(d.at), nx = d.edge.nx * C - d.edge.nz * S, nz = d.edge.nx * S + d.edge.nz * C;
    let best: Face | null = null, gap = 4;
    for (const f of fs) {
      const u = f.e.u(x, z), p = f.e.at(u), g = Math.hypot(p[0] - x, p[1] - z);
      if (u >= 0 && u <= f.e.len && nx * f.e.nx + nz * f.e.nz > 0.5 && g < gap) { gap = g; best = f; }
    }
    if (!best) continue;
    const u = best.e.u(x, z);
    const o = best.open.find((q) => u > q.x0 - 4 && u < q.x1 + 4 && (q.door || d.main));
    if (o) { o.door = true; continue; }
    if (d.kind === 'loading' && !d.main) continue;
    const solid = d.kind === 'service' || d.kind === 'loading', w = solid ? 1.2 : 2.1;
    const r = best.runs.filter((q) => q.x1 - q.x0 > w + 0.8).sort((p, q) => Math.max(p.x0 - u, u - p.x1, 0) - Math.max(q.x0 - u, u - q.x1, 0))[0];
    const at = Math.min(Math.max(u, r.x0 + w / 2 + 0.4), r.x1 - w / 2 - 0.4);
    if (best.extra.every((q) => Math.abs(q.u - at) > 3)) best.extra.push({ u: at, w, solid });
  }
}

function buildRoof(k: Kit) {
  const x0 = -OV, z0 = -OV, x1 = XE + OV, z1 = ZW + OV, c = XW, r = XW / 2, xe = x1 - HALF, zs = z1 - HALF, zf = ZS + DOV;
  const L = (x: number, z: number): V3 => [x, EAVE, z], H = (x: number, z: number): V3 => [x, RIDGE, z];
  const eaves: [P2, P2, number, number][] = [
    [[x0, z0], [x1, z0], 1, 1], [[x1, z0], [x1, c], 1, 1], [[x1, c], [c, c], 1, -1],
    [[c, c], [c, z1], -1, 1], [[c, z1], [x0, z1], 1, 1], [[x0, z1], [x0, z0], 1, 1],
  ];
  for (const [a, b, sa, sb] of eaves) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const P = (u: number, d: number, lift = 0): V3 => [a[0] + dx * u - dz * d, EAVE + d * PITCH + lift, a[1] + dz * u + dx * d];
    const ua = sa * HALF, ub = len - sb * HALF;
    const pts = ub - ua > 0.01 ? [P(0, 0), P(len, 0), P(ub, HALF), P(ua, HALF)] : [P(0, 0), P(len, 0), P(ua, HALF)];
    k.polyTo(roof, pts, [0, 1, 0]);
    if (!k.hi) continue;
    for (let u = Math.min(0, ua) + 0.6; u < Math.max(len, ub); u += 0.9) {
      const lim = (s: number, v: number) => (s > 0 ? [0, Math.min(HALF, v)] : [Math.max(0, -v), HALF]);
      const [p0, p1] = lim(sa, u), [q0, q1] = lim(sb, len - u), d0 = Math.max(p0, q0) + 0.15, d1 = Math.min(p1, q1) - 0.15;
      if (d1 - d0 > 0.5) k.polyTo(seam, [P(u - 0.05, d0, 0.04), P(u + 0.05, d0, 0.04), P(u + 0.05, d1, 0.04), P(u - 0.05, d1, 0.04)], [0, 1, 0]);
    }
  }
  if (k.mid) {
    const o = H(r, r), e = H(xe, r), w = H(r, zs);
    const caps: [V3, V3][] = [[o, e], [o, w], [o, L(x0, z0)], [e, L(x1, z0)], [e, L(x1, c)], [w, L(c, z1)], [w, L(x0, z1)], [o, L(c, c)]];
    for (const [a, b] of caps) k.beam(ridgeCap, a, b, 0.4, 0.18);
    const vx = c + 2.2, vz = c + 1.6;
    k.box(vent, vx - 0.9, DECK, vz - 0.7, vx + 0.9, DECK + 0.3, vz + 0.7, 'b');
    k.cyl(vent, vx, DECK + 0.3, vz, 0.35, 1.5, 10);
    if (k.hi) {
      k.cyl(aluDark, vx, DECK + 1.8, vz, 0.45, 0.12, 10);
      k.box(tint(deck, 1.25), c + 3, DECK, c + 0.9, x1 - 6, DECK + 0.15, c + 1.05, 'bew');
    }
  }

  const outer: P2[] = [[x0, z0], [x1, z0], [x1, zf], [c, zf], [c, z1], [x0, z1]];
  const plan: P2[] = eaves.map((q) => q[0]);
  k.prism(fascia, outer, TOP, DECK, deck);
  k.cap(soffit, outer, TOP, true);
  k.prism(fascia, plan, DECK, EAVE, null);
  if (k.mid) k.prism(ridgeCap, offset(plan, 0.04), EAVE - 0.07, EAVE, null);
}

function rafters(k: Kit, f: Face) {
  if (k.lo) return;
  const { len } = f.e, out = f.out - 0.2, step = len / Math.round(len / (k.hi ? 1 : 2.4));
  const reach = (on: boolean, stop: number) => (on ? Math.floor((out - 0.5) / step) * step : -stop);
  for (let u = 0.1 - reach(f.ends[0], 1.0); u <= len - 0.1 + reach(f.ends[1], DOV + 0.6); u += step) {
    const past = Math.max(-u, u - len), from = past > 0 ? past + 0.15 : 0;
    if (k.hi) k.box(rafter, u - 0.09, TOP - 0.22, from, u + 0.09, TOP, out, u > 0 && u < len ? 'tns' : 'tn');
    else k.quad(rafter, [u - 0.12, TOP - 0.15, from], [u + 0.12, TOP - 0.15, from], [u + 0.12, TOP - 0.15, out], [u - 0.12, TOP - 0.15, out]);
  }
  if (k.hi) {
    k.box(rafter, 0, TOP - 0.32, 0, len, TOP, 0.14, 'tnew');
    k.box(fascia, 0, TOP - 0.26, out, len, TOP, f.out, 'tew');
  }
}

export default {
  key: 'ncsa',
  name: 'National Center for Supercomputing Applications',
  ids: ['osm:way/138520016'],
  match: /(?!)/,
  ref: [147.5, -835.2, 227, -791.8],
  height: 19,
  view: [0.3, 1],
  doors: [{ at: [200.7, -835.4], main: true }, { at: [201.1, -804.8] }, { at: [173, -804.4] }, { at: [147.3, -812] }],
  build(k, s) {
    const fs = faces();
    placeDoors(s, fs);
    k.at(OX, 0, OZ, YAW, () => {
      if (k.hi) k.prism(M.shadow, offset(PLAN, -1), -3, TOP, null);
      for (const f of fs) k.on(f.e, () => {
        for (const r of f.runs) drawRun(k, s, f, r);
        for (const o of f.open) drawOpening(k, s, f, o);
        rafters(k, f);
      });
      buildRoof(k);
    });
  },
} satisfies Model;
