import type { XZ } from '../../../core/data.ts';
import { add, circle, cross, inside, lerp, M, mat, norm, rect, scale, sides, sub, tint, type Door, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { bars, bays, block, glassDoor, masses, membrane, pane, steelDoor, type Mass, type Span } from './_util.ts';

const red = mat('metal', 0x93403a, { r: 0.72, m: 0.08 });
const redDark = mat('plain', 0x743330, { r: 0.65, m: 0.2 });
const redSteel = mat('plain', 0x9a4a40, { r: 0.6, m: 0.25 });
const riser = mat('plain', 0x9c5a48, { r: 0.7, m: 0.2 });
const louver = mat('plain', 0xb4585a, { r: 0.7 });
const brick = mat('brick', 0x8a5a46);
const brickDark = mat('brick', 0x6c4536);
const plinth = mat('concrete', 0xa39d90);
const stone = mat('plain', 0xc6bca6);
const base = mat('concrete', 0x6f625a);
const grey = mat('metal', 0xa9adad, { r: 0.7, m: 0.12 });
const white = mat('plain', 0xe2e2de, { r: 0.65, m: 0.1 });
const casing = mat('metal', 0xc6c5bf, { r: 0.65, m: 0.15 });
const beige = mat('plain', 0xb9b09c, { r: 0.6, m: 0.25 });
const hood = mat('plain', 0xcfd2d3, { r: 0.55, m: 0.15 });
const silver = mat('metal', 0xb8bbbc, { r: 0.45, m: 0.45 });
const galv = mat('plain', 0x9da1a4, { r: 0.5, m: 0.45 });
const frameM = mat('plain', 0x6d6a66, { r: 0.6, m: 0.4 });
const stackM = mat('plain', 0x4a403a, { r: 0.72, m: 0.3 });
const buff = mat('brick', 0xcfc6ae);
const soot = mat('plain', 0x2e2a28, { r: 0.9 });
const coat = mat('plain', 0x45403c, { r: 0.8 });
const siloM = mat('plain', 0xc3c9cc, { r: 0.6, m: 0.1 });
const sash = mat('plain', 0xe2e0da, { r: 0.5 });
const muntin = mat('plain', 0xc4c6c4, { r: 0.5 });
const ashlar = mat('stone', 0x8f897e);
const glass = mat('glass', 0x56636e, { m: 0.35, r: 0.2 });
const yellow = mat('plain', 0xd6ab2c, { r: 0.6 });
const leaf = mat('plain', 0x5a5e62, { r: 0.5, m: 0.3 });
const rollup = mat('plain', 0xa3a5a4, { r: 0.6, m: 0.2 });
const vent = mat('plain', 0x8f9396, { r: 0.6, m: 0.2 });
const navy = mat('plain', 0x1c2a48, { r: 0.6 });
const flood = mat('plain', 0xfff1d8, { glow: 3 });
const dark = membrane(0x3e3f43), mid = membrane(0x55524f), light = membrane(0xc9c6c0), roofW = membrane(0xc4c1bc), galRoof = membrane(0xa89c8c);

const TAU = Math.PI * 2;
const up = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
const ring = (x: number, z: number, r: number, a: number, y: number): V3 => [x + Math.cos(a) * r, y, z - Math.sin(a) * r];
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function bar(k: Kit, m: Mat, a: V3, b: V3, w: number) {
  const t = norm(sub(b, a)), ref: V3 = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const s = norm(cross(t, ref)), u = cross(s, t), r = w * 0.62;
  const o = [0, 1, 2].map((i) => add(scale(s, Math.cos(i * 2.0944 + 0.5) * r), scale(u, Math.sin(i * 2.0944 + 0.5) * r)));
  for (let i = 0; i < 3; i++) {
    const p = o[i], q = o[(i + 1) % 3];
    k.polyTo(m, [add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q));
  }
}

function guard(k: Kit, m: Mat, pts: V3[], h = 1.05, step = 2.4) {
  if (k.lo) return;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (!k.hi) { k.quad2(m, up(a, h - 0.12), up(b, h - 0.12), up(b, h), up(a, h)); continue; }
    bar(k, m, up(a, h), up(b, h), 0.06);
    bar(k, m, up(a, h / 2), up(b, h / 2), 0.04);
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
    for (let j = i ? 1 : 0; j <= n; j++) { const p = lerp(a, b, j / n); bar(k, m, p, up(p, h), 0.05); }
  }
}

function collar(k: Kit, m: Mat, x: number, z: number, r: number, y: number, t: number, n: number, a0 = 0, a1 = TAU, both = false) {
  const row = (h: number) => Array.from({ length: n + 1 }, (_, i) => ring(x, z, r, a0 + ((a1 - a0) * i) / n, h));
  const A = row(y), B = row(y + t);
  k.grid(m, [A, B], { wrap: a1 - a0 > 6.28 });
  if (both) k.grid(m, [B, A], { wrap: a1 - a0 > 6.28 });
}

function hoop(k: Kit, m: Mat, x: number, z: number, r: number, y: number, posts = 12, a0 = 0, a1 = TAU) {
  if (k.lo) return;
  const n = Math.max(3, Math.round((k.hi ? 16 : 8) * (a1 - a0) / TAU));
  collar(k, m, x, z, r, y + (k.hi ? 0.98 : 0.9), k.hi ? 0.07 : 0.15, n, a0, a1, k.hi);
  if (!k.hi) return;
  collar(k, m, x, z, r, y + 0.5, 0.05, n, a0, a1);
  for (let i = 0; i < posts; i++) { const a = a0 + ((a1 - a0) * (i + 0.5)) / posts; bar(k, m, ring(x, z, r, a, y), ring(x, z, r, a, y + 1.05), 0.06); }
}

function deck(k: Kit, m: Mat, x: number, z: number, r0: number, r1: number, y: number, a0 = 0, a1 = TAU) {
  const n = a1 - a0 > 6 ? 16 : 8;
  k.lathe(m, x, y, z, [[r1, -0.15], [r1, 0], [r0, 0]], n, { a0, a1 });
  if (k.hi) k.lathe(m, x, y, z, [[r0, -0.15], [r1, -0.15]], n, { a0, a1 });
}

function pipe(k: Kit, m: Mat, pts: V3[], r: number, seg = 8, bend = r * 1.8) {
  if (k.lo || pts.length < 3 || (!k.hi && r < 0.5)) { k.tube(m, pts, r, seg, false); return; }
  const n = k.hi ? (r > 1 ? 5 : r > 0.4 ? 3 : 2) : r > 1 ? 2 : 1, out: V3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const la = Math.hypot(...sub(a, b)), lc = Math.hypot(...sub(c, b)), d = Math.min(bend, la / 2, lc / 2);
    const p = lerp(b, a, d / la), q = lerp(b, c, d / lc);
    for (let j = 0; j <= n; j++) { const t = j / n; out.push(lerp(lerp(p, b, t), lerp(b, q, t), t)); }
  }
  out.push(pts[pts.length - 1]);
  k.tube(m, out, r, seg, false);
}

function loft(k: Kit, m: Mat, A: V3[], B: V3[], caps = false) {
  const c = (R: V3[]) => scale(R.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / R.length), ca = c(A), cb = c(B), mid3 = lerp(ca, cb, 0.5);
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length, f = [A[i], A[j], B[j], B[i]];
    k.polyTo(m, f, sub(lerp(A[i], B[j], 0.5), mid3));
  }
  if (caps) { k.polyTo(m, A, sub(ca, cb)); k.polyTo(m, B, sub(cb, ca)); }
}
const hrect = (x0: number, z0: number, x1: number, z1: number, y: number): V3[] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
const xrect = (x: number, y0: number, y1: number, z0: number, z1: number): V3[] => [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];

function weather(k: Kit, f: (y: number) => number, fn: () => void) {
  const i0 = k.buf.count; fn();
  const { pos, col } = k.buf;
  for (let i = i0 * 3; i < pos.length; i += 3) { const s = f(pos[i + 1]); col[i] *= s; col[i + 1] *= s; col[i + 2] *= s; }
}

function wrap(k: Kit, m: Mat, x: number, z: number, r: number, a: number, s0: number, s1: number, y0: number, y1: number) {
  collar(k, m, x, z, r, y0, y1 - y0, s1 - s0 > 1.5 ? k.pick(5, 4, 2) : 1, a + s0 / r, a + s1 / r);
}

function ladder(k: Kit, x: number, z: number, nx: number, nz: number, y0: number, y1: number, cage = true) {
  if (!k.hi) return;
  k.face(x, z, nx, nz, () => {
    for (const s of [-0.25, 0.25]) bar(k, galv, [s, y0, 0.25], [s, y1 + 1, 0.25], 0.05);
    for (let y = y0 + 0.3; y < y1; y += 0.9) k.panel(galv, -0.25, y, 0.25, y + 0.04, 0.25);
    if (cage) {
      for (let y = y0 + 2.4; y < y1 + 1; y += 1.5) k.lathe(galv, 0, y, 0.6, [[0.4, 0], [0.4, 0.06]], 8, { a0: Math.PI * 0.8, a1: Math.PI * 2.2 });
      for (const a of [1.2, 1.5, 1.8]) bar(k, galv, ring(0, 0.6, 0.4, a * Math.PI, y0 + 2.4), ring(0, 0.6, 0.4, a * Math.PI, y1 + 0.8), 0.04);
    }
  });
}

function stairTower(k: Kit, u: number, y0: number, y1: number, rail: Mat = yellow, run = 4.2) {
  if (k.lo) return;
  const n = Math.max(2, Math.round((y1 - y0) / 3)), rise = (y1 - y0) / n, a = u - run / 2, b = u + run / 2;
  for (let i = 0; i < n; i++) {
    const back = i % 2 === 1, z = back ? 1.75 : 0.65, s = back ? b : a, e = back ? a : b, y = y0 + i * rise;
    k.beam(galv, [s, y, z], [e, y + rise, z], 1, 0.14);
    const l0 = back ? a - 1.2 : b, l1 = l0 + 1.2;
    k.box(frameM, l0, y + rise - 0.14, 0.1, l1, y + rise, 2.3, k.hi ? '' : 'nsew');
    if (k.hi) {
      bar(k, rail, [s, y + 1, z + 0.5], [e, y + rise + 1, z + 0.5], 0.06);
      bar(k, rail, [s, y + 0.5, z + 0.5], [e, y + rise + 0.5, z + 0.5], 0.04);
      guard(k, rail, [[l0, y + rise, 2.3], [l1, y + rise, 2.3]]);
      for (let j = 1; j < 6; j++) { const t = j / 6, q = s + (e - s) * t; k.box(frameM, q - 0.12, y + rise * t, z - 0.5, q + 0.12, y + rise * t + 0.1, z + 0.5, 'bns'); }
    } else k.quad2(rail, [s, y + 0.9, z + 0.5], [e, y + rise + 0.9, z + 0.5], [e, y + rise + 1.05, z + 0.5], [s, y + 1.05, z + 0.5]);
  }
  for (const q of [a - 1.2, b + 1.2]) for (const z of k.hi ? [0.15, 2.3] : [2.3]) bar(k, galv, [q, y0, z], [q, y1 + 1, z], 0.16);
}

