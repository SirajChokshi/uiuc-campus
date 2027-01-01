import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, offset, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const roof = mat('plain', 0x3aa886, { r: 0.5, m: 0.15 });
const rim = mat('plain', 0x2c7d64, { r: 0.55, m: 0.15 });
const seam = mat('plain', 0x8ad4ba, { r: 0.4, m: 0.15 });
const seamDark = mat('plain', 0x16483a, { r: 0.8, m: 0 });
const wall = mat('plain', 0xb6b8b6, { r: 0.9 });
const stack = mat('plain', 0xa4a7a7, { r: 0.9 });
const lap = mat('plain', 0x8a8c8b, { r: 0.9 });
const trim = mat('plain', 0xc2c3c0, { r: 0.8 });
const cap = mat('plain', 0xa9abaa, { r: 0.85 });
const block = mat('stone', 0xa3a29e, { r: 0.95 });
const white = mat('plain', 0xe8e6e0, { r: 0.6 });
const post = mat('plain', 0xc0c1bd, { r: 0.75 });
const soffit = mat('plain', 0x8f8f8b);
const glass = mat('glass', 0x3b474b);
const green = mat('plain', 0x24503f, { r: 0.6 });
const deck = mat('wood', 0x746e66, { r: 0.85 });
const timber = mat('wood', 0x665f57, { r: 0.85 });
const timberDark = mat('wood', 0x58524b, { r: 0.9 });
const joint = mat('plain', 0x2e2a26, { r: 0.95 });
const paving = mat('concrete', 0x5a5b5e, { r: 0.9 });
const table = mat('plain', 0x3f8f7c, { r: 0.6 });
const greens = [0x4f6e30, 0x5f7f36, 0x3f5c2a, 0x6f8a3e].map((c) => mat('plain', c, { r: 0.9 }));
const soil = mat('soil', 0x3d3128);
const blooms = [0xe2b52c, 0xe6dfcc, 0xd98a2b, 0xe2b52c, 0x9a6ab0].map((c) => mat('plain', c, { r: 0.85 }));

const CX = 1454.6, CZ = -1197.0, YAW = (12 * Math.PI) / 180;
const D = 0.45, T = 0.16, FOOT = -3;
const A = 5.65, B = 2.0;

const lerp = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const v = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];

function face(k: Kit, m: Mat, pts: V3[], toward: V3, uv: (p: V3) => P2) {
  const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const d = (u[1] * w[2] - u[2] * w[1]) * toward[0] + (u[2] * w[0] - u[0] * w[2]) * toward[1] + (u[0] * w[1] - u[1] * w[0]) * toward[2];
  const q = d < 0 ? [...pts].reverse() : pts;
  k.poly(m, q, q.map(uv));
}

function soften(k: Kit, from: number, keep: number) {
  const nor = k.buf.nor;
  for (let i = from * 3; i < nor.length; i += 3) {
    const x = nor[i] * keep, y = Math.max(0, nor[i + 1]) * keep + 1, z = nor[i + 2] * keep, l = Math.hypot(x, y, z);
    nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l;
  }
}

function boards(k: Kit, m: Mat, p: XZ, q: XZ, b0: number, b1: number, t0: number, t1: number, out: V3) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l;
  face(k, m, [v(p, b0), v(q, b1), v(q, t1), v(p, t0)], out, (c) => [c[1] / 1.6, (c[0] * dx + c[2] * dz) / 3]);
}

function courses(k: Kit, p: XZ, q: XZ, t0: number, t1: number, n: number, out: V3, gap = 0.17) {
  if (!k.hi) return;
  const l = Math.hypot(out[0], out[2]) || 1, o = (c: XZ): XZ => [c[0] + (out[0] / l) * 0.008, c[1] + (out[2] / l) * 0.008];
  const a = o(p), b = o(q);
  for (let i = 1; i <= n; i++) {
    const y0 = t0 - i * gap, y1 = t1 - i * gap;
    k.polyTo(joint, [v(a, y0 - 0.012), v(b, y1 - 0.012), v(b, y1 + 0.012), v(a, y0 + 0.012)], out);
  }
}

function clump(k: Kit, p: XZ, y: number, r: number, bloom?: Mat) {
  const [x, z] = p, from = k.buf.count, spin = k.rnd() * 6.283;
  const at = (a: number, d: number, h: number, s = 0): V3 => [x + Math.cos(a) * d - Math.sin(a) * s, y + h, z + Math.sin(a) * d + Math.cos(a) * s];
  const n = 24;
  for (let i = 0; i < n; i++) {
    const f = i / n, a = spin + i * 2.4, d = r * (1.15 - 0.6 * f) * (0.85 + 0.3 * k.rnd()), h = r * (0.45 + 0.75 * f), w = r * 0.2;
    const m = greens[i % 4], o: V3 = [Math.cos(a), 1, Math.sin(a)], mid = at(a, d * 0.6, h);
    k.polyTo(m, [at(a, 0.02, 0), at(a, d * 0.55, h * 0.85, w), at(a, d, h * 0.8), at(a, d * 0.55, h * 0.85, -w)], o);
    if (bloom && i > 6 && i % 2) {
      const c: V3 = [mid[0], mid[1] + 0.03, mid[2]], e = 0.06;
      k.polyTo(bloom, [[c[0] - e, c[1], c[2]], [c[0], c[1] + 0.02, c[2] - e], [c[0] + e, c[1], c[2]], [c[0], c[1] - 0.02, c[2] + e]], UP);
    }
  }
  soften(k, from, 0.5);
}

