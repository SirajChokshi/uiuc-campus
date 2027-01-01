import type { XZ } from '../../../core/data.ts';
import { Edge, M, mat, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const blue = mat('plain', 0x0f66cc, { r: 0.55 });
const blueD = mat('plain', 0x0d5fc0, { r: 0.55 });
const trimW = mat('plain', 0xd8dce0, { r: 0.6 });
const steel = mat('plain', 0x8a8c8e, { r: 0.45, m: 0.5 });
const dark = mat('plain', 0x2b2a29, { r: 0.6, m: 0.3 });
const slats = [0x6e645f, 0x625954, 0x7a6f67, 0x685e58].map((c) => mat('wood', c));
const planks = [0x8f7d66, 0x85745f, 0x99876f, 0x7c6d5b].map((c) => mat('wood', c));
const timber = mat('wood', 0x7a5a40);
const gravel = mat('concrete', 0x8a807a);
const leaf = mat('foliage', 0x4f7a3a);
const roofM = mat('plain', 0x9c8078, { r: 0.7, m: 0.2 });
const hatch = mat('plain', 0x4a443e, { glow: 0.15 });
const pine = mat('wood', 0xb09068);
const oak = mat('wood', 0x6b4430);
const shed = mat('plain', 0x9a9c9c, { r: 0.7 });
const paint = (c: number) => mat('plain', c, { r: 0.9 });
const spray = [0xe07a38, 0xe0b448, 0x46a0a0, 0x4a72b8, 0xcc6488, 0x70a050, 0x8a6ab0, 0xf0e8d8].map(paint);
const grounds = [0xb8b0a0, 0x5a7298, 0xc8b090, 0x7a9a94, 0xa8808a].map(paint);
const ink = paint(0x24242a), chalk = paint(0xece6da);

const FRONT: XZ[] = [[1538.9, -574.2], [1538.7, -582.8], [1541.1, -582.8], [1541.3, -574.2]];
const REAR: XZ[] = [[1538.6, -586.8], [1538.5, -593.8], [1540.9, -593.8], [1541, -586.8]];

const YAW = Math.atan2(0.7, 35.5);
const W = 6.1, GATE = 3.8, HEAD = 3.3, TOP = 8.9;
const GAP0 = 3.25, GAP1 = 5.85, F0 = -0.45, F1 = -0.2;

function drape(k: Kit, m: Mat, pts: [number, number][], z0: number, z1: number, lift: (t: number) => number, walk = true, step = 2) {
  const n = Math.max(1, Math.ceil(Math.abs(z1 - z0) / step));
  const row = (i: number) => {
    const t = i / n, z = z0 + (z1 - z0) * t, [a, b] = [pts[0][0] + (pts[1][0] - pts[0][0]) * t, pts[0][1] + (pts[1][1] - pts[0][1]) * t];
    const y = (x: number) => k.terrain(x, z) + lift(t);
    return [[a, y(a), z], [b, y(b), z]] as [V3, V3];
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = row(i), [c, d] = row(i + 1);
    k.polyTo(m, [a, b, d, c], [0, 1, 0]);
    if (walk) {
      k.solidQuad(a, b, d, c);
      for (const [p, q, s] of [[a, c, -1], [b, d, 1]] as [V3, V3, number][]) k.polyTo(tint(m, 0.7), [p, q, [q[0], q[1] - 0.4, q[2]], [p[0], p[1] - 0.4, p[2]]], [s, 0, 0]);
    }
  }
}

function screenRow(k: Kit, y0: number, y1: number, rows: number, cols: number) {
  const x0 = 0.2, x1 = W - 0.2, cw = (x1 - x0) / cols, rh = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rh + rh * 0.16, h = rh * 0.68;
    if (k.lo) { k.box(slats[1], x0, y, -0.36, x1, y + h, -0.29, 'bew'); continue; }
    if (!k.hi) { k.box(slats[r % 4], x0, y, -0.36, x1, y + h, -0.29, 'ew'); continue; }
    for (let c = 0; c < cols; c++) {
      const a = x0 + c * cw + 0.012, z = (r + c) % 2 ? -0.36 : -0.32;
      k.box(slats[(r * 3 + c) % 4], a, y, z, a + cw - 0.024, y + h, z + 0.04, '');
    }
  }
  if (k.hi) for (let c = 1; c < cols; c++) k.box(dark, x0 + c * cw - 0.04, y0, -0.43, x0 + c * cw + 0.04, y1, -0.37, 'tb');
}