function lattice(k: Kit, m: Mat, x: number, z: number, w: number, d: number, y0: number, y1: number) {
  if (y0 < 1) k.solid(x - w / 2, -3, z - d / 2, x + w / 2, y1, z + d / 2);
  const c: [number, number][] = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
  if (k.lo) { k.cbox(m, x, y0, z, w * 0.4, y1 - y0, d * 0.4); return; }
  for (const [px, pz] of c) bar(k, m, [px, y0, pz], [px, y1, pz], 0.25);
  const n = Math.max(1, Math.round((y1 - y0) / (k.hi ? 3.5 : 6)));
  for (let i = 0; i < n; i++) {
    const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n;
    for (let j = 0; j < 4; j++) {
      const p = c[j], q = c[(j + 1) % 4];
      bar(k, m, [p[0], b, p[1]], [q[0], b, q[1]], 0.16);
      if (k.hi) bar(k, m, i % 2 ? [p[0], a, p[1]] : [q[0], a, q[1]], i % 2 ? [q[0], b, q[1]] : [p[0], b, p[1]], 0.12);
    }
  }
}

function stack(k: Kit, x: number, z: number, y0: number, y1: number, r: number, strakes = false) {
  const h = y1 - y0, seg = 16;
  weather(k, (y) => 1.08 - 0.3 * Math.max(0, (y - y0) / h) ** 2, () => k.lathe(stackM, x, y0, z, k.hi ? [[r, 0], [r, h * 0.6], [r, h]] : [[r, 0], [r, h]], seg));
  if (k.mid) k.cap(M.shadow, circle(x, z, r * 0.97, k.pick(12, 10, 6)), y1 - 0.6);
  if (k.lo) return;
  if (k.hi) { k.lathe(tint(stackM, 0.7), x, y1, z, [[r * 0.93, 0], [r * 0.93, -0.7]], seg); k.lathe(tint(stackM, 0.85), x, y1, z, [[r + 0.07, -0.25], [r + 0.07, 0.02], [r * 0.93, 0.02]], seg); }
  if (strakes) {
    const n = k.pick(15, 7, 0), len = 10.5, fin = tint(stackM, 0.85);
    for (let s = 0; s < 3; s++) {
      const at = (i: number, o: number): V3 => { const t = i / n; return ring(x, z, r + o, t * 4.6 + s * 2.094, y1 - 0.4 - len + t * len); };
      for (let i = 0; i < n; i++) k.quad2(fin, at(i, -0.05), at(i + 1, -0.05), at(i + 1, 0.24), at(i, 0.24));
    }
    const py = y1 - len - 1.2;
    deck(k, frameM, x, z, r - 0.05, r + 0.9, py);
    hoop(k, frameM, x, z, r + 0.88, py, 8);
    if (k.hi) for (let i = 0; i < 6; i++) bar(k, frameM, ring(x, z, r, i * 1.047, py - 1.2), ring(x, z, r + 0.85, i * 1.047, py - 0.1), 0.08);
    ladder(k, x, z + r - 0.1, 0, 1, y0 + 1.5, py, false);
  } else {
    k.lathe(tint(stackM, 1.15), x, y1, z, k.hi ? [[r, -2.6], [r + 0.22, -2.5], [r + 0.22, -1.9], [r, -1.8]] : [[r + 0.2, -2.5], [r + 0.2, -1.9]], seg);
    if (k.hi) for (const a of [0.4, 2.5, 4.6]) k.tube(frameM, [ring(x, z, r, a, y1 - 2.2), ring(x, z, r + 0.45, a, y1 - 2.2)], 0.1, 6);
  }
  if (k.hi) for (let y = y0 + 4; y < y1 - (strakes ? 13 : 3); y += 5) collar(k, tint(stackM, 1.12), x, z, r + 0.04, y, 0.12, seg);
}

function chimney(k: Kit, x: number, z: number) {
  const H = 61.6, rad = (y: number) => 3.45 - (1.3 * Math.max(0, y)) / H, seg = 28;
  const part = (m: Mat, ys: number[]) => k.lathe(m, x, 0, z, ys.map((y): P2 => [rad(y), y]), seg);
  part(coat, [-3, 8]);
  weather(k, (y) => (y < 9 ? 0.78 : y > 51 ? 0.8 : 1), () => part(buff, k.hi ? [8, 14, 44, 51.8] : [8, 51.8]));
  part(soot, [51.8, H]);
  k.cap(M.shadow, circle(x, z, rad(H) * 0.95, k.pick(16, 12, 8)), H - 1.2);
  k.solidPrism(circle(x, z, 3.2, 10), -3, H);
  if (k.lo) return;
  if (k.hi) { k.lathe(tint(soot, 0.6), x, 0, z, [[rad(H) - 0.35, H], [rad(H) - 0.35, H - 1.3]], seg); k.lathe(tint(soot, 1.15), x, 0, z, [[rad(H) + 0.08, H - 0.35], [rad(H) + 0.08, H], [rad(H) - 0.35, H]], seg); }
  const bandM = mat('plain', 0x7f796e, { r: 0.6, m: 0.3 }), n = k.hi ? 18 : 9, t = k.hi ? 0.16 : 0.26;
  for (let i = 0; i < n; i++) { const y = 9.5 + (i * 41) / (n - 1); collar(k, bandM, x, z, rad(y) + (k.hi ? 0.06 : 0.1), y, t, k.hi ? 20 : 12); }
  if (!k.hi) return;
  for (let i = 0; i < 4; i++) { const y = 53.5 + i * 2.2; collar(k, tint(soot, 1.12), x, z, rad(y) + 0.06, y, 0.12, 20); }
  for (let i = 0; i < 6; i++) bar(k, galv, ring(x, z, rad(H), i * 1.047, H - 0.3), ring(x, z, rad(H), i * 1.047, H + 0.9), 0.05);
  bar(k, frameM, ring(x, z, rad(8) + 0.08, 0.6, 8), ring(x, z, rad(H) + 0.08, 0.6, H), 0.06);
  k.face(x, z + rad(3) - 0.25, 0, 1, () => { k.box(frameM, -1.3, 1, 0, 1.3, 4.6, 0.4, 'n'); k.panel(tint(frameM, 0.8), -1.1, 1.2, 1.1, 4.4, 0.42); });
}

function blockI(k: Kit, x: number, z: number, r: number, a: number, y: number) {
  const h = 7.2, I = (m: Mat, rr: number, o: number) => {
    wrap(k, m, x, z, rr, a, -1.9 - o, 1.9 + o, y - o, y + 1.35 + o);
    wrap(k, m, x, z, rr, a, -1.05 - o, 1.05 + o, y + 1.35, y + h - 1.35);
    wrap(k, m, x, z, rr, a, -1.9 - o, 1.9 + o, y + h - 1.35 - o, y + h + o);
  };
  if (k.hi) I(navy, r + 0.07, 0.34);
  if (k.mid) I(white, r + 0.1, 0.22);
  I(M.orange, r + (k.lo ? 0.25 : 0.13), 0);
}

function silo(k: Kit, x: number, z: number, g: number) {
  const r = 4.5, foot = g + 9.5, top = g + 34, shed = g + 7.2;
  k.box(red, x - 3.8, -3, z - 3.8, x + 3.8, shed, z + 3.8, 'b', dark);
  k.cyl(tint(siloM, 0.8), x, shed, z, 3.6, foot - shed, 16);
  k.lathe(siloM, x, 0, z, [[r, foot], [r, top]], 28, { cap: true });
  k.solidPrism(circle(x, z, r - 0.2, 12), -3, top);
  blockI(k, x, z, r, 2.25, g + 24.6);
  blockI(k, x, z, r, -0.3, g + 24.6);
  const fa = -2.7;
  pipe(k, galv, [ring(x, z, r + 0.5, fa, g), ring(x, z, r + 0.5, fa, top - 3), ring(x, z, r - 0.2, fa, top - 3)], 0.22, 8);
  const by = g + 12.6, bz = z - 1.4;
  k.beam(frameM, [x + r - 0.3, by - 0.5, bz], [-1288, by - 0.5, bz], 1.6, 0.3);
  for (const o of k.pick([-0.5, 0, 0.5], [-0.4, 0.4], [0])) k.tube(silver, [[x + r - 0.3, by, bz + o], [-1288, by, bz + o]], k.pick(0.2, 0.3, 0.6), 6, false);
  lattice(k, redSteel, -1299, bz, 1.8, 1.8, g - 0.5, by - 0.6);
  if (k.lo) return;
  k.cap(tint(siloM, 0.65), circle(x, z, r, 16), foot, true);
  k.lathe(tint(siloM, 0.85), x, top, z, [[r + 0.06, -0.4], [r + 0.06, 0.02]], 28);
  for (let i = 0; i < 8; i += k.hi ? 1 : 2) bar(k, galv, ring(x, z, 4.1, i * 0.785 + 0.4, shed), ring(x, z, 4.1, i * 0.785 + 0.4, foot), 0.35);
  k.lathe(tint(siloM, 0.82), x, foot, z, [[r + 0.05, 0], [r + 0.05, 0.5]], 28);
  const hatch = mat('plain', 0x6f767b, { r: 0.6 });
  if (k.hi) for (const [a, y, w] of [[1.55, 29.3, 0.35], [2.8, 23.3, 0.55], [2.95, 17.5, 0.6], [-1.5, 30.5, 0.4], [-1.6, 22.5, 0.55], [-1.6, 19.5, 0.6], [1.2, 30.5, 0.35], [0.5, 21, 0.5]]) wrap(k, hatch, x, z, r + 0.08, a, -w, w, g + y, g + y + w * 1.8);
  const n = k.pick(16, 8, 0), a0 = 3.5, a1 = 1.3, s0 = foot + 0.5, s1 = g + 19.5;
  const st = (i: number, o: number, dy = 0): V3 => { const t = i / n; return ring(x, z, r + o, a0 + (a1 - a0) * t, s0 + (s1 - s0) * t + dy); };
  for (let i = 0; i < n; i++) {
    k.quad2(frameM, st(i, 0), st(i + 1, 0), st(i + 1, 1.1), st(i, 1.1));
    k.quad2(galv, st(i, 1.1, -0.3), st(i + 1, 1.1, -0.3), st(i + 1, 1.1, 0.05), st(i, 1.1, 0.05));
    if (k.hi) {
      bar(k, yellow, st(i, 1.1, 1), st(i + 1, 1.1, 1), 0.06); bar(k, yellow, st(i, 1.1, 0.5), st(i + 1, 1.1, 0.5), 0.04);
      if (i % 2 === 0) { bar(k, yellow, st(i, 1.1), st(i, 1.1, 1), 0.05); bar(k, galv, st(i, 0, -1), st(i, 1, -0.1), 0.08); }
    } else k.quad2(yellow, st(i, 1.1, 0.9), st(i + 1, 1.1, 0.9), st(i + 1, 1.1, 1.05), st(i, 1.1, 1.05));
  }
  deck(k, frameM, x, z, r - 0.1, r + 1.2, s1, a1 - 1.6, a1);
  hoop(k, yellow, x, z, r + 1.18, s1, 5, a1 - 1.6, a1);
  deck(k, frameM, x, z, r - 0.1, r + 1.2, s0, a0, a0 + 1.3);
  hoop(k, yellow, x, z, r + 1.18, s0, 4, a0, a0 + 1.3);
  hoop(k, galv, x, z, r - 0.15, top, 6, -0.4, 1.2);
  k.cbox(galv, x + 1.5, top, z - 1, 1.6, 1.2, 1.4);
  const S = sides(x - 3.8, z - 3.8, x + 3.8, z + 3.8);
  if (!k.hi) return;
  for (let y = foot + 6; y < top - 1; y += 6) collar(k, tint(siloM, 0.9), x, z, r + 0.05, y, 0.08, 24);
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.4; collar(k, tint(siloM, 0.7), x, z, r + 0.1, foot, 2.6, 1, a, a + 0.07); }
  for (const e of [S.W, S.E]) ribs(k, e, g, shed, redDark, 1.9);
  { const a = 0.5, p = ring(x, z, r, a, 0); ladder(k, p[0], p[2], Math.cos(a), -Math.sin(a), s1, top); }
  for (let y = g + 3; y < top - 4; y += 5) bar(k, galv, ring(x, z, r - 0.1, fa, y), ring(x, z, r + 0.5, fa, y), 0.1);
  for (let q = x + 6; q < -1289; q += 2.5) for (const o of [-0.8, 0.8]) bar(k, galv, [q, by - 0.5, bz + o], [q + 2.5, by - 1.6, bz + o], 0.1);
  for (const o of [-0.8, 0.8]) bar(k, galv, [x + r, by - 1.6, bz + o], [-1288, by - 1.6, bz + o], 0.14);
}