class Wing {
  readonly s: number; readonly peak: number; readonly R: number; readonly pitch: number;
  constructor(s: number, peak: number, eave: number, R: number) { this.s = s; this.peak = peak; this.R = R; this.pitch = (peak - eave) / R; }
  p(x: number, z: number): XZ { return [this.s * (x - A), this.s * (z - B)]; }
  arc(a: number, r: number): XZ { return this.p(Math.sin(a) * r, -Math.cos(a) * r); }
  y(r: number) { return this.peak - this.pitch * r; }
  h(p: XZ) { return this.y(Math.hypot(Math.max(this.s * p[0] + A, 0), Math.max(-B - this.s * p[1], 0))); }
  dir(x: number, z: number): V3 { return [this.s * x, 0, this.s * z]; }
}

const NORTH = new Wing(1, 7.3, 3.4, 13.0);
const SOUTH = new Wing(-1, 7.6, 4.1, 12.3);
const VALLEY = (NORTH.peak - SOUTH.peak) / (NORTH.pitch + SOUTH.pitch) + (A * (SOUTH.pitch - NORTH.pitch)) / (NORTH.pitch + SOUTH.pitch);
const Q = Math.PI / 2;
const LIP = 0.7;

function fascia(k: Kit, a: V3, b: V3, out: V3) {
  k.polyTo(rim, [a, b, [b[0], b[1] - T, b[2]], [a[0], a[1] - T, a[2]]], out);
}

function rib(k: Kit, p: V3, q: V3) {
  const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
  const w = k.hi ? 0.055 : 0.11, sx = (-dz / l) * w, sz = (dx / l) * w, lift = k.hi ? 0.065 : 0.06;
  const o = (c: V3, f: number, dy: number): V3 => [c[0] + sx * f, c[1] + dy, c[2] + sz * f];
  const end = lift * 0.6;
  k.polyTo(seam, [o(p, -1.3, 0), o(q, -1.3, 0), o(q, 0, end), o(p, 0, lift)], UP);
  k.polyTo(seamDark, [o(p, 1.8, 0.004), o(q, 1.8, 0.004), o(q, 0, end), o(p, 0, lift)], UP);
  if (k.hi) k.polyTo(rim, [o(q, -1.3, 0), o(q, 1.8, 0), o(q, 0, end)], [dx, 0, dz]);
}

function patch(k: Kit, w: Wing, pts: XZ[], under = true) {
  const top = pts.map((p) => v(p, w.h(p)));
  k.polyTo(roof, top, UP);
  if (under && k.mid) k.polyTo(soffit, pts.map((p) => v(p, w.h(p) - T)), DOWN);
}

function cone(k: Kit, w: Wing, stop: number) {
  const n = k.pick(24, 12, 8), r0 = 0.6;
  const at = (i: number, r: number, dy = 0) => v(w.arc((i / n) * Q, r), w.y(r) + dy);
  const rows = (dy: number) => [w.R, r0].map((r) => Array.from({ length: n + 1 }, (_, i) => at(i, r, dy)));
  const top = rows(0), a = top[0][0], b = top[0][1], c = top[1][0];
  const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
  k.grid(roof, top, { flip: !up });
  if (k.mid) k.grid(soffit, rows(-T), { flip: up });
  for (let i = 0; i < n; i++) {
    const m = ((i + 0.5) / n) * Q;
    fascia(k, top[0][i], top[0][i + 1], w.dir(Math.sin(m), -Math.cos(m)));
    k.polyTo(roof, [v(w.p(0, 0), w.peak), top[1][i], top[1][i + 1]], UP);
  }
  const g0 = w.p(-LIP, -stop), g1 = w.p(-LIP, -w.R), g2 = w.p(0, -w.R), g3 = w.p(0, -stop);
  patch(k, w, [g0, g1, g2, g3]);
  fascia(k, v(g1, w.h(g1)), v(g2, w.h(g2)), w.dir(0, -1));
  fascia(k, v(g0, w.h(g0)), v(g1, w.h(g1)), w.dir(-1, 0));
  fascia(k, v(g0, w.h(g0)), v(g3, w.h(g3)), w.dir(0, 1));
  if (!k.mid) return;
  const ribs = k.hi ? 40 : 20;
  for (let i = 0; i < ribs; i++) {
    const ang = ((i + 0.5) / ribs) * Q, from = k.hi && i % 2 ? 6.5 : 1.2;
    rib(k, v(w.arc(ang, from), w.y(from)), v(w.arc(ang, w.R - 0.08), w.y(w.R - 0.08)));
  }
}