function front(k: Kit) {
  for (const x of [0, W - 0.2]) k.box(steel, x, -1, F0, x + 0.2, GATE, F1);
  for (const x of [0.08, W - 0.26]) k.box(steel, x, GATE, F0, x + 0.18, TOP, F1);
  for (const [y, h] of [[GATE, 0.2], [4.75, 0.22], [TOP - 0.18, 0.18]]) k.box(steel, 0.08, y, F0 - 0.01, W - 0.08, y + h, F1 + 0.01, '');
  if (k.hi) for (let i = 0; i < 24; i++) for (const x of [0.17, W - 0.17]) k.panel(dark, x - 0.02, 4 + i * 0.2, x + 0.02, 4.04 + i * 0.2, F1 + 0.005);
  screenRow(k, GATE + 0.2, 4.75, k.pick(5, 5, 3), 6);
  screenRow(k, 4.97, TOP - 0.18, k.pick(24, 18, 10), 6);

  k.box(blue, 0.22, HEAD, F0 + 0.02, W - 0.22, GATE, F1 + 0.12, 't');
  k.box(blue, GAP1, -1, F0, W - 0.12, HEAD, F1 + 0.05);
  k.box(blue, 0.18, -1, F1 - 0.02, GAP0, HEAD - 0.02, F1 + 0.1);
  k.box(dark, 0.15, HEAD - 0.04, F1, W - 0.15, HEAD + 0.04, F1 + 0.14, '');
  if (k.hi) for (let x = 0.8; x < GAP0 - 0.1; x += 0.6) k.panel(blueD, x, -0.1, x + 0.012, HEAD - 0.04, F1 + 0.105);
  if (k.mid) for (const x of [0.18, GAP0 - 0.05]) k.panel(trimW, x, -0.2, x + 0.05, HEAD - 0.02, F1 + 0.11);
  if (k.hi) k.relief(dark, GAP0 - 0.25, 1, GAP0 - 0.2, 1.5, 0.05, F1 + 0.1);

  k.solid(0, -2, F0, GAP0, GATE, F1 + 0.1);
  k.solid(GAP1, -2, F0, W, GATE, F1 + 0.05);
  k.solid(0, HEAD, F0, W, TOP, F1);

  if (k.mid) {
    k.box(mat('plain', 0x1e2022), 3.9, 2.6, -1.6, 5.2, 3.15, -1.54, '');
    for (let i = 0; i < 3; i++) k.panel(mat('plain', i ? 0xb8b4aa : 0xd8c36a), 4.15, 2.98 - i * 0.14, 4.95 - i * 0.12, 3.03 - i * 0.14, -1.535);
  }
  if (k.hi) for (const x of [4.0, 5.08]) { k.box(dark, x, 3.15, -1.58, x + 0.02, GATE - 0.1, -1.56, 'tb'); k.box(dark, x - 0.02, GATE - 0.12, -1.65, x + 0.04, GATE - 0.08, F0, 's'); }
}

function table(k: Kit, x: number, z: number) {
  const y = k.terrain(x, z);
  k.solid(x - 0.7, y - 1, z - 0.9, x + 0.7, y + 0.78, z + 0.9);
  if (k.lo) return;
  k.box(pine, x - 0.38, y + 0.72, z - 0.9, x + 0.38, y + 0.78, z + 0.9, '');
  for (const s of [-1, 1]) k.box(pine, x + s * 0.6 - 0.13, y + 0.42, z - 0.9, x + s * 0.6 + 0.13, y + 0.47, z + 0.9, '');
  for (const d of [-0.65, 0.65]) {
    k.box(pine, x - 0.72, y + 0.36, z + d - 0.03, x + 0.72, y + 0.42, z + d + 0.03, '');
    for (const s of [-1, 1]) k.beam(pine, [x + s * 0.6, y, z + d], [x + s * 0.22, y + 0.72, z + d], 0.06);
  }
}

function planter(k: Kit, x: number, z: number) {
  const y = k.terrain(x, z);
  k.solid(x - 0.3, y - 1, z - 1.1, x + 0.3, y + 0.6, z + 1.1);
  k.box(timber, x - 0.3, y - 0.3, z - 1.1, x + 0.3, y + 0.6, z + 1.1, 'b', mat('soil', 0x4a3a2e));
  if (k.mid) for (const d of k.hi ? [-0.7, 0, 0.7] : [-0.5, 0.5]) k.ball(leaf, x, y + 0.8, z + d, 0.32, 0.38, 0.4, 8);
}