function gallery(k: Kit, a: V3, b: V3, w = 3, h = 3, windows = true) {
  const t = norm(sub(b, a)), s = norm(cross(t, [0, 1, 0])), u = cross(s, t), L = Math.hypot(...sub(b, a));
  const P = (d: number, o: number, v: number): V3 => add(add(add(a, scale(t, d)), scale(s, o)), scale(u, v));
  const sec = (d: number, hw: number, v0: number, v1: number) => [P(d, -hw, v0), P(d, hw, v0), P(d, hw, v1), P(d, -hw, v1)];
  loft(k, red, sec(0, w / 2, -h / 2, h / 2), sec(L, w / 2, -h / 2, h / 2), k.hi);
  const e = w / 2 + 0.15;
  for (const sg of [-1, 1]) k.polyTo(galRoof, [P(0, sg * e, h / 2), P(L, sg * e, h / 2), P(L, 0, h / 2 + 0.45), P(0, 0, h / 2 + 0.45)], [0, 1, 0]);
  if (k.lo) return;
  for (const sg of [-1, 1]) {
    const o = sg * (w / 2 + 0.03), out = scale(s, sg);
    const face = (m: Mat, d0: number, d1: number, v0: number, v1: number, off = 0) => k.polyTo(m, [P(d0, o + sg * off, v0), P(d1, o + sg * off, v0), P(d1, o + sg * off, v1), P(d0, o + sg * off, v1)], out);
    face(redDark, 0, L, -h / 2, -h / 2 + 0.3);
    if (windows) for (let d = 3; d < L - 2; d += 7) face(vent, d, d + 1.3, 0.1, 1);
    if (k.hi) for (let d = 1.5; d < L; d += 3) face(redDark, d, d + 0.1, -h / 2, h / 2, 0.01);
  }
}

function trestle(k: Kit, p: V3, dir: V3, g: number) {
  const n = norm([-dir[2], 0, dir[0]]), top = p[1] - 1.5, H = top - g;
  const f = (s: number, o: number, y: number): V3 => { const q = 1 - (y - g) / H; return [p[0] + n[0] * s * (1.4 + q * 0.9) + dir[0] * o * (0.5 + q * 1.6), y, p[2] + n[2] * s * (1.4 + q * 0.9) + dir[2] * o * (0.5 + q * 1.6)]; };
  for (const s of [-1, 1]) for (const o of [-1, 1]) { const c = f(s, o, g); k.solid(c[0] - 0.2, -3, c[2] - 0.2, c[0] + 0.2, g + 3, c[2] + 0.2); }
  const leg = (a: V3, b: V3, w: number) => (k.hi ? k.beam(redSteel, a, b, w) : bar(k, redSteel, a, b, w * 1.3));
  for (const s of [-1, 1]) for (const o of k.lo ? [0] : [-1, 1]) leg(f(s, o, g - 0.5), f(s, o, top), 0.32);
  if (k.lo) return;
  k.beam(redSteel, f(-1.15, 0, top), f(1.15, 0, top), 1.4, 0.4);
  const tiers = Math.max(1, Math.round(H / 4));
  for (let i = 0; i < tiers; i++) {
    const y0 = g + 0.4 + ((H - 0.4) * i) / tiers, y1 = g + 0.4 + ((H - 0.4) * (i + 1)) / tiers;
    for (const o of [-1, 1]) {
      bar(k, redSteel, f(-1, o, y0), f(1, o, y1), 0.16);
      if (k.hi) { bar(k, redSteel, f(1, o, y0), f(-1, o, y1), 0.16); bar(k, redSteel, f(-1, o, y1), f(1, o, y1), 0.2); }
    }
    if (k.hi) for (const s of [-1, 1]) { bar(k, redSteel, f(s, -1, y0), f(s, 1, y1), 0.14); bar(k, redSteel, f(s, 1, y0), f(s, -1, y1), 0.14); }
  }
  if (k.hi) for (const s of [-1, 1]) for (const o of [-1, 1]) { const c = f(s, o, g); k.cbox(M.concrete, c[0], g - 0.5, c[2], 0.8, 0.9, 0.8); }
}

function intake(k: Kit, x: number, y: number, z: number, i: number) {
  const w = 1.7, l = 2.6;
  if (k.lo) { k.box(hood, x - w, y, z - l, x + w, y + 1.6, z + l, 'b'); return; }
  k.box(tint(hood, 0.75), x - 1.1, y, z - 1.8, x + 1.1, y + 0.7, z + 1.8, 'bt');
  k.at(x, y + 0.6, z, 0, () => {
    k.extrude(hood, [[-w, 0], [w, 0], [w, 0.55], [0.5, 1.25], [-0.5, 1.25], [-w, 0.55]], -l, l, [], true);
    for (const s of [-1, 1]) k.box(M.shadow, s * w - 0.03, 0.08, -l + 0.3, s * w + 0.03, 0.45, l - 0.3, 'btns');
    if (k.hi) for (let q = -l + 1.3; q < l - 0.5; q += 1.3) for (const s of [-1, 1]) bar(k, tint(hood, 0.85), [s * w, 0.57, q], [s * 0.5, 1.27, q], 0.05);
  });
  if (k.mid && i === 4) pipe(k, hood, [[x + 1.5, y + 1, z], [x + 2.8, y + 1.6, z], [x + 3.4, y + 1.2, z], [x + 3.4, y, z]], 0.5, 10);
}

function ribs(k: Kit, e: Edge, y0: number, y1: number, m: Mat, step = 3) {
  if (!k.hi || y1 - y0 < 1) return;
  k.on(e, () => { for (let u = step; u < e.len - 0.5; u += step) k.panel(m, u - 0.06, y0, u + 0.06, y1, 0.025); });
}

function shutter(k: Kit, u: number, y: number, w: number, h: number) {
  if (k.lo) return;
  k.panel(rollup, u - w / 2, y - 0.5, u + w / 2, y + h, 0.08);
  if (!k.hi) return;
  for (let v = y + 0.5; v < y + h; v += 0.5) k.panel(tint(rollup, 0.8), u - w / 2, v, u + w / 2, v + 0.05, 0.09);
  k.relief(frameM, u - w / 2 - 0.15, y + h, u + w / 2 + 0.15, y + h + 0.35, 0.25);
  for (const s of [-1, 1]) { k.relief(frameM, u + s * (w / 2 + 0.07) - 0.07, y - 0.3, u + s * (w / 2 + 0.07) + 0.07, y + h, 0.14); k.cyl(yellow, u + s * (w / 2 + 0.5), y - 0.3, 0.5, 0.1, 1.4, 6); }
}

function grille(k: Kit, m: Mat, slat: Mat, x0: number, y0: number, x1: number, y1: number, cols = 1) {
  k.panel(m, x0, y0, x1, y1, 0.05);
  if (k.lo) return;
  const rows = Math.max(2, Math.min(12, Math.round((y1 - y0) / (k.hi ? 0.45 : 1.2))));
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; k.panel(slat, x0, y - 0.05, x1, y + 0.05, 0.07); }
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; k.panel(slat, x - 0.08, y0, x + 0.08, y1, 0.075); }
  if (k.hi) {
    k.box(slat, x0 - 0.1, y1, 0, x1 + 0.1, y1 + 0.12, 0.14, 'n'); k.box(slat, x0 - 0.1, y0 - 0.12, 0, x1 + 0.1, y0, 0.14, 'n');
    k.box(slat, x0 - 0.1, y0, 0, x0, y1, 0.14, 'ntb'); k.box(slat, x1, y0, 0, x1 + 0.1, y1, 0.14, 'ntb');
  }
}

function win(k: Kit, u: number, y: number, w: number, h: number, cols = 2, rows = 2, lit = 0.35, f?: Face) {
  const g = pane(k, glass, lit);
  if (k.lo) { k.panel(g, u - w / 2, y, u + w / 2, y + h, 0.12); return; }
  k.panel(sash, u - w / 2 - 0.1, y - 0.1, u + w / 2 + 0.1, y + h + 0.1, 0.04);
  k.panel(g, u - w / 2, y, u + w / 2, y + h, 0.06);
  bars(k, sash, u - w / 2, y, u + w / 2, y + h, cols, rows, 0.07, 0.08, false);
  if (!k.hi) return;
  f?.holes.push([u - w / 2 - 0.1, y - 0.1, u + w / 2 + 0.1, y + h + 0.1]);
  k.box(stone, u - w / 2 - 0.18, y - 0.22, 0, u + w / 2 + 0.18, y - 0.08, (f?.d ?? 0) + 0.12, 'nb');
  if (f) for (const v of [0.3, 0.75]) k.panel(sash, u - w / 2, y + h * v - 0.05, u + w / 2, y + h * v + 0.05, 0.095);
}

type Hole = [x0: number, y0: number, x1: number, y1: number];
const DEPTH = 0.26;
interface Face { holes: Hole[]; d: number }
const face = (k: Kit): Face => ({ holes: [], d: k.hi ? DEPTH : 0 });

function pierced(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, all: Hole[], top = false) {
  const holes = all.filter((h) => h[1] < y1 && h[3] > y0);
  const cut = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [cut(h[0], x0, x1), cut(h[2], x0, x1)])])].sort((p, q) => p - q);
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [cut(h[1], y0, y1), cut(h[3], y0, y1)])])].sort((p, q) => p - q);
  const rv = tint(m, 0.82);
  for (let j = 0; j + 1 < ys.length; j++) {
    let run = -1;
    for (let i = 0; i < xs.length; i++) {
      const x = (xs[i] + (xs[i + 1] ?? 0)) / 2, y = (ys[j] + ys[j + 1]) / 2;
      const solid = i + 1 < xs.length && !holes.some((h) => x > h[0] && x < h[2] && y > h[1] && y < h[3]);
      if (solid && run < 0) run = i;
      if (!solid && run >= 0) {
        k.panel(m, xs[run], ys[j], xs[i], ys[j + 1], d);
        if (top && j + 2 === ys.length) k.box(m, xs[run], y1 - 0.1, 0, xs[i], y1, d, 'nsewb');
        run = -1;
      }
    }
  }
  for (const [a, b, c, e] of holes) {
    const lo = cut(b, y0, y1), hi = cut(e, y0, y1);
    k.box(rv, a - 0.1, lo, 0, a, hi, d, 'nwstb'); k.box(rv, c, lo, 0, c + 0.1, hi, d, 'nestb');
    if (e <= y1) k.box(rv, a, e, 0, c, e + 0.1, d, 'nsewt');
    if (b > y0 && b < y1) k.box(rv, a, b - 0.1, 0, c, b, d, 'nsewb');
  }
  k.box(m, x0, y0, 0, x1, y1, d, 'nstb');
}

