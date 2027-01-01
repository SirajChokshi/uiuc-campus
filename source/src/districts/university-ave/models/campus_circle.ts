import type { Polygon, XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { glazedDoor } from './_common.ts';

const grey = mat('plain', 0xa3adb6, { r: 0.7 });
const batten = tint(grey, 1.07);
const pale = mat('plain', 0xdcdedc, { r: 0.7 });
const blue = mat('plain', 0x3f5373, { r: 0.6 });
const navy = mat('plain', 0x22325a, { r: 0.6 });
const slate = mat('plain', 0x4a5260, { r: 0.6 });
const taupe = mat('plain', 0x6f6b66, { r: 0.75 });
const silver = mat('plain', 0xa2aab2, { r: 0.5 });
const frost = mat('plain', 0xb9c0c5, { r: 0.5 });
const brick = mat('brick', 0x8c4c3a);
const red = mat('plain', 0x7d3a30, { r: 0.75 });
const dark = mat('plain', 0x2a2d32, { r: 0.5 });
const steel = mat('plain', 0x5d636a, { r: 0.45, m: 0.3 });
const mullion = mat('plain', 0x6f7880, { r: 0.5 });
const white = mat('plain', 0xe8e9e6, { r: 0.6 });
const glass = mat('glass', 0x55676f);
const skyGlass = mat('glass', 0x7f9aa6);
const deck = mat('concrete', 0xdde0e2);
const lining = mat('concrete', 0x8d8f92);
const soffit = mat('plain', 0xd9d8d3, { r: 0.5, glow: 0.3 });
const terrace = mat('pavers', 0xb4b0a8);

const G = 4.0, S = 3.25, TOP = G + 4 * S, LOW = 10.2;
const CUT = 434.5, AX = 446.5, HALF = 4.6;
const floorY = (f: number) => (f ? G + (f - 1) * S : 0);

const GATES = [
  { x0: AX - HALF, x1: AX + HALF, z0: -1023.6, z1: -1006, h: G },
  { x0: 443.1, x1: 448.5, z0: -1056.7, z1: -1046.3, h: G },
  { x0: 429.9, x1: 435.4, z0: -1056.6, z1: -1046.3, h: G },
];
type Gate = (typeof GATES)[number];
const at3 = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const solidWall = (k: Kit, e: Edge, a: number, b: number, y0: number, y1: number, d = 0) =>
  k.solidQuad(at3(e.at(a, d), y0), at3(e.at(b, d), y0), at3(e.at(b, d), y1), at3(e.at(a, d), y1));

interface Win { frame?: Mat; glass?: Mat; cols?: number; split?: number; transom?: boolean; cross?: boolean; lit?: number; d?: number; border?: number; deep?: boolean; cheap?: boolean }

function win(k: Kit, cx: number, y: number, w: number, h: number, o: Win = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, d = (o.d ?? 0) + 0.05, fr = o.frame ?? white, b = o.border ?? 0.08, t = 0.035;
  if (k.mid && b > 0 && (k.hi || !o.cheap)) k.panel(fr, x0 - b, y - b, x1 + b, y1 + b, d - 0.025);
  k.panel(k.glassFor({ glass: o.glass ?? glass, lit: o.lit ?? 0.45 }), x0, y, x1, y1, d);
  if (!k.hi) return;
  const z = d + 0.02, cols = o.cols ?? 1;
  for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; k.panel(fr, x - 0.07, y, x + 0.07, y1, z); }
  if (o.split !== undefined) { const x = x0 + w * o.split; k.panel(mullion, x - 0.025, y, x + 0.025, y1, z); }
  if (o.transom) k.panel(o.split !== undefined ? mullion : fr, x0, y1 - 0.48, x1, y1 - 0.42, z + 0.005);
  if (o.cross) k.panel(fr, x0, y + h / 2 - t, x1, y + h / 2 + t, z + 0.005);
  if (o.deep) {
    const r = z + 0.1;
    k.box(fr, x0 - b, y - b, d - 0.03, x0, y1 + b, r, 'nbtw');
    k.box(fr, x1, y - b, d - 0.03, x1 + b, y1 + b, r, 'nbte');
    k.box(fr, x0 - b, y - b, d - 0.03, x1 + b, y, r + 0.03, 'n');
    k.box(fr, x0, y1, d - 0.03, x1, y1 + b, r, 'ntew');
  }
}

function run(k: Kit, cx: number, n: number, pitch: number, w: number, h: number, f0: number, f1: number, o: Win = {}, sill = 0.75) {
  if (k.lo) {
    const y0 = floorY(f0) + (f0 ? 0 : 0.4), r = f1 - f0 + 1, y1 = floorY(f1) + S, a = cx - pitch / 2, b = a + n * pitch;
    k.panel({ s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.6 }, a, y0, b, y1, (o.d ?? 0) + 0.08, [[0, 0], [n, 0], [n, r], [0, r]]);
    return;
  }
  for (let i = 0; i < n; i++) for (let f = f0; f <= f1; f++) win(k, cx + i * pitch, floorY(f) + sill, w, h, { cheap: true, ...o });
}
const stack = (k: Kit, cx: number, w: number, h: number, f0: number, f1: number, o: Win = {}) => run(k, cx, 1, w / 0.44, w, h, f0, f1, o);

