import { Edge, M, mat, offset, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const stone = mat('rough', 0xa39a8d);
const stoneD = mat('rough', 0x978f82);
const trim = mat('plain', 0xa89f8f);
const trimD = mat('plain', 0x7d766c);
const slate = mat('slate', 0x62666e);
const fascia = mat('plain', 0x4a4642, { r: 0.6 });
const glass = mat('glass', 0x343a40);
const frame = mat('plain', 0x5b564e, { r: 0.6 });
const louver = mat('plain', 0x3b3a38, { r: 0.7 });
const slat = mat('plain', 0x55534f, { r: 0.7 });
const oak = mat('wood', 0x3d2a22);
const deckG = mat('concrete', 0x77777a);

const agg = mat('concrete', 0xb9b0a2);
const brown = mat('plain', 0x6a5550, { r: 0.6 });
const brownD = mat('plain', 0x5a4743, { r: 0.6 });
const brickB = mat('brick', 0x453a35);
const brickW = mat('brick', 0x86604c);
const white = mat('concrete', 0xc9cacb);
const capD = mat('plain', 0x3a3533, { r: 0.5, m: 0.2 });
const wglass = mat('glass', 0x5a5046);
const pale = mat('plain', 0xd8d4cc, { r: 0.5 });
const cell = mat('plain', 0x1c2433, { r: 0.25, m: 0.4 });
const rack = mat('plain', 0x8c8f94, { r: 0.5, m: 0.4 });
const board = mat('wood', 0x4a3a30);

const NX0 = 1328.5, NX1 = 1340.2, NZ0 = -340.9, NZ1 = -311.6, CX = (NX0 + NX1) / 2;
const EAVE = 7.2, RIDGE = 14.1, PITCH = (RIDGE - EAVE) / ((NX1 - NX0) / 2);
const TX0 = 1324.7, TX1 = 1329.5, TZ0 = -323.4, TZ1 = -318.6, TCX = (TX0 + TX1) / 2;
const TW = TX1 - TX0, TOP = 13.1, BEL = 9.45, FL = 2.0;
const AX = 1325.3, AH = 6.0;
const RX = 1339.6, RZ = -321.25;

const LX = 1345.1, WX0 = 1350.0, WX1 = 1370.5, EX = 1373.1;
const WZ0 = -336.65, WZ1 = -311.55;
const LZ0 = -326.85, LZ1 = -321.25, MZ0 = -330.4, MZ1 = -317.25, EZ0 = -331.3, EZ1 = -317.05;
const WH = 5.7, LH = 5.55, SOFF = 1.85, SILL = 2.5, HEAD = 5.15;

const U = 1 / 2.1;
const E = (ax: number, az: number, bx: number, bz: number) => new Edge([ax, az], [bx, bz]);
const groundAt = (s: Site, [x, z]: P2) => { const g = s.ground(x, z); return Number.isFinite(g) ? Math.max(-2, Math.min(1.5, g)) : 0; };
const flat = (k: Kit, m: Mat, pts: P2[], z: number) => k.poly(m, pts.map(([a, b]): V3 => [a, b, z]));

function rubble(k: Kit, u0: number, u1: number, y0: number, y1: number, m = stone) {
  const q = (a: number, b: number) => k.panel(m, u0, a, u1, b, 0, [[u0 * U, a * U], [u1 * U, a * U], [u1 * U, b * U], [u0 * U, b * U]]);
  if (k.mid && y0 < 1 && y1 > 4) { q(y0, 3); q(3, y1); } else q(y0, y1);
}
const flecks = [0x958d80, 0x9b9386, 0xada496, 0x8e867a].map((c) => mat('rough', c));
function mottle(k: Kit, u0: number, u1: number, y0: number, top: (u: number) => number, count: number, seed: number) {
  if (!k.hi) return;
  let s = seed;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < count; i++) {
    const w = 0.3 + r() * 0.4, h = 0.16 + r() * 0.1, u = u0 + r() * (u1 - u0 - w), y = y0 + Math.floor(r() * 60) * 0.24;
    const m = flecks[Math.floor(r() * flecks.length)];
    if (y + h > Math.min(top(u), top(u + w)) - 0.1) continue;
    k.panel(m, u, y, u + w, y + h, 0.012);
  }
}
function gableWall(k: Kit, w: number, y: number, rise: number) {
  k.poly(stone, [[0, y, 0], [w, y, 0], [w / 2, y + rise, 0]], [[0, y * U], [w * U, y * U], [(w / 2) * U, (y + rise) * U]]);
}

function head(k: Kit, c: number, ys: number, r: number, rise: number, grow = 0): P2[] {
  const n = k.pick(6, 3, 1), right: P2[] = [];
  if (rise < r) {
    const rs = r * 0.6, cx = r - rs;
    const ang = Math.atan2(rise, -cx) - Math.acos(rs / Math.hypot(cx, rise));
    const ex = r - rs + Math.cos(ang) * rs, ey = Math.sin(ang) * rs;
    const m = Math.max(1, n - 1);
    if (n === 1) right.push([r + grow, ys], [0, ys + rise + grow * 1.15]);
    else {
      for (let i = 0; i <= m; i++) { const a = (ang * i) / m; right.push([r - rs + Math.cos(a) * (rs + grow), ys + Math.sin(a) * (rs + grow)]); }
      const dl = Math.hypot(ex, rise - ey);
      right.push([0, ys + rise + (grow * dl) / ex]);
    }
  } else {
    const R = (rise * rise + r * r) / (2 * r), o = R - r, a1 = Math.atan2(rise, o);
    for (let i = 0; i <= n; i++) { const a = (a1 * i) / n, t = R + grow; right.push([Math.max(0, -o + Math.cos(a) * t), ys + Math.sin(a) * t]); }
  }
  return right.concat(right.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])).map(([x, y]): P2 => [c + x, y]);
}
const lancetPts = (k: Kit, c: number, y: number, w: number, h: number, rise: number): P2[] =>
  [[c - w / 2, y], [c + w / 2, y], ...head(k, c, y + h - rise, w / 2, rise)];