function masonry(k: Kit, f: Face, L: number, foot: Mat, sill: number, top: number, wrapL = true, wrapR = true, ext = 0) {
  if (!k.hi) { k.relief(foot, -ext, -3, L, sill, 0.06); return; }
  const l = wrapL ? -f.d : -ext, r = L + (wrapR ? f.d : 0);
  pierced(k, foot, l - (wrapL ? 0.05 : 0), -3, r + (wrapR ? 0.05 : 0), sill, f.d + 0.05, f.holes, true);
  pierced(k, brick, l, sill, r, top - 0.5, f.d, f.holes);
}

function tall(k: Kit, u: number, y: number, w: number, h: number, o: { cols?: number; spandrel?: number; lit?: number; f?: Face; slot?: boolean; tiers?: number; low?: number; mull?: number[]; vent?: boolean } = {}) {
  const x0 = u - w / 2, x1 = u + w / 2, y1 = y + h, g = pane(k, glass, o.lit ?? 0.5);
  const s0 = y + h * (o.spandrel ?? 0.33), s1 = s0 + Math.min(1.05, h * 0.14), tiers = o.tiers ?? 3, low = o.low ?? 2;
  const tier = (y1 - s1) / tiers;
  if (k.lo) { k.panel(tint(g, 1.25), x0, y, x1, y1, 0.12); if (o.f) k.panel(sash, x0, s0, x1, s1, 0.2); return; }
  k.panel(g, x0, y, x1, y1, 0.04);
  k.panel(sash, x0, s0, x1, s1, 0.07);
  const mull = o.mull ?? [];
  if (!k.hi) {
    k.panel(sash, x0 - 0.06, y, x0 + 0.07, y1, 0.08); k.panel(sash, x1 - 0.07, y, x1 + 0.06, y1, 0.08);
    for (let i = 1; i < tiers; i++) { const v = s1 + tier * i; k.panel(sash, x0, v - 0.07, x1, v + 0.07, 0.075); }
    if (s0 - y > 1.5) { const v = (y + s0) / 2; k.panel(sash, x0, v - 0.06, x1, v + 0.06, 0.075); }
    for (const q of mull) k.panel(sash, x0 + w * q - 0.08, y, x0 + w * q + 0.08, y1, 0.075);
    return;
  }
  const d = o.f?.d ?? 0;
  if (o.f) o.f.holes.push([x0, y, x1, y1]);
  k.box(stone, x0 - 0.08, y - 0.14, 0, x1 + 0.08, y + 0.02, d + 0.1, 'nb');
  const t0 = 0.09, z = 0.06, cols = o.cols ?? Math.max(3, Math.round(w / 0.45));
  k.panel(sash, x0, y, x0 + t0, y1, z); k.panel(sash, x1 - t0, y, x1, y1, z); k.panel(sash, x0, y1 - t0, x1, y1, z); k.panel(sash, x0, y, x1, y + t0, z);
  for (let i = 1; i < cols; i++) { const q = x0 + (w * i) / cols; k.panel(muntin, q - 0.022, y, q + 0.022, y1, z); }
  for (const q of mull) k.panel(sash, x0 + w * q - 0.08, y, x0 + w * q + 0.08, y1, z + 0.006);
  const rows = (a: number, b: number, n: number) => {
    if (b - a < 0.5) return;
    const r = n * 3;
    for (let i = 1; i < r; i++) { const v = a + ((b - a) * i) / r, heavy = i % 3 === 0, t = heavy ? 0.06 : 0.022; k.panel(heavy ? sash : muntin, x0, v - t, x1, v + t, z + 0.003); }
  };
  rows(y, s0, low); rows(s1, y1, tiers);
  if (o.vent) {
    const v = s1 + tier, a = x0 + 0.12, b = x1 - 0.12, hh = (tier * 2) / 3 - 0.06;
    const q = (l: number, rr: number, t0: number, t1: number, o: number): V3[] => { const P = (x: number, t: number): V3 => [x, v + 0.06 + hh * t, z + 0.28 * (1 - t) + o]; return [P(l, t0), P(rr, t0), P(rr, t1), P(l, t1)]; };
    k.polyTo(sash, q(a, b, 0, 1, 0), [0, 1, 1]);
    k.polyTo(g, q(a + 0.07, b - 0.07, 0.1, 0.92, 0.012), [0, 1, 1]);
    k.polyTo(tint(sash, 0.6), [[a, v + 0.06, z + 0.28], [b, v + 0.06, z + 0.28], [b, v + 0.06, z], [a, v + 0.06, z]], [0, -1, 0]);
  }
  if (o.slot) {
    k.panel(tint(brick, 0.86), x0 - 0.22, y1, x1 + 0.22, y1 + 0.42, d + 0.01);
    k.panel(tint(brickDark, 0.75), x0 - 0.22, y1 + 0.36, x1 + 0.22, y1 + 0.42, d + 0.015);
    k.panel(brickDark, u - 0.14, y1 + 1.3, u + 0.14, y1 + 2.2, d + 0.01);
    k.panel(tint(brickDark, 0.6), u - 0.14, y1 + 2.08, u + 0.14, y1 + 2.2, d + 0.015);
  }
}

function crown(k: Kit, q: Span, wall: Mat, d = 0, ext = 0) {
  const { e, m } = q, L = e.len, y = m.hi;
  k.on(e, () => {
    if (wall === brick) {
      if (k.lo) { k.panel(stone, -ext, y - 0.5, L, y + 0.5, 0.1); return; }
      if (!k.hi) { k.box(stone, -ext, y - 0.5, -0.45, L, y + 0.6, 0.12, 'bew'); return; }
      const l = -d - ext;
      k.box(stone, l, y - 0.5, -0.4, L + d, y + 0.42, d + 0.08, 't');
      k.box(tint(stone, 1.06), l - 0.06, y + 0.42, -0.46, L + d + 0.06, y + 0.6, d + 0.15, '');
      k.panel(tint(stone, 0.78), l, y - 0.14, L + d, y - 0.08, d + 0.09);
      if (d) for (const u of bays(0.4, L - 0.4, Math.round((L - 0.8) / 1.3))) k.panel(tint(stone, 0.86), u - 0.45, y + 0.02, u + 0.45, y + 0.32, d + 0.09);
    } else if (k.mid) {
      const c = wall === grey || wall === red ? redDark : tint(wall, 0.8);
      k.box(c, 0, y - 0.3, -0.25, L, y + 0.3, 0.06, k.hi ? 'b' : 'bew');
    }
  });
}

function wallRiser(k: Kit, u: number, y0: number, y1: number, r = 0.38, d = 0) {
  if (k.lo) { k.cbox(riser, u, y0, 0.45, r * 1.7, y1 - y0, r * 1.7, 'bn'); return; }
  const z = d + r + 0.12, n = k.hi ? 12 : 7;
  const row = (y: number, cut: number, rr = r) => Array.from({ length: n + 1 }, (_, i): V3 => { const a = (i / n) * TAU; return ring(u, z, rr, a, y + cut * Math.cos(a)); });
  k.grid(riser, [row(y0, 0), row(y1, 0.55)], { wrap: true });
  if (!k.hi) return;
  k.grid(tint(riser, 0.45), [row(y1, 0.55, r * 0.96), row(y1 - 1.2, 0, r * 0.96)], { wrap: true });
  k.cap(M.shadow, circle(u, z, r, 8), y1 - 1.1);
  for (let y = y0 + 3; y < y1 - 3; y += 4) { k.box(frameM, u - 0.1, y, d, u + 0.1, y + 0.15, z, 'nsew'); collar(k, tint(riser, 0.8), u, z, r + 0.04, y, 0.15, 12); }
  k.tube(riser, [[u, y0 + 1.9, z], [u, y0 + 1.9, d]], r * 0.8, 10, false);
}

function roofFan(k: Kit, x: number, y: number, z: number, r = 0.7, cowl: Mat = silver) {
  if (k.lo) return;
  collar(k, frameM, x, z, r * 0.8, y, 0.75, k.hi ? 8 : 5);
  k.lathe(cowl, x, y + 0.7, z, k.hi ? [[r * 1.1, 0], [r * 0.8, 0.4], [0, 0.65]] : [[r, 0], [0, 0.6]], 8);
}

function unit(k: Kit, x: number, y: number, z: number, w: number, d: number, h: number, fans = 2) {
  if (k.lo) return;
  k.cbox(hood, x, y, z, w, h, d);
  if (!k.hi) return;
  const along = w >= d, L = along ? w : d, r = Math.min(L / fans, Math.min(w, d)) * 0.38;
  for (const o of bays(-L / 2, L / 2, fans)) k.cap(M.shadow, circle(x + (along ? o : 0), z + (along ? 0 : o), r, 10), y + h + 0.03);
  k.box(vent, x - w / 2 + 0.2, y + 0.3, z + d / 2, x + w / 2 - 0.2, y + h - 0.3, z + d / 2 + 0.03, 'newtb');
}

function pack(k: Kit, u: number, y: number, d = 0) {
  if (k.lo) return;
  k.box(flood, u - 0.2, y, d, u + 0.2, y + 0.25, d + 0.25, k.hi ? 'n' : 'newtb');
}

function entrance(k: Kit, d: Door, f: Face) {
  d.done = true;
  const e = d.edge, u = d.u, y = Math.max(0, k.groundAt(...e.at(u, 1.2))), a0 = 2, a1 = e.len - 0.35, top = 3.75, out = 1.25 + f.d;
  k.box(stone, 0.7, top, 0, e.len - 0.2, top + 0.32, out, 'n');
  if (k.lo) return;
  f.holes.push([a0, -3, a1, top]);
  k.panel(ashlar, a0, -1, a1, top, 0.04);
  const lit = { ...glass, glow: 0.9 }, fr = mat('plain', 0xb9bab5, { r: 0.5, m: 0.3 }), z = 0.07;
  const g0 = u - 2.5, g1 = u + 2.3, head = y + 2.45;
  k.panel(lit, g0, head, g1, top - 0.08, z);
  bars(k, fr, g0, head, g1, top - 0.08, 5, 1, 0.08, z + 0.02);
  for (const [a, b] of [[g0, u - 1.05], [u + 1.05, g1]]) {
    k.panel(lit, a, y + 1.05, b, head, z);
    bars(k, fr, a, y + 1.05, b, head, 2, 2, 0.08, z + 0.02);
    if (k.hi) k.box(tint(ashlar, 1.08), a, -1, 0, b, y + 1.05, 0.16, 'nb');
  }
  glassDoor(k, u, y, 2, 2.4, fr, glass, 0.08);
  if (k.hi) for (const q of [g0, g1]) k.box(fr, q - 0.06, y, 0, q + 0.06, top, 0.18, 'ntb');
  if (a1 - g1 > 1.2) {
    const c = (g1 + a1) / 2;
    k.panel(lit, c - 0.35, y + 1.1, c + 0.35, top - 0.15, z);
    bars(k, fr, c - 0.35, y + 1.1, c + 0.35, top - 0.15, 1, 3, 0.08, z + 0.02);
  }
  for (const o of e.doors) {
    if (o.main || o.u < a0 + 0.6 || o.u > a1 - 0.6) continue;
    o.done = true;
    const c = o.u, lv = mat('plain', 0x6f6e69, { r: 0.6, m: 0.2 });
    k.panel(lv, c - 0.9, y - 0.3, c + 0.9, y + 2.2, z);
    bars(k, fr, c - 0.9, y, c + 0.9, y + 2.2, 2, 1, 0.08, z + 0.02);
    if (k.hi) for (let v = y + 0.3; v < y + 1.3; v += 0.2) k.panel(tint(lv, 0.7), c - 0.8, v, c + 0.8, v + 0.07, z + 0.01);
  }
  k.light([u, 3.3, 1.2]);
  if (k.hi) {
    k.panel(tint(stone, 0.8), 0.7, top + 0.1, e.len - 0.2, top + 0.14, out + 0.01);
    for (const o of [-2, 2]) k.cap(flood, rect(u + o - 0.3, 0.7, u + o + 0.3, 1.05), top - 0.02, true);
  }
}