function shed(k: Kit, w: Wing, x0: number, x1: number, z0: number, z1: number) {
  patch(k, w, [w.p(x0, z0), w.p(x1, z0), w.p(x1, z1), w.p(x0, z1)]);
  if (!k.mid) return;
  const gap = k.hi ? 0.5 : 1.0;
  for (let z = (Math.floor(z0 / gap) + 0.5) * gap; z < z1; z += gap) {
    if (z < z0) continue;
    rib(k, v(w.p(x0, z), w.y(x0)), v(w.p(x1 - 0.08, z), w.y(x1 - 0.08)));
  }
}

function shedEdge(k: Kit, w: Wing, a: XZ, b: XZ, out: V3) {
  const p = w.p(...a), q = w.p(...b);
  fascia(k, v(p, w.h(p)), v(q, w.h(q)), w.dir(out[0], out[2]));
}

function edgeOf(a: XZ, b: XZ, inside: XZ) {
  const e = new Edge(a, b);
  return (inside[0] - a[0]) * e.nx + (inside[1] - a[1]) * e.nz > 0 ? new Edge(b, a) : e;
}

function siding(k: Kit, len: number, y0: number, ha: number, hb: number, m = lap) {
  if (!k.hi) return;
  const step = 0.2, top = Math.max(ha, hb);
  for (let y = Math.ceil(y0 / step) * step; y < top - 0.05; y += step) {
    let x0 = 0, x1 = len;
    const cut = ((y - ha) / (hb - ha || 1e-6)) * len;
    if (y > ha) x0 = cut;
    if (y > hb) x1 = cut;
    if (x1 - x0 > 0.1) k.panel(m, x0, y, x1, y + 0.025, 0.008);
  }
}

function run(k: Kit, a: XZ, b: XZ, inside: XZ, top: (p: XZ) => number, base = D + 0.75, floor = FOOT, shade = 1) {
  const e = edgeOf(a, b, inside), ha = top(e.a) - 0.06, hb = top(e.b) - 0.06;
  const g = Math.max(k.terrain(...e.a), k.terrain(...e.b));
  const skirt = Math.max(base, g + 0.35), face = shade < 1 ? tint(wall, shade) : wall;
  k.on(e, () => {
    if (k.mid) {
      k.panel(shade < 1 ? tint(block, shade) : block, 0, floor, e.len, skirt, 0.0);
      k.quad(face, [0, skirt, 0], [e.len, skirt, 0], [e.len, hb, 0], [0, ha, 0]);
      if (k.hi) k.box(trim, 0, skirt - 0.02, 0, e.len, skirt + 0.06, 0.035, 'newb');
      siding(k, e.len, skirt + 0.1, ha, hb);
    } else k.quad(face, [0, floor, 0], [e.len, floor, 0], [e.len, hb, 0], [0, ha, 0]);
  });
  return e;
}

function sashes(k: Kit, cx: number, y: number, n: number, w = 0.78, h = 1.4, lit = 0.8) {
  const W = n * w, x0 = cx - W / 2, x1 = cx + W / 2, y1 = y + h, d = 0.05;
  const g: Mat = { ...glass, glow: lit };
  if (k.lo) { k.panel(g, x0, y, x1, y1, 0.06); return; }
  k.panel(trim, x0 - 0.13, y - 0.12, x1 + 0.13, y1 + 0.13, 0.02);
  k.panel(white, x0 - 0.05, y - 0.05, x1 + 0.05, y1 + 0.05, 0.035);
  k.panel(g, x0, y, x1, y1, d);
  const mid = y + h / 2, z = d + 0.02;
  for (let i = 1; i < n; i++) k.panel(white, x0 + i * w - 0.06, y, x0 + i * w + 0.06, y1, z);
  k.panel(white, x0, mid - 0.035, x1, mid + 0.035, z + 0.005);
  if (!k.hi) return;
  k.box(trim, x0 - 0.16, y - 0.16, 0, x1 + 0.16, y - 0.1, 0.1, 'n');
  k.box(trim, x0 - 0.13, y1 + 0.08, 0, x1 + 0.13, y1 + 0.15, 0.07, 'n');
  for (let i = 0; i < n; i++) {
    const s = x0 + i * w;
    for (const f of [1, 2]) k.panel(white, s + (w * f) / 3 - 0.014, mid, s + (w * f) / 3 + 0.014, y1, z);
    k.panel(white, s, mid + h / 4 - 0.014, s + w, mid + h / 4 + 0.014, z + 0.003);
  }
}

function door(k: Kit, cx: number, y: number, w = 1.0, h = 2.15) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  if (k.lo) { k.panel(green, x0, y, x1, y + h, 0.06); return; }
  k.panel(white, x0 - 0.1, y, x1 + 0.1, y + h + 0.1, 0.03);
  k.panel(green, x0, y, x1, y + h, 0.05);
  k.panel({ ...glass, glow: 1 }, x0 + 0.2, y + 1.25, x1 - 0.2, y + 1.9, 0.07);
  if (!k.hi) return;
  k.panel(green, cx - 0.02, y + 1.25, cx + 0.02, y + 1.9, 0.085);
  k.panel(green, x0 + 0.2, y + 1.56, x1 - 0.2, y + 1.6, 0.088);
  k.panel(tint(green, 0.8), x0 + 0.2, y + 0.25, x1 - 0.2, y + 0.95, 0.065);
  k.cbox(M.steel, x1 - 0.12, y + 1.0, 0.09, 0.05, 0.12, 0.08, 'n');
}