function surround(k: Kit, c: number, y: number, w: number, h: number, rise: number, t: number, d: number, m = trim) {
  const r = w / 2, ys = y + h - rise;
  if (!k.hi) {
    const o = head(k, c, ys, r, rise, t);
    flat(k, m, [[c - r - t, y], [c + r + t, y], ...o], 0.025);
    return;
  }
  band(k, m, c, ys, r, rise, 0, t, d);
  k.relief(m, c - r - t, y, c - r, ys, d); k.relief(m, c + r, y, c + r + t, ys, d);
}
function band(k: Kit, m: Mat, c: number, ys: number, r: number, rise: number, g0: number, g1: number, d: number) {
  const a = head(k, c, ys, r, rise, g0), b = head(k, c, ys, r, rise, g1);
  const p = (q: P2, z: number): V3 => [q[0], q[1], z];
  for (let i = 0; i < a.length - 1; i++) {
    k.quad(m, p(a[i], d), p(b[i], d), p(b[i + 1], d), p(a[i + 1], d));
    k.quad(m, p(b[i], 0), p(b[i + 1], 0), p(b[i + 1], d), p(b[i], d));
    k.quad(m, p(a[i], d), p(a[i + 1], d), p(a[i + 1], 0), p(a[i], 0));
  }
}

function lancet(k: Kit, c: number, y: number, w = 0.72, h = 2.7, g?: Mat, t = 0.14, rise = w * 0.55) {
  const gl = g ?? k.glassFor({ glass, lit: 0.35 });
  if (k.lo) { flat(k, g ?? glass, lancetPts(k, c, y, w, h, rise), 0.06); return; }
  surround(k, c, y, w, h, rise, t, 0.1);
  flat(k, gl, lancetPts(k, c, y, w, h, rise), k.hi ? 0.03 : 0.06);
  if (k.hi && !g) {
    const ys = y + h - rise;
    k.panel(frame, c - w / 2, ys - 0.04, c + w / 2, ys + 0.04, 0.06);
    k.panel(frame, c - w / 2, y + (ys - y) / 2 - 0.03, c + w / 2, y + (ys - y) / 2 + 0.03, 0.06);
  }
}
function lancets(k: Kit, c: number, n = 3, y = 3.4, h = 2.8) {
  const sp = 1.08, hw = ((n - 1) * sp) / 2 + 0.55;
  for (let i = 0; i < n; i++) lancet(k, c + (i - (n - 1) / 2) * sp, y, 0.72, h);
  if (k.mid) k.relief(trim, c - hw, y - 0.18, c + hw, y, 0.2);
}
function lights(k: Kit, c: number, y: number, n = 2, w = 0.62, h = 1.5, gap = 0.22, t = 0.16) {
  const W = n * w + (n - 1) * gap, x0 = c - W / 2, g = k.glassFor({ glass, lit: 0.3 });
  if (k.lo) { k.panel(glass, x0, y, x0 + W, y + h, 0.06); return; }
  k.panel(trim, x0 - t, y - t, x0 + W + t, y + h + t, 0.025);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * (w + gap);
    k.panel(g, a, y, a + w, y + h, k.hi ? 0.045 : 0.06);
    if (k.hi) {
      if (i) k.relief(trim, a - gap, y, a, y + h, 0.09);
      if (h > 1.2) k.panel(frame, a, y + h * 0.55, a + w, y + h * 0.55 + 0.05, 0.065);
    }
  }
  if (!k.hi) return;
  k.relief(trim, x0 - t, y, x0, y + h, 0.09); k.relief(trim, x0 + W, y, x0 + W + t, y + h, 0.09);
  k.relief(trim, x0 - t, y + h, x0 + W + t, y + h + t + 0.04, 0.09);
  k.relief(trim, x0 - t - 0.06, y - t, x0 + W + t + 0.06, y, 0.16);
}

function buttress(k: Kit, c: number, w: number, tiers: [number, number][], base = -3) {
  const tiersUsed = k.lo ? [[tiers[tiers.length - 1][0], tiers[0][1] * 0.8] as [number, number]] : tiers;
  k.at(c, 0, 0, -Math.PI / 2, () => {
    let y = base;
    tiersUsed.forEach(([top, d], i) => {
      const nd = i < tiersUsed.length - 1 ? tiersUsed[i + 1][1] : 0, run = (d - nd) * 1.1;
      const out: P2[] = [[-0.02, y], [d, y], [d, top]];
      if (nd > 0) out.push([nd, top + run]);
      out.push([-0.02, top + run]);
      side(k, stoneD, out, w);
      if (k.hi) k.extrude(trimD, [[nd > 0 ? nd : -0.02, top + run + 0.05], [d + 0.03, top - 0.08], [d + 0.05, top + 0.04], [nd > 0 ? nd : -0.02, top + run + 0.14]], -w / 2 - 0.03, w / 2 + 0.03, [], true);
      y = top;
    });
  });
}
function side(k: Kit, m: Mat, out: P2[], w: number) { k.extrude(m, out, -w / 2, w / 2, [], true); }

function disc(k: Kit, m: Mat, c: number, y: number, r: number, z: number, n: number) {
  k.poly(m, Array.from({ length: n }, (_, i): V3 => [c + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r, z]));
}
function ring(k: Kit, m: Mat, c: number, y: number, r0: number, r1: number, z0: number, z1: number, n: number) {
  const p = (i: number, r: number, z: number): V3 => [c + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r, z];
  for (let i = 0; i < n; i++) {
    k.quad(m, p(i, r0, z1), p(i, r1, z1), p(i + 1, r1, z1), p(i + 1, r0, z1));
    if (z1 - z0 < 0.01) continue;
    k.quad(m, p(i, r1, z0), p(i + 1, r1, z0), p(i + 1, r1, z1), p(i, r1, z1));
    k.quad(m, p(i, r0, z1), p(i + 1, r0, z1), p(i + 1, r0, z0), p(i, r0, z0));
  }
}