function precipitator(k: Kit) {
  const x0 = -1288.6, x1 = -1277.6, z0 = 286.8, z1 = 303.6, y0 = 10.5, y1 = 18.6, y2 = 22.6;
  k.box(casing, x0, y0, z0, x1, y1, z1, 't');
  k.box(white, x0 - 0.25, y1, z0 - 0.25, x1 + 0.25, y2, z1 + 0.25, '', mat('metal', 0xd4d4d0, { r: 0.6, m: 0.2 }));
  k.solid(x0, y0, z0, x1, y2, z1);
  const zs = bays(z0, z1, 3);
  for (const z of zs) {
    const hw = 2.2;
    loft(k, tint(white, 0.96), xrect(x0, 12.5, 17.4, z - hw, z + hw), xrect(x0 - 2.6, 12.8, 14.6, z - 1.3, z + 1.3));
    const duct = (y: number, o = 0) => { const q = z + (12.8 - Math.min(y, 12.8)) * 0.55; return hrect(x0 - 3.6 - o, q - 1.2 - o, x0 - 1.5 + o, q + 1.2 + o, y); };
    if (k.lo) loft(k, beige, duct(14.6), duct(9.4));
    else { loft(k, beige, duct(14.6), duct(12.8)); loft(k, beige, duct(12.8), duct(9.4)); k.cap(beige, duct(14.6).map((p): XZ => [p[0], p[2]]), 14.6); }
    k.box(beige, x0 - 3.6, 8, z + 0.7, -1287.4, 9.6, z + 3.05, 'e');
    if (k.hi) loft(k, tint(casing, 0.9), hrect(x0 + 1, z - 2.4, x0 + 5, z + 2.4, y0), hrect(x0 + 2.6, z - 0.4, x0 + 3.4, z + 0.4, 8.6));
    if (k.hi) {
      for (let y = 10.2; y < 14.3; y += 1.1) loft(k, tint(beige, 0.8), duct(y, 0.07), duct(y + 0.12, 0.07));
      k.box(frameM, x0 - 0.3, y1 + 0.4, z - 0.5, x0 - 0.25, y1 + 1.4, z + 0.5, 'enstb');
    }
  }
  k.solid(x0 - 3.6, 8, z0 + 1.5, x0, 14.4, z1);
  k.box(beige, -1284.5, 15, 283.5, -1281.5, 18.4, z0, 's');
  if (k.lo) return;
  const S = sides(x0, z0, x1, z1), C = sides(x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25), seam = tint(white, 0.72);
  for (const sd of ['N', 'S', 'E', 'W'] as const) {
    k.on(C[sd], () => {
      const L = C[sd].len;
      k.panel(seam, 0, y1, L, y1 + 0.2, 0.03);
      for (let i = 1; i < 3; i++) k.panel(seam, (L * i) / 3 - 0.06, y1, (L * i) / 3 + 0.06, y2, 0.03);
      if (sd === 'E') for (const u of [3, L - 3]) k.panel(frameM, u - 0.4, y1 + 1.8, u + 0.4, y1 + 2.6, 0.04);
    });
    k.on(S[sd], () => {
      const L = S[sd].len;
      for (const u of [0.15, L / 3, (2 * L) / 3, L - 0.15]) k.box(tint(beige, 0.85), u - 0.18, 8.5, 0, u + 0.18, y1, 0.25, k.hi ? 'nb' : 'newtb');
      if (k.hi) k.panel(seam, 0, y0, L, y0 + 0.4, 0.03);
    });
  }
  k.on(S.S, () => {
    stairTower(k, 5.2, 5.2, 19.6, mat('plain', 0xc9bf8a, { r: 0.6 }), 4);
    k.panel(leaf, 8.4, 19.6, 9.4, 21.7, 0.3);
  });
  if (k.hi) for (const z of zs) loft(k, beige, xrect(x1, 11.5, 17.5, z - 2.2, z + 2.2), xrect(-1273.8, 12.5, 16, z - 1.6, z + 1.6));
  if (k.hi) {
    k.cap(seam, rect(x0 - 0.2, (z0 + z1) / 2 - 0.08, x1 + 0.2, (z0 + z1) / 2 + 0.08), y2 + 0.03);
    for (let x = x0 + 1; x < x1; x += 1.4) k.cap(tint(white, 0.88), rect(x, z0, x + 0.08, z1), y2 + 0.02);
  }
}

function scrubberRoof(k: Kit, y: number) {
  const x = -1298, z = 267, r = 3.7, h = 4.6, drum = mat('plain', 0xa8483c, { r: 0.6, m: 0.15 });
  k.lathe(drum, x, y, z, [[r, 0], [r, h]], 28, { cap: true });
  k.solidPrism(circle(x, z, r, 10), y, y + h);
  k.cbox(drum, x, y + h, z, 1.2, 2, 1.2);
  k.box(red, -1298.4, y, 253.2, -1292.2, y + 2.8, 256.8, 'b', light);
  k.solid(-1298.4, y, 253.2, -1292.2, y + 2.8, 256.8);
  const R = 1.9, path: V3[] = [[-1292.5, y - 0.5, 279.6], [-1292.5, y + 3.6, 279.6], [-1290.5, y + 4.4, 279.4], [-1279, y + 4.2, 278.4], [-1276.5, y + 2, 278.2], [-1276.5, 13, 278.2]];
  pipe(k, silver, path, R, 16, 2.6);
  k.box(redDark, -1279, -3, 275.5, -1271, 13.5, 281, 'b', mid);
  k.solid(-1279, -3, 275.5, -1271, 13.5, 281);
  if (k.lo) return;
  k.lathe(tint(drum, 0.8), x, y + h, z, k.hi ? [[r + 0.1, -0.3], [r + 0.1, 0.05], [r - 0.2, 0.05]] : [[r + 0.1, -0.3], [r + 0.1, 0.05]], 28);
  k.cap(tint(drum, 0.75), circle(x, z, r - 0.2, 16), y + h + 0.06);
  hoop(k, yellow, x, z, r, y + h, 14);
  if (k.hi) pipe(k, redSteel, [[x, y + h + 1.6, z], [x + 2, y + h + 2.4, z + 0.5], [x + r + 0.8, y + h + 1, z + 1], [x + r + 0.8, y, z + 1]], 0.15, 6);
  ladder(k, x, z + r - 0.05, 0, 1, y, y + h);
  lattice(k, frameM, -1285.5, 279, 3, 5, y, y + 6.6);
  k.box(galv, -1287.2, y + 2, 276.3, -1283.8, y + 2.2, 281.7, '');
  k.cbox(red, -1290.5, y, 271.8, 2.6, 0.6, 2.6); k.cyl(drum, -1290.5, y + 0.6, 271.8, 0.6, 1.2, 10);
  for (const [a, b] of [[-1300, 248], [-1290, 248], [-1295, 248], [-1300.5, 258.5]].slice(0, k.pick(4, 2, 0))) roofFan(k, a, y, b, 0.55);
  guard(k, yellow, [[-1281.8, y, 262.3], [-1281.8, y, 275]]);
  guard(k, yellow, [[-1295, y, 284.2], [-1281.8, y, 284.2]]);
  if (k.hi) guard(k, yellow, [[-1288.3, y, 262], [-1288.3, y, 253.8], [-1286.3, y, 253.8]]);
  if (k.hi) {
    for (let i = 0; i < 3; i++) { const q = -1289 + i * 4, zz = 279.27 - i * 0.35, yy = y + 4.37 - i * 0.07; k.tube(tint(silver, 0.8), [[q, yy, zz], [q + 0.2, yy, zz]], R + 0.08, 16, false); }
    k.lathe(tint(drum, 0.8), x, y, z, [[r + 0.25, 0], [r, 0.5]], 28);
    k.on(sides(-1298.4, 253.2, -1292.2, 256.8).S, () => k.panel(leaf, 1, y, 2, y + 2.1, 0.03));
    guard(k, galv, [[-1287.2, y + 2.2, 276.3], [-1283.8, y + 2.2, 276.3]]);
  }
}

function boilerRoof(k: Kit, y: number) {
  const rx = -1266.2, za = 326, zb = 357;
  for (const o of [-0.75, 0.75]) pipe(k, silver, [[rx + o, y, za - 1.5], [rx + o, y + 1.5, za - 1.5], [rx + o, y + 1.5, zb + 1], [rx + o, y, zb + 1]], 0.6, 12, 1);
  if (k.lo) return;
  for (let z = za; z <= zb; z += k.hi ? 3.9 : 7.8) {
    for (const o of [-1.7, 1.7]) bar(k, galv, [rx + o, y, z], [rx + o, y + 2.5, z], 0.2);
    bar(k, galv, [rx - 1.7, y + 2.5, z], [rx + 1.7, y + 2.5, z], 0.2);
    if (k.hi) bar(k, galv, [rx - 1.7, y + 0.8, z], [rx + 1.7, y + 0.8, z], 0.2);
  }
  for (const o of [-1.7, 1.7]) bar(k, galv, [rx + o, y + 2.5, za], [rx + o, y + 2.5, zb], 0.18);
  if (k.hi) for (const o of [-0.5, 0, 0.5]) k.tube(o ? galv : yellow, [[rx + o, y + 2.7, za], [rx + o, y + 2.7, zb]], 0.1, 5, false);
  for (let i = 0; i < 6; i += k.hi ? 1 : 2) roofFan(k, -1264.8, y, 292.5 + i * 5.7, 1, tint(galv, 0.75));
  unit(k, -1269.5, y, 354.5, 1.8, 6, 1.3, 3);
  k.box(beige, -1278, y + 0.2, 302, -1267, y + 2, 304.2, 'w');
  k.box(beige, -1269.2, y, 302, -1267, y + 0.3, 304.2, 'bt');
  for (const o of k.hi ? [0, 0.6] : [0]) k.tube(o ? galv : silver, [[-1272.6 + o, y + 0.6, 306], [-1272.6 + o, y + 0.6, 350]], 0.22, 6, false);
  if (k.hi) for (let z = 307; z < 350; z += 5) k.cbox(frameM, -1272.3, y, z, 1.4, 0.4, 0.2);
  for (const [a, b] of [[-1269, 296], [-1269.5, 318], [-1261, 300], [-1260.5, 341]].slice(0, k.pick(4, 2, 0))) { k.cyl(galv, a, y, b, 0.25, 3.2, 8); if (k.hi) k.cyl(silver, a, y + 2, b, 0.45, 1.4, 10); }
}