function chair(k: Kit, m: Mat, x: number, y: number, z: number, yaw: number) {
  if (!k.hi) return;
  k.at(x, y, z, yaw, () => {
    k.box(m, -0.21, 0.43, -0.21, 0.21, 0.47, 0.21, '');
    k.box(m, -0.2, 0.62, -0.22, 0.2, 0.95, -0.19, '');
    for (const a of [-0.18, 0.18]) for (const b of [-0.19, 0.18]) k.box(m, a - 0.02, 0, b - 0.02, a + 0.02, b < 0 ? 0.62 : 0.43, b + 0.02, 'tb');
  });
}

function bistro(k: Kit, x: number, y: number, z: number, m: Mat) {
  k.solid(x - 0.35, y - 1, z - 0.35, x + 0.35, y + 0.76, z + 0.35);
  if (k.lo) return;
  k.box(dark, x - 0.36, y + 0.72, z - 0.36, x + 0.36, y + 0.76, z + 0.36, '');
  k.box(dark, x - 0.04, y, z - 0.04, x + 0.04, y + 0.72, z + 0.04, 'tb');
  chair(k, m, x, y, z - 0.62, 0);
  chair(k, m, x, y, z + 0.62, Math.PI);
}

function barrel(k: Kit, x: number, z: number) {
  const y = k.terrain(x, z);
  k.solid(x - 0.28, y - 1, z - 0.28, x + 0.28, y + 0.95, z + 0.28);
  if (k.lo) return;
  k.lathe(oak, x, y, z, [[0.25, -0.1], [0.31, 0.45], [0.25, 0.95]], 12, { cap: true });
  if (k.hi) for (const h of [0.25, 0.65]) k.cyl(dark, x, y + h, z, 0.3, 0.05, 12);
  chair(k, oak, x + 0.05, y, z + 0.65, Math.PI);
  chair(k, oak, x + 0.05, y, z - 0.65, 0);
}

const rnd = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

function blob(k: Kit, m: Mat, x: number, y: number, rx: number, ry: number, z: number, n = 7, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
    pts.push([x + u * c - v * s, y + u * s + v * c, z]);
  }
  k.poly(m, pts);
}

function stroke(k: Kit, m: Mat, a: P2, b: P2, w: number, z: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, h = w / 2, nx = -uy * h, ny = ux * h;
  const p: P2 = [a[0] - ux * h * 0.7, a[1] - uy * h * 0.7], q: P2 = [b[0] + ux * h * 0.7, b[1] + uy * h * 0.7];
  k.quad(m, [p[0] - nx, p[1] - ny, z], [q[0] - nx, q[1] - ny, z], [q[0] + nx, q[1] + ny, z], [p[0] + nx, p[1] + ny, z]);
}

function letters(k: Kit, x0: number, y: number, w: number, h: number, fill: Mat, shine: Mat, z: number, r: () => number) {
  const n = Math.max(3, Math.round(w / (h * 0.62))), cw = w / n, rise = (r() - 0.5) * h * 0.6;
  if (!k.hi) { stroke(k, fill, [x0 + h * 0.3, y - rise / 2], [x0 + w - h * 0.3, y + rise / 2], h * 0.7, z + 0.01); return; }
  const t = h * 0.26, shade = tint(fill, 0.78);
  const seg = (A: P2, B: P2, o: number) => {
    stroke(k, ink, [A[0] + t * 0.2, A[1] - t * 0.2], [B[0] + t * 0.2, B[1] - t * 0.2], t * 1.4, z + o);
    stroke(k, fill, A, B, t, z + 0.008 + o);
  };
  for (let i = 0; i < n; i++) {
    const cx = x0 + cw * (i + 0.5), cy = y + rise * (i / (n - 1) - 0.5) + (r() - 0.5) * h * 0.18;
    const gw = cw * 0.95, gh = h * (0.62 + r() * 0.25), o = 0.002 * (i % 3);
    const at = (u: number, v: number): P2 => [cx + (u - 0.5) * gw + (v - 0.5) * gh * 0.3, cy + (v - 0.5) * gh];
    const A = at(0.1 + r() * 0.2, 0), B = at(0.15 + r() * 0.25, 1);
    seg(A, B, o);
    seg(at(0.2, 0.55 + r() * 0.45), at(1.0, 0.3 + r() * 0.7), o);
    seg(at(0.2, r() * 0.4), at(0.9, r() * 0.5), o);
    stroke(k, shade, [A[0] + t * 0.25, A[1]], [cx - gw * 0.1 + t * 0.25, cy], t * 0.4, z + 0.015);
    stroke(k, shine, [B[0] - t * 0.25, B[1] - t * 0.3], [B[0] - t * 0.4, B[1] - gh * 0.35], t * 0.2, z + 0.016);
  }
}