function vent(k: Kit, cx: number, y: number, d = 0) {
  if (!k.hi) return;
  k.panel(dark, cx - 0.35, y, cx + 0.35, y + 0.6, d + 0.03);
  k.panel(steel, cx - 0.35, y + 0.4, cx + 0.35, y + 0.46, d + 0.04);
}

function joints(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, d: number, dx = 1.5, dy = 1.6) {
  if (!k.hi) return;
  const j = tint(m, 0.82), n = Math.max(1, Math.round((x1 - x0) / dx)), r = Math.max(1, Math.round((y1 - y0) / dy));
  for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; k.panel(j, x - 0.02, y0, x + 0.02, y1, d + 0.012); }
  for (let i = 1; i < r; i++) { const y = y0 + ((y1 - y0) * i) / r; k.panel(j, x0, y - 0.02, x1, y + 0.02, d + 0.014); }
}

function lap(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, d: number) {
  if (!k.hi) { k.panel(m, x0, y0, x1, y1, d); return; }
  const uv = (x: number, y: number): P2 => [y * 0.55, x * 0.12];
  k.panel({ s: 'metal', c: m.c, r: 0.8, m: 0 }, x0, y0, x1, y1, d, [uv(x0, y0), uv(x1, y0), uv(x1, y1), uv(x0, y1)]);
}