function yard(k: Kit, s: Site) {
  const g = s.ground(-1282, 330);
  k.box(beige, -1278.5, 13.5, 303.6, -1275, 17.5, 312, '');
  loft(k, beige, hrect(-1278.5, 309, -1275, 312, 13.5), hrect(-1278.5, 318, -1275, 321, 5));
  k.box(beige, -1278.5, 3, 318, -1275, 6.5, 327.5, 's');
  k.solid(-1278.5, 3, 318, -1275, 6.5, 326);
  k.box(galv, -1281.5, 9.5, 303.6, -1279.5, 9.7, 326, '');
  k.box(white, -1288, -3, 321.5, -1284, 3.6, 325, 'b');
  k.solid(-1288, -3, 321.5, -1284, 3.6, 325);
  k.box(grey, -1283.5, -3, 333.5, -1279.8, 3.5, 341.5, 'b', dark);
  k.solid(-1283.5, -3, 333.5, -1279.8, 3.5, 341.5);
  rackEnd(k, s);
  k.cyl(M.concrete, -1276.2, -3, 350.5, 1.5, 4.2, 14);
  k.cyl(mat('plain', 0xb5a888, { r: 0.5, m: 0.3 }), -1276.2, 1.2, 350.5, 1.2, 4.6, 14);
  k.solidPrism(circle(-1276.2, 350.5, 1.5, 8), -3, 5.8);
  lattice(k, galv, -1286.5, 334.5, 3.2, 4.5, g - 0.3, g + 6);
  if (k.lo) return;
  guard(k, galv, [[-1281.5, 9.7, 306], [-1281.5, 9.7, 326], [-1279.5, 9.7, 326], [-1279.5, 9.7, 312]]);
  for (const z of [310, 317, 325]) for (const x of k.hi ? [-1281.4, -1279.6] : [-1280.5]) bar(k, galv, [x, g - 0.3, z], [x, 9.5, z], 0.25);
  k.cone(galv, -1276.2, 5.8, 350.5, 1.2, 0.6, 14);
  k.box(galv, -1288.2, g + 3.2, 332.2, -1284.8, g + 3.4, 336.8, '');
  guard(k, yellow, [[-1288.2, g + 3.4, 332.2], [-1288.2, g + 3.4, 336.8], [-1284.8, g + 3.4, 336.8]]);
  k.cyl(silver, -1286.5, g + 3.4, 334.5, 0.9, 2.2, 12);
  pipe(k, redSteel, [[-1274.5, 17, 330.8], [-1274.5, 9, 330.8], [-1274.5, 8, 332.3], [-1274.5, 0, 332.3]], 0.3, 8);
  pipe(k, redSteel, [[-1274.5, 17, 322], [-1274.5, 0, 322]], 0.3, 8);
  if (!k.hi) return;
  for (let z = 305; z < 312; z += 1.6) k.box(tint(beige, 0.8), -1278.6, 13.4, z, -1274.9, 17.6, z + 0.14, 'ns');
  for (let z = 321; z < 326; z += 1.6) k.box(tint(beige, 0.8), -1278.6, 2.9, z, -1274.9, 6.6, z + 0.14, 'ns');
  k.on(sides(-1288, 321.5, -1284, 325).W, () => { for (const u of [0.6, 2]) k.panel(vent, u, 1.2, u + 0.9, 2.8, 0.03); });
  for (let i = 0; i < 4; i++) k.cyl(yellow, -1288.8, g - 0.3, 321 + i * 1.5, 0.1, 1.4, 6);
  pipe(k, galv, [[-1276.2, 5, 350.5], [-1274, 5, 350.5]], 0.15, 6);
}

const RACK: [number, number, number, number][] = [
  [1.172, 0.383, 0.303, 0x848b8e], [0.484, 0.316, 0.236, 0xb6babb], [0.442, 1.996, 0.216, 0x41638a], [-0.116, 0.295, 0.215, 0x34383b],
  [-1.414, 0.261, 0.181, 0xb6babb], [-0.487, 1.943, 0.163, 0xb6babb], [-0.635, 0.235, 0.155, 0x34383b], [0.941, 1.922, 0.142, 0xb6babb],
  [-0.049, 1.914, 0.134, 0xb6babb], [1.352, 1.908, 0.128, 0xb0b5b7], [-1.012, 0.152, 0.072, 0xc4901c],
];

function rackEnd(k: Kit, s: Site) {
  const g = [[-1283.2, 345], [-1294.5, 345], [-1294.5, 308], [-1321, 307.5]].reduce((a, [x, z]) => a + s.ground(x, z) / 4, 0);
  const y = g + 5.6, z = 345, x0 = -1282.9, wall = -1274, steel = mat('plain', 0x8e9396, { r: 0.5, m: 0.45 });
  k.solid(-1283, y - 0.4, z - 1.8, wall, y + 2.3, z + 1.8);
  for (const o of [-1.8, 1.8]) {
    k.solid(-1282.55, -3, z + o - 0.15, -1282.25, y, z + o + 0.15);
    if (k.hi) k.box(steel, -1282.55, -1, z + o - 0.15, -1282.25, y + 2, z + o + 0.15, 'b');
    else if (k.lo) k.cbox(steel, -1282.4, -1, z + o, 0.3, y + 1.5, 0.3, 'bt');
    else bar(k, steel, [-1282.4, -1, z + o], [-1282.4, y + 2, z + o], 0.32);
  }
  if (k.lo) { for (const t of [0, 1.7]) k.box(t ? galv : silver, x0, y + t, z - 1.6, wall, y + t + 0.6, z + 1.6, 'ewb'); return; }
  for (const [o, t, r, c] of RACK) {
    if (!k.hi && r < 0.18) continue;
    k.tube(mat('plain', c, { r: 0.45, m: 0.35 }), [[x0, y + t, z + o], [wall, y + t, z + o]], r + 0.008, k.hi ? (r > 0.2 ? 10 : 6) : 6, false);
  }
  for (const t of [0, 1.7]) for (const x of [-1282.4, -1278.2]) {
    if (k.hi) k.box(steel, x - 0.11, y + t - 0.34, z - 1.8, x + 0.11, y + t, z + 1.8, 'ns');
    else if (x > -1280 || !t) bar(k, steel, [x, y + t - 0.17, z - 1.8], [x, y + t - 0.17, z + 1.8], 0.3);
  }
  if (!k.hi) return;
  for (const o of [-1.8, 1.8]) k.box(steel, -1284.4, y - 0.63, z + o - 0.08, wall, y - 0.37, z + o + 0.08, 'ew');
  k.box(galv, x0, y + 1.78, z - 1.55, wall, y + 1.94, z - 0.8, 'ew', coat);
}

function tanks(k: Kit, s: Site) {
  const z = 362.6, r = 3.8, W = -1328.4, E = -1320.2, G = -1324.3;
  const g0 = s.ground(G, z), h = g0 + 10.6, rise = 1.1;
  const roofY = (d: number) => h + (rise * (r - d)) / (r * 0.85);
  const shell = mat('plain', 0xdcdcd6, { r: 0.7, m: 0.05 }), lid = tint(shell, 0.9), seam = tint(shell, 0.72);
  const line = mat('plain', 0xa3a7a8, { r: 0.5, m: 0.35 }), foot = mat('concrete', 0x8f8a80);
  const n = k.pick(32, 12, 8);
  const ringAt = (x: number, d: number, y: number) => Array.from({ length: n + 1 }, (_, i) => ring(x, z, d, (i / n) * TAU, y));
  const hz = 369.5, hy = g0 + 1.2, lift = 0.6, wa = -2.2;
  const lane = (i: number) => ({ y: hy + i * 0.34, z: hz + 0.17 - i * 0.34 });
  const toWall = (x0: number, i: number): V3[] => {
    const { y, z: zz } = lane(i), top = y + lift;
    return [[x0, y, zz], [-1330.2, y, zz], [-1329.8, top, zz], [-1328.9, top, zz], [-1328.5, y, zz], [-1327.5, y, zz]];
  };
  for (const [t, x] of [W, E].entries()) {
    const g = s.ground(x, z), f = g + 0.4;
    k.solidPrism(circle(x, z, r, 10), -3, h + 0.8);
    k.grid(lid, [ringAt(x, r, h), ringAt(x, r * 0.15, h + rise)], { wrap: true });
    if (!k.hi) k.poly(lid, ringAt(x, r * 0.15, h + rise).slice(0, n));
    if (k.lo) { k.grid(shell, [ringAt(x, r, -3), ringAt(x, r, h)], { wrap: true }); continue; }
    if (k.hi) {
      k.grid(foot, [ringAt(x, r + 0.3, g - 1), ringAt(x, r + 0.3, f)], { wrap: true });
      k.grid(foot, [ringAt(x, r + 0.3, f), ringAt(x, r - 0.05, f)], { wrap: true });
    } else k.grid(foot, [ringAt(x, r + 0.4, g - 0.3), ringAt(x, r - 0.05, f + 0.1)], { wrap: true });
    const i0 = k.buf.count, ys = k.hi ? [f, g + 2.6, h - 3.5, h] : [f, h];
    k.grid(shell, ys.map((y) => ringAt(x, r, y)), { wrap: true });
    const { col } = k.buf;
    ys.forEach((_, j) => { for (let i = 0; i <= n; i++) {
      const q = hash((i % n) + t * 50), v = j === 0 ? 0.62 + 0.16 * q : j === ys.length - 1 ? 0.82 + 0.18 * hash((i % n) * 3 + t * 7) : 0.97 + 0.03 * q;
      const c = (i0 + j * (n + 1) + i) * 3;
      col[c] *= v; col[c + 1] *= v * (j ? 1 : 0.98); col[c + 2] *= v * (j ? 1 : 0.94);
    } });

    if (t) hoop(k, galv, x, z, r - 0.12, h, 10, Math.PI + 0.2, Math.PI * 3 - 0.2);
    else hoop(k, galv, x, z, r - 0.12, h, 5, 0.2, 2.75);

    const a = t ? -1.8 : wa;
    (k.hi ? [-0.08, 0.08] : [0]).forEach((o, i) => {
      const b = a + o, y = t ? hy + 0.6 : lane(k.hi ? i : 1).y, p = ring(x, z, r + 0.35, b, y);
      const pts: V3[] = [ring(x, z, r - 0.9, b, roofY(r - 0.9) - 0.1), ring(x, z, r - 0.9, b, h + 0.75), ring(x, z, r + 0.35, b, h + 0.75), p, ...(t ? [[p[0], y, 368.6] as V3] : toWall(p[0], k.hi ? i : 1))];
      if (k.hi) pipe(k, line, pts, 0.12, 5, 0.2);
      else k.tube(line, pts.slice(1), 0.18, 5, false);
      if (k.hi) for (const yy of [g + 5, g + 8.3]) bar(k, frameM, ring(x, z, r - 0.05, b, yy), ring(x, z, r + 0.35, b, yy), 0.07);
    });
    if (!k.hi) continue;
    k.lathe(line, x, h + rise - 0.05, z, [[0.6, 0], [0.35, 0.1], [0.35, 0.5], [0, 0.7]], 8);
    const ribsN = t ? 18 : 10;
    for (let i = 0; i < ribsN; i++) {
      const b = (i / ribsN) * TAU + 0.3, w = 0.06, A = r - 0.1, B = 0.6;
      k.polyTo(seam, [ring(x, z, A, b - w / A, roofY(A) + 0.03), ring(x, z, A, b + w / A, roofY(A) + 0.03), ring(x, z, B, b + w / B, roofY(B) + 0.03), ring(x, z, B, b - w / B, roofY(B) + 0.03)], [0, 1, 0]);
    }
    const m = t ? 1.3 : 3.3;
    k.tube(seam, [ring(x, z, r - 0.1, m, g + 1.4), ring(x, z, r + 0.16, m, g + 1.4)], 0.38, 10, false);
    k.tube(tint(shell, 0.86), [ring(x, z, r + 0.16, m, g + 1.4), ring(x, z, r + 0.22, m, g + 1.4)], 0.46, 10);
    const c = t ? -2.35 : wa + 0.26, oy = t ? g + 1 : lane(1).y, q = ring(x, z, r + 0.6, c, oy), v = ring(x, z, r + 0.3, c, oy);
    const out: V3[] = t ? [[q[0], oy, 368.6]] : [[q[0], oy, 367.6], [ring(x, z, r + 0.35, wa + 0.08, oy)[0], oy, 367.6]];
    pipe(k, line, [ring(x, z, r - 0.1, c, oy), q, ...out], 0.1, 5, 0.15);
    k.cbox(frameM, v[0], v[1] - 0.18, v[2], 0.3, 0.36, 0.3, '');
    k.cap(redSteel, circle(v[0], v[2], 0.22, 8), v[1] + 0.34);
    bar(k, frameM, up(v, 0.15), up(v, 0.34), 0.05);
  }
  if (k.lo) return;

  const d0 = W + 1.2, d1 = E - 2.6, dy = roofY(1.2) + 0.1;
  k.box(galv, d0, dy - 0.12, z - 0.55, d1, dy, z + 0.55, k.hi ? '' : 'b');
  for (const o of [-0.55, 0.55]) guard(k, galv, [[d0, dy, z + o], [d1, dy, z + o]]);

  const la = 2.55, lp = ring(W, z, r - 0.05, la, 0);
  if (k.hi) ladder(k, lp[0], lp[2], Math.cos(la), -Math.sin(la), g0 + 0.3, h);
  else k.face(lp[0], lp[2], Math.cos(la), -Math.sin(la), () => k.panel(frameM, -0.25, g0, 0.25, h + 1, 0.3));

  if (!k.hi) return;
  for (const [x, y] of [[-1330.35, hy], [-1329.35, hy + lift]]) {
    bar(k, frameM, [x, g0 - 0.2, hz], [x, y + 0.4, hz], 0.14);
    bar(k, frameM, [x, y - 0.15, hz - 0.45], [x, y - 0.15, hz + 0.45], 0.1);
  }
  for (const x of [W + r - 0.4, E - r + 0.4]) for (const o of [-0.5, 0.5]) bar(k, galv, [x, h, z + o], [x, dy - 0.1, z + o], 0.08);
  const wk = (d: number, o: number) => ring(W, z, d, la + o / d, roofY(d) + 0.06);
  k.polyTo(galv, [wk(r - 0.05, -0.35), wk(r - 0.05, 0.35), wk(0.9, 0.35), wk(0.9, -0.35)], [0, 1, 0]);
  const hp = ring(E, z, 2.4, 0.5, roofY(2.4));
  k.cyl(shell, hp[0], hp[1] - 0.2, hp[2], 0.4, 0.45, 8);
}