function flower(k: Kit, x: number, y: number, s: number, petal: Mat, z: number) {
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; blob(k, petal, x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.45, s * 0.28, z, 6, a); }
  blob(k, spray[1], x, y, s * 0.25, s * 0.25, z + 0.006, 6);
}

function tags(k: Kit, x0: number, y0: number, x1: number, y1: number, count: number, z: number, r: () => number, pal = spray) {
  if (!k.hi) return;
  for (let i = 0; i < count; i++) {
    const m = pal[Math.floor(r() * pal.length)], x = x0 + 0.3 + r() * (x1 - x0 - 0.6), y = y0 + 0.25 + r() * (y1 - y0 - 0.5), s = 0.08 + r() * 0.18, zz = z + 0.0005 * (i % 8);
    if (i % 3 === 0) {
      blob(k, m, x, y, s * 0.6, s * 0.45, zz, 5, r() * 3);
      for (let j = 0; j < 3; j++) { const fx = x + (r() - 0.5) * s * 2.6, fy = y + (r() - 0.5) * s * 2.2, f = 0.02 + r() * 0.03; k.poly(m, [[fx - f, fy - f, zz], [fx + f, fy - f * 0.5, zz], [fx, fy + f, zz]]); }
    } else {
      let p: P2 = [x - s, y - s * 0.3];
      const n = 4, lean = (r() - 0.5) * s;
      for (let j = 1; j <= n; j++) { const q: P2 = [x - s + ((j + (r() - 0.5) * 0.9) * 2.2 * s) / n, y + (j % 2 ? 0.6 : -0.4) * s * (0.2 + r()) + (lean * j) / n]; stroke(k, m, p, q, 0.025 + s * 0.08, zz); p = q; }
    }
  }
}

function flecks(k: Kit, x0: number, y0: number, x1: number, y1: number, count: number, z: number, r: () => number, pal: Mat[]) {
  if (!k.hi) return;
  for (let i = 0; i < count; i++) {
    const m = pal[Math.floor(r() * pal.length)], x = x0 + 0.15 + r() * (x1 - x0 - 0.3), y = y0 + 0.15 + r() * (y1 - y0 - 0.3), s = 0.03 + r() * r() * 0.11, a = r() * 3;
    const dx = Math.cos(a) * s * 1.3, dy = Math.sin(a) * s * 1.3, zz = z + 0.0004 * (i % 6), q = 0.4 + r() * 0.5;
    k.quad(m, [x - dx, y - dy, zz], [x + dy * q, y - dx * q, zz], [x + dx * 0.8, y + dy * 0.8, zz], [x - dy * 0.7, y + dx * 0.7, zz]);
  }
}

function cloud(k: Kit, m: Mat, x0: number, x1: number, y: number, h: number, z: number, r: () => number) {
  if (!k.hi) { k.panel(m, x0 + 0.2, y - h * 0.4, x1 - 0.2, y + h * 0.4, z); return; }
  const n = Math.max(2, Math.round((x1 - x0) / (h * 0.8))), cw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) blob(k, m, x0 + cw * (i + 0.5), y + (r() - 0.5) * h * 0.25, cw * 0.85, h * (0.5 + r() * 0.15), z, 8);
}

function painted(k: Kit, x0: number, y0: number, x1: number, y1: number, seed: number, z = 0.01, ground?: Mat) {
  const r = rnd(seed), i = Math.floor(r() * 7), w = x1 - x0, h = y1 - y0;
  k.panel(ground ?? grounds[seed % grounds.length], x0, y0, x1, y1, z);
  if (k.lo) return;
  tags(k, x0, y0, x1, y1, Math.round(w * h * 1.2), z + 0.006, r, [...spray, ink]);
  flecks(k, x0, y0, x1, y1, Math.round(w * h * 4), z + 0.004, r, [...spray, ink]);
  const ph = Math.min(h * 0.5, 0.95);
  letters(k, x0 + 0.2, y0 + h * 0.55, w - 0.4, ph, spray[i], spray[7], z + 0.012, r);
}