function rose(k: Kit, c: number, y: number, r: number) {
  const n = k.pick(36, 18, 10);
  const blues = [0x2c4470, 0x324c7c, 0x283d66].map((b) => mat('glass', b, { r: 0.25, m: 0.3, glow: 0.7 }));
  const lead = mat('plain', 0x5c6066, { r: 0.6 });
  if (k.lo) { disc(k, trimD, c, y, r + 0.25, 0.05, n); disc(k, blues[0], c, y, r, 0.1, n); return; }
  ring(k, trimD, c, y, r, r + 0.26, 0, 0.16, n);
  const z = 0.05, p = (a: number, q: number, zz = z): V3 => [c + Math.cos(a) * q, y + Math.sin(a) * q, zz];
  const hub = r * 0.2;
  const bar = (A: V3, B: V3, w: number) => {
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]), sx = (-(B[1] - A[1]) / l) * w, sy = ((B[0] - A[0]) / l) * w;
    k.quad(lead, [A[0] - sx, A[1] - sy, 0.08], [B[0] - sx, B[1] - sy, 0.08], [B[0] + sx, B[1] + sy, 0.08], [A[0] + sx, A[1] + sy, 0.08]);
  };
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * 2 * Math.PI, da = Math.PI / 4, am = a0 + da / 2;
    k.poly(blues[i % 3], [p(a0, hub), p(a0, r), p(a0 + da / 3, r), p(a0 + (2 * da) / 3, r), p(a0 + da, r), p(a0 + da, hub)]);
    bar(p(a0, hub), p(a0, r * 0.68), 0.04);
    for (const s of [-1, 1]) bar(p(a0, r * 0.66), p(a0 + s * da * 0.3, r), 0.035);
    if (k.hi) k.poly(blues[(i + 1) % 3], [p(am, r * 0.35, 0.065), p(am - da * 0.25, r * 0.7, 0.065), p(am, r * 0.93, 0.065), p(am + da * 0.25, r * 0.7, 0.065)]);
  }
  disc(k, mat('glass', 0x8a96a8, { glow: 0.8 }), c, y, hub, z, 12);
  if (k.hi) ring(k, lead, c, y, hub - 0.03, hub + 0.05, 0.085, 0.085, 12);
  k.relief(pale, c - 0.14, y - 0.14, c + 0.14, y + 0.14, 0.06, 0.06);
}

function slope(k: Kit, dir: number, z0: number, z1: number, over = 0.22, inset = 0) {
  over -= inset;
  const xe = CX + dir * ((NX1 - NX0) / 2 + over), ye = EAVE - over * PITCH, lift = 0.08;
  const q: V3[] = [[xe, ye + lift, z0], [xe, ye + lift, z1], [CX, RIDGE + lift, z1], [CX, RIDGE + lift, z0]];
  k.polyTo(slate, q, [dir, 1, 0]);
  for (const [z, s] of [[z0, -1], [z1, 1]]) if (z === NZ0 || z === NZ1) {
    k.polyTo(fascia, [[xe, ye - 0.1, z + s * 0.02], [CX, RIDGE - 0.1, z + s * 0.02], [CX, RIDGE + lift, z + s * 0.02], [xe, ye + lift, z + s * 0.02]], [0, 0, s]);
    if (k.mid) {
      const xc = xe - dir * over, yc = ye + over * PITCH, zc = z - s * 0.14;
      k.beam(trimD, [xc, yc + 0.1, zc], [CX, RIDGE + 0.1, zc], 0.36, 0.2);
    }
  }
  over += inset;
  if (over <= 0) return;
  const xw = xe - dir * over, yf = ye - 0.14;
  k.polyTo(fascia, [[xe, yf, z0], [xe, yf, z1], [xe, ye + lift, z1], [xe, ye + lift, z0]], [dir, 0, 0]);
  k.polyTo(fascia, [[xe, yf, z0], [xe, yf, z1], [xw, yf, z1], [xw, yf, z0]], [0, -1, 0]);
  for (const [z, s] of [[z0, -1], [z1, 1]]) k.polyTo(fascia, [[xw, yf, z], [xe, yf, z], [xe, ye + lift, z], [xw, ye + over * PITCH + lift, z]], [0, 0, s]);
}

function noticeBoard(k: Kit, c: number, d: number) {
  const g = gnd(k, c, d), w = 0.7, y0 = g + 0.95, y1 = g + 1.85;
  k.solid(c - w, g - 1, d - 0.08, c + w, y1, d + 0.08);
  if (k.lo) { k.box(board, c - w, y0, d - 0.06, c + w, y1, d + 0.06, ''); return; }
  for (const s of [-1, 1]) k.box(board, c + s * w - 0.05, g - 0.5, d - 0.05, c + s * w + 0.05, y1 + 0.1, d + 0.05);
  k.box(board, c - w, y0, d - 0.06, c + w, y1, d + 0.06, '');
  k.panel(pale, c - w + 0.12, y0 + 0.1, c + w - 0.12, y1 - 0.1, d + 0.07);
  if (k.hi) for (let i = 0; i < 4; i++) k.panel(i ? trimD : brown, c - 0.45, y1 - 0.25 - i * 0.15, c + 0.45 - (i % 2) * 0.3, y1 - 0.2 - i * 0.15, d + 0.08);
  const a = c - w - 0.15, b = c + w + 0.15, e = y1 + 0.08, t = y1 + 0.35;
  for (const s of [-1, 1]) k.quad2(fascia, [a, e, d + s * 0.3], [b, e, d + s * 0.3], [b, t, d], [a, t, d]);
  for (const x of [a, b]) k.polyTo(board, [[x, e, d - 0.3], [x, e, d + 0.3], [x, t, d]], [x - c, 0, 0]);
}

function solar(k: Kit, x0: number, x1: number, z0: number, rows: number, y: number) {
  const pitch = 1.35, dep = 1.0, lo = y + 0.12, hi = y + 0.36;
  for (let i = 0; i < rows; i++) {
    const zn = z0 + i * pitch, zs = zn + dep;
    k.polyTo(cell, [[x0, lo, zs], [x1, lo, zs], [x1, hi, zn], [x0, hi, zn]], [0, 1, 0]);
    if (k.lo) continue;
    k.polyTo(rack, [[x0, y, zn], [x1, y, zn], [x1, hi, zn], [x0, hi, zn]], [0, 0, -1]);
    k.polyTo(rack, [[x0, y, zs], [x1, y, zs], [x1, lo, zs], [x0, lo, zs]], [0, 0, 1]);
    for (const [x, s] of [[x0, -1], [x1, 1]]) k.polyTo(rack, [[x, y, zn], [x, y, zs], [x, lo, zs], [x, hi, zn]], [s, 0, 0]);
    if (!k.hi) continue;
    const n = Math.round((x1 - x0) / 1.7);
    for (let j = 1; j < n; j++) {
      const x = x0 + ((x1 - x0) * j) / n;
      k.polyTo(rack, [[x - 0.025, lo + 0.01, zs], [x + 0.025, lo + 0.01, zs], [x + 0.025, hi + 0.01, zn], [x - 0.025, hi + 0.01, zn]], [0, 1, 0]);
    }
  }
}