function conveyor(k: Kit, s: Site) {
  const x0 = -1315.4, x1 = -1307.6, z0 = 358.7, z1 = 365.6, g = s.ground(-1311.4, 362.1), top = g + 16.5, cz = 362.6;
  k.box(red, x0, -3, z0, x1, top, z1, 'b', dark);
  k.solid(x0, -3, z0, x1, top, z1);
  const T = sides(x0, z0, x1, z1);
  for (const e of Object.values(T)) {
    ribs(k, e, g, top, redDark, 1.9);
    k.on(e, () => {
      k.panel(coat, 0, -3, e.len, g + 0.8, 0.05);
      if (k.hi) k.box(redDark, -0.05, top - 0.3, -0.2, e.len + 0.05, top + 0.25, 0.06, 'b');
    });
  }
  k.on(T.W, () => win(k, 5.2, top - 3.2, 1, 1.3, 1, 2));
  roofFan(k, -1313, top, 362.5, 0.7); roofFan(k, -1310.5, top, 362.5, 0.7);

  const A: V3 = [x1 - 0.4, g + 6.8, cz], B: V3 = [-1269, 20.4, cz], E: V3 = [-1260, 20.6, cz];
  gallery(k, A, B); gallery(k, [-1269.6, 20.4, cz], E, 3.04, 3.04, false);
  const p = lerp(A, B, 0.42); trestle(k, p, [1, 0, 0], s.ground(p[0], p[2]));
  for (let i = 0; i < 8; i++) { const a = lerp(A, B, i / 8), b = lerp(A, B, (i + 1) / 8), c = (a[1] + b[1]) / 2; k.solid(a[0], c - 1.5, cz - 1.5, b[0], c + 1.5, cz + 1.5); }
  k.solid(B[0], 18.9, cz - 1.5, E[0], 22, cz + 1.5);
  if (k.mid) k.beam(dark, up(lerp(A, B, 0.47), 1.72), up(lerp(A, B, 0.6), 1.72), 2.2, 0.2);

  const fx = -1313, C: V3 = [fx, g + 0.6, 316], D: V3 = [fx, g + 13.6, 359.5];
  gallery(k, C, D, 3.2, 2.8);
  for (const t of [0.45, 0.75]) { const q = lerp(C, D, t); trestle(k, q, [0, 0, 1], s.ground(q[0], q[2])); }
  for (let i = 0; i < 12; i++) { const a = lerp(C, D, i / 12), b = lerp(C, D, (i + 1) / 12), c = (a[1] + b[1]) / 2; k.solid(fx - 1.6, c - 1.4 < g + 2.2 ? -3 : c - 1.4, a[2], fx + 1.6, c + 1.4, b[2]); }
}

function headHouse(k: Kit, y: number) {
  const x0 = -1260.5, x1 = -1253, z0 = 356, z1 = 366, top = 22.8;
  k.box(red, x0, y, z0, x1, top, z1, 'b', light);
  k.solid(x0, y, z0, x1, top, z1);
  const m0 = -1267.5, m1 = x0, n0 = 364.3, n1 = 369.5, mt = 22.2;
  k.box(red, m0, y, n0, m1 + 0.5, mt, n1, 'b');
  k.box(redDark, m0 - 0.6, mt, n0 - 0.6, m1 + 0.8, mt + 0.3, n1 + 0.6, '', dark);
  k.solid(m0, y, n0, m1, mt, n1);
  const S = sides(m0, n0, m1 + 0.5, n1);
  for (const e of [S.S, S.W]) k.on(e, () => {
    const g = pane(k, glass, 0.6);
    k.panel(g, 0.5, mt - 1.5, e.len - 0.5, mt - 0.5, k.lo ? 0.1 : 0.04);
    bars(k, sash, 0.5, mt - 1.5, e.len - 0.5, mt - 0.5, Math.round(e.len / 1.2), 1, 0.1, 0.07);
  });
  k.box(redSteel, x1, 15, 357.4, x1 + 0.75, top - 0.4, 358.2, 'w');
  if (k.lo) return;
  const H = sides(x0, z0, x1, z1);
  for (const e of Object.values(H)) { ribs(k, e, y, top, redDark, 2.5); if (k.hi) k.on(e, () => k.box(redDark, 0, top - 0.25, -0.2, e.len, top + 0.2, 0.06, 'b')); }
  k.on(H.S, () => win(k, 5.6, 19.6, 1, 1.3, 1, 2));
  k.cyl(galv, -1256.5, y, 372.6, 0.25, 1.6, 8);
  k.cyl(white, -1270.5, y, 369.5, 0.7, 2.4, 12);
  unit(k, -1270.8, y, 366.8, 1.6, 2.4, 1.2);
  guard(k, galv, [[-1272.8, y + 0.6, 365], [-1272.8, y + 0.6, 372.9], [-1254.2, y + 0.6, 372.9], [-1254.2, y + 0.6, 367]]);
}