function murals(k: Kit) {
  const east = new Edge([1541.6 - (0.8 * 13.8) / 36.6, -574], [1541.6 - 0.8 / 36.6, -561.2]);
  const west = new Edge([1535.5 - (0.7 * 7.2) / 35.5, -567.3], [1535.5 - (0.7 * 34.5) / 35.5, -594.6]);
  for (const e of [east, west]) k.on(e, () => k.solid(0, -2, -0.4, e.len, 7, 0.03));
  if (k.lo) return;
  const gE = k.terrain(1541, -568), z = 0.025;
  const blues = [spray[3], chalk, spray[2], paint(0x8a6a50), paint(0x2a4a90)];
  k.on(east, () => {
    const L = east.len, r = rnd(11);
    k.panel(mat('brick', 0xd8c8a8), 0, -0.5, L, 7.2, z);
    k.panel(paint(0xc9b48c), 4.6, 3.0, L, 7.2, z + 0.003);
    k.panel(paint(0xcfc6b6), 5.2, -0.5, L, 3.0, z + 0.003);
    cloud(k, paint(0x3f7fb8), 5.8, 12.2, 4.6, 3.0, z + 0.006, r);
    cloud(k, paint(0x6f9cc8), 6.2, 12.0, 0.8, 1.5, z + 0.006, r);
    cloud(k, paint(0xb4a48c), 1.2, 4.2, 1.3, 1.6, z + 0.006, r);
    if (k.hi) {
      flecks(k, 5.2, 0, L, 3.3, 280, z + 0.008, r, blues);
      flecks(k, 0, 0, 5.2, 3.2, 120, z + 0.008, r, [spray[3], chalk, paint(0x8a6a50), paint(0x5a5048), spray[0]]);
      flecks(k, 5.4, 3.2, L, 6.4, 80, z + 0.008, r, [spray[2], spray[5], chalk, spray[3]]);
      tags(k, 5.4, 0, L - 0.2, 3.2, 50, z + 0.012, r, blues);
      for (let i = 0; i < 9; i++) {
        const x = 0.6 + i * 0.5, y = 5.0 + (i % 3) * 0.3;
        stroke(k, chalk, [x, y], [x, y + 1.4], 0.1, z + 0.01);
        stroke(k, chalk, [x, y + 1.4], [x + 0.5, y + 1.4], 0.1, z + 0.01);
        stroke(k, chalk, [x + 0.25, y - 0.2], [x + 0.25, y + 0.9], 0.1, z + 0.01);
      }
      tags(k, 0, 0, 5.4, 3.4, 60, z + 0.012, r, [...spray, ink, chalk]);
      for (let i = 0; i < 16; i++) blob(k, spray[5], 5.9 + i * 0.4, 3.3 + r() * 0.3, 0.3, 0.1, z + 0.04, 5, (r() - 0.5) * 1.4);
      for (const [x, y, s] of [[6.1, 3.6, 0.34], [9.0, 4.4, 0.26], [11.7, 3.9, 0.5]]) flower(k, x, y, s, spray[6], z + 0.042);
    }
    letters(k, 5.7, 4.7, 6.6, 2.2, spray[2], chalk, z + 0.018, r);
    letters(k, 0.6, 4.5, 4.2, 1.3, spray[0], spray[1], z + 0.018, r);
    letters(k, 3.0, 3.0, 2.4, 0.9, spray[4], spray[7], z + 0.018, r);
  }, gE);
  const gW = k.terrain(1535.6, -580);
  k.on(west, () => {
    const L = west.len, r = rnd(23), n = 7, w = L / n;
    k.panel(mat('brick', 0xcfc6b4), 0, -0.5, L, 3.8, z);
    for (let i = 0; i < n; i++) {
      const a = i * w, y = 1.6 + (i % 3) * 0.35;
      cloud(k, grounds[(i + 1) % grounds.length], a + 0.5, a + w - 0.5, y, 1.9, z + 0.006, r);
      tags(k, a, 0.1, a + w, 3.7, 10, z + 0.012, r, [...spray, ink]);
      flecks(k, a, 0.1, a + w, 3.7, 30, z + 0.008, r, [...spray, ink]);
      letters(k, a + 0.5, y, w - 1.0, 1.0, spray[(i * 3 + 1) % 7], spray[7], z + 0.018, r);
      if (k.hi && i % 2 === 0) flower(k, a + w - 0.4, 3.2, 0.32, spray[(i + 4) % 7], z + 0.018);
    }
  }, gW);
}