function nave(k: Kit) {
  const W = NX1 - NX0, c = W / 2;
  const N = E(NX1, NZ0, NX0, NZ0), Wf = E(NX0, NZ0, NX0, NZ1), S = E(NX0, NZ1, RX, NZ1);
  const Ef = E(NX1, RZ, NX1, NZ0), Er = E(RX, NZ1, RX, RZ);
  const corner: [number, number][] = [[2.6, 0.85], [5.0, 0.58], [EAVE - 0.15, 0.32]];
  const sideCorner: [number, number][] = [[2.6, 0.7], [4.6, 0.45], [EAVE - 0.75, 0.25]];
  const inner: [number, number][] = [[2.3, 0.7], [4.4, 0.42]];
  k.solid(NX0, -3, NZ0, NX1, EAVE, RZ); k.solid(NX0, -3, RZ, RX, EAVE, NZ1);
  k.solidQuad([NX0, EAVE, NZ0], [NX0, EAVE, NZ1], [CX, RIDGE, NZ1], [CX, RIDGE, NZ0]);
  k.solidQuad([NX1, EAVE, NZ0], [NX1, EAVE, NZ1], [CX, RIDGE, NZ1], [CX, RIDGE, NZ0]);

  k.on(N, () => {
    rubble(k, 0, W, -3, EAVE); gableWall(k, W, EAVE, RIDGE - EAVE);
    mottle(k, 0.1, W - 0.1, 0.2, (u) => RIDGE - Math.abs(u - c) * PITCH, 420, 7);
    rose(k, c, 8.35, 1.45);
    for (const s of [-1, 1]) {
      buttress(k, c + s * (c - 0.4), 0.8, corner);
      buttress(k, c + s * 3.15, 0.75, inner);
      lancet(k, c + s * 4.25, 3.6, 0.78, 2.3);
      if (k.mid) k.relief(trim, c + s * 4.25 - 0.6, 3.42, c + s * 4.25 + 0.6, 3.6, 0.2);
      lights(k, c + s * 4.25, 0.35, 1, 0.75, 1.4, 0, 0.1);
    }
    if (k.mid) lights(k, c, 11.6, 1, 0.2, 0.55, 0, 0.08);
  });
  k.on(N, () => noticeBoard(k, c - 0.3, 1.3));
  k.box(stoneD, CX - 0.32, RIDGE - 1.3, NZ0 - 0.08, CX + 0.32, RIDGE + 0.3, NZ0 + 0.5);
  if (k.mid) k.box(trimD, CX - 0.37, RIDGE + 0.3, NZ0 - 0.13, CX + 0.37, RIDGE + 0.4, NZ0 + 0.55, '');
  k.beam(fascia, [CX, RIDGE + 0.08, NZ0], [CX, RIDGE + 0.08, NZ1], 0.25, 0.12);

  k.on(Wf, () => {
    rubble(k, 0, Wf.len, -3, EAVE);
    mottle(k, 0.1, TZ0 - NZ0, 0.2, () => EAVE, 700, 13);
    buttress(k, 0.5, 0.8, sideCorner);
    lights(k, 2.6, 4.5, 1, 0.7, 1.6);
    lights(k, 2.6, 0.05, 1, 0.9, 2.2);
    buttress(k, 5.4, 0.65, [[2.0, 0.5], [3.3, 0.3]]);
    lancets(k, 8.8); lights(k, 8.8, 0.6, 2, 0.65, 1.5);
    lancets(k, 14.2);
  });

  const uE = (z: number) => RZ - z;
  k.on(Ef, () => {
    rubble(k, 0, Ef.len, -3, EAVE);
    mottle(k, 6, Ef.len - 0.1, 0.2, () => EAVE, 500, 17);
    const L = Ef.len;
    buttress(k, L - 0.5, 0.8, sideCorner);
    lights(k, L - 2.6, 4.5, 1, 0.7, 1.6);
    lights(k, L - 2.6, 0.6, 1, 0.7, 1.4);
    buttress(k, L - 5.0, 0.65, [[3.0, 0.6], [5.6, 0.35]]);
    lancets(k, L - 7.5); lights(k, L - 7.5, 0.6, 2, 0.65, 1.4);
    buttress(k, L - 10.0, 0.65, [[3.0, 0.6], [5.6, 0.35]]);
    lancets(k, uE(-328.9), 2); lights(k, uE(-328.9), 0.6, 2, 0.6, 1.4);
  });

  k.on(E(RX, RZ, NX1, RZ), () => rubble(k, 0, NX1 - RX, -3, EAVE - 0.4));
  const rEave = RIDGE - (RX - CX) * PITCH;
  k.on(Er, () => {
    rubble(k, 0, Er.len, -3, rEave);
    buttress(k, 0.5, 0.8, [[2.6, 0.6], [5.2, 0.35]]);
    lancets(k, 4.6); lights(k, 4.6, 0.6, 2, 0.6, 1.4);
  });
  k.on(S, () => {
    rubble(k, 0, S.len, -3, EAVE);
    k.poly(stone, [[0, EAVE, 0], [S.len, EAVE, 0], [S.len, rEave, 0], [c, RIDGE, 0]], [[0, EAVE * U], [S.len * U, EAVE * U], [S.len * U, rEave * U], [c * U, RIDGE * U]]);
    mottle(k, 0.1, S.len - 0.1, 0.2, (u) => RIDGE - Math.abs(u - c) * PITCH, 360, 19);
    for (const s of [-1, 1]) {
      lancet(k, c + s * 3.4, 3.6, 0.78, 2.3);
      if (k.mid) k.relief(trim, c + s * 3.4 - 0.6, 3.42, c + s * 3.4 + 0.6, 3.6, 0.2);
      lights(k, c + s * 3.4, 0.5, 1, 0.75, 1.4, 0, 0.1);
    }
    buttress(k, S.len - 0.4, 0.8, [[2.6, 0.7], [5.0, 0.45]]);
    if (k.mid) lights(k, c, 11.6, 1, 0.2, 0.55, 0, 0.08);
  });

  const chx = NX1 - 0.4, chz = -322.2, chH = 11.2;
  k.box(stoneD, chx - 0.55, -3, chz - 0.65, chx + 0.75, chH, chz + 0.65);
  k.box(trimD, chx - 0.62, chH, chz - 0.72, chx + 0.82, chH + 0.2, chz + 0.72, '');
  k.solid(chx - 0.55, -3, chz - 0.65, chx + 0.75, chH, chz + 0.65);

  slope(k, -1, NZ0, TZ0); slope(k, -1, TZ0, TZ1, 0); slope(k, -1, TZ1, NZ1);
  slope(k, 1, NZ0, RZ); slope(k, 1, RZ, NZ1, 0.25, NX1 - RX);
}