export default {
  key: 'neil_abbott_plant', name: 'William Lamont Abbott Power Plant', ids: ['osm:way/143926573'], match: /(?!)/,
  ref: [-1305.6, 242.7, -1236.6, 373.9], height: 13.5, range: 1.5, ownCollision: true, view: [0.8, 0.6],
  absorbs: [[-1328, 363.5], [-1313.3, 287.4], [-1311.4, 362.1]],
  doors: [{ at: [-1253.4, 366.4], main: true }],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, red, 14, dark); k.solidPrism(s.poly, -3, 14); return; }
    const T = 13.2, NH = 21.5, SP = 21, SB = 17.6, SE = 18, NW = 16;
    const poly = (r: XZ[], hi: number, wall: Mat, roof: Mat, m?: (e: Edge) => Mat): Mass => ({ r, lo: -3, hi, wall, roof, mat: m });
    const turbine = poly([[-1253, 243], [-1237.9, 242.7], [-1236.6, 361.7], [-1253, 361.9]], T, brick, dark, (e) => (e.side === 'N' ? red : brick));
    const north = poly([[-1274.5, 243], [-1253, 243], [-1253, 288], [-1271, 288], [-1271, 273.5], [-1274.5, 271]], NH, red, mid);
    const spine: Mass = { ...block(-1258.5, 288, -1253, 360, SP, red, light), mat: (e) => (e.side === 'W' && e.mid[1] > 322 ? brick : red) };
    const south = block(-1274, 288, -1258.5, 360, SB, brick, mid);
    const end = block(-1273.6, 360, -1253.4, 373.7, SE, brick, dark);
    const scrub = poly([[-1305.5, 243.5], [-1286, 243.2], [-1286, 253.5], [-1288, 253.5], [-1288, 262], [-1281.5, 262], [-1281.5, 284.5], [-1295, 284.5], [-1305.3, 263.1]], NW, red, roofW, (e) => (e.side === 'N' && e.len > 10 ? grey : red));
    const annex = block(-1286, 243.2, -1282, 253.5, 4.8, red, mid);
    const court = poly([[-1288, 253.5], [-1282, 253.5], [-1282, 255], [-1274.5, 255], [-1274.5, 271], [-1271, 273.5], [-1271, 288], [-1287.6, 288], [-1287.6, 284.5], [-1281.5, 284.5], [-1281.5, 262], [-1288, 262]], 9.5, redDark, mid);
    const under = block(-1287.6, 288, -1274, 304, 9, beige, mid);
    const shed = block(-1288.5, 304, -1274, 314, 5.2, red, dark);
    const low = block(-1279.6, 360, -1273.6, 366, 6.6, brick, dark);
    const list = [turbine, north, spine, south, end, scrub, annex, court, under, shed, low];
    const spans = masses(k, s, list);

    for (const q of spans) {
      const { e, m } = q, L = e.len, y0 = Math.max(q.from, 0), wall = m.mat?.(e) ?? m.wall, sd = e.side;
      const gnd = s.ground(...e.at(L / 2, 1));
      const f = face(k), skinned = wall === brick && ((m === turbine && (sd === 'E' || sd === 'S')) || (m === end && sd !== 'N'));
      const joint = m === turbine && sd === 'S' ? e.a[0] + 1253.4 : 0;
      crown(k, q, wall, skinned ? f.d : 0, joint);
      if (wall === red || wall === grey) ribs(k, e, y0, m.hi - 0.3, wall === red ? redDark : tint(grey, 0.8), 3);

      if (m === turbine && sd === 'E') {
        k.on(e, () => {
          let u = 1.4; const pitch = 3.8, groups = [6, 4, 10, 5, 2], gaps = [1.2, 2.6, 1.2, 1.2];
          groups.forEach((n, gi) => {
            for (let i = 0; i < n; i++, u += pitch) {
              const c = u + pitch / 2;
              tall(k, c, 2.5, 1.75, 7, { cols: 4, f, slot: true, vent: gi < 2 && (gi > 0 || i > 1) });
              if (gi < 3 && !(gi === 2 && i > 7)) {
                if (k.hi) f.holes.push([c - 0.65, 0.7, c + 0.65, 1.3]);
                if (k.hi) k.panel(leaf, c - 0.65, 0.7, c + 0.65, 1.3, 0.1);
              }
              if (k.hi && i === 1) pack(k, u, 11.2, f.d);
              if (k.hi && ((gi === 0 && i === 3) || (gi === 2 && (i === 1 || i === 3)))) { k.relief(rollup, u - 0.5, 1.2, u + 0.5, 4.2, 0.4, f.d + 0.05); k.panel(frameM, u - 0.06, -0.5, u + 0.06, 1.2, f.d + 0.12); }
            }
            if (gi < 4) { wallRiser(k, u + (gi === 1 ? 0.7 : gaps[gi] / 2), -1.5, T + 3.2, 0.36, f.d); u += gaps[gi]; }
          });
          masonry(k, f, L, plinth, 2.3, T, true, false);
        });
      } else if (m === turbine && sd === 'S') {
        k.on(e, () => {
          const o = 0.4 - joint;
          for (const u of [2.3, 6.5, 10.3, 14.1]) tall(k, u + o, 2.5, 2.2, 7, { cols: 5, f, slot: true });
          wallRiser(k, 4.4 + o, -1, T + 3.4, 0.42, f.d);
          pack(k, 0.75 + o, 9.3, f.d);
          if (k.hi) pack(k, 12.2 + o, 4.2, f.d);
          masonry(k, f, L, plinth, 2.3, T, false, false, joint);
        });
      } else if (m === turbine) {
        k.on(e, () => {
          k.relief(plinth, 0, -3, L, gnd + 2.4, 0.05);
          shutter(k, 6.2, gnd, 3.6, 3.6);
          if (k.lo) return;
          k.panel(redDark, 2.6, gnd - 0.3, 3.6, gnd + 2.1, 0.08);
          pipe(k, riser, [[12.1, gnd + 3.4, 0], [12.1, gnd + 3.4, 1.7], [12.1, gnd + 0.8, 1.7]], 0.7, 10, 0.9);
          k.box(M.concrete, 10.8, -3, 0.6, 13.4, gnd + 0.9, 2.8, 'b');
        });
        if (sd === 'N') { const [x, z] = e.at(12.1, 1.7); k.solid(x - 1.3, -3, z - 1.1, x + 1.3, gnd + 2.2, z + 1.7); }
      } else if (m === north) {
        k.on(e, () => {
          if (sd === 'N') {
            k.relief(plinth, 0, -3, L, gnd + 2.4, 0.05);
            for (const u of [L - 8.5, L - 4]) grille(k, vent, tint(vent, 0.7), u - 1, 12.5, u + 1, 15.5);
            if (k.mid) {
              const w = L - 1.5;
              k.box(galv, w - 7, 2.8, 0, w - 5, 3, 1.8, '');
              k.panel(leaf, w - 6.5, 3, w - 5.5, 5.1, 0.05);
              guard(k, yellow, [[w - 7, 3, 0.1], [w - 7, 3, 1.8], [w - 5, 3, 1.8]]);
              k.beam(galv, [w - 5, 2.9, 0.9], [w, gnd, 0.9], 1.2, 0.2);
              guard(k, yellow, [[w - 5, 3, 1.5], [w, gnd, 1.5]]);
              pack(k, w - 6, 5.6); pack(k, 5, 6);
            }
          } else if (sd === 'E') {
            if (k.hi) { k.relief(tint(louver, 0.8), 1.9, 15.5, 20.1, 19.7, 0.4); k.at(0, 0, 0.4, 0, () => grille(k, louver, tint(louver, 0.72), 2, 15.6, 20, 19.6, 8)); }
            else grille(k, louver, tint(louver, 0.72), 2, 15.6, 20, 19.6, 8);
            if (k.mid) for (const u of [26, 35]) {
              grille(k, tint(louver, 1.15), tint(louver, 0.8), u - 1, 14.2, u + 1, 16.6);
              grille(k, tint(louver, 1.15), tint(louver, 0.8), u - 1, 18.6, u + 1, 19.8);
              pipe(k, white, [[u - 1.4, 14.8, 0], [u - 1.4, 14.8, 0.5], [u - 1.4, NH + 1, 0.5], [u - 1.4, NH + 1, -1.5]], 0.16, 6);
            }
          }
        });
      } else if (m === spine) {
        k.on(e, () => {
          if (sd === 'E') {
            k.panel(brick, 0, T, L, T + 2.8, 0.05);
            for (const u of bays(3, L - 6, 8)) win(k, u, 17.8, 1.2, 1.5, 2, 2);
            ladder(k, 12, 0, 0, 1, T, SP, false);
          } else if (sd === 'W' && k.mid) {
            for (const u of bays(4, L - 8, 6)) if (hash(u) > 0.3) k.relief(wall === brick ? riser : redSteel, u - 0.8, SB + 0.6, u + 0.8, SB + 2.2, 0.9);
          }
        });
      } else if (m === end && skinned) {
        k.on(e, () => {
          if (sd === 'S') {
            const c = L / 2;
            for (const o of [-5.6, 0, 5.6]) {
              tall(k, c + o, 2.1, o ? 1.8 : 3.8, 9.3, { cols: o ? 4 : 8, spandrel: 0.25, f, tiers: 5, mull: o ? [] : [0.25, 0.75] });
              win(k, c + o, 13.8, 1.05, 2.1, 3, 5, 0.35, f);
              if (k.hi) { k.panel(tint(brick, 0.86), c + o - (o ? 1.15 : 2.15), 11.4, c + o + (o ? 1.15 : 2.15), 11.85, f.d + 0.01); k.panel(tint(brickDark, 0.75), c + o - (o ? 1.15 : 2.15), 11.79, c + o + (o ? 1.15 : 2.15), 11.85, f.d + 0.015); }
            }
            pack(k, c - 3.3, 6, f.d); pack(k, c + 3.3, 6, f.d);
            masonry(k, f, L, base, 2.1, SE);
          } else if (sd === 'E') {
            for (const u of bays(1.2, L - 0.6, 3)) tall(k, u, 4.1, 1.6, 7.3, { cols: 4, spandrel: 0, f, tiers: 5 });
            for (const d of e.doors) if (d.main) entrance(k, d, f);
            masonry(k, f, L, base, 2.1, SE, false, false);
          } else {
            if (k.mid) pack(k, L / 2, 8, f.d);
            masonry(k, f, L, base, 2.1, SE, false, false);
          }
        });
      } else if (m === south && sd === 'W') {
        k.on(e, () => {
          if (q.from < 0) k.relief(base, 0, -3, L, 1.6, 0.05);
          for (const z of [308.5, 334.6]) {
            const u = e.u(-1274, z);
            if (u < 1.5 || u > L - 1.5) continue;
            if (z < 310) grille(k, mat('plain', 0x3f4a44, { r: 0.7 }), mat('plain', 0x6b6f66), u - 1, 6.5, u + 1, 13.5);
            else tall(k, u, 3.5, 1.7, 9, { lit: 0.4, tiers: 4 });
          }
          const su = e.u(-1274, 339.9);
          if (su > 4 && su < L - 4) stairTower(k, su, gnd, SB + 0.6, galv, 3.2);
        });
      } else if (m === scrub) {
        k.on(e, () => {
          if (wall === grey) {
            k.panel(red, 0, 11.5, L, NW, 0.06);
            for (const u of bays(2, L - 2, 3)) grille(k, mat('plain', 0x3a2c2c), redDark, u - 1.8, 12.8, u + 1.8, 14.4, 2);
            guard(k, yellow, [[2, gnd, 0.8], [L - 2, gnd, 0.8]]);
          } else if (q.from < 0) {
            k.panel(tint(red, 0.7), 0, -3, L, gnd + 1, 0.05);
            if (sd === 'S' && k.mid) { k.panel(leaf, 2, gnd - 0.3, 3.1, gnd + 2.1, 0.07); pack(k, 2.55, gnd + 2.6); }
          }
        });
      } else if (m === shed && sd === 'W') {
        k.on(e, () => { shutter(k, L / 2, gnd, 3.6, 3.4); pack(k, L / 2, 4.5); });
      }
      for (const d of e.doors) {
        if (m === end && sd === 'E' && e.doors.some((o) => o.main) && d.u > 1.6 && d.u < L - 1.6) d.done = true;
        else steelDoor(k, d, leaf, tint(stone, 0.9));
      }
    }
    for (const d of s.doors) if (!d.done && !list.some((m) => inside(m.r, ...d.at))) steelDoor(k, d, leaf, tint(stone, 0.9));

    k.box(brick, -1253.45, -3, 360, -1252.9, SE, 361.88, 'bw', dark);
    k.solid(-1253.4, -3, 360, -1253, SE, 361.9);
    if (k.mid) k.box(stone, -1253.45, SE - 0.5, 361.5, -1252.9, SE + 0.42, 362.24, 'bew');
    k.box(red, -1253.2, -3, 242.98, -1252.8, T, 243.4, 'bst');
    const ex = (z: number) => -1237.9 + (1.3 * (z - 242.7)) / 119;
    k.cap(membrane(0x6a6a6c), [[-1252.6, 243.3], [ex(243.3) - 0.4, 243.1], [ex(251) - 0.4, 251], [-1252.6, 251]], T + 0.04);
    if (k.mid) {
      k.box(tint(stone, 0.8), -1253, T, 290.8, ex(291) - 0.3, T + 0.5, 291.2);
      unit(k, -1246, T, 357, 2, 1.6, 1.1, 1);
      k.cbox(white, -1240, T, 356.5, 0.9, 1.6, 0.9);
      if (k.hi) for (const z of [262, 305, 330]) roofFan(k, -1245, T, z, 0.45);
    }

    let i = 0;
    for (const z of [253.6, 263]) for (const x of [-1272.3, -1265.2, -1258.2]) intake(k, x, NH, z, i++);
    for (const z of [258.5, 267.6]) {
      stack(k, -1269.5, z, NH, 37, 1.4, true);
      k.cbox(tint(stackM, 1.1), -1269.5, NH, z, 3.8, 1.2, 3.8);
    }
    k.cyl(galv, -1254.5, NH, 248, 0.6, 3.6, 10);
    unit(k, -1257.5, NH, 275.5, 3.6, 2.4, 1.5, 3); unit(k, -1257.5, NH, 280.5, 2.2, 2.6, 1.4, 2); unit(k, -1265, NH, 282.5, 2.6, 2.2, 1.4, 1);
    if (k.mid) {
      k.box(galv, -1266.5, NH, 284, -1262, NH + 0.8, 285);
      for (const x of [-1262, -1260.5]) k.cyl(coat, x, SP, 290, 0.3, 3.5, 8);
    }

    for (const [x, z] of [[-1262.2, 328.6], [-1261.7, 337], [-1261.6, 345.6]]) {
      stack(k, x, z, SB, 36.5, 1.15);
      k.cbox(tint(stackM, 1.1), x, SB, z, 3, 1.4, 3);
      if (k.mid) k.box(silver, x + 1.4, SB, z - 1, -1258.5, SB + 1.8, z + 1, 'bew');
    }
    boilerRoof(k, SB);
    chimney(k, -1280, 329);
    scrubberRoof(k, NW);
    for (const z of [258.5, 267]) {
      k.box(hood, -1278.6, 9.5, z - 2.2, -1274.5, 12.5, z + 2.2, 'be');
      if (k.hi) for (let q = z - 1.8; q < z + 2; q += 0.6) k.box(vent, -1278.9, 9.8, q, -1278.6, 12.2, q + 0.1, 'e');
    }
    if (k.hi) { unit(k, -1285.5, 9.5, 257, 3, 3, 1.6); lattice(k, galv, -1277, 262.8, 2, 3.6, 9.5, 12.5); }
    precipitator(k);
    yard(k, s);
    headHouse(k, SE);
    conveyor(k, s);
    tanks(k, s);
    silo(k, -1314.2, 287.6, s.ground(-1314.2, 287.6));
    if (k.hi) {
      k.light([-1290, 7, 309], 0xffd9a8, 1, 22);
      k.light([-1290, 7, 287], 0xffd9a8, 1, 20);
      k.light([-1277, 7, 355], 0xffd9a8, 1, 20);
      k.light([-1270, 6, 240], 0xffd9a8, 1, 20);
    }
  },
} satisfies Model;
