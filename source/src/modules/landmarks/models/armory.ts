import { M, mat, offset, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const brick = mat('brick', 0x80473b);
const brickD = mat('brick', 0x573026);
const stone = mat('stone', 0xcfc5ae);
const trim = mat('plain', 0xd2c8b1);
const trimD = mat('plain', 0xa79e8a);
const trimS = mat('plain', 0x6f685b);
const para = mat('stone', 0xa9a394);
const sashF = mat('plain', 0xe8e6de, { r: 0.5 });
const roofM = mat('metal', 0xc4c9cd, { r: 0.65, m: 0.2 });
const ribM = mat('plain', 0xd3d7da, { r: 0.6, m: 0.2 });
const stucco = mat('plain', 0xddd8cc);
const stuccoD = mat('plain', 0xbdb8ac);
const soffit = mat('plain', 0xa9a498);
const pierM = mat('plain', 0xe6e3da, { r: 0.6 });
const rimM = mat('plain', 0x7c7f80, { r: 0.6, m: 0.3 });
const flat = mat('concrete', 0x66625e);
const glass = mat('glass', 0x59626a);
const glassD = mat('glass', 0x4a5258);
const wallG = mat('glass', 0x666e75, { r: 0.3, m: 0.35, glow: 0.55 });
const louver = mat('plain', 0x8b9091, { r: 0.6, m: 0.3 });
const shadeM = mat('plain', 0x2a2622);
const wood = mat('wood', 0x5a3d2b);
const doorG = mat('glass', 0x3e4448, { glow: 1.1 });
const leafM = mat('plain', 0x8e887a, { r: 0.5, m: 0.3 });


const CX = -405, CZ = 304.4, LEN = 130, CAPL = 5.5;
const A = 35.1, B = 26.55, Y0 = 2.5, BASE = 7.4, EAVE = 11.4, TOWER = 12.1;
const CORN = 7.1, SILL = 1.45, SPRING = 4.35, WW = 2.2;
const FAR: Mat = { s: 'facade', c: 0x56606a, r: 0.3, m: 0.3, glow: 0.6 };

function arc(n: number, inset = 0, cut = EAVE): P2[] {
  const a = A - inset, b = B - inset, t0 = Math.asin(Math.min(0.95, Math.max(0, (cut - Y0) / b)));
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = t0 + ((Math.PI - 2 * t0) * i) / n; return [Math.cos(t) * a, Y0 + Math.sin(t) * b]; });
}

function shellArc(k: Kit, m: Mat, x0: number, x1: number, pts: P2[]) {
  k.grid(m, pts.map(([d, y]): V3[] => [[x0, y, CZ + d], [x1, y, CZ + d]]));
}

function strip(k: Kit, m: Mat, o: P2[], i: P2[], z: number) {
  for (let j = 0; j < o.length - 1; j++) k.quad(m, [i[j][0], i[j][1], z], [o[j][0], o[j][1], z], [o[j + 1][0], o[j + 1][1], z], [i[j + 1][0], i[j + 1][1], z]);
}

function reveal(k: Kit, m: Mat, p: P2[], z0: number, z1: number, dir: number, cy = Y0, cx = 0) {
  for (let j = 0; j < p.length - 1; j++) {
    const [a, b] = [p[j], p[j + 1]];
    k.polyTo(m, [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], [dir * (a[0] + b[0] - 2 * cx), dir * (a[1] + b[1] - 2 * cy), 0]);
  }
}

const HOOD = -0.7, HOODCUT = 10.4;

function endWall(k: Kit, x: number, dir: number, n: number) {
  const sillY = 10, HW = 25.1, TOP = 24.3, cy = 8.2, IB = TOP - cy, IA = HW / Math.sqrt(1 - ((sillY - cy) / IB) ** 2);
  const a0 = Math.asin((sillY - cy) / IB);
  const inner = (g = 0) => Array.from({ length: n + 1 }, (_, i): P2 => { const t = a0 + ((Math.PI - 2 * a0) * i) / n; return [Math.cos(t) * (IA + g), cy + Math.sin(t) * (IB + g)]; });
  const top = (u: number) => cy + (IB + 0.3) * Math.sqrt(Math.max(0, 1 - (u / (IA + 0.3)) ** 2));
  const half = (y: number) => (IA + 0.3) * Math.sqrt(Math.max(0, 1 - ((y - cy) / (IB + 0.3)) ** 2));
  const D = k.lo ? 0.1 : -3.2, floorY = BASE - 0.2;
  k.face(x, CZ, dir, 0, () => {
    const outer = arc(n, HOOD, HOODCUT), inn = inner(), foot = outer[0][0];
    strip(k, stucco, outer, inn, 0);
    strip(k, rimM, outer, arc(n, HOOD + 0.3, HOODCUT), 0.06);
    if (k.lo) k.panel(stucco, -HW, floorY, HW, sillY, 0);
    for (const s of [-1, 1]) k.panel(stucco, s < 0 ? -foot : HW, floorY, s < 0 ? -HW : foot, HOODCUT, 0);
    if (k.mid) {
      reveal(k, soffit, inn, D, 0, -1, cy);
      if (k.hi) { strip(k, stuccoD, inner(0.45), inn, 0.15); reveal(k, stuccoD, inner(0.45), 0, 0.15, 1, cy); reveal(k, soffit, inn, 0, 0.15, -1, cy); }
      k.panel(stuccoD, -HW, floorY, HW, sillY, D);
      k.box(stucco, -HW, sillY - 0.4, D, HW, sillY, 0, 'new');
      for (const s of [-1, 1]) k.polyTo(soffit, [[s * HW, floorY, 0], [s * HW, sillY, 0], [s * HW, sillY, D], [s * HW, floorY, D]], [-s, 0, 0]);
    }
    k.poly(wallG, inner(k.lo ? 0 : 0.3).map(([u, y]): V3 => [u, y, D]));
    const nb = 13, bay = 3.8, row = 4.4, pw = 0.4;
    for (let i = 1; i < nb; i++) {
      const u = (i - nb / 2) * bay, t = top(u);
      if (k.hi) k.box(pierM, u - pw, sillY, D, u + pw, t, D + 0.5, 'nb');
      else k.panel(pierM, u - pw, sillY, u + pw, t, D + 0.1);
    }
    for (let y = sillY + row; y < TOP - 1.5; y += row) { const l = Math.min(HW, half(y)); k.panel(pierM, -l, y - 0.11, l, y + 0.11, D + 0.12); }
    if (k.lo) return;
    for (let i = 0; i < nb; i++) {
      const u0 = (i - nb / 2) * bay + pw, w = bay - 2 * pw;
      for (const f of [1, 2]) { const u = u0 + (f * w) / 3, t = top(u); if (t > sillY) k.panel(sashF, u - 0.07, sillY, u + 0.07, t, D + 0.08); }
      if ([2, 4, 7, 10].includes(dir > 0 ? i : nb - 1 - i)) k.panel(louver, u0, sillY + (i % 2 ? 1.2 : 0), u0 + (i === 2 ? w / 3 : w), sillY + row - 0.1, D + 0.04);
      if (k.hi) k.panel(sashF, u0, sillY + row / 2 - 0.04, u0 + w, sillY + row / 2 + 0.04, D + 0.05);
    }
  });
}