function annex(k: Kit) {
  const q = sides(AX, TZ1, NX0, NZ1);
  k.on(q.W, () => {
    rubble(k, 0, q.W.len, -3, AH);
    lights(k, 1.9, 3.3, 2, 0.6, 1.5);
    lights(k, 4.9, 3.3, 2, 0.6, 1.5);
    lights(k, 1.9, 0.9, 1, 0.6, 0.6, 0, 0.08);
  });
  k.on(q.S, () => { rubble(k, 0, q.S.len, -3, AH); lights(k, q.S.len / 2, 3.3, 2, 0.6, 1.5); });
  const r = rect(AX, TZ1, NX0 + 0.1, NZ1);
  k.cap(deckG, r, AH - (k.mid ? 0.25 : 0));
  if (k.mid) {
    k.box(trimD, AX - 0.06, AH - 0.25, TZ1, AX + 0.3, AH + 0.08, NZ1 + 0.06);
    k.box(trimD, AX + 0.3, AH - 0.25, NZ1 - 0.3, NX0, AH + 0.08, NZ1 + 0.06);
  }
  k.solid(AX, -3, TZ1, NX0, AH, NZ1);
}

function entry(k: Kit, c: number, g: number) {
  const w = 1.6, h = 3.0, rise = 0.7, ys = FL + h - rise;
  surround(k, c, FL, w, h, rise, 0.24, 0.2);
  flat(k, oak, lancetPts(k, c, FL, w, h, rise), 0.06);
  if (k.hi) {
    band(k, trimD, c, ys, w / 2, rise, 0.24, 0.34, 0.27);
    k.relief(tint(oak, 0.7), c - w / 2, ys - 0.08, c + w / 2, ys - 0.0, 0.1, 0.05);
    k.relief(tint(oak, 0.7), c - 0.05, FL, c + 0.05, ys, 0.08, 0.05);
    for (const s of [-1, 1]) {
      const m = c + s * w / 4;
      flat(k, { ...glass, c: 0x4a3c30, glow: 1 }, lancetPts(k, m, FL + 1.2, 0.42, 0.85, 0.3), 0.09);
      k.panel(tint(oak, 0.75), m - 0.26, FL + 0.25, m + 0.26, FL + 1.0, 0.09);
    }
    k.extrude(trimD, [[c - 0.22, FL + h + 1.0], [c - 0.22, FL + h + 0.75], [c, FL + h + 0.55], [c + 0.22, FL + h + 0.75], [c + 0.22, FL + h + 1.0]], 0, 0.18);
  }
  k.lantern(c - 1.25, FL + 2.4, 0.22); k.lantern(c + 1.25, FL + 2.4, 0.22);
  k.light([c, FL + 2.6, 1.6], 0xffc98a, 1.2, 14);

  const hw = 1.1, d0 = 1.6, drop = Math.max(0.6, FL - g), n = Math.round(drop / 0.17), tr = 0.4, end = d0 + n * tr;
  const lo = Math.min(g, 0) - 1, yb = FL - drop;
  k.box(stoneD, c - hw - 0.5, lo, 0, c + hw, FL, d0, 'b', M.concrete);
  k.solid(c - hw - 0.5, lo, 0, c + hw, FL, d0);
  if (k.lo) k.quad(M.concrete, [c - hw, yb, end], [c + hw, yb, end], [c + hw, FL, d0], [c - hw, FL, d0]);
  else for (let i = 0; i < n; i++) k.box(M.concrete, c - hw, lo, d0 + i * tr, c + hw, FL - (drop * i) / n, d0 + (i + 1) * tr, 'bn');
  k.ramp(c - hw, c + hw, d0, end, FL, yb);
  k.solidQuad([c - hw, lo, d0], [c - hw, lo, end], [c - hw, yb, end], [c - hw, FL, d0]);
  k.rail(M.iron, [c - hw + 0.08, FL, d0 - 0.6], [c - hw + 0.08, yb + 0.15, end - 0.1], 0.9);
  const x = c + hw + 0.22, up = 0.75;
  k.box(stoneD, x - 0.22, lo, 0, x + 0.22, FL + up, d0, 'bn');
  k.solid(x - 0.22, lo, 0, x + 0.22, FL + up, d0);
  k.solidQuad([x - 0.22, lo, d0], [x - 0.22, lo, end], [x - 0.22, yb + up, end], [x - 0.22, FL + up, d0]);
  k.solidQuad([x + 0.22, lo, d0], [x + 0.22, lo, end], [x + 0.22, yb + up, end], [x + 0.22, FL + up, d0]);
  k.at(x, 0, 0, -Math.PI / 2, () => side(k, stoneD, [[d0, lo], [end, lo], [end, yb + up], [d0, FL + up]], 0.44));
  if (k.mid) {
    k.box(trimD, x - 0.27, FL + up, 0, x + 0.27, FL + up + 0.14, d0, 'n');
    k.beam(trimD, [x, FL + up + 0.07, d0], [x, yb + up + 0.07, end], 0.54, 0.14);
    k.box(stoneD, x - 0.3, lo, end - 0.1, x + 0.3, yb + up + 0.15, end + 0.5, 'b');
    k.box(trimD, x - 0.35, yb + up + 0.15, end - 0.15, x + 0.35, yb + up + 0.3, end + 0.55, '');
  }
  k.solid(x - 0.3, lo, end - 0.1, x + 0.3, yb + up, end + 0.5);
}

function gradeDoor(k: Kit, c: number, g: number) {
  k.panel(trim, c - 0.68, g - 0.3, c + 0.68, g + 2.3, 0.03);
  k.panel(oak, c - 0.5, g - 0.3, c + 0.5, g + 2.1, 0.06);
  if (k.mid) {
    k.relief(trim, c - 0.75, g + 2.1, c + 0.75, g + 2.38, 0.14);
    k.box(M.concrete, c - 0.8, g - 0.6, 0, c + 0.8, g + 0.12, 0.7, 'bn');
  }
  if (k.hi) k.cbox(M.lamp, c, g + 2.48, 0.1, 0.22, 0.16, 0.16, '');
}