function yard(k: Kit) {
  drape(k, M.concrete, [[-0.1, W + 0.1], [-0.1, W + 0.1]], 1.9, -0.1, () => 0.05, false);
  drape(k, gravel, [[0.02, W], [0.02, W]], -0.1, -33.9, () => 0.07, false, k.pick(2, 3, 6));
  const walk: [[number, number][], number, number, (t: number) => number][] = [
    [[[3.3, 5.8], [3.3, 5.8]], -0.1, -2.5, (t) => 0.08 + 0.04 * t],
    [[[2.7, 5.0], [2.7, 5.0]], -2.5, -6.8, () => 0.12],
    [[[2.7, 5.0], [2.4, 4.4]], -6.8, -11.5, () => 0.12],
    [[[2.4, 4.4], [1.8, 5.9]], -11.5, -14.0, () => 0.12],
    [[[1.8, 3.7], [1.8, 3.7]], -14.0, -31.4, () => 0.12],
    [[[1.8, 3.7], [1.8, 3.7]], -31.4, -33.2, (t) => 0.12 - 0.04 * t],
  ];
  walk.forEach(([pts, z0, z1, lift], i) => {
    drape(k, planks[i % 2], pts, z0, z1, lift);
    if (!k.hi) return;
    const at = (z: number, s: number): V3 => {
      const t = (z - z0) / (z1 - z0), x = pts[0][s] + (pts[1][s] - pts[0][s]) * t;
      return [x, k.terrain(x, z) + lift(t) + 0.008, z];
    };
    for (let z = z0 - 0.02; z > z1 + 0.25; z -= 0.25) k.polyTo(planks[Math.floor(k.rnd() * 4)], [at(z, 0), at(z, 1), at(z - 0.23, 1), at(z - 0.23, 0)], [0, 1, 0]);
  });

  container(k, [[0.2, -1.4], [0.2, -6.6], [2.5, -6.6], [2.5, -1.4]], 0x9a3a34, 3, true);

  barrel(k, 5.5, -10.6);
  table(k, 0.95, -10.4);
  table(k, 0.95, -17.5);
  table(k, 0.95, -28.5);
  planter(k, 0.45, -22.5);
  planter(k, 5.6, -24.7);

  const g = k.terrain(1, -33);
  k.box(shed, 0.2, g - 0.5, -33.8, 1.6, g + 2.3, -32.4, 'b', tint(shed, 0.8));
  k.solid(0.2, g - 1, -33.8, 1.6, g + 2.3, -32.4);
  if (k.mid) k.panel(tint(shed, 0.85), 0.5, g + 0.05, 1.3, g + 2.0, -32.39);
  const f = k.terrain(2, -34.1);
  k.solid(0.05, f - 1, -34.25, 3.6, f + 3.6, -34.05);
  for (const x of [0.1, 1.8, 3.5]) k.cbox(dark, x, f - 0.5, -34.15, 0.12, 4.1, 0.12);
  k.box(shed, 0.1, f - 0.5, -34.2, 3.6, f + 2.3, -34.1);
  if (k.lo) k.box(pine, 0.1, f + 2.3, -34.2, 3.6, f + 3.6, -34.1, 'b');
  else {
    for (const y of [2.35, 3.0, 3.55]) k.box(timber, 0.1, f + y, -34.2, 3.6, f + y + 0.08, -34.05, '');
    for (let x = 0.15; x < 3.5; x += k.pick(0.24, 0.48, 1)) k.box(pine, x, f + 2.35, -34.05, x + k.pick(0.16, 0.32, 0.3), f + 3.63, -34.01, 'ntb');
  }

  for (let i = 0; i < 4; i++) {
    const z = -9 - i * 6, y = k.terrain(3, z) + 4.2;
    k.light([3, y, z - 1.5], 0xffc98a, 1, 9);
    if (!k.hi) continue;
    const p = (t: number): V3 => [0.05 + (W - 0.1) * t, y + 0.6 - Math.sin(t * Math.PI) * 0.7, z - 3 * t];
    for (let j = 0; j < 10; j++) { k.beam(dark, p(j / 10), p((j + 1) / 10), 0.015); const q = p((j + 0.5) / 10); k.cbox(M.lamp, q[0], q[1] - 0.12, q[2], 0.08, 0.1, 0.08, ''); }
  }
}