function cuts(e: Edge): [number, number][] {
  if (Math.abs(e.nz) < 0.9) return [];
  const out: [number, number][] = [];
  for (const g of GATES) {
    const z = e.mid[1];
    if (z < g.z0 - 0.6 || z > g.z1 + 0.6) continue;
    const a = e.u(g.x0, z), b = e.u(g.x1, z), lo = Math.max(0, Math.min(a, b)), hi = Math.min(e.len, Math.max(a, b));
    if (hi - lo > 0.05) out.push([lo, hi]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}
function spans(e: Edge): [number, number][] {
  const out: [number, number][] = [];
  let u = 0;
  for (const [a, b] of cuts(e)) { if (a > u + 0.05) out.push([u, a]); u = b; }
  if (e.len > u + 0.05) out.push([u, e.len]);
  return out;
}

const CAPY = TOP + 0.1, CROWN = TOP + 1.0;

function cornice(k: Kit, a: number, b: number, d: number) {
  if (!k.hi) { k.box(white, a - 0.3, CAPY - 0.2, 0, b + 0.3, CROWN, d + 0.45, 'n'); return; }
  k.box(white, a - 0.1, CAPY - 0.35, 0, b + 0.1, CAPY, d + 0.1, 'nt');
  const ring = (o: number, y: number): V3[] => [[a - o, y, 0], [a - o, y, d + o], [b + o, y, d + o], [b + o, y, 0]];
  const lo = ring(0.12, CAPY), hi = ring(0.55, CAPY + 0.6);
  for (let i = 0; i < 3; i++) k.quad(tint(white, 0.93), lo[i], lo[i + 1], hi[i + 1], hi[i]);
  k.box(white, a - 0.6, CAPY + 0.6, 0, b + 0.6, CROWN, d + 0.6, 'n', deck);
}

function header(k: Kit, x: number, w: number, d: number) {
  if (!k.hi) return;
  const y = floorY(4) + 2.6;
  k.panel(tint(pale, 0.8), x - w / 2 - 0.1, y, x + w / 2 + 0.1, y + 0.55, d + 0.02);
  k.panel(white, x - w / 2, y + 0.08, x + w / 2, y + 0.47, d + 0.035);
}

function battens(k: Kit, a: number, b: number, d: number, xs: number[] = []) {
  if (!k.hi) return;
  for (let f = 1; f < 4; f++) for (const y of [floorY(f) + 0.55, floorY(f) - 0.6]) k.panel(batten, a, y, b, y + 0.12, d + 0.012);
  k.panel(batten, a, 0.55, b, 0.67, d + 0.012);
  for (const x of [a + 0.07, ...xs, b - 0.07]) k.panel(batten, x - 0.07, 0, x + 0.07, floorY(4), d + 0.016);
}

function baySides(k: Kit, a: number, b: number, d: number) {
  const top = floorY(4);
  k.quad(grey, [a, -3, 0], [a, -3, d], [a, top, d], [a, top, 0]);
  k.quad(grey, [b, -3, d], [b, -3, 0], [b, top, 0], [b, top, d]);
  k.box(pale, a, top, 0, b, CAPY, d, 'nbt');
  if (k.hi) {
    k.box(white, a - 0.1, top - 0.15, 0, b + 0.1, top + 0.2, d + 0.12, 'n');
    if (d > 0.7) for (const s of [-1, 1]) k.at(s < 0 ? a : b, 0, s < 0 ? 0 : d, (s * Math.PI) / 2, () => battens(k, 0, d, 0, d > 1.3 ? [d / 2] : []));
  } else k.panel(white, a, top - 0.15, b, top + 0.2, d + 0.03);
  cornice(k, a, b, d);
}

function baySolid(k: Kit, a: number, b: number, d: number) {
  if (d > 0.6) k.solid(a, -3, 0, b, TOP, d);
}

function bay(k: Kit, a: number, b: number, d: number, accent: Mat = blue) {
  const L = b - a, c = (a + b) / 2, cw = Math.min(3.6, L * 0.36), top = floorY(4), s0 = c - cw / 2, s1 = c + cw / 2;
  baySolid(k, a, b, d);
  if (k.lo) {
    k.panel(grey, a, 0, b, CROWN, d);
    k.panel(accent, s0, 0, s1, top, d + 0.03);
    run(k, a + L / 6, 3, L / 3, 1, 1, 0, 4, { d });
    return;
  }
  const r = d - Math.min(0.45, d - 0.1), head = top - 0.55;
  baySides(k, a, b, d);
  k.panel(grey, a, -3, s0, top, d);
  k.panel(grey, s1, -3, b, top, d);
  k.panel(grey, s0, head, s1, top, d);
  k.panel(accent, s0, -3, s1, head, r);
  k.quad(grey, [s0, -3, d], [s0, -3, r], [s0, head, r], [s0, head, d]);
  k.quad(grey, [s1, -3, r], [s1, -3, d], [s1, head, d], [s1, head, r]);
  k.quad(grey, [s0, head, r], [s1, head, r], [s1, head, d], [s0, head, d]);
  if (k.hi) {
    lap(k, pale, a, b, top, CAPY, d + 0.005);
    for (let f = 1; f < 4; f++) k.panel(tint(accent, 0.75), s0, floorY(f) + 0.5, s1, floorY(f) + 0.56, r + 0.012);
    for (let f = 0; f < 4; f++) k.panel(dark, s1 - 0.75, floorY(f) + 1.9, s1 - 0.15, floorY(f) + 2.2, r + 0.015);
  }
  const pw = Math.min(2.1, cw - 1.0), px = s0 + 0.15 + pw / 2;
  stack(k, px, pw, 1.8, 0, 3, { d: r, cols: 2, cross: true, border: 0.09 });
  stack(k, px, pw, 1.8, 4, 4, { d, cols: 2, cross: true, border: 0.09 });
  header(k, px, pw, d);
  const side = (L - cw) / 2;
  for (const [p, q] of [[a, s0], [s1, b]]) {
    const x = (p + q) / 2;
    if (side > 1.7) {
      battens(k, p, q, d, side > 3 ? [x - 0.75, x + 0.75] : []);
      stack(k, x, 0.95, 1.8, 0, 4, { d, cross: true, border: 0.09 });
      header(k, x, 0.95, d);
      if (k.hi) for (let f = 0; f < 4; f++) for (const s of [-0.65, 0.65]) k.panel(white, x + s - 0.1, floorY(f) + 2.85, x + s + 0.1, floorY(f) + 3.0, d + 0.03);
    } else battens(k, p, q, d);
  }
}

function slimBay(k: Kit, a: number, b: number, d: number) {
  const c = (a + b) / 2;
  baySolid(k, a, b, d);
  if (k.lo) { k.panel(grey, a, 0, b, CROWN, d); stack(k, c, 2, 1.8, 0, 4, { d }); return; }
  baySides(k, a, b, d);
  k.panel(grey, a, -3, b, floorY(4), d);
  if (k.hi) lap(k, pale, a, b, floorY(4), CAPY, d + 0.005);
  battens(k, a, b, d, [c - 1.35, c + 1.35]);
  stack(k, c, 2.1, 1.8, 0, 4, { d, cols: 2, cross: true, border: 0.09 });
  header(k, c, 2.1, d);
}

type Look = 'street' | 'court' | 'back';

function infill(k: Kit, a: number, b: number, look: Look, f0 = 0) {
  const L = b - a;
  if (look === 'court' && f0 === 0 && L > 0.2) {
    if (k.lo) k.panel(red, a, 0, b, G, 0.015); else lap(k, red, a, b, -3, G, 0.015);
  }
  if (L < 1.9) return;
  if (k.hi) {
    lap(k, taupe, a, b, G, TOP, 0.008);
    k.panel(white, a, G - 0.05, b, G + 0.2, 0.03);
  }
  const n = Math.max(1, Math.round(L / 3.4)), pitch = L / n, pair = pitch > 4.2;
  run(k, a + pitch / 2, n, pitch, pair ? 1.8 : 1.0, 1.8, f0, 4, { cross: true, cols: pair ? 2 : 1, border: 0.1 });
}

const LAYOUT: { from: XZ; d: number; bays: [number, number][] }[] = [
  { from: [391.5, -1061.7], d: 1.0, bays: [[10.5, 22.5], [27, 39], [43.5, 55.5]] },
  { from: [346, -1082.4], d: 1.2, bays: [[7.5, 19.5], [23.5, 35.5]] },
  { from: [356.8, -1043.1], d: 1.1, bays: [[1.5, 13.5], [27, 39.5], [43.5, 56], [59.5, 69.5]] },
  { from: [321.2, -1044.9], d: 1.0, bays: [[3, 13], [17.5, 23], [27, 32.5]] },
  { from: [415.7, -1079.2], d: 0.9, bays: [[13, 25.5], [31, 43.5], [48, 60]] },
];

function clad(k: Kit, e: Edge, look: Look, layout?: [number, number][], depth?: number) {
  const court = look === 'court', open = spans(e), L = e.len;
  for (const [a, b] of open) { k.wall(court ? grey : brick, e.sub(a, b), -3, G); solidWall(k, e, a, b, -3, G); }
  k.wall(taupe, e, G, TOP);
  solidWall(k, e, 0, L, G, TOP);
  if (L < 2.4) return;
  k.on(e, () => {
    if (k.hi) k.relief(white, 0, TOP - 0.2, L, TOP + 0.3, 0.12);
    const clear = (a: number, b: number) => open.some(([p, q]) => a >= p - 0.01 && b <= q + 0.01);
    if (L < 9) {
      const n = Math.max(1, Math.round(L / 3.4)), f0 = clear(0, L) ? 0 : 1;
      if (court && !f0) k.panel(red, 0, -3, L, G, 0.015);
      if (k.hi) lap(k, taupe, 0, L, G, TOP, 0.008);
      run(k, L / n / 2, n, L / n, 1.0, 1.8, f0, 4, { cross: true, border: 0.1 });
      return;
    }
    const known = LAYOUT.find((l) => Math.hypot(l.from[0] - e.a[0], l.from[1] - e.a[1]) < 0.5);
    const n = Math.max(1, Math.round(L / 15)), pitch = L / n, w = Math.min(10.5, pitch * 0.68);
    const list = layout ?? known?.bays ?? Array.from({ length: n }, (_, i): [number, number] => [(i + 0.5) * pitch - w / 2, (i + 0.5) * pitch + w / 2]);
    const d = depth ?? known?.d ?? (court ? 1.0 : look === 'street' ? 0.9 : 0.6);
    const gap = (a: number, b: number) => infill(k, a, b, look, clear(a, b) ? 0 : 1);
    let u = 0;
    for (const [a, b] of list) {
      gap(u, a);
      u = b;
      if (!clear(a, b)) run(k, (a + b) / 2 - (b - a) / 3, 3, (b - a) / 3, 1.0, 1.8, 1, 4, { cross: true });
      else if (b - a < 7) slimBay(k, a, b, d);
      else bay(k, a, b, d);
    }
    gap(u, L);
  });
}

function courtEnd(k: Kit, e: Edge) {
  k.wall(grey, e, -3, TOP);
  solidWall(k, e, 0, e.len, -3, TOP);
  k.on(e, () => {
    k.panel(pale, 0, floorY(4), e.len, TOP, 0.012);
    battens(k, 0, e.len, 0, [e.len / 2]);
    run(k, e.len / 4, 2, e.len / 2, 1.9, 1.6, 1, 4, { cols: 2 });
    glazedDoor(k, e.len / 2, 2.0, 2.5, white, glass);
  });
}

function passage(k: Kit, g: Gate, m: Mat, lit = false) {
  const E = sides(g.x0, g.z0, g.x1, g.z1);
  const W = new Edge(E.W.b, E.W.a), Ea = new Edge(E.E.b, E.E.a);
  for (const e of [W, Ea]) { k.wall(m, e, -3, g.h); solidWall(k, e, 0, e.len, -3, g.h); }
  k.cap(lit ? soffit : lining, rect(g.x0, g.z0, g.x1, g.z1), g.h, true);
  if (k.hi) for (let z = g.z0 + 2; z < g.z1 - 1; z += lit ? 2.6 : 3.5) for (const s of [-0.25, 0.25]) {
    const x = (g.x0 + g.x1) / 2 + s * (g.x1 - g.x0);
    k.quad(M.lamp, [x - 0.18, g.h - 0.03, z - 0.18], [x + 0.18, g.h - 0.03, z - 0.18], [x + 0.18, g.h - 0.03, z + 0.18], [x - 0.18, g.h - 0.03, z + 0.18]);
  }
  return { W, Ea };
}

function pier(k: Kit, x: number, top: number, d: number) {
  k.box(brick, x - 0.42, -3, 0, x + 0.42, top - 1.1, d, 'nbt');
  k.box(frost, x - 0.36, top - 1.1, 0, x + 0.36, top, d - 0.05, 'nbt');
}
function sconce(k: Kit, x: number, y: number, d: number) {
  if (k.mid) k.box(M.lamp, x - 0.08, y - 0.2, d, x + 0.08, y + 0.2, d + 0.1, 'n');
}
function canopy(k: Kit, a: number, b: number, y: number, d: number, rods = 0) {
  k.box(steel, a, y, 0, b, y + 0.22, d, 'n');
  if (k.hi) for (let i = 0; i < rods; i++) { const x = a + ((b - a) * (i + 0.5)) / rods; k.beam(dark, [x, y + 1.5, 0.05], [x, y + 0.2, d - 0.1], 0.04); }
}

function shopBays(k: Kit, a: number, b: number, n: number, top: number) {
  const w = (b - a) / n;
  k.panel(silver, a, -3, b, 3.1, 0.01);
  k.panel(slate, a, 3.1, b, top, 0.01);
  for (let i = 0; i < n; i++) {
    const c = a + (i + 0.5) * w;
    win(k, c, 0.2, w - 1.6, 2.6, { cols: 3, lit: 0.8 });
    win(k, c, 3.6, w - 1.4, 0.95, { cols: 4, lit: 0.7 });
  }
  for (let i = 0; i <= n; i++) { pier(k, a + i * w, top, 0.55); sconce(k, a + i * w, 2.0, 0.55); }
  canopy(k, a, b, 3.05, 1.3, n * 2);
}

const SOFFIT = 5.4;

function entryBay(k: Kit, e: Edge) {
  const c = e.u(AX, e.a[1]);
  k.on(e, () => {
    const a = c - 6.4, b = c + 7.6, d = 0.9;
    const l0 = c - 3.4, l1 = c + 4.4, y0 = 6.6, y1 = 11.3, g = 0.3;
    const outline: P2[] = [[a, SOFFIT], [b, SOFFIT], [b, TOP + 1.4], [a, TOP + 2.2]];
    if (k.lo) k.extrude(navy, outline, -3, d, [], true);
    else {
      k.extrude(navy, outline, 0.1, d, [[[l0, y0], [l1, y0], [l1, y1], [l0, y1]]]);
      k.extrude(navy, outline, -3, 0.1, [], true);
    }
    if (k.hi) {
      const j = tint(navy, 0.8);
      for (let x = a + 2; x < b - 0.5; x += 2) {
        if (x > l0 && x < l1) { k.panel(j, x - 0.02, SOFFIT, x + 0.02, y0, d + 0.012); k.panel(j, x - 0.02, y1, x + 0.02, TOP + 1.4, d + 0.012); }
        else k.panel(j, x - 0.02, SOFFIT, x + 0.02, TOP + 1.4, d + 0.012);
      }
      for (let y = SOFFIT + 1.25; y < TOP + 1.2; y += 1.25) {
        if (y > y0 && y < y1) { k.panel(j, a, y - 0.02, l0, y + 0.02, d + 0.014); k.panel(j, l1, y - 0.02, b, y + 0.02, d + 0.014); }
        else k.panel(j, a, y - 0.02, b, y + 0.02, d + 0.014);
      }
    }

    k.box(slate, c - HALF, G, -0.6, c + HALF, SOFFIT, 0.05, '');
    k.sign({ text: '1010 W. UNIVERSITY AVE.', fg: 0xffffff, bg: null, font: 'serif', glow: 0.8 }, c - 0.3, (G + SOFFIT) / 2, 5.4, 0.7, 0.09);
    for (const x of [c - HALF - 0.5, c + HALF + 0.9]) { pier(k, x, SOFFIT, 0.75); sconce(k, x, 2.0, 0.75); }
    k.box(slate, c + HALF, -3, -0.5, c + HALF + 0.45, G, 0.1, 'bt');
    k.panel(slate, c - HALF - 1.0, -3, c - HALF, SOFFIT, 0.01);
    k.panel(slate, c + HALF, -3, b, SOFFIT, 0.01);

    shopBays(k, 0.45, c - HALF - 0.5, 1, SOFFIT);
    k.box(navy, 0, SOFFIT, -1, a, LOW + 1.0, 0.7, 'n');
    win(k, a - 1.3, 6.9, 1.2, 1.9, { d: 0.7, transom: true });

    const o = k.lo ? d + 0.06 : g;
    k.panel({ ...glass, c: 0x7d8a94, glow: 1.5 }, l0, y0, l1, y1, o);
    k.box(white, l0 - 0.4, y0 - 0.2, o, l1 + 0.4, y0, d + 0.25, 'n');
    k.box(white, l0 - 0.4, y1, o, l1 + 0.4, y1 + 0.2, d + 0.25, 'n');
    if (k.mid) {
      for (let i = 0; i <= 12; i++) { const x = l0 + ((l1 - l0) * i) / 12; k.relief(white, x - 0.04, y0, x + 0.04, y1, 0.08, o); }
      for (const t of [0.25, 0.5]) k.panel(white, l0, y0 + (y1 - y0) * t - 0.04, l1, y0 + (y1 - y0) * t + 0.04, o + 0.06);
    }

    const by = 12.5, bh = 4.0, bd = 0.6, top: Win = { d: d + bd, transom: true, deep: true, glass: skyGlass };
    const box = (p: number, q: number) => { k.box(silver, p, by, 0.7, q, by + bh, d + bd, 'n'); joints(k, silver, p, q, by, by + bh, d + bd, 1.6, 1.3); };
    box(c - 2.0, b + 0.5);
    [-0.2, 3.1, 6.4].forEach((x, i) => win(k, c + x, by + 0.95, 1.7, 2.1, { ...top, split: [0.25, 0.5, 0.75][i] }));
    vent(k, c + 4.75, by + 1.3, d + bd);
    box(1.2, a + 0.7);
    k.panel(navy, a - 1.1, by, a - 0.7, by + bh, d + bd + 0.02);
    win(k, a - 2.6, by + 0.95, 1.8, 2.1, { ...top, split: 0.3 });
    vent(k, a - 0.05, by + 1.3, d + bd);
    k.light([c, 3.4, 1.5], 0xffd2a0, 1.3, 16);
    k.light([c, 3.2, -8], 0xffd2a0, 1.4, 14);
  });
}

function shade(k: Kit, a: number, b: number, d = 0.2) {
  if (!k.mid) return;
  const y = TOP - 0.5, out = d + 1.5;
  if (!k.hi) { k.box(steel, a, y, d, b, y + 0.1, d + 1.1, 'n'); return; }
  k.box(steel, a, y, out - 0.1, b, y + 0.16, out, '');
  k.box(steel, a, y, d, b, y + 0.16, d + 0.1, 'n');
  const n = Math.max(1, Math.round((b - a) / 1.7));
  for (let i = 0; i <= n; i++) { const x = a + (i * (b - a - 0.08)) / n; k.box(dark, x, y - 0.06, d, x + 0.08, y + 0.14, out, 'ns'); }
  for (let z = d + 0.25; z < out - 0.15; z += 0.22) k.quad2(steel, [a, y + 0.12, z], [b, y + 0.12, z], [b, y + 0.02, z + 0.12], [a, y + 0.02, z + 0.12]);
}

const BIG: Win = { frame: white, glass: skyGlass, border: 0.06, lit: 0.55, deep: true, transom: true };

function cornerBay(k: Kit, e: Edge, wrap: 0 | 1) {
  k.on(e, () => {
    const L = e.len, [p, q] = wrap ? [2.1, L - 0.35] : [0.35, L - 0.45];
    k.panel(frost, 0, -3, L, TOP + 1.1, 0.01);
    k.box(frost, 0, TOP, -0.4, L, TOP + 1.1, 0.01, 'bs');
    joints(k, frost, 0, L, 0, TOP + 1.1, 0.01, 1.4, S / 2);
    for (let f = 0; f < 5; f++) win(k, (p + q) / 2, f ? floorY(f) + 0.5 : 0.4, q - p, f ? 2.25 : 2.8, { ...BIG, d: 0.01, split: wrap ? 0.22 : 0.78 });
    if (wrap) {
      k.panel(navy, 1.4, -3, 1.85, TOP + 1.1, 0.04);
      vent(k, 0.7, floorY(4) + 1.2, 0.01);
      vent(k, 0.7, floorY(1) + 1.2, 0.01);
      const x = 1.62, y0 = 8.2, y1 = 13.6;
      k.box(blue, x - 0.12, y0, 0.35, x + 0.12, y1, 1.4, '');
      if (k.mid) {
        for (const y of [y0 + 0.6, y1 - 0.6]) k.box(dark, x - 0.05, y, 0, x + 0.05, y + 0.1, 0.4, 'ns');
        for (const s of [-1, 1]) k.at(x + s * 0.14, (y0 + y1) / 2, 0.875, (s * Math.PI) / 2, () => {
          k.poly(white, Array.from({ length: 12 }, (_, i): V3 => [0.3 * Math.cos((i * Math.PI) / 6), 2.2 + 0.3 * Math.sin((i * Math.PI) / 6), 0.01]));
          k.rotZ(-Math.PI / 2, () => k.sign({ text: 'CAMPUS CIRCLE', fg: 0xffffff, bg: null, font: 'sans', glow: 0.8 }, 0.4, 0, 4.2, 0.75, 0.01));
        });
      }
    }
    shade(k, wrap ? -0.8 : -1.5, wrap ? L + 1.5 : L + 0.8, 0);
  });
}

function eastFront(k: Kit, e: Edge) {
  const L = e.len, s0 = 3.3, s1 = 13.6, cw = 5.4;
  solidWall(k, e, 0, L, -3, TOP);
  k.on(e, () => {
    k.panel(slate, 0, -3, s0, TOP + 0.2, 0);
    k.panel(silver, s0, -3, s1, 3.2, 0);
    k.panel(brick, s1, -3, L - cw, TOP + 1.2, 0);
    k.box(brick, s1, TOP, -0.4, L - cw, TOP + 1.2, 0, 'bs');
    joints(k, slate, 0, s0, 3.3, TOP, 0, 1.65, S / 2);
    for (let f = 2; f < 5; f++) win(k, 1.75, floorY(f) + 0.7, 1.1, 1.8, { ...BIG, split: 0.5 });
    glazedDoor(k, 1.75, 1.9, 2.5, white, glass);
    for (const s of [-1, 1]) win(k, 1.75 + s * 1.25, 0.1, 0.35, 2.4, { lit: 0.8, border: 0.05 });
    canopy(k, -0.2, s1 + 0.6, 3.1, 1.4, 4);
    k.box(silver, s0, 3.32, 0, s1, TOP + 1.0, 0.35, 'n');
    joints(k, silver, s0, s1, 3.32, TOP + 1.0, 0.35, 1.7, S / 2);
    for (let i = 0; i < 3; i++) {
      const x = s0 + 1.85 + i * 3.3, split = [0.22, 0.5, 0.78][i];
      win(k, x, 0.15, 2.0, 2.5, { ...BIG, lit: 0.8, split: 0.5 });
      for (let f = 1; f < 5; f++) win(k, x, floorY(f) + 0.55, 2.0, 2.1, { ...BIG, d: 0.35, split });
    }
    vent(k, s0 + 3.5, floorY(4) + 1.0, 0.35);
    shade(k, s0 - 1.0, s1 + 1.8, 0.35);
  });
  cornerBay(k, e.sub(L - cw, L), 1);
}

function lowWing(k: Kit) {
  const x0 = 422.7, z0 = -1023.1, z1 = -1006.15, L = sides(x0, z0, CUT, z1), zm = -1018.6;
  for (const e of [L.N, L.W, L.S]) solidWall(k, e, 0, e.len, -3, LOW + 1);
  k.on(L.S, () => {
    const w = L.S.len;
    shopBays(k, 0.45, w - 0.45, 3, SOFFIT);
    k.panel(slate, 0, -3, w, SOFFIT, 0);
    k.box(navy, 0, SOFFIT, 0, w + 0.1, LOW + 1.0, 0.7, 'n');
    joints(k, navy, 0, w, SOFFIT, LOW + 1, 0.7, 2.0, 1.25);
    for (let i = 0; i < 4; i++) win(k, 1.6 + i * 2.9, 6.9, 1.2, 1.9, { d: 0.7, transom: true, deep: true });
  });
  for (const e of [L.N, L.W]) {
    k.wall(brick, e, -3, G);
    k.wall(taupe, e, G, LOW + 1.0);
    k.on(e, () => {
      const n = Math.round(e.len / 3.6);
      for (let i = 0; i < n; i++) for (const y of [1.0, 5.6]) win(k, ((i + 0.5) * e.len) / n, y, 1.3, 1.9, { cross: true });
    });
  }
  k.cap(terrace, rect(x0, z0, CUT, z1), LOW);
  k.parapet(navy, rect(x0, z0, CUT, z1), LOW, 1.0, 0.3);
  k.box(pale, x0 + 0.3, LOW + 2.4, z0 + 0.3, CUT, LOW + 2.7, zm, '');
  if (k.mid) {
    for (const x of [x0 + 0.6, x0 + 6]) k.cbox(dark, x, LOW, zm - 0.3, 0.25, 2.4, 0.25, 'bt');
    for (const [x, z] of [[428, -1015.5], [428, -1010.5]]) {
      k.cbox(mat('wood', 0x6b5444), x, LOW, z, 2.2, 0.45, 0.9);
      k.cbox(mat('wood', 0x6b5444), x + 2.4, LOW, z, 2.2, 0.45, 0.9);
      k.cbox(M.concrete, x + 1.2, LOW, z + 1.6, 1.4, 0.4, 0.8);
    }
  }
}

function rooftop(k: Kit) {
  if (k.lo) return;
  const unit = mat('metal', 0xa9abac);
  for (const [x, z] of [[440, -1015], [455, -1015], [466, -1015]]) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    if (k.hi) k.cbox(unit, x + i * 2.2, TOP, z + j * 1.3 - 2, 1.0, 0.9, 1.0);
    else if (j === 0) k.cbox(unit, x + i * 2.2, TOP, z, 1.0, 0.9, 4.9);
  }
  for (const [x, z] of [[326, -1092], [326, -1053], [403, -1056], [464, -1048]]) k.hvac(x, TOP, z, 2.4, 3.2, 1.4);
}

export default {
  key: 'campus_circle', name: 'Campus Circle', ref: [312.6, -1103.4, 476.8, -1006], match: /(?!)/, ids: ['osm:relation/9918015'],
  height: 17, ownCollision: true, view: [0.2, 1], range: 1.3, doorStyle: { trim: mat('plain', 0xa4aab1, { r: 0.55 }), leaf: mat('plain', 0x2a2c2f, { r: 0.5 }) },
  ownsStorefronts: [],
  ownDoors: true, doors: [{ at: [455.85, -1006.2], main: true }],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, grey, TOP, deck); k.solidPrism(s.poly, -3, TOP); for (const e of s.edges) k.facade(e, 0.5, TOP - 0.5, { storey: S, trim: null }); return; }
    const corner = (p: XZ) => p[0] < 424 && p[1] > -1030;
    const ring = s.poly[0].filter((p) => Math.abs(p[0] - AX) > 1 || p[1] < -1030).map((p): XZ => (corner(p) ? [CUT, p[1] > -1015 ? -1006.2 : -1023.3] : p));
    const poly: Polygon = [ring, ...s.poly.slice(1)];
    const edges = edgesOf(poly);
    k.cap(deck, poly, TOP);
    k.parapet(taupe, ring, TOP, 0.3, 0.35);
    for (const h of poly.slice(1)) k.parapet(white, h, TOP, 0.3, 0.35);

    edges.forEach((e, i) => {
      const [x, z] = e.mid, inner = i >= ring.length;
      if (e.nz > 0.9 && z > -1010) {
        const c = e.u(AX, e.a[1]), door = s.doors.find((d) => d.main && d.at[1] > -1015);
        if (door) door.done = true;
        eastFront(k, e.sub(c + 7.6, e.len));
        k.wall(slate, e.sub(0, c - HALF), -3, G);
        k.wall(slate, e.sub(c + HALF, c + 7.6), -3, G);
        k.wall(navy, e.sub(0, c + 7.6), G, TOP);
        for (const [p, q, y0, y1] of [[0, c - HALF, -3, G], [c + HALF, c + 7.6, -3, G], [0, c + 7.6, G, TOP]]) solidWall(k, e, p, q, y0, y1);
        entryBay(k, e);
        return;
      }
      if (Math.abs(x - CUT) < 0.2) {
        k.on(e, () => {
          k.panel(grey, 0, LOW, e.len, TOP + 0.3, 0);
          for (let j = 0; j < 4; j++) stack(k, 2.5 + j * 4, 1.2, 1.75, 3, 4, { cross: true });
          glazedDoor(k, 2.4, 1.8, 2.0, white, glass, LOW);
        });
        return;
      }
      if (e.nx > 0.9 && x > 476 && !inner) {
        solidWall(k, e, 0, 3.6, -3, TOP);
        cornerBay(k, e.sub(0, 3.6), 0);
        clad(k, e.sub(3.6, e.len), 'street', [[5.6, 10.8], [15, 26.2]], 1.1);
        return;
      }
      if (inner && e.nx < -0.9 && x > 398) { courtEnd(k, e); return; }
      if (x < 320.5 && z < -1058.5) { k.wall(grey, e, -3, TOP); solidWall(k, e, 0, e.len, -3, TOP); return; }
      clad(k, e, inner ? 'court' : (e.nz > 0.9 && z > -1050 && x < 430) || (x > 455 && z > -1052) ? 'street' : 'back');
    });

    lowWing(k);
    k.box(silver, 459.5, TOP, -1027, 465.5, TOP + 3.4, -1022.5);

    for (const d of s.doors) if (d.kind === 'garage' && GATES.some((g) => Math.abs(d.at[1] - g.z0) < 2 && Math.abs(d.at[0] - (g.x0 + g.x1) / 2) < 9)) d.done = true;
    GATES.forEach((g, i) => {
      const { W, Ea } = passage(k, g, i ? M.concrete : brick, !i);
      if (i) return;
      k.on(W, () => { for (let u = 2.5; u < W.len; u += 4.2) sconce(k, u, 3.1, 0); });
      k.on(Ea, () => glazedDoor(k, 6.4, 2.2, 2.6, dark, glass));
      k.curtain(Ea, 0.3, 3.0, { u0: 1, u1: 4.6, frame: dark, row: 3, lit: 1 });
      if (k.mid) for (const u of [1.5, 5.3, 9]) { const z = g.z1 - u; k.box(slate, g.x1 - 0.3, -1, z, g.x1, g.h, z + 0.6, 'bte'); }
    });
    rooftop(k);
  },
} satisfies Model;