function posts(k: Kit, p: XZ, top: number, ax: number, az: number, foot = D) {
  if (k.lo) return;
  k.at(p[0], 0, p[1], Math.atan2(-az, ax), () => {
    if (k.hi) for (const o of [-0.14, 0.14]) k.cbox(post, o, foot, 0, 0.1, top - foot, 0.1, 'tb');
    else k.cbox(post, 0, foot, 0, 0.3, top - foot, 0.12, 'tb');
  });
}

function chimney(k: Kit, r: XZ[], y0: number, top: number) {
  if (y0 > 0) k.cap(soffit, r, y0, true);
  for (const e of edgesOf(r)) k.on(e, () => {
    k.panel(stack, 0, y0, e.len, top, 0);
    siding(k, e.len, y0 + 0.6, top, top, tint(lap, 0.9));
    if (k.hi) for (const x of [0, e.len - 0.1]) k.panel(wall, x, y0, x + 0.1, top, 0.015);
  });
  const o = offset(r, 0.04);
  k.prism(cap, o, top, top + 0.24, tint(cap, 1.08), k.mid);
}

function picnic(k: Kit, p: XZ, yaw: number, y: number, tilt: number) {
  k.at(p[0], y, p[1], yaw, () => k.rotX(tilt, () => k.at(0, 0, 0, 0, () => {
    k.box(table, -0.8, 0.7, -0.4, 0.8, 0.76, 0.4, k.hi ? '' : 'nsew');
    for (const s of [-1, 1]) k.box(table, -0.8, 0.42, s * 0.62 - 0.14, 0.8, 0.47, s * 0.62 + 0.14, k.hi ? '' : 'nsewb');
    if (k.hi) for (const x of [-0.55, 0.55]) {
      k.beam(M.iron, [x, 0, -0.6], [x, 0.7, -0.25], 0.05);
      k.beam(M.iron, [x, 0, 0.6], [x, 0.7, 0.25], 0.05);
      k.box(M.iron, x - 0.03, 0.37, -0.7, x + 0.03, 0.42, 0.7, 'tb');
    } else for (const x of [-0.55, 0.55]) k.box(M.iron, x - 0.04, 0, -0.3, x + 0.04, 0.7, 0.3, 'tb');
  }, [1.15, 1.05, 1.1])));
}

const nh = (p: XZ) => NORTH.h(p), sh = (p: XZ) => SOUTH.h(p);