const seg = (k: Kit, cx: number, cy: number, r: number): P2[] => {
  const n = k.pick(8, 4, 4);
  return Array.from({ length: n + 1 }, (_, i): P2 => [cx + Math.cos((Math.PI * i) / n) * r, cy + Math.sin((Math.PI * i) / n) * r]);
};
const fan = (k: Kit, m: Mat, p: P2[], z: number) => k.poly(m, p.map(([a, b]): V3 => [a, b, z]));
const disc = (k: Kit, m: Mat, cx: number, cy: number, rx: number, ry: number, z: number, n = k.pick(12, 8, 6)) =>
  fan(k, m, Array.from({ length: n }, (_, i): P2 => [cx + Math.cos((2 * Math.PI * i) / n) * rx, cy + Math.sin((2 * Math.PI * i) / n) * ry]), z);
function bar(k: Kit, m: Mat, a: P2, b: P2, w: number, z: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * w, ny = ((b[0] - a[0]) / l) * w;
  k.quad(m, [a[0] - nx, a[1] - ny, z], [b[0] - nx, b[1] - ny, z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}
const ring = (k: Kit, m: Mat, cx: number, cy: number, r0: number, r1: number, z: number) => strip(k, m, seg(k, cx, cy, r1), seg(k, cx, cy, r0), z);
function open(k: Kit, m: Mat, cx: number, y: number, ys: number, r: number, z: number) {
  fan(k, m, [[cx - r, y], [cx + r, y], ...seg(k, cx, ys, r)], z);
}
function keystone(k: Kit, cx: number, y: number, z: number) {
  const p: P2[] = [[cx - 0.14, y - 0.12], [cx + 0.14, y - 0.12], [cx + 0.24, y + 0.5], [cx - 0.24, y + 0.5]];
  if (k.hi) k.extrude(trim, p, 0, z); else fan(k, trim, p, z);
}

function archWin(k: Kit, u: number, rich = false, halo = false) {
  const r = WW / 2, g = k.glassFor({ glass, lit: 0.4 }), t = rich ? 0.28 : 0;
  if (!k.hi) {
    k.panel(g, u - r, SILL, u + r, SPRING, 0.08);
    fan(k, rich ? trim : g, seg(k, u, SPRING, r + t), 0.08);
    k.panel(sashF, u - 0.11, SILL, u + 0.11, SPRING, 0.12);
    k.panel(sashF, u - r, SPRING - 0.1, u + r, SPRING + 0.1, 0.12);
    k.panel(trim, u - r - 0.15, SILL - 0.22, u + r + 0.15, SILL, 0.12);
    if (rich) for (const s of [-1, 1]) k.panel(trim, u + s * r - (s < 0 ? t : 0), SILL, u + s * r + (s > 0 ? t : 0), SPRING, 0.1);
    else k.panel(trim, u - 0.2, SPRING + r - 0.1, u + 0.2, SPRING + r + 0.45, 0.1);
    return r + t;
  }
  if (rich) k.archRing(trim, u, SPRING, r, t, 0.14);
  else {
    ring(k, brickD, u, SPRING, r, r + 0.35, 0.04);
    if (halo) ring(k, tint(brick, 0.85), u, SPRING, r + 0.55, r + 0.8, 0.04);
    k.panel(brickD, u - r - 0.14, SILL, u - r, SPRING, 0.04); k.panel(brickD, u + r, SILL, u + r + 0.14, SPRING, 0.04);
  }
  if (rich) for (const s of [-1, 1]) k.box(trim, u + s * r, SILL, 0, u + s * (r + t), SPRING, 0.14, 'nbt');
  open(k, sashF, u, SILL, SPRING, r, 0.07);
  const f = 0.11, x0 = u - r + f, y0 = SILL + f, y1 = SPRING - 0.08, cw = (2 * (r - f)) / 4, ym = (y0 + y1) / 2 + 0.05;
  k.panel(g, x0, y0, u + r - f, y1, 0.1);
  for (let i = 1; i < 4; i++) { const x = x0 + cw * i, w = i === 2 ? 0.08 : 0.025; k.panel(sashF, x - w, y0, x + w, y1, 0.13); }
  k.panel(sashF, x0, ym - 0.06, u + r - f, ym + 0.06, 0.13);
  const yr = (y0 + ym) / 2;
  k.panel(sashF, x0, yr - 0.02, u + r - f, yr + 0.02, 0.13);
  const yr2 = (ym + y1) / 2; k.panel(sashF, x0, yr2 - 0.02, u + r - f, yr2 + 0.02, 0.13);
  const rf = r - f, yf = SPRING + 0.08;
  fan(k, g, seg(k, u, yf, rf), 0.1);
  ring(k, sashF, u, yf, rf * 0.45, rf * 0.52, 0.13);
  for (const a of [0.8, Math.PI - 0.8, Math.PI / 2]) bar(k, sashF, [u + Math.cos(a) * rf * 0.48, yf + Math.sin(a) * rf * 0.48], [u + Math.cos(a) * rf, yf + Math.sin(a) * rf], 0.03, 0.13);
  k.box(trim, u - r - t - 0.12, SILL - 0.2, 0, u + r + t + 0.12, SILL, 0.22, 'n');
  keystone(k, u, SPRING + r + t * 0.6, 0.18);
  return r + t + 0.1;
}

function flatWin(k: Kit, u: number, w: number) {
  k.win(u, SILL + 0.5, { w, h: SPRING - SILL - 0.7, glass, trim, frame: sashF, head: 'flat', cols: 2, rows: 3 });
  return w / 2 + 0.12;
}

function cartouche(k: Kit, u: number, y: number) {
  const p = Array.from({ length: k.pick(12, 8, 6) }, (_, i): P2 => { const a = (2 * Math.PI * i) / k.pick(12, 8, 6); return [u + Math.cos(a) * 0.55, y + Math.sin(a) * 0.75]; });
  if (k.hi) {
    k.extrude(trim, p, 0, 0.14);
    k.extrude(trimD, [[u - 0.3, y + 0.4], [u - 0.3, y - 0.1], [u, y - 0.45], [u + 0.3, y - 0.1], [u + 0.3, y + 0.4]], 0.1, 0.22);
    k.box(trim, u - 0.15, y + 0.65, 0, u + 0.15, y + 0.95, 0.14, 'nb'); k.box(trim, u - 0.12, y - 0.95, 0, u + 0.12, y - 0.65, 0.12, 'nt');
  } else fan(k, trim, p, 0.08);
}

function lantern(k: Kit, u: number, y: number) {
  if (k.lo) return;
  if (!k.hi) return k.cbox(M.lamp, u, y, 0.6, 0.28, 0.5, 0.28);
  k.box(M.iron, u - 0.03, y - 0.05, 0, u + 0.03, y + 0.01, 0.6, 'nb');
  k.box(M.iron, u - 0.1, y - 0.35, 0, u + 0.1, y + 0.2, 0.05, 'nb');
  k.lathe(M.lamp, u, y, 0.6, [[0.12, 0], [0.2, 0.55]], 6, { flat: true });
  k.cone(M.iron, u, y + 0.55, 0.6, 0.25, 0.25, 6, true);
  k.lathe(M.iron, u, y - 0.1, 0.6, [[0, 0], [0.14, 0.12]], 6, { flat: true });
}

const floorAt = (k: Kit, u: number) => { const g = Math.max(k.terrain(u, 1.2), k.terrain(u, -1.5)); return Number.isFinite(g) ? Math.max(-1.5, Math.min(0.8, g)) : 0; };

function leaves(k: Kit, u: number, r: number, g: number, top: number, z: number, leaf: Mat, glazed: boolean) {
  k.panel(leaf, u - r, g - 0.3, u + r, top, z);
  if (k.lo) return;
  const lw = Math.min(r - 0.05, 1.0);
  if (glazed || r > lw + 0.2) for (const s of [-1, 1]) {
    const a = Math.min(u + s * 0.12, u + s * (lw - 0.1)), b = Math.max(u + s * 0.12, u + s * (lw - 0.1));
    k.panel(glazed ? doorG : tint(leaf, 0.7), a, g + (glazed ? 0.4 : 0.3), b, top - (glazed ? 0.45 : 0.25), z + 0.04);
  }
  if (!k.hi) return;
  k.panel(shadeM, u - 0.03, g, u + 0.03, top, z + 0.05);
  for (const s of [-1, 1]) k.panel(M.steel, u + (s < 0 ? -lw + 0.15 : 0.18), g + 1.0, u + (s < 0 ? -0.18 : lw - 0.15), g + 1.06, z + 0.08);
}

interface Hole { u: number; r: number; ys: number; d: number }

function wallRun(k: Kit, a: number, b: number, top: number, holes: Hole[]) {
  let x = a;
  const segW = (p: number, q: number) => {
    if (q - p < 0.01) return;
    if (k.mid) { k.panel(brick, p, -3, q, 3, 0); k.panel(brick, p, 3, q, top, 0); } else k.panel(brick, p, -3, q, top, 0);
  };
  for (const h of holes) {
    if (!h.d) continue;
    segW(x, h.u - h.r);
    k.extrude(brick, [...seg(k, h.u, h.ys, h.r), [h.u - h.r, top], [h.u + h.r, top]], 0, 0);
    x = h.u + h.r;
  }
  segW(x, b);
}
function course(k: Kit, m: Mat, a: number, b: number, y0: number, y1: number, d: number, gaps: P2[], deep: boolean) {
  let x = a;
  for (const [p, q] of [...gaps.sort((m1, m2) => m1[0] - m2[0]), [b, b] as P2]) {
    const e = Math.min(p, b);
    if (e - x > 0.05) { if (deep) k.relief(m, x, y0, e, y1, d); else k.panel(m, x, y0, e, y1, 0.04); }
    x = Math.max(x, q);
  }
}

function portal(k: Kit, h: Hole, t: number, leaf: Mat) {
  const { u, r, ys } = h, g = floorAt(k, u), z = h.d ? -h.d : 0.08, top = Math.min(g + 2.9, ys - 0.2);
  const n = k.pick(11, 6, 4);
  if (h.d) {
    const p = seg(k, u, ys, r - 0.02), q = r + 0.4;
    reveal(k, trimS, p, z - 0.1, 0.04, -1, ys, u);
    for (const s of [-1, 1]) k.polyTo(trimS, [[u + s * (r - 0.02), g - 0.5, 0.04], [u + s * (r - 0.02), ys, 0.04], [u + s * (r - 0.02), ys, z - 0.1], [u + s * (r - 0.02), g - 0.5, z - 0.1]], [-s, 0, 0]);
    k.quad(stone, [u - r, g + 0.08, 0.3], [u + r, g + 0.08, 0.3], [u + r, g + 0.08, z - 0.1], [u - r, g + 0.08, z - 0.1]);
    k.panel(trimS, u - r, -3, u + r, g + 0.08, 0.0);
    k.panel(shadeM, u - q, g - 0.5, u + q, ys + q, z - 0.08);
    k.quad(shadeM, [u - q, ys + q, z - 0.1], [u + q, ys + q, z - 0.1], [u + q, ys + q, -0.02], [u - q, ys + q, -0.02]);
  } else open(k, shadeM, u, g - 0.5, ys, r, z);
  const zz = z + (h.d ? 0 : 0.04);
  leaves(k, u, Math.min(r, 1.5), g, top, zz, leaf, leaf === leafM);
  if (!k.lo) for (const a of [0.6, 1.25, Math.PI - 1.25, Math.PI - 0.6]) bar(k, M.iron, [u, ys], [u + Math.cos(a) * r, ys + Math.sin(a) * r], 0.05, zz + 0.04);
  if (!k.lo) k.panel(M.iron, u - r, ys - 0.1, u + r, ys + 0.05, zz + 0.04);
  const face = 0.14;
  if (!k.hi) {
    ring(k, trim, u, ys, r, r + t, face);
    if (k.mid) reveal(k, trimD, seg(k, u, ys, r), 0, face, -1, ys, u);
    for (const s of [-1, 1]) { const a = u + (s < 0 ? -r - t : r); k.panel(trim, a, -1, a + t, ys, face); }
  } else {
    ring(k, trimD, u, ys, r, r + t - 0.05, face - 0.06);
    for (let i = 0; i < n; i++) {
      const q0 = (Math.PI * (i + 0.06)) / n, q1 = (Math.PI * (i + 0.94)) / n, o = r + t + (i === 5 ? 0.25 : i % 2 ? 0 : 0.18);
      const P = (q: number, l: number): P2 => [u + Math.cos(q) * l, ys + Math.sin(q) * l];
      k.extrude(trim, [P(q0, r), P(q0, o), P(q1, o), P(q1, r)], 0, face);
    }
    for (const s of [-1, 1]) {
      k.box(trimD, u + s * r, -3, 0, u + s * (r + t - 0.03), ys, face - 0.06, 'nbt');
      for (let i = 0, y = Math.min(g, 0) - 0.3; y < ys - 0.2; i++, y += 0.5) k.box(trim, u + s * r, y, 0, u + s * (r + t + (i % 2 ? 0 : 0.25)), Math.min(y + 0.44, ys), face, 'nb');
    }
  }
  if (k.hi) for (const s of [-1, 1]) k.box(trim, u + s * (r - 0.04), ys - 0.15, 0, u + s * (r + t + 0.25), ys + 0.12, face + 0.06, 'n');
  return r + t + 0.2;
}

function endDoor(k: Kit, u: number) {
  const r = 1.45, g = floorAt(k, u);
  if (k.lo) { k.panel(leafM, u - r, g, u + r, g + 2.5, 0.1); return r; }
  k.panel(leafM, u - r, g - 0.3, u + r, g + 2.7, 0.06);
  for (let i = 0; i < 3; i++) {
    const x = u - r + (i * 2 * r) / 3, w = (2 * r) / 3;
    k.panel(doorG, x + 0.16, g + 0.8, x + w - 0.16, g + 2.2, 0.1); k.panel(doorG, x + 0.12, g + 2.4, x + w - 0.12, g + 2.62, 0.1);
    if (k.hi) k.panel(shadeM, x - 0.02, g, x + 0.02, g + 2.35, 0.1);
  }
  fan(k, shadeM, seg(k, u, SPRING, r), 0.08);
  if (k.hi) {
    k.archRing(brickD, u, SPRING, r, 0.35, 0.1);
    ring(k, trimS, u, SPRING, r * 0.5, r * 0.56, 0.12);
    for (const a of [0.5, 1.05, 1.57, 2.1, 2.65]) bar(k, trimS, [u, SPRING], [u + Math.cos(a) * r, SPRING + Math.sin(a) * r], 0.03, 0.12);
    for (const s of [-1, 1]) k.box(brickD, u + s * r, g - 0.5, 0, u + s * (r + 0.3), SPRING, 0.1, 'nb');
    k.box(M.lamp, u - 0.2, g + 3.0, 0, u + 0.2, g + 3.2, 0.15, 'n');
  }
  k.relief(trim, u - r, SPRING - 0.2, u + r, SPRING, 0.12);
  keystone(k, u, SPRING + r, 0.15);
  k.light([u, 4, 2], 0xffc98a, 0.8, 12);
  return r + 0.3;
}

interface Run { a: number; b: number }
interface Plan { u: number; kind: 'arch' | 'end' | 'rich' | 'flat' | 'gate' | 'door' | 'oval' }

function skirt(k: Kit, { a, b }: Run, plan: Plan[], cut: Run | null) {
  const gates = new Map<number, Hole>();
  for (const p of plan) if (p.kind === 'gate') gates.set(p.u, { u: p.u, r: 1.65, ys: 3.8, d: k.pick(1.6, 1.2, 0) });
  const holes = [...gates.values()].sort((p, q) => p.u - q.u);
  const spans: Run[] = cut ? [{ a, b: cut.a }, { a: cut.b, b }] : [{ a, b }];
  spans.forEach((sp, i) => {
    if (sp.b - sp.a < 0.05) return;
    const mine = holes.filter((h) => h.u > sp.a && h.u < sp.b);
    wallRun(k, sp.a - (i ? 0.5 : 0), sp.b + (cut && !i ? 0.5 : 0), CORN, mine);
    const base: P2[] = [], imp: P2[] = [], us: number[] = [];
    for (const p of plan) {
      if (p.u < sp.a || p.u >= sp.b) continue;
      let w = 0;
      switch (p.kind) {
        case 'gate': {
          w = portal(k, gates.get(p.u)!, 0.75, leafM);
          base.push([p.u - 1.65, p.u + 1.65]);
          for (const s of [-1, 1]) lantern(k, p.u + s * 2.95, floorAt(k, p.u) + 2.9);
          k.light([p.u, 3.6, 2]);
          break;
        }
        case 'door': w = endDoor(k, p.u); base.push([p.u - 1.45, p.u + 1.45]); break;
        case 'oval': if (k.mid) cartouche(k, p.u, 5.55); break;
        case 'arch': case 'rich': case 'end': us.push(p.u); if (k.mid) w = archWin(k, p.u, p.kind === 'rich', p.kind === 'end'); break;
        case 'flat': us.push(p.u); if (k.mid) w = flatWin(k, p.u, 1.15); break;
        default: { const never: never = p.kind; throw new Error(never); }
      }
      if (w) imp.push([p.u - w, p.u + w]);
    }
    course(k, stone, sp.a, sp.b, -3, 0.75, k.lo ? 0.05 : 0.12, base, k.mid);
    if (k.mid) course(k, trim, sp.a, sp.b, SPRING - 0.34, SPRING, 0.04, imp, false);
    else if (us.length > 1) {
      const n = us.length, u0 = Math.min(...us) - 2, u1 = Math.max(...us) + 2;
      k.panel(FAR, u0, 0.6, u1, 6.6, 0.08, [[0, 0], [n, 0], [n, 1], [0, 1]]);
    }
  });
}

function wallZ(s: Site, x: number, dir: number) {
  const r = s.poly[0];
  let best: number | null = null;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    if (a[0] > x === b[0] > x) continue;
    const z = a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    if (best === null || (z - best) * dir > 0) best = z;
  }
  return best;
}

function attic(k: Kit, x0: number, z0: number, x1: number, z1: number, y1: number, skip: string) {
  const r = rect(x0, z0, x1, z1);
  k.box(brick, x0, BASE - 0.5, z0, x1, y1, z1, 'b' + skip, flat);
  k.band(trim, r, y1 - 0.15, y1 + 0.3, 0.3);
  k.band(trimD, r, y1 - 0.65, y1 - 0.15, k.lo ? 0.1 : 0.12);
  if (k.mid) { k.parapet(trimD, r, y1, 0.34, 0.4); }
  return r;
}

const PW = 11.2, PITCH = 4;

function pavilion(k: Kit, cx: number, dir: number, wz: number) {
  const T = CORN + 0.7, AW = 6.3, top = TOWER - 0.35;
  k.face(cx, wz, 0, dir, () => {
    const holes: Hole[] = [-2, 0, 2].map((i) => ({ u: i * PITCH, r: 1.6, ys: 4.0, d: k.pick(1.0, 0.8, 0) }));
    wallRun(k, -PW, PW, T, holes);
    for (const s of [-1, 1]) k.polyTo(brick, [[s * PW, -3, 0], [s * PW, -3, -1.5], [s * PW, T, -1.5], [s * PW, T, 0]], [s, 0, 0]);
    const base: P2[] = [], imp: P2[] = [];
    for (const h of holes) {
      const t = 0.85, w = h.r + t;
      if (k.mid) k.extrude(stone, [[h.u - w, h.ys], ...seg(k, h.u, h.ys, h.r + 0.1).reverse(), [h.u + w, h.ys], [h.u + w, 6.5], [h.u - w, 6.5]], 0, 0.05);
      else k.panel(stone, h.u - w, h.ys + h.r, h.u + w, 6.5, 0.05);
      portal(k, h, t, h.u === 0 ? leafM : wood);
      base.push([h.u - w, h.u + w]); imp.push([h.u - w - 0.2, h.u + w + 0.2]);
    }
    for (const u of [-PITCH, PITCH]) {
      const g = floorAt(k, u), r = 0.8;
      base.push([u - r, u + r]);
      leaves(k, u, r, g, g + 2.5, 0.08, wood, false);
      if (k.mid) {
        for (const s of [-1, 1]) k.relief(trim, u + s * r - (s < 0 ? 0.28 : 0), g - 1, u + s * r + (s > 0 ? 0.28 : 0), g + 2.5, 0.2);
        k.relief(trim, u - 1.2, g + 2.5, u + 1.2, g + 2.8, 0.28);
        const ped: P2[] = [[u - 1.25, g + 2.8], [u + 1.25, g + 2.8], [u, g + 3.45]];
        if (k.hi) { k.extrude(trim, ped, 0, 0.3); fan(k, trimD, [[u - 0.75, g + 2.9], [u + 0.75, g + 2.9], [u, g + 3.28]], 0.34); } else fan(k, trim, ped, 0.25);
        k.panel(M.lamp, u - 0.15, g + 2.38, u + 0.15, g + 2.48, 0.3);
      } else k.panel(trim, u - 1.2, g + 2.5, u + 1.2, g + 3.1, 0.12);
      disc(k, trim, u, 5.2, 1.0, 1.0, 0.1); disc(k, { ...glassD, glow: 0.5 }, u, 5.2, 0.65, 0.65, 0.14);
      if (k.hi) {
        k.panel(sashF, u - 0.05, 4.55, u + 0.05, 5.85, 0.18); k.panel(sashF, u - 0.65, 5.15, u + 0.65, 5.25, 0.18);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.cbox(trim, u + dx, 5.2 + dy - 0.2, 0.1, 0.4, 0.4, 0.2, 'n');
      }
    }
    course(k, stone, -PW, PW, -3, 0.75, 0.12, base, true);
    if (k.mid) course(k, trim, -PW, PW, SPRING - 0.34, SPRING, 0.04, imp, false);
    k.box(stone, -PW - 0.1, 6.5, -1.5, PW + 0.1, 7.25, 0.2, k.lo ? 'bnt' : 'nt');
    k.box(trim, -PW - 0.4, 7.25, -1.5, PW + 0.4, T + 0.05, 0.55, k.lo ? 'bn' : 'n', para);
    k.light([-6, 4, 2.5], 0xffc98a, 1.2, 16); k.light([6, 4, 2.5], 0xffc98a, 1.2, 16);
  });
  const zb = wz - dir * 10.5, zf = wz - dir * 0.15, za = Math.min(zb, zf), zc = Math.max(zb, zf);
  attic(k, cx - AW, za, cx + AW, zc, top, dir < 0 ? 's' : 'n');
  if (dir > 0) k.box(para, cx - 3.5, top, wz - 6, cx + 1.2, top + 1.3, wz - 1.2, 'b', flat);
  k.face(cx, zf, 0, dir, () => {
    const y = T + 0.1, h = top - 0.65 - y;
    k.relief(stone, -1.4, y + 0.3, 1.4, y + h - 0.5, 0.2);
    if (k.mid) {
      const capP = seg(k, 0, y + h - 0.5, 1.55).map(([a, b]): P2 => [a, y + h - 0.5 + (b - (y + h - 0.5)) * 0.35]);
      k.extrude(trim, capP, 0, 0.32);
      k.relief(trim, -1.6, y + h - 0.65, 1.6, y + h - 0.45, 0.3);
      k.relief(trimD, -0.9, y - 0.6, 0.9, y + 0.3, 0.3, 0.2);
      for (const s of [-1, 1]) {
        k.relief(trim, s * 3.9 - 0.35, y + 0.8, s * 3.9 + 0.35, y + 2.3, 0.06);
        k.panel(glassD, s * 3.9 - 0.18, y + 0.95, s * 3.9 + 0.18, y + 2.15, 0.12);
        if (k.hi) {
          for (let i = 0, q = y; q < y + h - 0.2; i++, q += 0.42) k.box(trim, s * (AW + 0.08), q, -0.8, s * (AW - (i % 2 ? 0.6 : 1.0)), q + 0.37, 0.08, 'n');
        } else k.panel(trim, s * AW - (s > 0 ? 0.8 : 0), y, s * AW + (s < 0 ? 0.8 : 0), y + h, 0.06);
      }
    }
    if (k.hi) {
      k.extrude(trimD, [[-0.8, y + h - 1.0], [-0.8, y + 1.6], [0, y + 0.8], [0.8, y + 1.6], [0.8, y + h - 1.0]], 0.15, 0.32);
      k.extrude(trim, [[-0.4, y + h - 1.4], [-0.4, y + 1.8], [0, y + 1.4], [0.4, y + 1.8], [0.4, y + h - 1.4]], 0.3, 0.4);
      for (const s of [-1, 1]) k.box(trim, s * 1.4 - 0.2, y + 0.3, 0, s * 1.4 + 0.2, y + h - 0.6, 0.3, 'nbt');
    }
  });
  k.solid(cx - AW, BASE - 1, za, cx + AW, TOWER, zc);
  k.solid(cx - PW, -3, Math.min(wz, zb), cx + PW, T, Math.max(wz, zb));
}

const DOORS: { at: [number, number]; main?: boolean }[] = [
  { at: [-404.8, 264.5], main: true }, { at: [-408.7, 264.6] }, { at: [-400.8, 264.5] },
  { at: [-411.6, 344.8] }, { at: [-407.5, 344.7] }, { at: [-403.5, 344.7] }, { at: [-399.6, 344.7] }, { at: [-396.1, 344.6] },
  { at: [-332.1, 304.1] }, { at: [-476.6, 305.1] },
  { at: [-467.7, 261.6] }, { at: [-342.3, 260.9] }, { at: [-467, 348.5] }, { at: [-341.1, 347.6] },
];

export default {
  key: 'armory',
  name: 'Armory',
  ref: [-478.2, 259.8, -332, 348.1],
  match: /^(armory|the armory|university of illinois armory)$/,
  height: 12,
  view: [1, 0.2],
  doors: DOORS,
  doorStyle: { trim, w: 2, h: 2.8 },
  build(k, s) {
    const ring0 = s.poly[0], walls = s.edges.slice(0, ring0.length);
    const n = k.pick(36, 20, 10), X0 = CX - LEN / 2, X1 = CX + LEN / 2;
    const prof = arc(n), foot = prof[0][0], m = 15, span = LEN - 2 * CAPL, pitch = span / m, xa = X0 + CAPL, xb = X1 - CAPL;

    k.solid(X0, -3, CZ - foot + 1, X1, 14, CZ + foot - 1);
    shellArc(k, roofM, xa - 0.5, xb + 0.5, prof);
    const capP = arc(n, HOOD, HOODCUT), capI = arc(n, 0.3, HOODCUT), low = BASE - 0.3;
    for (const dir of [-1, 1]) {
      k.face(CX, CZ + dir * foot, 0, dir, () => {
        const h = span / 2 + 0.5;
        k.panel(brick, -h, low, h, EAVE + 0.1, 0);
        if (k.mid) k.box(rimM, -h, EAVE - 0.15, -0.3, h, EAVE + 0.3, 0.45, 'new');
        if (k.lo) return;
        for (let i = 0; i < m; i++) {
          const u = -span / 2 + pitch * (i + 0.5);
          if (Math.abs(u) < 8) continue;
          k.win(u, 8.9, { w: 1.5, h: 1.6, glass: glassD, frame: sashF, trim, head: 'key', cols: 2, rows: 2, lit: 0.3 });
          if (k.hi) k.panel(brickD, u + pitch / 2 - 0.3, BASE, u + pitch / 2 + 0.3, EAVE - 0.15, 0.05);
        }
      });
    }
    for (const [a, b, x, dir] of [[X0, xa, X0, -1], [xb, X1, X1, 1]]) {
      shellArc(k, roofM, a, b, capP);
      const w = capP[0][0];
      k.box(stucco, a, low, CZ - w, b, HOODCUT, CZ + w, 'btew');
      k.face(dir < 0 ? b : a, CZ, -dir, 0, () => {
        strip(k, stuccoD, capP, capI, 0);
        if (k.mid) k.panel(stuccoD, -w, low, w, HOODCUT, 0);
      });
      endWall(k, x, dir, n);
    }
    if (k.mid) {
      const rn = k.pick(32, 20, 8), r0 = arc(rn, -0.05), crest = arc(rn, -0.3);
      for (let i = 1; i < m; i++) {
        const x = xa + pitch * i;
        if (k.hi) k.grid(ribM, crest.map(([d, y], j): V3[] => [[x - 0.4, r0[j][1], CZ + r0[j][0]], [x, y, CZ + d], [x + 0.4, r0[j][1], CZ + r0[j][0]]]), { flat: true });
        else shellArc(k, ribM, x - 0.35, x + 0.35, crest);
      }
    }
    const vx0 = X0 + 10, vx1 = X1 - 10;
    k.box(mat('plain', 0x55595c), vx0, Y0 + B - 0.3, CZ - 1.4, vx1, Y0 + B + 0.75, CZ + 1.4, 'bt');
    k.gable(roofM, vx0, CZ - 1.4, vx1, CZ + 1.4, Y0 + B + 0.75, 0.5, 'x', roofM, 0.25);

    for (const g of [-1, 1]) for (const dir of [-1, 1]) {
      const cx = CX + g * 63.2, a = CZ + dir * 38.4, b = CZ + dir * 27.5, z0 = Math.min(a, b), z1 = Math.max(a, b), r = attic(k, cx - 5.6, z0, cx + 5.6, z1, TOWER - 0.35, '');
      if (k.mid) k.band(trim, r, BASE, BASE + 1.2, 0.1);
      if (k.mid) {
        const S = sides(cx - 5.6, z0, cx + 5.6, z1);
        k.on(dir < 0 ? S.N : S.S, () => disc(k, trim, 5.6, 10.1, 0.6, 0.8, 0.06));
      }
    }

    const mid: Record<number, { x: number; z: number }> = {};
    for (const dir of [-1, 1]) {
      const x = s.surveyed ? (dir < 0 ? -404.8 : -403.6) : CX;
      const zs = [x - PW, x, x + PW].map((q) => ((wallZ(s, q, dir) ?? CZ + dir * 40) - CZ) * dir);
      const z = CZ + dir * (Math.min(Math.max(...zs, 37), 46) + 0.6);
      mid[dir] = { x, z };
      pavilion(k, x, dir, z);
    }
    const inGate = (x: number, z: number) => { const q = mid[z < CZ ? -1 : 1]; return Math.abs(x - q.x) < PW + 0.5 && Math.abs(z - CZ) > 30; };

    const want = s.doors.map((d) => ({ e: d.edge, u: d.u, d: d as typeof d | null }));
    if (s.surveyed) for (const { at } of DOORS) {
      if (s.doors.some((d) => Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < 6)) continue;
      const e = s.near(at[0], at[1]);
      want.push({ e, u: e.u(at[0], at[1]), d: null });
    }

    k.cap(flat, [ring0], BASE);
    for (const e of walls) {
      const L = e.len, long = e.side === 'N' || e.side === 'S', plan: Plan[] = [];
      const here = want.filter((q) => q.e === e);
      const take = (q: (typeof want)[number]) => { if (q.d) q.d.done = true; };
      let cut: Run | null = null;
      if (long && L > 10 && L < 30) {
        const out = (e.mid[0] - CX) * e.dx > 0 ? 1 : -1;
        const q = here[0], c = q ? Math.min(Math.max(q.u, 3), L - 3) : L / 2;
        if (q) { take(q); plan.push({ u: c, kind: 'gate' }); } else plan.push({ u: c, kind: 'rich' });
        const room = (dirn: number) => (dirn > 0 ? L - c : c);
        if (room(out) > 6.6) plan.push({ u: c + out * Math.max(5.2, (room(out) + 2.6) / 2 - 0.3), kind: 'rich' });
        if (room(-out) > 6) plan.push({ u: c - out * Math.max(4.8, (room(-out) + 2.6) / 2), kind: 'flat' });
      } else if (L >= 6) {
        const toU = (v: number) => (long ? e.u(v, e.a[1]) : e.u(e.a[0], v));
        const fits = (u: number, w: number) => u > w && u < L - w;
        if (long) {
          const q = mid[e.side === 'N' ? -1 : 1];
          const c0 = q.x;
          const same = walls.filter((f) => f.side === e.side && f.len >= 30);
          const ends = (same.length ? same : [e]).flatMap((f) => [f.a[0], f.b[0]]);
          const A0 = Math.min(...ends), A1 = Math.max(...ends);
          for (const f of here) if (inGate(...e.at(f.u))) take(f);
          const p0 = toU(c0 - PW), p1 = toU(c0 + PW), ca = Math.max(0, Math.min(p0, p1)), cb = Math.min(L, Math.max(p0, p1));
          if (cb > ca) cut = { a: ca, b: cb };
          for (const sg of [-1, 1]) {
            const from = c0 + sg * (PW + 0.6), to = sg < 0 ? A0 + 0.6 : A1 - 0.6, len = (to - from) * sg;
            if (len < 3) continue;
            const cnt = Math.round(len / 4.25) || 1;
            for (let i = 0; i < cnt; i++) { const u = toU(from + (sg * len * (i + 0.5)) / cnt); if (fits(u, 1.3)) plan.push({ u, kind: 'arch' }); }
          }
        } else {
          const same = walls.filter((f) => f.side === e.side && f.len >= 6);
          const ends = same.flatMap((f) => [f.a[1], f.b[1]]), A0 = Math.min(...ends), A1 = Math.max(...ends);
          const real = A1 - A0 > 70;
          const dz = s.surveyed ? (e.side === 'E' ? 304.1 : 305.1) : (A0 + A1) / 2;
          const b0 = real ? 11 : 0.6;
          const items: [number, Plan['kind']][] = [];
          const hasDoor = want.some((q) => q.e.side === e.side && Math.abs(q.e.at(q.u)[1] - dz) < 5);
          for (const f of here) if (Math.abs(e.at(f.u)[1] - dz) < 5) take(f);
          items.push([dz, hasDoor ? 'door' : 'arch']);
          for (const sg of [-1, 1]) {
            const E0 = sg < 0 ? A0 : A1, len = (E0 - sg * b0 - dz) * sg - 2.2;
            const cnt = Math.max(0, Math.round(len / 4.4));
            for (let i = 0; i < cnt; i++) items.push([dz + sg * (2.2 + (len * (i + 0.5)) / cnt), 'end']);
            if (real) items.push([E0 - sg * 8, 'rich'], [E0 - sg * 3.2, 'flat'], [E0 - sg * 3.2, 'oval']);
          }
          for (const [v, kind] of items) {
            const u = toU(v);
            if (kind === 'door' ? u >= 0 && u < L : fits(u, 1.3)) plan.push({ u, kind });
          }
        }
      }
      for (const f of here) {
        if (f.d?.done || L < 5) continue;
        if (plan.some((p) => (p.kind === 'gate' || p.kind === 'door') && Math.abs(p.u - f.u) < 6)) { take(f); continue; }
        const u = Math.min(Math.max(f.u, 2), L - 2);
        for (let i = plan.length - 1; i >= 0; i--) if (Math.abs(plan[i].u - u) < 3.2) plan.splice(i, 1);
        plan.push({ u, kind: 'door' }); take(f);
      }
      k.on(e, () => skirt(k, { a: 0, b: L }, plan, cut));
    }

    k.band(stone, ring0, 6.55, 6.9, 0.14);
    k.band(trim, ring0, 6.9, CORN + 0.15, 0.5);
    if (k.mid) {
      k.prism(para, [ring0, offset(ring0, -0.4)], CORN, BASE + 0.75);
      k.band(trimD, ring0, BASE + 0.65, BASE + 0.85, 0.1);
      k.cap(trimD, [ring0, offset(ring0, -0.45)], BASE + 0.85);
    } else k.prism(para, ring0, CORN, BASE + 0.8, flat);
  },
} satisfies Model;