function tower(k: Kit, s: Site) {
  const q = sides(TX0, TZ0, TX1, TZ1), c = TW / 2, PAR = TOP - 0.6;
  const tiers: [number, number][] = [[2.9, 0.7], [8.2, 0.48], [10.4, 0.28]];
  k.solid(TX0, -3, TZ0, TX1, TOP, TZ1);
  for (const e of [q.N, q.W, q.S, q.E]) k.on(e, () => {
    if (k.lo) {
      rubble(k, 0, TW, -3, TOP - 0.4);
    } else {
      rubble(k, 0, TW, -3, PAR);
      if (e === q.N || e === q.W) mottle(k, 0.1, TW - 0.1, 0.2, () => PAR, 260, e === q.N ? 23 : 29);
      k.box(stone, 0, TOP - 1.2, -0.4, TW, PAR, -0.001, 'bs');
      const mer: [number, number, number][] = [[0, 1.0, TOP - 0.22], [1.22, 1.55, TOP - 0.22], [1.77, TW - 1.77, TOP], [TW - 1.55, TW - 1.22, TOP - 0.22], [TW - 1.0, TW, TOP - 0.22]];
      for (const [a, b, t] of mer) {
        k.box(stone, a, PAR, -0.4, b, t, 0);
        if (k.hi) k.box(trimD, a === 0 ? (e.nz ? -0.04 : 0.43) : a - 0.03, t, -0.43, b === TW ? (e.nz ? TW + 0.04 : TW - 0.43) : b + 0.03, t + 0.07, 0.04, 'b');
      }
      k.relief(trimD, -0.1, TOP - 1.05, TW + 0.1, TOP - 0.93, 0.1);
    }
    for (const d of [-1.0, 1.0]) {
      lancet(k, c + d, BEL + 0.25, 0.8, 2.1, louver, 0.12, 0.32);
      if (k.hi) for (let y = BEL + 0.4; y < BEL + 2.1; y += 0.15) k.relief(slat, c + d - 0.38, y, c + d + 0.38, y + 0.05, 0.04, 0.03);
    }
    if (k.mid) {
      k.relief(trimD, 0.3, BEL, TW - 0.3, BEL + 0.25, 0.16);
      k.relief(stoneD, c - 0.22, BEL - 0.9, c + 0.22, PAR - 0.1, 0.2);
      if (k.hi) k.relief(trimD, c - 0.28, TOP - 1.9, c + 0.28, TOP - 1.7, 0.27);
    }
  });
  k.on(q.N, () => {
    buttress(k, TW - 0.38, 0.76, tiers);
    buttress(k, 0.38, 0.76, [[8.2, 0.4], [10.4, 0.25]], EAVE - 1.5);
    entry(k, c + 0.15, groundAt(s, q.N.at(c, 6.6)));
    lights(k, c, 6.5, 1, 0.62, 1.6, 0, 0.12);
  });
  k.on(q.W, () => {
    buttress(k, 0.38, 0.76, tiers); buttress(k, TW - 0.38, 0.76, tiers);
    for (const d of [-0.95, 0.95]) { lights(k, c + d, 6.3, 1, 0.4, 1.6, 0, 0.1); lights(k, c + d, 3.6, 1, 0.32, 1.2, 0, 0.1); }
    gradeDoor(k, c, groundAt(s, q.W.at(c, 1)));
    if (k.mid) lights(k, c - 1.25, 0.2, 1, 0.35, 1.0, 0, 0.06);
  });
  k.on(q.S, () => {
    buttress(k, 0.38, 0.76, [[8.2, 0.45], [10.4, 0.28]], AH - 0.3);
    buttress(k, TW - 0.38, 0.76, [[10.4, 0.28]], 8.3);
  });
  k.on(q.E, () => { for (const u of [0.38, TW - 0.38]) buttress(k, u, 0.76, [[10.4, 0.28]], 8); });
  k.cap(k.lo ? stoneD : deckG, rect(TX0, TZ0, TX1, TZ1), k.lo ? TOP - 0.4 : TOP - 1.2);
}


function post(k: Kit, c: number) {
  const y0 = 0.8, y1 = WH + 0.7;
  if (k.lo) { k.panel(brownD, c - 0.2, y0, c + 0.2, y1, 0.25); return; }
  if (!k.hi) { k.extrude(brown, [[c, y0], [c + 0.18, y0 + 0.25], [c + 0.18, y1 - 0.2], [c, y1], [c - 0.18, y1 - 0.2], [c - 0.18, y0 + 0.25]], 0, 0.32); return; }
  k.extrude(brown, [[c, y0], [c + 0.19, y0 + 0.28], [c + 0.19, y1 - 0.22], [c, y1], [c - 0.19, y1 - 0.22], [c - 0.19, y0 + 0.28]], 0.1, 0.36,
    [[[c, y0 + 0.22], [c + 0.07, y0 + 0.34], [c + 0.07, y1 - 0.28], [c, y1 - 0.18], [c - 0.07, y1 - 0.28], [c - 0.07, y0 + 0.34]]], true);
  for (const y of [SOFF + 0.3, HEAD + 0.2]) k.box(brownD, c - 0.15, y, 0, c + 0.15, y + 0.2, 0.38, 'n');
}
function slot(k: Kit, c: number, w = 1.0) {
  const x0 = c - w / 2, x1 = c + w / 2;
  k.panel(brownD, x0, SILL, x1, HEAD, k.lo ? 0.08 : 0.03);
  const g = k.glassFor({ glass: wglass, lit: 0.4 }), i = w * 0.24;
  k.panel(k.lo ? wglass : g, x0 + i, SILL + 0.95, x1 - i, HEAD - 0.45, k.lo ? 0.14 : 0.06);
  if (!k.hi) { if (k.mid) k.panel(tint(pale, 0.75), x0 + i, SILL + 0.52, x1 - i, SILL + 0.82, 0.06); return; }
  k.relief(tint(pale, 0.9), x0 + i - 0.03, SILL + 0.5, x1 - i + 0.03, SILL + 0.84, 0.05, 0.02);
  k.panel(g, x0 + i + 0.02, SILL + 0.55, x1 - i - 0.02, SILL + 0.79, 0.09);
}