function container(k: Kit, [sw, nw, ne, se]: XZ[], c: number, seed: number, east = false) {
  const e = new Edge(sw, se), L = Math.hypot(nw[0] - sw[0], nw[1] - sw[1]);
  const g = Math.min(...[sw, nw, ne, se].map((p) => k.terrain(p[0], p[1]))) + 0.05, w = e.len, H = 2.9;
  const body = mat('plain', c, { r: 0.6, m: 0.2 }), rib = tint(body, 0.86), edgeM = mat('plain', tint(body, 0.72).c, { r: 0.8 });
  k.solidPrism([sw, se, ne, nw], g - 2, g + H);
  k.on(e, () => {
    k.box(body, 0, -1, -L, w, H, 0, 'b', roofM);
    if (k.mid) {
      for (const y of [-0.02, H - 0.14]) k.box(edgeM, -0.03, y, -L - 0.03, w + 0.03, y + 0.15, 0.03, '');
      for (const x of [-0.03, w - 0.11]) for (const z of [-L - 0.03, -0.11]) k.box(edgeM, x, 0, z, x + 0.14, H, z + 0.14, 'tb');
      for (let z = -0.3; z > -L + 0.2; z -= k.pick(0.3, 0.6, 1)) k.box(rib, east ? w : -0.03, 0.13, z - 0.12, east ? w + 0.03 : 0, H - 0.14, z, east ? 'wtb' : 'etb');
    }
    if (k.mid) {
      painted(k, 0.15, 0.2, w - 0.15, H - 0.2, seed, 0.01, body);
      k.face(w, -L, 0, -1, () => painted(k, 0.15, 0.2, w - 0.15, H - 0.2, seed + 5, 0.01, body));
    }
    k.face(east ? w : 0, 0, east ? 1 : -1, 0, () => {
      const [a, b, c0, c1] = east ? [0.5, 2.6, 3.0, L - 0.4] : [0.6, 2.7, 3.1, L - 0.4];
      k.panel(dark, a - 0.08, 0.95, b + 0.08, 2.25, 0.05);
      k.panel(hatch, a, 1.03, b, 2.17, 0.06);
      if (!k.mid) return;
      k.relief(timber, a - 0.1, 0.97, b + 0.1, 1.05, 0.3, 0.03);
      k.box(pine, a, 2.3, 0, b, 2.35, 0.6, '');
      painted(k, c0, 1.1, c1, 2.3, seed + 1, 0.05, grounds[1]);
      if (!k.hi) return;
      const r = rnd(seed + 9);
      if (east) {
        k.panel(grounds[1], 0.1, 0.05, L - 0.1, 0.95, 0.04);
        flecks(k, 0.1, 0.05, L - 0.1, 0.95, 50, 0.042, r, [...spray, ink]);
        tags(k, b, 2.2, L - 0.1, 2.85, 6, 0.045, r, [chalk, spray[1], spray[2]]);
        tags(k, 0.1, 2.2, a, 2.85, 2, 0.045, r, [chalk, spray[1]]);
      }
      tags(k, 0.1, 0.1, L - 0.1, 1.0, 22, 0.045, r, [chalk, spray[3], spray[4], ink, spray[2]]);
      letters(k, 0.8, 0.55, east ? 3.8 : 2.6, 0.6, chalk, spray[3], 0.05, r);
      for (const x of [a + 0.15, b - 0.15]) k.beam(dark, [x, 1.6, 0.06], [x, 2.3, 0.54], 0.03);
      tags(k, 0.1, 1.0, a, 2.8, 3, 0.045, r);
      tags(k, c0, 2.1, c1 + 0.3, 2.85, 8, 0.045, r);
      for (let x = a + 0.15; x < b - 0.6; x += 0.75) {
        k.panel(grounds[0], x, 1.6, x + 0.65, 2.1, 0.07);
        for (let i = 0; i < 6; i++) k.panel(i ? ink : spray[0], x + 0.07, 2.02 - i * 0.07, x + 0.55 - (i % 3) * 0.1, 2.035 - i * 0.07, 0.078);
      }
      k.panel(dark, a, 1.3, b, 1.33, 0.075);
      for (let x = a + 0.2; x < b - 0.1; x += 0.3) k.panel(spray[Math.floor(r() * 7)], x, 1.33, x + 0.07, 1.52, 0.07);
    });
  }, g);
}