function build(k: Kit) {
  const SPLIT = -1.7, CH = 0.4, PORCH = 8.8, ECH = 5.85, WCH = -6.1;
  cone(k, NORTH, 3.6);
  cone(k, SOUTH, 2.8);
  const nEnd = PORCH + B, nVal = VALLEY + A, nCh = ECH - 0.3 + A, nSplit = SPLIT + B, nMid = CH + 0.5 + B;
  shed(k, NORTH, 0, NORTH.R, 0, nSplit);
  shed(k, NORTH, nVal, NORTH.R, nSplit, nMid);
  shed(k, NORTH, nCh, NORTH.R, nMid, nEnd);
  shedEdge(k, NORTH, [NORTH.R, 0], [NORTH.R, nEnd], [1, 0, 0]);
  shedEdge(k, NORTH, [nCh, nEnd], [NORTH.R, nEnd], [0, 0, 1]);
  shedEdge(k, NORTH, [0, nSplit], [nVal, nSplit], [0, 0, 1]);
  shedEdge(k, NORTH, [nVal, nMid], [nCh, nMid], [0, 0, 1]);
  const sVal = A - VALLEY, sSplit = B - SPLIT;
  shed(k, SOUTH, 0, SOUTH.R, 0, B - (CH + 0.9));
  shed(k, SOUTH, sVal, SOUTH.R, B - (CH + 0.9), sSplit);
  shedEdge(k, SOUTH, [SOUTH.R, 0], [SOUTH.R, sSplit], [1, 0, 0]);
  shedEdge(k, SOUTH, [sVal, sSplit], [SOUTH.R, sSplit], [0, 0, 1]);
  const j0: XZ = [VALLEY, CH + 0.9], j1: XZ = [1.6, CH + 0.9];
  k.polyTo(wall, [v(j0, nh(j0) - 0.2), v(j1, nh(j1) - 0.2), v(j1, sh(j1)), v(j0, sh(j0))], [0, 0, -1]);

  const bays = 5, RW = 10.4, hallIn = NORTH.p(3, -3), WX = WCH + 0.2;
  const hall = Array.from({ length: bays + 1 }, (_, i) => NORTH.arc((i / bays) * Q * 0.9, RW));
  hall[0] = [WX, hall[0][1]];
  const FX = 5.2, GX = 6.0, inS: XZ = [1, 5], nookIn: XZ = [2.0, -2.6], jamb: XZ = [FX, -1.6];
  hall[bays] = jamb;
  hall.splice(bays, 0, nookIn);
  const groups = [3, 4, 3, 4];
  for (let i = 0; i < bays - 1; i++) {
    const e = run(k, hall[i], hall[i + 1], hallIn, nh);
    k.on(e, () => sashes(k, e.len / 2, D + 0.95, groups[i], 0.64, 1.4, i % 2 ? 0.65 : 0.95));
  }
  run(k, hall[bays - 1], nookIn, hallIn, nh, D + 0.75, FOOT, 0.72);
  run(k, nookIn, jamb, [3, 0], nh, D + 0.75, FOOT, 0.8);
  const west = run(k, hall[0], [WX, -5.7], hallIn, nh);
  k.on(west, () => {
    const u = west.len - 0.9, g = k.terrain(u, 0.5);
    door(k, u, g, 1.0);
    if (k.mid) k.box(M.concrete, u - 0.8, FOOT, 0, u + 0.8, g + 0.08, 0.9);
    sashes(k, 2.4, Math.max(D + 1.2, k.terrain(2.4, 0.5) + 1.0), 2, 0.7, 1.25, 0.5);
  });

  const front = run(k, jamb, [FX, 4.9], inS, nh);
  k.on(front, () => {
    const u = (z: number) => 4.9 - z;
    door(k, u(-0.75), D, 1.0);
    sashes(k, u(0.6), D + 1.25, 1, 0.6, 0.95, 0.9);
    sashes(k, u(3.3), D + 1.15, 2, 0.85, 0.95, 0.7);
    if (k.mid) k.relief(white, u(2.0) - 0.25, D + 1.35, u(2.0) + 0.25, D + 2.05, 0.15);
    if (k.hi) {
      k.relief(M.lamp, u(0.0) - 0.1, D + 2.4, u(0.0) + 0.1, D + 2.52, 0.1);
      for (const x of [u(-0.75) - 0.6, u(-0.75) + 0.5]) k.box(white, x, D, 0, x + 0.1, D + 2.25, 0.1, 'nb');
    }
    k.light([u(0), D + 2.4, 1.6]);
  });
  run(k, [FX, 4.9], [GX, 4.9], [5.6, 5.5], sh);
  run(k, [GX, 4.9], [GX, 5.9], inS, sh);
  run(k, [4.6, 5.9], [GX, 5.9], [5, 5.2], sh);
  const nook = run(k, [4.6, 5.9], [4.6, 8.3], inS, sh);
  k.on(nook, () => {
    door(k, 1.2, D, 0.95);
    if (k.hi) k.relief(M.lamp, 1.75, D + 2.2, 1.95, D + 2.32, 0.1);
  });
  run(k, [4.6, 8.3], [GX, 8.3], [5, 10], sh);
  if (k.mid) k.cap(soffit, [[4.6, 5.9], [GX, 5.9], [GX, 8.3], [4.6, 8.3]], D + 2.8, true);
  k.on(new Edge([GX, 8.3], [GX, 5.9]), () => {
    const ha = sh([GX, 8.3]) - 0.06, hb = sh([GX, 5.9]) - 0.06;
    k.quad(wall, [0, D + 2.8, 0], [2.4, D + 2.8, 0], [2.4, hb, 0], [0, ha, 0]);
    siding(k, 2.4, D + 2.85, ha, hb);
  });

  const SW = 11.6, sb = 6;
  const back = Array.from({ length: sb + 1 }, (_, i) => SOUTH.arc((i / sb) * Q, SW));
  back[0] = [GX, back[0][1]];
  const gable = run(k, [GX, 8.3], back[0], inS, sh);
  k.on(gable, () => sashes(k, gable.len / 2 - 0.2, D + 1.05, 3, 0.8, 1.35, 0.8));
  for (let i = 0; i < sb; i++) run(k, back[i], back[i + 1], inS, sh);
  const tail: XZ = [back[sb][0], SPLIT + 0.4];
  run(k, back[sb], tail, inS, sh);
  run(k, tail, [WCH, SPLIT + 0.4], inS, sh);

  chimney(k, [[1.4, CH], [ECH, CH], [ECH, 4.9], [4.75, 4.9], [4.75, CH + 1.1], [1.4, CH + 1.1]], 3.7, 8.6);
  chimney(k, [[WCH, -5.7], [WCH + 1.1, -5.7], [WCH + 1.1, -2.6], [-2.6, -2.6], [-2.6, SPLIT + 0.4], [WCH, SPLIT + 0.4]], FOOT, 8.5);
  if (k.mid) {
    const vp = SOUTH.arc(0.55, 5.5), vy = sh(vp);
    k.cyl(roof, vp[0], vy - 0.3, vp[1], 0.38, 1.1, 12, 0.45);
    if (k.hi) { k.cyl(seam, vp[0], vy + 0.8, vp[1], 0.5, 0.08, 12); const pp = SOUTH.arc(0.95, 8); k.cyl(white, pp[0], sh(pp) - 0.1, pp[1], 0.06, 0.5, 6); }
  }

  k.solidPrism([[WCH, -5.7], [WX, -5.7], ...hall, [FX, 4.9], [GX, 4.9], [GX, 5.9], [4.6, 5.9], [4.6, 8.3], [GX, 8.3], ...back, tail, [WCH, SPLIT + 0.4]], FOOT, 3.6);

  const PR = NORTH.R - 0.45, ang = (i: number) => ((i + 0.4) / 6.4) * Q - (i === 6 ? 0.1 : 0), ring = Array.from({ length: 7 }, (_, i) => NORTH.arc(ang(i), PR));
  ring.forEach((p, i) => {
    const a = ang(i);
    posts(k, p, NORTH.y(PR) - 0.1, Math.cos(a), Math.sin(a), k.terrain(...p) - 0.3);
    if (k.mid && i) k.beam(post, v(ring[i - 1], NORTH.y(PR) - 0.28), v(p, NORTH.y(PR) - 0.28), 0.12, 0.26);
  });
  const px = NORTH.p(PR, 0)[0], py = NORTH.y(PR);
  for (const z of [1.9, 5.0, 8.5]) posts(k, [px, z], py - 0.1, 0, 1);
  if (k.mid) { k.beam(post, v(ring[6], py - 0.28), [px, py - 0.28, -B], 0.12, 0.26); k.beam(post, [px, py - 0.28, -B], [px, py - 0.28, 8.7], 0.12, 0.26); }
  if (k.hi) {
    k.beam(rim, [GX + 0.08, D, 5.75], [GX + 0.08, py, 5.75], 0.09);
    for (const i of [1, 3, 5]) { const p = NORTH.arc(((i + 0.9) / 6.4) * Q, 11.4); k.cbox(M.lamp, p[0], NORTH.y(11.4) - T - 0.06, p[1], 0.3, 0.06, 0.3, 't'); }
  }
  const lp = NORTH.arc(0.8, 11.5);
  k.light([lp[0], D + 2.6, lp[1]], 0xffc98a, 0.8, 12);

  const side = (m: Mat, p: XZ, q: XZ, y0: number, y1: number, o: V3, y2 = y1) => boards(k, m, p, q, y0, y0, y1, y2, o);
  const block4 = (x0: number, z0: number, x1: number, z1: number, y: number, skip: string, lines = 0) => {
    const c: XZ[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    face(k, deck, c.map((p) => v(p, y)), UP, (p) => [p[0] / 2, p[2] / 2]);
    ([['n', 0, 1, [0, 0, -1]], ['e', 1, 2, [1, 0, 0]], ['s', 2, 3, [0, 0, 1]], ['w', 3, 0, [-1, 0, 0]]] as [string, number, number, V3][]).forEach(([n, i, j, o]) => {
      if (skip.includes(n)) return;
      side(timberDark, c[i], c[j], FOOT, y, o);
      courses(k, c[i], c[j], y, y, lines, o);
    });
  };

  const WX0 = 4.4, WX1 = 7.75, WZ0 = -1.6, WZ1 = 9.0, TREAD = 0.3;
  block4(WX0, WZ0, WX1, WZ1, D, 'w');
  courses(k, [WX0, WZ1], [WX1, WZ1], D, D, 2, [0, 0, 1]);
  k.solid(WX0, FOOT, WZ0, WX1, D, WZ1);
  const ground = k.terrain(WX1 + 1.2, 3), rise = Math.max(0.3, D - ground), steps = Math.max(2, Math.round(rise / 0.18)), RISE = rise / steps;
  for (let t = 1; t < steps; t++) block4(WX1 + (t - 1) * TREAD, WZ0, WX1 + t * TREAD, WZ1, D - t * RISE, 'w', 1);
  const WX2 = WX1 + (steps - 1) * TREAD + TREAD;
  k.solidQuad([WX1, D, WZ0], [WX1, D, WZ1], [WX2, D - rise - 0.05, WZ1], [WX2, D - rise - 0.05, WZ0]);

  const N = 12, R0 = RW - 0.4, R1 = RW;
  const A0 = 0.12, A1 = Q * 0.94;
  const angAt = (i: number) => A0 + ((A1 - A0) * i) / N;
  const reach = (i: number) => NORTH.R + 0.5 + 3.0 * Math.sin(Math.PI * Math.min(1, (i / N) * 0.72 + 0.12)) ** 1.2;
  const spokes: { a: XZ; b: XZ; r: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const a = angAt(i), r = reach(i);
    spokes.push({ a: NORTH.arc(a, i > N * 0.72 ? 7.4 : R0), b: NORTH.arc(a, r), r });
  }
  const edgeX = spokes[N].b[0] + 0.15;
  spokes.push({ a: [1.8, WZ0], b: [edgeX, WZ0], r: edgeX + A });
  const last = spokes.length - 1;
  const rad = (p: XZ) => Math.hypot(p[0] + A, Math.min(0, p[1] + B));
  const hi = spokes.map((s, i) => Math.max(...[-1, 0, 1].map((d) => k.terrain(...NORTH.arc(angAt(Math.min(N, i)) + d * 0.06, R1)))) + 0.1);
  const fall = (i: number) => 0.03 + 0.1 * Math.min(1, Math.max(0, (i - 6) / 6));
  const lo = spokes.map((s, i) => Math.max(k.terrain(...s.b) + 0.22, hi[i] - fall(i) * (s.r - R1)));
  const smooth = (ys: number[]) => ys.map((y, i) => Math.max(y - 0.03, (ys[Math.max(0, i - 1)] + 2 * y + ys[Math.min(last, i + 1)]) / 4));
  const top = smooth(hi), low = smooth(lo);
  const level = (i: number, r: number) => top[i] + ((low[i] - top[i]) * (r - R1)) / (spokes[i].r - R1);
  const surf = (i: number, p: XZ) => Math.max(level(i, rad(p)), k.terrain(...p) + 0.07);
  const levelAt = (a: number, r: number) => {
    const f = Math.min(N - 1e-6, Math.max(0, ((a - A0) / (A1 - A0)) * N)), i = Math.floor(f);
    return level(i, r) + (level(i + 1, r) - level(i, r)) * (f - i);
  };
  const ROWS = 5;
  const mesh = spokes.map((s, i) => Array.from({ length: ROWS + 1 }, (_, j) => { const p = lerp(s.a, s.b, j / ROWS); return v(p, surf(i, p)); }));
  const outDir = (i: number): XZ => {
    if (i === last) return [1, 0];
    const a = angAt(i); return [Math.sin(a), -Math.cos(a)];
  };
  const off = (i: number, d: number): XZ => { const o = outDir(i), p = spokes[i].b; return [p[0] + o[0] * d, p[1] + o[1] * d]; };
  const dirOut = (i: number): V3 => { const o = outDir(i); return [o[0], 0, o[1]]; };
  const along = (i: number, j: number): V3 => [spokes[j].b[0] - spokes[i].b[0], 0, spokes[j].b[1] - spokes[i].b[1]];
  const edgeY = mesh.map((m) => m[ROWS][1]);
  const P0 = 2, P1 = N - 1, TIERS = 3;
  const build3 = (i: number) => Math.min(1, Math.max(0, (P1 - i) / 4)) * Math.min(1, Math.max(0, (i - 0.5) / 2.5));
  const tread = (i: number) => 0.4 + 0.08 * build3(i);
  const reachOut = (i: number) => tread(i) * (1 + (TIERS - 1) * build3(i));
  const footY = spokes.map((_, i) => Math.min(edgeY[i] - 0.05, k.terrain(...off(i, reachOut(i) + 0.3))));
  const tierY = (i: number, t: number) => {
    const n = 1 + (TIERS - 1) * build3(i), base = Math.min(edgeY[i] - 0.06, Math.max(...[0.2, 0.5, 1].map((f) => k.terrain(...off(i, reachOut(i) * f)))) + 0.14);
    return edgeY[i] - ((edgeY[i] - base) * Math.min(t, n)) / n;
  };
  const tierD = (i: number, t: number) => (t === 0 ? 0 : tread(i) * (1 + (t - 1) * build3(i)));
  const bedY = (i: number) => edgeY[i] + 0.24 + 0.16 * build3(i);
  const flat = (p: V3): P2 => [p[0] / 6, p[2] / 6];
  for (let i = 0; i < last; i++) {
    for (let j = 0; j < ROWS; j++) {
      const q: [V3, V3, V3, V3] = [mesh[i][j], mesh[i + 1][j], mesh[i + 1][j + 1], mesh[i][j + 1]];
      face(k, paving, q, UP, flat);
      k.solidQuad(...q);
    }
    const E = spokes[i].b, S = spokes[i + 1].b, o = dirOut(i);
    k.solidQuad(v(E, edgeY[i]), v(S, edgeY[i + 1]), v(off(i + 1, reachOut(i + 1) + 0.5), footY[i + 1] - 0.08), v(off(i, reachOut(i) + 0.5), footY[i] - 0.08));
    if (k.lo) { side(timber, E, S, FOOT, edgeY[i], o, edgeY[i + 1]); continue; }
    const bed = i >= P0 && i < P1, t0 = bed ? bedY(i) : edgeY[i], t1 = bed ? bedY(i + 1) : edgeY[i + 1];
    boards(k, timberDark, E, S, tierY(i, 1), tierY(i + 1, 1), t0, t1, o);
    courses(k, E, S, t0, t1, Math.floor(Math.min(t0 - tierY(i, 1), t1 - tierY(i + 1, 1)) / 0.17 - 0.3), o);
    for (let t = 1; t <= TIERS; t++) {
      if (t > 1 && !build3(i) && !build3(i + 1)) break;
      const a = off(i, tierD(i, t - 1)), b = off(i + 1, tierD(i + 1, t - 1)), c = off(i + 1, tierD(i + 1, t)), d = off(i, tierD(i, t));
      const y0 = tierY(i, t), y1 = tierY(i + 1, t), end = t === TIERS || (!build3(i) && !build3(i + 1));
      face(k, timber, [v(a, y0), v(b, y1), v(c, y1), v(d, y0)], UP, (p) => [(Math.hypot(p[0] + A, p[2] + B)) / 1.6, (Math.atan2(p[0] + A, -(p[2] + B)) * 17) / 3]);
      if (k.hi && tierD(i, t) - tierD(i, t - 1) > 0.3 && tierD(i + 1, t) - tierD(i + 1, t - 1) > 0.3) {
        const m0 = (tierD(i, t) + tierD(i, t - 1)) / 2, m1 = (tierD(i + 1, t) + tierD(i + 1, t - 1)) / 2;
        k.polyTo(joint, [v(off(i, m0 - 0.01), y0 + 0.008), v(off(i + 1, m1 - 0.01), y1 + 0.008), v(off(i + 1, m1 + 0.01), y1 + 0.008), v(off(i, m0 + 0.01), y0 + 0.008)], UP);
      }
      const u0 = end ? FOOT : tierY(i, t + 1), u1 = end ? FOOT : tierY(i + 1, t + 1);
      boards(k, timberDark, d, c, u0, u1, y0, y1, o);
      courses(k, d, c, y0, y1, Math.floor(Math.min(y0 - (end ? footY[i] : u0), y1 - (end ? footY[i + 1] : u1)) / 0.17 - 0.3), o);
    }
  }
  for (const [i, o] of [[0, along(1, 0)], [last, [0, 0, 1]]] as [number, V3][]) {
    for (let j = 0; j < ROWS; j++) {
      const p = mesh[i][j], q = mesh[i][j + 1];
      side(timberDark, [p[0], p[2]], [q[0], q[2]], FOOT, p[1], o, q[1]);
    }
    if (k.mid) side(timberDark, spokes[i].b, off(i, tierD(i, 1)), FOOT, tierY(i, 1), o);
  }
  const drop = Math.max(0.2, D - surf(last, [6.6, WZ0]));
  for (let t = 1; t < 3; t++) block4(FX + 0.4, WZ0 - t * TREAD, WX1, WZ0 - (t - 1) * TREAD, D - (t * drop) / 3, 's');
  k.solidQuad([FX, D, WZ0], [WX1, D, WZ0], [WX1, surf(last, [WX1, WZ0]) - 0.05, WZ0 - 1.1], [FX, surf(last, [FX, WZ0]) - 0.05, WZ0 - 1.1]);

  if (k.mid) for (let i = P0; i < P1; i++) {
    const a = off(i, -0.5), b = off(i + 1, -0.5), c = spokes[i + 1].b, e = spokes[i].b, h0 = bedY(i), h1 = bedY(i + 1), o = dirOut(i), back: V3 = [-o[0], 0, -o[2]];
    boards(k, timber, a, b, edgeY[i] - 0.1, edgeY[i + 1] - 0.1, h0, h1, back);
    courses(k, a, b, h0, h1, 1, back);
    if (i === P0) side(timber, a, e, edgeY[i] - 0.1, h0, along(i + 1, i));
    if (i === P1 - 1) side(timber, b, c, edgeY[i + 1] - 0.1, h1, along(i, i + 1));
    const strip = (m: Mat, d0: number, d1: number, dy = 0) => k.polyTo(m, [v(off(i, d0), h0 + dy), v(off(i + 1, d0), h1 + dy), v(off(i + 1, d1), h1 + dy), v(off(i, d1), h0 + dy)], UP);
    if (!k.hi) {
      strip(greens[0], -0.5, 0);
      for (const f of [0.25, 0.75]) {
        const m = lerp(off(i, -0.25), off(i + 1, -0.25), f);
        k.lathe(f < 0.5 ? greens[1] : blooms[i % 5], m[0], h0 + (h1 - h0) * f, m[1], [[0.24, 0], [0, 0.24]], 5);
      }
      continue;
    }
    strip(timber, -0.5, -0.4); strip(soil, -0.4, -0.1); strip(timber, -0.1, 0);
    for (let j = 0; j < 6; j++) {
      const f = (j + 0.3 + 0.4 * k.rnd()) / 6, m = lerp(off(i, -0.25), off(i + 1, -0.25), f);
      clump(k, m, h0 + (h1 - h0) * f - 0.02, 0.24 + 0.08 * k.rnd(), (i + j) % 2 ? blooms[(i * 2 + (j >> 1)) % 5] : undefined);
    }
  }
  if (k.mid) for (const t of [0.38, 0.52, 0.66, 0.8]) {
    const a = t * Q, r = NORTH.R + 1.55, y = levelAt(a, r);
    picnic(k, NORTH.arc(a, r), -a, y, -Math.atan((levelAt(a, r - 1) - levelAt(a, r + 1)) / 2));
  }
}

export default {
  key: 'lake_house', name: 'Lake House', ref: [1445.2, -1210.5, 1463.1, -1184.4], match: /(?!)/, ids: ['osm:way/965291979'],
  height: 3.4, ownCollision: true, view: [1, 0.3],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, wall, 3.2, roof); k.solidPrism(s.poly, -3, 3.2); return; }
    for (const d of s.doors) d.done = true;
    k.at(CX, -0.25, CZ, YAW, () => build(k));
  },
} satisfies Model;