function bayWall(k: Kit, e: Edge, kind: 'posts' | 'panels', inset: number, a = 0, b = 0) {
  const L = e.len;
  k.on(e, () => k.at(0, 0, -inset, 0, () => {
    k.panel(brickB, a, -3, L - b, SOFF, 0);
    if (kind !== 'posts') return;
    const nb = Math.max(1, Math.round(L / 2.56));
    if (k.mid) for (let i = 0; i < nb; i++) {
      const c = (L * (i + 0.5)) / nb;
      const hw = Math.min(L / nb / 2 - 0.25, c - a - 0.3, L - b - 0.3 - c);
      k.panel({ ...wglass, c: 0x1e2125 }, c - hw, 0.15, c + hw, SOFF - 0.1, 0.03);
      if (k.hi) k.panel(brownD, c - 0.04, 0.15, c + 0.04, SOFF - 0.1, 0.06);
    }
  }));
  k.on(e, () => {
    if (inset > 0) k.quad(brownD, [0, SOFF, -inset], [L, SOFF, -inset], [L, SOFF, 0], [0, SOFF, 0]);
    k.panel(brown, 0, SOFF, L, SILL, 0);
    k.panel(agg, 0, SILL, L, HEAD, 0, [[0, SILL / 1.2], [L / 1.2, SILL / 1.2], [L / 1.2, HEAD / 1.2], [0, HEAD / 1.2]]);
    k.panel(brown, 0, HEAD, L, WH, 0);
    k.relief(capD, -0.12, WH - 0.12, L + 0.12, WH + 0.08, 0.14);
    if (k.mid) {
      k.relief(capD, 0, SILL - 0.1, L, SILL, 0.06);
      k.relief(brownD, 0, SOFF, L, SOFF + 0.14, 0.04);
      k.relief(brown, 0, SILL, 0.22, HEAD, 0.05); k.relief(brown, L - 0.22, SILL, L, HEAD, 0.05);
    }
    if (kind === 'posts') {
      const n = Math.round(L / 2.56), sp = L / n;
      for (let i = 0; i < n; i++) {
        const c = sp * (i + 0.5);
        if (k.lo) { slot(k, c, 1.3); post(k, c); continue; }
        slot(k, c - 0.42, 0.7); slot(k, c + 0.42, 0.7); post(k, c);
        k.box(tint(brickB, 1.08), c - 0.16, -1, -inset, c + 0.16, SOFF, -0.45, 'bnt');
      }
    } else {
      const n = Math.max(1, Math.round(L / 1.5));
      if (k.mid) for (let i = 1; i < n; i++) k.relief(brownD, (L * i) / n - 0.05, SILL, (L * i) / n + 0.05, HEAD, 0.04);
    }
  });
}
function gnd(k: Kit, u: number, d: number) { const p = k.world([u, 0, d]), g = k.groundAt(p[0], p[2]) - p[1]; return Number.isFinite(g) ? Math.max(-2, Math.min(1.5, g)) : 0; }

function glassDoor(k: Kit, c: number, g: number, w = 1.8, h = 2.15, lamp = true) {
  const x0 = c - w / 2, x1 = c + w / 2;
  k.panel(brownD, x0 - 0.15, g - 0.5, x1 + 0.15, g + h + (lamp ? 0.2 : 0.08), 0.04);
  k.panel({ ...wglass, glow: 1.1 }, x0, g, x1, g + h, 0.07);
  if (k.lo) return;
  k.relief(M.steel, c - 0.05, g, c + 0.05, g + h, 0.06, 0.06);
  if (k.hi) {
    k.relief(M.steel, x0, g - 0.2, x0 + 0.08, g + h, 0.06, 0.06); k.relief(M.steel, x1 - 0.08, g - 0.2, x1, g + h, 0.06, 0.06);
    k.relief(M.steel, x0, g + h - 0.08, x1, g + h, 0.06, 0.06);
    k.relief(M.steel, x0 + 0.15, g + 1, x1 - 0.15, g + 1.05, 0.12, 0.06);
    if (lamp) k.box(M.lamp, c - 0.2, g + h + 0.25, 0, c + 0.2, g + h + 0.37, 0.2, 'n');
  }
  k.light([c, g + 2.6, 1.5], 0xffc98a, 0.8, 10);
}

const linkRing: P2[] = [[RX - 0.2, LZ0], [LX, LZ0], [LX, MZ0], [WX0 + 0.5, MZ0], [WX0 + 0.5, MZ1], [LX, MZ1], [LX, LZ1], [RX - 0.2, LZ1]];
const wingRing: P2[] = [[WX0, WZ0], [WX1, WZ0], [WX1, EZ0], [EX, EZ0], [EX, EZ1], [WX1, EZ1], [WX1, WZ1], [WX0, WZ1]];