function lounge(k: Kit, [sw, nw, ne, se]: XZ[]) {
  const e = new Edge(sw, se), L = Math.hypot(nw[0] - sw[0], nw[1] - sw[1]);
  const g = Math.max(...[sw, nw, ne, se].map((p) => k.terrain(p[0], p[1]))) + 0.1, w = e.len, H = 2.75, T = 0.1;
  const frame = mat('plain', 0x5a3a30, { r: 0.7, m: 0.2 }), floor = mat('concrete', 0x9a9894);
  k.on(e, () => {
    k.box(frame, 0, -1, -L, w, 0, 0, 'b', floor);
    k.solid(0, -2, -L, w, 0, 0);
    k.box(grounds[0], w - T, 0, -L, w, H, 0);
    k.solid(w - T, -2, -L, w, H, 0);
    k.box(grounds[0], 0, 0, -L, w, H, -L + T);
    k.solid(0, -2, -L, w, H, -L + T);
    k.box(frame, 0, H - 0.12, -L, w, H, 0, '', roofM);
    k.solid(0, H - 0.18, -L, w, H, 0);
    for (const [x, z] of [[0.06, -0.06], [w - 0.06, -0.06], [0.06, -L / 2], [0.06, -L + 0.06]]) {
      k.cbox(frame, x, 0, z, 0.08, H - 0.12, 0.08, 'tb');
      k.solid(x - 0.06, -2, z - 0.06, x + 0.06, H, z + 0.06);
    }
    k.face(w - T, -L, -1, 0, () => { for (let i = 0; i < 3; i++) painted(k, 0.15 + (i * (L - 0.3)) / 3, 0.05, 0.15 + ((i + 1) * (L - 0.3)) / 3, H - 0.13, 20 + i * 3); });
    painted(k, 0.12, 0.05, w - 0.12, H - 0.13, 31, -L + T + 0.01, mat('plain', 0x3a4a78, { r: 0.9 }));
    if (k.mid) k.face(w, -L, 0, -1, () => painted(k, 0.1, 0.1, w - 0.1, H - 0.2, 8));
    if (k.hi) {
      const r = rnd(5), y = H - 0.13;
      k.polyTo(grounds[2], [[0.1, y, -0.1], [w - 0.1, y, -0.1], [w - 0.1, y, -L + 0.1], [0.1, y, -L + 0.1]], [0, -1, 0]);
      for (let i = 0; i < 26; i++) {
        const x = 0.4 + r() * (w - 0.8), z = -0.4 - r() * (L - 0.8), s = 0.15 + r() * 0.25, yy = y - 0.01 - (i % 4) * 0.004;
        k.polyTo(spray[i % 8], Array.from({ length: 5 }, (_, j): V3 => [x + Math.cos(j * 1.2566) * s, yy, z + Math.sin(j * 1.2566) * s * 1.3]), [0, -1, 0]);
      }
      k.box(M.lamp, w - T - 0.05, H - 0.3, -L + 0.4, w - T - 0.01, H - 0.26, -0.4, 'e');
    }
    k.light([w / 2, H - 0.6, -L / 2], 0xffc98a, 0.9, 7);
    for (const [i, z] of [-2.0, -4.6, -7.2].entries()) bistro(k, w * 0.58, 0, z, [oak, steel, spray[5]][i]);

    const z1 = -L * 0.45, top = H + 2.1;
    k.solid(0, H, -L, w, top, z1);
    for (const x of [0.06, w - 0.06]) for (const z of [z1 - 0.06, -L + 0.06]) k.cbox(frame, x, H, z, 0.12, top - H, 0.12, 'b');
    if (k.lo) { k.box(slats[1], 0, H, -L, w, top, z1, 'b'); return; }
    k.box(dark, 0.3, H, -L + 0.3, w - 0.1, top - 0.1, z1 - 0.3, 'b');
    const n = k.pick(8, 5, 3), p = (top - H) / n;
    for (let i = 0; i < n; i++) {
      const y = H + i * p + p * 0.2, m = slats[i % 4];
      k.box(m, 0, y, -L, 0.05, y + p * 0.6, z1, k.hi ? '' : 'b');
      k.box(m, 0, y, z1 - 0.05, w, y + p * 0.6, z1, k.hi ? '' : 'b');
      k.box(m, 0, y, -L, w, y + p * 0.6, -L + 0.05, k.hi ? '' : 'b');
    }
    if (k.hi) for (let i = 0; i < 6; i++) k.panel(spray[i], 0.3 + i * 0.32, H + 0.3 + (i % 2) * 0.7, 0.55 + i * 0.32, H + 0.9 + (i % 2) * 0.7, z1 - 0.29);
  }, g);
}

export default {
  key: 'old_sipyard',
  name: 'The Old Sipyard',
  ids: ['osm:way/402050779'],
  match: /(?!)/,
  ref: [1538.7, -582.8, 1541.3, -574.2],
  absorbs: [[1539.75, -590.3]],
  datum: [1538.55, -560.15],
  ownCollision: true,
  ownsStorefronts: ['eu-the-old-sipyard'],
  height: 3,
  range: 1,
  view: [0, 1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    lounge(k, FRONT);
    if (!s.surveyed) return;
    container(k, REAR, 0x6e5a78, 12);
    murals(k);
    k.at(1535.5, 0, -560.1, YAW, () => { front(k); yard(k); });
  },
} satisfies Model;