function wing(k: Kit, hosts: Record<string, Edge>) {
  const ds = (n: string) => hosts[n].doors.map((d) => d.u);
  k.solidPrism(wingRing, -3, WH);
  k.cap(white, wingRing, WH);
  const I = 1.0;
  bayWall(k, hosts.wN, 'posts', I, I, I);
  bayWall(k, hosts.wS, 'posts', I, I, I);
  bayWall(k, hosts.wNE, 'panels', I, -0.05, I);
  bayWall(k, hosts.wSE, 'panels', I, I, -0.05);
  bayWall(k, hosts.wNW, 'panels', I, I, -0.5);
  bayWall(k, hosts.wSW, 'panels', I, -0.5, I);
  bayEast(k, hosts);
  k.wall(brown, E(WX0, MZ0, WX0, MZ1), SOFF, WH);

  k.box(tint(white, 0.85), 1352.4, WH, -331, 1369.4, WH + 0.8, -318.5, 'b', mat('concrete', 0xb4b4b6));
  k.solid(1352.4, WH, -331, 1369.4, WH + 0.8, -318.5);
  solar(k, 1353.6, 1368.4, -330.3, 7, WH + 0.8);
  solar(k, 1353.6, 1368.4, -335.4, 2, WH);

  k.solidPrism(linkRing, -3, LH);
  k.cap(white, offset(linkRing, 0.3).map(([x, z]): P2 => [Math.min(x, WX0 + 0.2), z]), LH);
  for (const n of ['lN', 'lS', 'lW1', 'lW2', 'mN', 'mS']) {
    const e = hosts[n], L = e.len, doors = ds(n);
    k.on(e, () => {
      k.panel(brickW, n === 'mN' ? -1.05 : 0, -3, n === 'mS' ? L + 1.05 : L, 2.1, 0);
      k.panel(brickW, 0, 2.1, L, 2.6, 0);
      k.panel(agg, 0, 2.6, L, LH - 0.5, 0);
      k.box(brown, -0.3, LH - 0.5, 0, L + 0.3, LH, 0.3, 'nt');
      k.relief(brown, 0, 2.45, L, 2.7, 0.06);
      const m = Math.max(1, Math.round(L / 2.4));
      if (k.mid) for (let i = 0; i <= m; i++) k.relief(brown, Math.max(0, (L * i) / m - 0.12), 2.7, Math.min(L, (L * i) / m + 0.12), LH - 0.5, 0.06);
      if (n === 'mS' && !doors.length) {
        const u = e.u(1347.6, MZ1), g = Math.min(0.25, gnd(k, u, 1));
        glassDoor(k, u, g, 1.8, 2.1);
        if (k.mid) {
          k.box(M.concrete, u - 1.5, g - 0.8, 0, u + 1.5, g + 0.06, 1.8, 'bn');
          k.box(brown, u - 1.4, g + 2.75, 0, u + 1.4, g + 2.95, 1.2, 'n');
        }
        return;
      }
      for (const d of doors) glassDoor(k, d, Math.min(0.25, gnd(k, d, 1)), 1.8, 2.1);
      if (!doors.length && k.mid && L > 4) k.win(L / 2, 0.9, { w: 2.4, h: 1.3, frame: brownD, glass: wglass, trim: null, cols: 3, rows: 1 });
    });
  }
}

function bayEast(k: Kit, hosts: Record<string, Edge>) {
  for (const n of ['eN', 'eS']) k.on(hosts[n], () => {
    const L = hosts[n].len;
    k.panel(brickW, n === 'eS' ? -1 : 0, -3, n === 'eN' ? L + 1 : L, SOFF + 0.3, 0);
    k.relief(brown, 0, SOFF + 0.3, L, SILL, 0.05);
    k.panel(agg, 0, SILL, L, HEAD, 0);
    k.panel(brown, 0, HEAD, L, WH, 0);
    k.relief(capD, -0.1, WH - 0.12, L + 0.1, WH + 0.08, 0.12);
    k.relief(brown, 0, SILL, 0.25, HEAD, 0.05); k.relief(brown, L - 0.25, SILL, L, HEAD, 0.05);
    const g = n === 'eN' ? L - 0.75 : 0.75;
    k.panel(wglass, g - 0.35, SILL + 0.2, g + 0.35, HEAD - 0.2, 0.05);
  });
  const e = hosts.wE;
  k.on(e, () => {
    const L = e.len, doors = e.doors.map((d) => d.u);
    k.panel(brickW, 0, -3, L, SOFF + 0.3, 0);
    k.panel(brown, 0, SOFF + 0.3, L, SILL, 0);
    k.panel(agg, 0, SILL, L, HEAD, 0);
    k.panel(brown, 0, HEAD, L, WH, 0);
    k.relief(capD, -0.1, WH - 0.12, L + 0.1, WH + 0.08, 0.12);
    for (let i = 0; i < 5; i++) slot(k, (L * (i + 0.5)) / 5, 0.9);
    for (const d of doors) glassDoor(k, d, Math.min(0.05, gnd(k, d, 1)), 1.8, 2.0, false);
  });
}

export default {
  key: 'unitarian_universalist_urbana',
  name: 'Unitarian Universalist Church of Urbana-Champaign',
  ids: ['osm:way/616176649'],
  match: /(?!)/,
  ref: [1325.2, -341, 1373.3, -311.4],
  height: 6,
  ownCollision: true,
  view: [-0.6, -1],
  doors: [{ at: [1326.95, TZ0], main: true }, { at: [1347.2, MZ0] }],
  build(k, s) {
    const H: Record<string, Edge> = {
      wN: E(WX1, WZ0, WX0, WZ0), wS: E(WX0, WZ1, WX1, WZ1), wE: E(EX, EZ1, EX, EZ0),
      wNE: E(WX1, EZ0, WX1, WZ0), wSE: E(WX1, WZ1, WX1, EZ1),
      wNW: E(WX0, WZ0, WX0, MZ0), wSW: E(WX0, MZ1, WX0, WZ1),
      eN: E(EX, EZ0, WX1, EZ0), eS: E(WX1, EZ1, EX, EZ1),
      lN: E(LX, LZ0, NX1, LZ0), lS: E(RX, LZ1, LX, LZ1), lW1: E(LX, MZ0, LX, LZ0), lW2: E(LX, LZ1, LX, MZ1),
      mN: E(WX0, MZ0, LX, MZ0), mS: E(LX, MZ1, WX0, MZ1),
    };
    const hosts = [H.lN, H.lS, H.mN, H.mS, H.wE];
    for (const d of s.doors) if (Math.hypot(d.at[0] - TCX, d.at[1] - (TZ0 + TZ1) / 2) < 6.5) d.done = true;
    const porch = E(WX0, MZ0, LX - 1.5, MZ0);
    s.adopt([porch], 4.2);
    for (const d of porch.doors) { d.edge = H.mN; d.u = H.mN.u(1347.2, MZ0); H.mN.doors.push(d); d.done = true; }
    s.adopt(hosts, 4);
    for (const d of s.doors) {
      if (d.done) continue;
      d.done = true;
      if (!hosts.includes(d.edge)) {
        d.edge.doors = d.edge.doors.filter((q) => q !== d);
        const off = (e: Edge) => { const p = e.at(Math.min(Math.max(e.u(...d.at), 0), e.len)); return Math.hypot(p[0] - d.at[0], p[1] - d.at[1]); };
        const e = hosts.reduce((a, b) => (off(b) < off(a) ? b : a));
        d.edge = e; d.u = e.u(...d.at); e.doors.push(d);
      }
      d.u = Math.min(Math.max(d.u, 1.5), d.edge.len - 1.5);
    }
    for (const e of hosts) e.doors = e.doors.filter((d, i) => !e.doors.slice(0, i).some((q) => Math.abs(q.u - d.u) < 3));
    nave(k); annex(k); tower(k, s); wing(k, H);
  },
} satisfies Model;
