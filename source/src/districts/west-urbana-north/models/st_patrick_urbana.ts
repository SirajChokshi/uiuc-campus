import { Edge, M, circle, mat, rect, sides, tint, type Kit, type Mat, type P2, type Side, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0xa04a30);
const brickD = tint(brick, 0.82);
const niche = mat('brick', 0x6c3222);
const lime = mat('plain', 0xcfc6ae, { r: 0.8 });
const limeD = mat('plain', 0xb5ab94, { r: 0.8 });
const base = mat('rough', 0xbfb49c);
const white = mat('plain', 0xe0ddd4, { r: 0.55 });
const slate = mat('slate', 0x56575a);
const slateD = mat('slate', 0x4f4a45);
const ridgeM = mat('plain', 0x8a8d90, { r: 0.6, m: 0.2 });
const fleck = mat('plain', 0x4b4c4f, { r: 0.65 });
const glass = mat('glass', 0x555c66, { r: 0.3, m: 0.3 });
const cheek = mat('slate', 0x8c908a);
const blue = mat('glass', 0x3a4378, { r: 0.3, m: 0.3, glow: 0.6 });
const wood = mat('wood', 0x3e2a1e);
const recess = mat('plain', 0x3a2a26);
const louvre = mat('plain', 0xc4c0b6);
const deck = mat('concrete', 0xcfd0d0);
const shingle = mat('slate', 0x5e5852);
const spout = mat('plain', 0x4a3a34, { r: 0.5, m: 0.3 });
const verd = mat('metal', 0x6f9a86, { r: 0.55, m: 0.3 });

const PI = Math.PI;
const CX = 853.0, HW = 7.1, XW = CX - HW, XE = CX + HW;
const ZN = -815.0, ZF = -782.2, ZT = -781.7;
const FL = 0.9, EAVE = 6.5, RIDGE = 15.7, PITCH = (RIDGE - EAVE) / HW;
const SILL = 2.1, BELT = 4.7, UPPER = 6.9;
const HZ = -798.0, HN = -806.2, HS = -789.8, HX = 880.2;
const TX = CX - 5.9, TS = 4.5, TCZ = ZT - TS / 2;
const HALL = [866.0, 873.8], WEST = [-806.2, -798.4, -790.6];
const UX = CX + 7.2, UZ = -784.0, UR = 2.1;

const at3 = (p: P2[], z: number): V3[] => p.map(([x, y]) => [x, y, z]);
const disc = (cx: number, cy: number, r: number, n: number): P2[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * PI) * r, cy + Math.sin((i / n) * 2 * PI) * r]);

function head(cx: number, ys: number, r: number, rise: number, n: number): P2[] {
  const c = Math.max(0, (rise * rise - r * r) / (2 * r)), R = r + c, ry = c > 0 ? 1 : rise / r;
  const end = c > 0 ? Math.atan2(rise, c) : PI / 2, pts: P2[] = [];
  for (let i = 0; i <= n; i++) { const a = (end * i) / n; pts.push([cx - c + Math.cos(a) * R, ys + Math.sin(a) * R * ry]); }
  for (let i = n - 1; i >= 0; i--) pts.push([2 * cx - pts[i][0], pts[i][1]]);
  pts[n] = [cx, ys + rise];
  return pts;
}
const opening = (cx: number, y: number, w: number, h: number, rise: number, n: number): P2[] => [[cx - w / 2, y], [cx + w / 2, y], ...head(cx, y + h - rise, w / 2, rise, n)];
const shape = (k: Kit, m: Mat, p: P2[], z: number) => k.poly(m, at3(p, z));
function foil(k: Kit, m: Mat, cx: number, cy: number, r: number, z: number, lobes = 3, turn = PI / 2) {
  const n = k.pick(10, 6, 4);
  if (!k.hi) { shape(k, m, disc(cx, cy, r * 0.85, n), z); return; }
  for (let i = 0; i < lobes; i++) { const a = turn + (i * 2 * PI) / lobes; shape(k, m, disc(cx + Math.cos(a) * r * 0.45, cy + Math.sin(a) * r * 0.45, r * 0.55, n), z); }
}
function cusps(k: Kit, u: number, y: number, r: number, z: number, size = r * 0.34) {
  if (k.hi) for (const sg of [-1, 1]) k.polyTo(white, [[u + sg * (r + 0.02), y - size, z], [u + sg * (r + 0.02), y + size, z], [u + sg * (r - size), y, z]], [0, 0, 1]);
}

function hood(k: Kit, m: Mat, cx: number, ys: number, r: number, rise: number, t: number, d: number, n = k.pick(5, 3, 1), z0 = 0) {
  const A = head(cx, ys, r, rise, n), B = head(cx, ys, r + t, rise + t * 1.15, n);
  for (let i = 0; i < A.length - 1; i++) {
    const a = A[i], b = A[i + 1], c = B[i + 1], e = B[i];
    k.quad(m, [a[0], a[1], d], [e[0], e[1], d], [c[0], c[1], d], [b[0], b[1], d]);
    if (k.hi && d > z0) {
      k.quad(m, [e[0], e[1], z0], [c[0], c[1], z0], [c[0], c[1], d], [e[0], e[1], d]);
      k.quad(m, [a[0], a[1], d], [b[0], b[1], d], [b[0], b[1], z0], [a[0], a[1], z0]);
    }
  }
}

const glassM = (k: Kit): Mat => ({ ...glass, c: tint(glass, 0.9 + k.rnd() * 0.25).c, glow: k.rnd() < 0.5 ? 0.6 : 0.25 });

function lancet(k: Kit, u: number, y: number, w = 0.8, h = 2.5, o: { hood?: boolean; sill?: boolean; rows?: number } = {}) {
  const rise = w * 0.75, ys = y + h - rise, r = w / 2, f = Math.min(0.13, w * 0.15);
  if (k.lo) { k.panel(limeD, u - r, y, u + r, y + h * 0.9, 0.08); k.panel(glass, u - r * 0.55, y + 0.1, u + r * 0.55, y + h * 0.8, 0.14); return; }
  const n = k.pick(4, 2, 1), g = glassM(k);
  shape(k, white, opening(u, y, w, h, rise, n), 0.05);
  shape(k, g, opening(u, y + f, w - 2 * f, h - 2.3 * f, rise - f, n), 0.08);
  const rows = o.rows ?? 2;
  for (let i = 1; i < rows; i++) { const b = y + ((ys - y) * i) / rows + 0.1; k.panel(white, u - r, b, u + r, b + 0.07, 0.11); if (!k.hi) break; }
  if (o.sill !== false) k.relief(lime, u - r - 0.12, y - 0.2, u + r + 0.12, y, 0.16);
  if (k.hi) {
    if (!o.hood) hood(k, brickD, u, ys, r + 0.02, rise + 0.02, 0.2, 0.07, 4);
    cusps(k, u, ys - 0.04, r - f, 0.1);
    if (h > 1.8) {
      shape(k, blue, disc(u, y + (ys - y) * (rows > 2 ? 0.5 : 0.75) + 0.12, (r - f) * 0.5, 12), 0.1);
      k.panel(white, u - r, y + f + 0.26, u + r, y + f + 0.32, 0.11);
    }
  }
}

function slit(k: Kit, u: number, y: number, w: number, h: number, trim = true) {
  if (k.lo) return;
  k.panel(recess, u - w / 2, y, u + w / 2, y + h, 0.05);
  if (trim) { k.panel(lime, u - w / 2 - 0.1, y - 0.14, u + w / 2 + 0.1, y, 0.08); k.panel(lime, u - w / 2 - 0.08, y + h, u + w / 2 + 0.08, y + h + 0.14, 0.08); }
}

function weather(k: Kit, u0: number, u1: number, y: number, d0: number, d1: number, h: number) {
  if (k.lo) return;
  const m = lime, t = 0.16;
  k.quad(m, [u0, y, d0], [u1, y, d0], [u1, y + t, d0], [u0, y + t, d0]);
  k.quad(m, [u0, y + t, d0], [u1, y + t, d0], [u1, y + h, d1], [u0, y + h, d1]);
  k.quad(m, [u0, y, d1], [u1, y, d1], [u1, y, d0], [u0, y, d0]);
  k.polyTo(m, [[u0, y, d1], [u0, y, d0], [u0, y + t, d0], [u0, y + h, d1]], [-1, 0, 0]);
  k.polyTo(m, [[u1, y, d1], [u1, y, d0], [u1, y + t, d0], [u1, y + h, d1]], [1, 0, 0]);
}

function buttress(k: Kit, u: number, top = 5.6, w = 0.75) {
  const a = u - w / 2, b = u + w / 2, mid = top * 0.58;
  k.solid(a, -3, 0, b, 3, 0.75);
  if (k.lo) { k.box(brick, a, -1, 0, b, top, 0.6, 'bn'); return; }
  k.box(base, a - 0.07, -3, 0, b + 0.07, FL + 0.1, 0.95, 'bn');
  k.box(brick, a, FL + 0.1, 0, b, mid, 0.88, 'bnt');
  weather(k, a - 0.04, b + 0.04, mid, 0.93, 0.5, 0.7);
  k.box(brick, a, mid, 0, b, top - 0.6, 0.52, 'bnt');
  weather(k, a - 0.04, b + 0.04, top - 0.6, 0.57, 0, 0.75);
}

function downspout(k: Kit, u: number) {
  if (!k.hi) return;
  k.box(spout, u - 0.06, FL, 0.1, u + 0.06, EAVE - 0.45, 0.22, 'bnt');
  k.beam(spout, [u, EAVE - 0.47, 0.16], [u, EAVE - 0.4, 0.4], 0.1);
}

function cope(k: Kit, a: P2, b: P2, t = 0.4, d = 0.12, back = -0.5) {
  const up = (p: P2, z: number): V3 => [p[0], p[1] + t, z], dn = (p: P2, z: number): V3 => [p[0], p[1] - t * 0.4, z];
  const [l, r] = a[0] < b[0] ? [a, b] : [b, a];
  k.quad(lime, dn(l, d), dn(r, d), up(r, d), up(l, d));
  if (k.lo) return;
  k.quad(lime, up(l, d), up(r, d), up(r, back), up(l, back));
  k.quad(limeD, dn(r, d), dn(l, d), dn(l, back), dn(r, back));
  k.quad(limeD, dn(r, back), dn(l, back), up(l, back), up(r, back));
}

function crossOn(k: Kit, m: Mat, x: number, y: number, z: number, h = 1.3) {
  if (k.lo) return;
  const t = h * 0.13;
  k.cbox(m, x, y, z, t, h, t);
  k.cbox(m, x, y + h * 0.6, z, h * 0.55, t, t * 0.9, '');
}

function course(k: Kit, u0: number, u1: number, y: number, h = 0.18, d = 0.08) {
  if (u1 - u0 < 0.05) return;
  if (k.hi) k.box(lime, u0, y, 0, u1, y + h, d, 'n'); else k.panel(lime, u0, y, u1, y + h, 0.04);
}

function run(k: Kit, e: Edge, top = EAVE, o: { gaps?: P2[]; eave?: boolean; sill?: boolean; ext?: [number, number]; breaks?: number[] } = {}) {
  k.wall(brick, e, FL, top);
  const [x0, x1] = o.ext ?? [0, 0];
  k.on(e, () => {
    let a = -x0 * 0.1;
    for (const [g0, g1] of [...(o.gaps ?? []).sort((p, q) => p[0] - q[0]), [e.len + x1 * 0.1, 0] as P2]) {
      if (g0 - a > 0.05) {
        if (k.lo) k.panel(base, a, -3, g0, FL, 0.1); else k.box(base, a, -3, -0.05, g0, FL, 0.1, 'bn');
        if (o.sill) course(k, a, g0, SILL - 0.18);
      }
      if (g1 > g0) k.panel(brick, g0, -3, g1, FL, 0);
      a = g1;
    }
    if (o.eave !== false) {
      const cuts = [0, ...(o.breaks ?? []).flatMap((u) => [u - 1.8, u + 1.8]), e.len];
      for (let i = 0; i < cuts.length; i += 2) {
        const a = cuts[i], b = cuts[i + 1];
        if (k.lo) k.panel(lime, a, top - 0.35, b, top, 0.06);
        else k.box(lime, a - (i ? 0 : x0 * 0.15), top - 0.38, 0, b + (i + 2 < cuts.length ? 0 : x1 * 0.15), top, 0.15, 'n');
      }
    }
  });
}

const BAY = 0.2;
function crossGable(k: Kit, u: number, w: number, peak: number, eave = EAVE, ornate = true, depth = 4.2) {
  if (!ornate) {
    const r = w / 2, ys = eave + 0.2;
    const face: P2[] = [[u - r, eave - 0.5], [u + r, eave - 0.5], [u + r, ys], [u, peak], [u - r, ys]];
    if (k.lo) shape(k, brick, face, 0.02); else k.extrude(brick, face, -0.4, 0);
    for (const s of [-1, 1]) {
      k.polyTo(shingle, [[u + s * r, ys, 0], [u + s * r, ys, -depth], [u, peak, -depth], [u, peak, 0]], [s, 1, 0]);
      cope(k, [u + s * (r + 0.08), ys - 0.12], [u, peak + 0.05], 0.26, 0.15, -0.45);
      if (k.mid) k.extrude(lime, [[u + s * (r - 0.12), eave - 0.38], [u + s * (r + 0.8), eave - 0.38], [u + s * (r + 0.8), eave], [u + s * (r + 0.3), eave + 0.06], [u + s * (r - 0.12), ys + 0.12]], 0.02, 0.18);
    }
    return;
  }
  const r = w / 2, ys = eave + 0.3;
  const face: P2[] = [[u - r, FL], [u + r, FL], [u + r, ys], [u, peak], [u - r, ys]];
  if (k.lo) shape(k, brick, face, BAY); else k.extrude(brick, face, -0.4, BAY);
  for (const s of [-1, 1]) {
    k.polyTo(ornate ? cheek : slate, [[u + s * r, ys, -0.1], [u + s * r, ys, -depth], [u, peak, -depth], [u, peak, -0.1]], [s, 1, 0]);
    cope(k, [u + s * (r + 0.12), ys - 0.05], [u, peak + 0.05], 0.22, BAY + 0.1, -0.45);
    if (k.mid) k.box(lime, u + s * r - 0.2, ys - 0.3, 0, u + s * r + 0.2, ys, BAY + 0.16, 'n');
  }
  k.at(0, 0, BAY, 0, () => { if (ornate) slit(k, u, peak - 2.2, 0.28, 1.1, false); });
}

function bayWindow(k: Kit, u: number, ornate: boolean) {
  const w = ornate ? 1.7 : 1.6, h = ornate ? 4.9 : 4.8, y = SILL, rise = w * 0.72, ys = y + h - rise;
  if (k.lo) { shape(k, limeD, [[u - w / 2, y], [u + w / 2, y], [u + w / 2, ys], [u, y + h], [u - w / 2, ys]], 0.06); k.panel(glass, u - w / 2 + 0.2, y + 0.15, u + w / 2 - 0.2, ys, 0.12); return; }
  const n = k.pick(6, 3, 1), g = glassM(k), iw = w - 0.3, r = iw / 2;
  shape(k, white, opening(u, y, w, h, rise, n), 0.04);
  const body = ys - 0.2;
  shape(k, g, opening(u, y + 0.15, iw, body - y - 0.15 + r * 0.6, r * 0.6, n), 0.07);
  foil(k, g, u, ys + r * 0.82, r * 0.5, 0.08);
  for (const b of [1.0, 2.5]) k.panel(white, u - r, y + b, u + r, y + b + 0.07, 0.11);
  k.box(lime, u - w / 2 - 0.15, y - 0.22, 0, u + w / 2 + 0.15, y, 0.2, 'n');
  if (k.hi) {
    hood(k, brickD, u, ys, w / 2 + 0.02, rise + 0.02, 0.24, 0.12, 6);
    cusps(k, u, body - 0.05, r, 0.1);
    for (const q of [-0.5, -0.17, 0.17, 0.5]) k.panel(white, u + q * iw - 0.025, y + 0.15, u + q * iw + 0.025, y + 1.0, 0.1);
    shape(k, blue, disc(u, y + 1.8, 0.22, 12), 0.09);
    for (const sg of [-1, 1]) shape(k, g, disc(u + sg * r * 0.62, ys + r * 0.85, 0.07, 6), 0.08);
  }
}

function pair(k: Kit, u: number, h = 3.5) {
  if (k.lo) { for (const s of [-1, 1]) k.panel(limeD, u + s * 0.7 - 0.35, SILL, u + s * 0.7 + 0.35, SILL + h * 0.9, 0.1); return; }
  for (const s of [-1, 1]) lancet(k, u + s * 0.7, SILL, 0.78, h, { rows: 3 });
}

function bays(k: Kit, e: Edge, centres: number[], pairs: number[], ornate: boolean, clear: (u: number, w: number) => boolean) {
  k.on(e, () => {
    for (const u of centres) {
      crossGable(k, u, ornate ? 3.5 : 3.6, ornate ? 10.3 : 9.9, EAVE, ornate);
      if (clear(u, 1.8)) k.at(0, 0, ornate ? BAY : 0, 0, () => bayWindow(k, u, ornate));
      if (!ornate) continue;
      for (const s of [-1, 1]) if (clear(u + s * 1.75, 0.8)) buttress(k, u + s * 1.75);
      if (clear(u - 2.4, 0.3)) downspout(k, u - 2.4);
    }
    for (const u of pairs) if (clear(u, 2.2)) pair(k, u);
  });
}

function stair(k: Kit, u: number, w: number, y: number, g: number, d0: number, rails: boolean) {
  const drop = Math.max(0.17, y - g), n = Math.max(1, Math.round(drop / 0.17)), tr = 0.33, end = d0 + n * tr, lo = Math.min(g, 0) - 1.5, x0 = u - w / 2, x1 = u + w / 2;
  k.box(M.concrete, x0, lo, -0.5, x1, y, d0, 'bn');
  k.solid(x0, lo, -0.5, x1, y, d0);
  if (k.lo) k.quad(M.concrete, [x0, g, end], [x1, g, end], [x1, y, d0], [x0, y, d0]);
  else for (let i = 0; i < n - 1; i++) k.box(M.concrete, x0, lo, d0 + i * tr, x1, y - (drop * (i + 1)) / n, d0 + (i + 1) * tr, 'bn');
  k.ramp(x0, x1, d0, end, y, g);
  if (rails && k.mid) for (const x of [x0 + 0.1, u, x1 - 0.1]) {
    k.rail(M.iron, [x, y, d0 - 0.3], [x, y, d0], 0.9);
    k.rail(M.iron, [x, y, d0], [x, g + 0.1, end - 0.1], 0.9);
  }
}

function postLamp(k: Kit, x: number, y: number, z: number) {
  k.solid(x - 0.15, y - 2.5, z - 0.15, x + 0.15, y + 3, z + 0.15);
  if (k.lo) return;
  const o = { flat: true, a0: PI / 4, a1: PI / 4 + 2 * PI };
  k.cyl(M.iron, x, y - 0.5, z, 0.16, 1.3, 8, 0.11);
  k.cyl(M.iron, x, y + 0.8, z, 0.07, 2.3, 6, 0.055);
  k.lathe(M.iron, x, y + 3.0, z, [[0.06, 0], [0.17, 0.15]], 4, o);
  k.lathe(M.lamp, x, y + 3.15, z, [[0.17, 0], [0.27, 0.38], [0.15, 0.58]], 4, o);
  k.lathe(M.iron, x, y + 3.51, z, [[0.29, 0], [0.29, 0.05]], 4, o);
  k.lathe(M.iron, x, y + 3.73, z, [[0.17, 0], [0.04, 0.1], [0, 0.25]], 4, o);
  if (k.hi) for (let i = 0; i < 4; i++) {
    const t = PI / 4 + (i * PI) / 2, P = (r: number, h: number): V3 => [x + Math.cos(t) * r, y + 3.15 + h, z - Math.sin(t) * r];
    k.beam(M.iron, P(0.17, 0), P(0.27, 0.38), 0.035); k.beam(M.iron, P(0.27, 0.38), P(0.15, 0.58), 0.035);
  }
}

function portal(k: Kit, u: number, w: number, h: number, half: number, spring: number, peak: number, d: number, pale: boolean) {
  const rise = w * 0.72, ys = FL + h - rise, n = k.pick(7, 4, 1), r = w / 2;
  k.solid(u - half, -3, 0, u + half, spring, d);
  if (k.lo) {
    k.extrude(brick, [[u - half, -3], [u + half, -3], [u + half, spring], [u, peak], [u - half, spring]], -0.1, d);
    shape(k, pale ? lime : M.shadow, opening(u, FL, w, h, rise, 1), d + 0.05);
  } else {
    for (const s of [-1, 1]) {
      const a = s < 0 ? u - half : u + r, b = s < 0 ? u - r : u + half;
      k.box(brick, a, FL, 0, b, ys, d, 'bnt');
      k.box(base, a - 0.05, -3, 0, b + 0.05, FL, d + 0.05, 'bn');
    }
    const sp: P2[] = [[u - half, ys], ...head(u, ys, r, rise, n).reverse(), [u + half, ys], [u + half, spring], [u, peak], [u - half, spring]];
    k.extrude(brick, sp, 0, d);
    const leaf = pale ? white : wood, lit: Mat = { ...glass, glow: 1.1 }, lh = Math.min(2.4, ys - FL - 0.25);
    shape(k, leaf, opening(u, FL, w, h, rise, n), 0.03);
    shape(k, lit, [[u - r + 0.12, FL + lh + 0.12], [u + r - 0.12, FL + lh + 0.12], ...head(u, ys, r - 0.12, rise - 0.15, n)], 0.06);
    for (const s of pale ? [0] : [-1, 1]) {
      const cx = u + s * r * 0.48, hw = pale ? r * 0.45 : r * 0.34;
      k.panel(lit, cx - hw, FL + 0.7, cx + hw, FL + lh - 0.18, 0.06);
    }
    if (pale) k.panel(limeD, u - 0.05, FL + lh, u + 0.05, ys + rise - 0.1, 0.09);
    else {
      hood(k, brickD, u, ys, r - 0.16, rise - 0.16, 0.18, d * 0.55, n, 0);
      for (const sg of [-1, 1]) { const a = u + sg * r, b = u + sg * (r - 0.16); k.box(brickD, Math.min(a, b), FL, 0, Math.max(a, b), ys, d * 0.55, 'bnt'); }
      const t0 = FL + lh + 0.1, tr = r - 0.16;
      shape(k, white, [[u - tr, t0], [u + tr, t0], ...head(u, ys, tr, rise - 0.16, n)], 0.09);
      for (const q of [-0.62, 0, 0.62]) shape(k, lit, opening(u + q, t0 + 0.08, 0.55, ys - t0 + 0.55, 0.45, k.pick(4, 2, 1)), 0.12);
      foil(k, lit, u, ys + 0.98, 0.42, 0.12);
      if (k.hi) for (const sg of [-1, 1]) shape(k, lit, disc(u + sg * 0.52, ys + 0.74, 0.15, 8), 0.12);
      if (k.hi) for (const sg of [-1, 1]) {
        const cx = u + sg * r * 0.48;
        k.panel(tint(wood, 1.35), cx - 0.3, FL + 0.2, cx + 0.3, FL + 0.55, 0.06);
        k.panel(M.bronze, u + sg * 0.14 - 0.03, FL + 0.9, u + sg * 0.14 + 0.03, FL + 1.3, 0.1);
      }
    }
    if (!pale) k.panel(tint(wood, 0.7), u - 0.04, FL, u + 0.04, FL + lh, 0.09);
    hood(k, brickD, u, ys, r, rise, 0.3, d + 0.07, n, d);
    k.box(brickD, u - r - 0.3, FL, d, u - r, ys, d + 0.07, 'nb'); k.box(brickD, u + r, FL, d, u + r + 0.3, ys, d + 0.07, 'nb');
    k.extrude(lime, [[u - 0.14, ys + rise - 0.02], [u + 0.14, ys + rise - 0.02], [u + 0.24, ys + rise + 0.45], [u - 0.24, ys + rise + 0.45]], d, d + 0.12);
  }
  for (const s of [-1, 1]) {
    if (k.mid) k.polyTo(slate, [[u + s * half, spring, d], [u + s * half, spring, -0.1], [u, peak, -0.1], [u, peak, d]], [s, 1, 0]);
    cope(k, [u + s * (half + 0.12), spring - 0.08], [u, peak + 0.05], 0.24, d + 0.1, d - 0.4);
    if (k.mid) { k.box(lime, u + s * half - 0.28, spring - 0.26, d - 0.4, u + s * half + 0.3, spring - 0.04, d + 0.16, ''); k.box(lime, u + s * half - 0.16, spring - 0.5, d - 0.2, u + s * half + 0.16, spring - 0.26, d + 0.1, 'nt'); }
  }
}

function greatWindow(k: Kit, u: number) {
  const w = 2.5, h = 5.3, y = UPPER, rise = 1.5, ys = y + h - rise, n = k.pick(8, 4, 2);
  if (k.lo) {
    shape(k, lime, opening(u, y, w, h, rise, 2), 0.08);
    k.panel(glass, u - 1.05, y + 0.2, u + 1.05, ys, 0.14); k.panel(blue, u - 0.5, ys + 0.2, u + 0.5, ys + 1.0, 0.14);
    return;
  }
  shape(k, white, opening(u, y, w, h, rise, n), 0.04);
  const reveal = (c: number, rw: number, rh: number, rr: number) => {
    const r = rw / 2, sp = y + rh - rr, t = 0.16;
    hood(k, brick, c, sp, r, rr, t, 0.2, n);
    for (const sg of [-1, 1]) k.box(brick, Math.min(c + sg * r, c + sg * (r + t)), y, 0, Math.max(c + sg * r, c + sg * (r + t)), sp, 0.2, 'bnt');
    k.box(lime, c - r - t, y - 0.05, 0, c + r + t, y + 0.1, 0.26, 'n');
  };
  reveal(u, w, h, rise);
  for (const sg of [-1, 1]) reveal(u + sg * 2.05, 0.72, 4.0, 0.54);
  const g: Mat = { ...glass, glow: 0.9 }, dark: Mat = { ...blue, glow: 0.8 }, z = 0.07;
  for (let i = 0; i < 4; i++) {
    const c = u + (i - 1.5) * 0.57;
    shape(k, g, opening(c, y + 0.2, 0.42, 2.95, 0.42, k.pick(4, 2, 1)), z);
    cusps(k, c, y + 2.72, 0.21, z + 0.02);
    if (k.hi) {
      shape(k, dark, [[c, y + 1.3], [c + 0.14, y + 1.6], [c, y + 1.9], [c - 0.14, y + 1.6]], z + 0.02);
      k.panel(white, c - 0.21, y + 0.65, c + 0.21, y + 0.71, z + 0.02);
    }
  }
  for (const b of [1.15, 2.1]) k.panel(M.steel, u - w / 2, y + b, u + w / 2, y + b + 0.05, 0.16);
  for (const s of [-1, 1]) {
    const c = u + s * 0.57;
    foil(k, g, c, y + 3.52, 0.3, z);
    if (k.hi) {
      hood(k, limeD, c, y + 3.3, 0.5, 0.72, 0.05, z + 0.03, 4, z + 0.03);
      k.polyTo(g, [[u + s * 1.12, y + 3.2, z], [u + s * 0.9, y + 3.3, z], [u + s * 1.1, y + 3.8, z]], [0, 0, 1]);
      k.polyTo(g, [[u, y + 3.25, z], [u + s * 0.22, y + 3.4, z], [u, y + 3.7, z]], [0, 0, 1]);
      shape(k, g, disc(u + s * 0.78, y + 4.3, 0.14, 8), z);
    }
  }
  foil(k, dark, u, y + 4.4, 0.68, z + 0.01, 4, 0);
  hood(k, lime, u, ys, w / 2 + 0.2, rise + 0.22, 0.12, 0.14, n);
  for (const sg of [-1, 1]) {
    hood(k, lime, u + sg * 2.05, y + 3.46, 0.56, 0.74, 0.1, 0.12, k.pick(5, 3, 1));
    k.relief(lime, u + sg * 2.66 - 0.1, y + 3.34, u + sg * 2.66 + 0.1, y + 3.48, 0.14);
  }
  k.extrude(lime, [[u - 0.13, y + h + 0.12], [u + 0.13, y + h + 0.12], [u + 0.22, y + h + 0.5], [u - 0.22, y + h + 0.5]], 0, 0.24);
}

const groundAt = (s: Site, [x, z]: P2) => { const g = s.ground(x, z); return Number.isFinite(g) ? Math.max(-2.2, Math.min(2, g)) : 0; };

function front(k: Kit, s: Site) {
  const half = 4.1, peak = 16.4, endY = 11.0;
  k.face(CX, ZF, 0, 1, () => {
    const L = TX + TS / 2 - CX - 0.1;
    k.extrude(brick, [[L, -3], [half, -3], [half, endY], [0, peak], [L, peak + (L / half) * (peak - endY)]], -0.8, 0);
    for (const sg of [-1, 1]) cope(k, [sg * half, endY + 0.05], [0, peak + 0.05], 0.36, 0.14, -0.9);
    if (k.mid) k.cbox(lime, 0, peak + 0.2, -0.35, 0.45, 0.3, 0.45);
    crossOn(k, white, 0, peak + 0.4, -0.35, 1.3);
    if (k.mid) { shape(k, white, opening(0, 13.9, 0.55, 1.4, 0.45, 3), 0.04); shape(k, recess, opening(0, 14.0, 0.35, 1.18, 0.32, 3), 0.07); k.panel(lime, -0.4, 13.74, 0.4, 13.9, 0.07); }
    for (const [a, b] of [[L, -1.85], [1.85, half]]) {
      if (k.lo) k.panel(base, a, -3, b, FL + 0.1, 0.1); else k.box(base, a, -3, 0, b, FL + 0.1, 0.1, 'bn');
      course(k, a, b, SILL - 0.18); course(k, a, b, BELT, 0.16);
    }
    course(k, L, half, UPPER - 0.2, 0.2);
    greatWindow(k, 0);
    for (const sg of [-1, 1]) {
      lancet(k, sg * 2.05, UPPER, 0.72, 4.0, { hood: true, sill: false, rows: 3 });
      lancet(k, sg * 2.8, SILL, 0.7, 2.0, { sill: false });
      if (k.mid) {
        shape(k, white, disc(sg * 2.75, 5.6, 0.3, k.pick(14, 8, 4)), 0.05);
        foil(k, glass, sg * 2.75, 5.6, 0.24, 0.09, 4, PI / 4);
        if (k.hi) shape(k, brickD, disc(sg * 2.75, 5.6, 0.38, 14), 0.03);
      }
    }
    const p = half - 0.05;
    k.box(brick, p - 0.5, -3, -0.6, p + 0.5, endY + 0.3, 0.45, 'b');
    k.solid(p - 0.5, -3, -0.6, p + 0.5, 4, 0.7);
    k.box(base, p - 0.6, -3, -0.6, p + 0.6, FL + 0.1, 0.8, 'bn');
    if (k.mid) {
      k.box(brick, p - 0.52, FL + 0.1, 0.4, p + 0.52, 3.6, 0.72, 'bn');
      weather(k, p - 0.55, p + 0.55, 3.6, 0.76, 0.45, 0.5);
      k.box(lime, p - 0.56, BELT, -0.6, p + 0.56, BELT + 0.16, 0.53, 'n');
      k.extrude(lime, [[p - 0.5, BELT + 0.16], [p + 0.5, BELT + 0.16], [p, BELT + 0.95]], 0.45, 0.51);
      if (k.hi) shape(k, limeD, [[p - 0.3, BELT + 0.26], [p + 0.3, BELT + 0.26], [p, BELT + 0.74]], 0.53);
      k.box(lime, p - 0.57, UPPER - 0.2, -0.6, p + 0.57, UPPER, 0.52, 'n');
      k.box(lime, p - 0.57, SILL - 0.18, -0.6, p + 0.57, SILL, 0.78, 'n');
    }
    k.box(lime, p - 0.62, endY + 0.3, -0.72, p + 0.62, endY + 0.5, 0.57, '');
    k.extrude(lime, [[p - 0.58, endY + 0.5], [p + 0.58, endY + 0.5], [p, endY + 1.4]], -0.66, 0.52, [], true);
    if (k.mid) {
      k.at(p, endY + 0.5, -0.07, PI / 2, () => k.extrude(lime, [[-0.56, 0], [0.56, 0], [0, 0.88]], -0.56, 0.56, [], true));
      foil(k, limeD, p, endY + 0.8, 0.2, 0.55);
    }
    crossOn(k, white, p, endY + 1.2, -0.07, 1.25);
    portal(k, 0, 2.5, 4.1, 1.85, 3.9, 6.8, 0.75, false);
    const g = Math.min(FL - 0.3, groundAt(s, [CX, ZF + 4.5]));
    stair(k, 0, 4.2, FL, g, 1.8, true);
    for (const sg of [-1, 1]) postLamp(k, sg * 2.45, g, 3.5);
    k.light([0, FL + 3, 3], 0xffc98a, 1.2, 14);
    k.panel(brick, half, FL, 7.1, EAVE, -0.4);
    k.panel(base, half, -3, 7.1, FL, -0.3);
    if (k.mid) { k.box(white, half, EAVE - 0.7, -0.45, 7.1, EAVE, -0.15, 'n'); if (k.hi) shape(k, limeD, disc(4.85, EAVE - 0.38, 0.16, 10), -0.12); k.panel(lime, half, SILL - 0.18, 7.1, SILL, -0.36); }
  });
}

function turret(k: Kit) {
  const o = { flat: true, a0: PI / 8, a1: PI / 8 + 2 * PI }, top = 6.0, R = UR;
  const ring = circle(UX, UZ, R, 8, R, PI / 8);
  k.solidPrism(ring, -3, top);
  k.lathe(base, UX, 0, UZ, [[R + 0.12, -3], [R + 0.12, FL], [R, FL + 0.08]], 8, o);
  k.lathe(brick, UX, 0, UZ, [[R, FL], [R, top - 0.8]], 8, o);
  k.lathe(lime, UX, 0, UZ, [[R, SILL - 0.2], [R + 0.08, SILL - 0.18], [R + 0.08, SILL], [R, SILL + 0.02]], 8, o);
  k.lathe(white, UX, 0, UZ, [[R, top - 0.8], [R + 0.1, top - 0.75], [R + 0.1, top - 0.3], [R + 0.3, top - 0.02], [R + 0.3, top + 0.2]], 8, o);
  k.lathe(cheek, UX, 0, UZ, [[R + 0.34, top + 0.2], [R + 0.05, top + 0.5], [R - 0.2, top + 1.0], [0.55, top + 4.7]], 8, o);
  k.lathe(white, UX, 0, UZ, [[0.62, top + 4.6], [0.44, top + 5.1], [0, top + 6.3]], 8, o);
  if (k.hi) for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    const a = PI / 8 + (i * PI) / 4, r = 0.42 - j * 0.11, y = top + 5.15 + j * 0.34;
    k.polyTo(white, [[UX + Math.cos(a) * (r - 0.05), y - 0.1, UZ + Math.sin(a) * (r - 0.05)], [UX + Math.cos(a) * (r + 0.2), y + 0.05, UZ + Math.sin(a) * (r + 0.2)], [UX + Math.cos(a) * (r - 0.12), y + 0.2, UZ + Math.sin(a) * (r - 0.12)]], [Math.cos(a), 0, Math.sin(a)]);
  }
  const ap = R * Math.cos(PI / 8);
  for (const i of [0, 1, 2, 7]) {
    const a = (i * PI) / 4, nx = Math.cos(a), nz = Math.sin(a);
    k.face(UX + nx * ap, UZ + nz * ap, nx, nz, () => {
      if (i !== 7) lancet(k, 0, SILL, 0.72, 2.0, { sill: false });
      if (k.mid) k.panel(limeD, -0.9, top - 1.15, 0.9, top - 1.03, 0.04);
      if (k.hi) for (let q = -2; q <= 2; q++) shape(k, limeD, disc(q * 0.32, top - 0.52, 0.11, 8), 0.1 * Math.cos(PI / 8) + 0.03);
    });
  }
}

function tower(k: Kit, s: Site) {
  const h = TS / 2, x0 = TX - h, x1 = TX + h, z0 = TCZ - h, z1 = TCZ + h, SH = 11.3, ST = 13.2;
  const E = sides(x0, z0, x1, z1), c = h;
  k.solid(x0, -3, z0, x1, SH, z1);
  for (const sd of ['S', 'W', 'N', 'E'] as Side[]) {
    const e = E[sd], open = sd === 'S' || sd === 'W';
    if (open) run(k, e, SH, { gaps: sd === 'S' ? [[c - 1.3, c + 1.3]] : [], eave: false, sill: true, ext: [1, 1] });
    else k.wall(brick, e, sd === 'E' ? -3 : EAVE - 1, SH);
    k.on(e, () => {
      course(k, -0.08, e.len + 0.08, UPPER - 0.2, 0.2);
      if (k.mid) k.box(lime, -0.15, SH - 0.32, 0, e.len + 0.15, SH, 0.15, 'n'); else k.panel(lime, 0, SH - 0.32, e.len, SH, 0.1);
      if (!open) return;
      course(k, 0, e.len, BELT, 0.16);
      slit(k, c, 8.0, 0.32, 2.5);
      if (k.hi) for (const sg of [-1, 1]) k.relief(brick, c + sg * 0.24 - 0.08, 8.0, c + sg * 0.24 + 0.08, 10.5, 0.08);
      if (k.mid) {
        for (const q of [-0.5, 0, 0.5]) shape(k, lime, opening(c + q, 5.6, 0.46, 1.0, 0.35, 2), 0.04);
        for (const q of [-0.5, 0, 0.5]) shape(k, glass, opening(c + q, 5.68, 0.28, 0.8, 0.22, 2), 0.08);
        k.relief(lime, c - 0.85, 5.42, c + 0.85, 5.6, 0.12);
      }
      if (sd === 'W') lancet(k, c, SILL, 0.8, 2.2, { sill: false });
      else {
        portal(k, c, 1.5, 3.2, 1.3, 3.5, 5.2, 0.7, true);
        stair(k, c, 3.0, FL, Math.min(FL - 0.3, groundAt(s, e.at(c, 4))), 1.3, false);
      }
      for (const u of [0.4, e.len - 0.4]) {
        const a = u - 0.4, b = u + 0.4;
        k.solid(a, -3, 0, b, 3, 0.6);
        if (k.lo) { k.box(brick, a, -1, 0, b, SH - 0.4, 0.3, 'bn'); continue; }
        k.box(base, a - 0.06, -3, 0, b + 0.06, FL + 0.1, 0.66, 'bn');
        k.box(brick, a, FL + 0.1, 0, b, 2.9, 0.6, 'bnt');
        weather(k, a - 0.04, b + 0.04, 2.9, 0.65, 0.4, 0.45);
        k.box(brick, a, 2.9, 0, b, BELT - 0.1, 0.42, 'bnt');
        weather(k, a - 0.04, b + 0.04, BELT - 0.1, 0.47, 0.22, 0.6);
        k.box(brick, a, BELT, 0, b, SH - 1.0, 0.24, 'bnt');
        weather(k, a - 0.04, b + 0.04, SH - 1.0, 0.29, 0.1, 0.6);
        k.box(lime, a - 0.05, UPPER - 0.2, 0, b + 0.05, UPPER, 0.3, 'n');
        if (k.hi) k.box(lime, a - 0.05, SILL - 0.18, 0, b + 0.05, SILL, 0.65, 'n');
      }
    });
  }
  const i = 0.2, E2 = sides(x0 + i, z0 + i, x1 - i, z1 - i), c2 = h - i;
  k.box(brick, x0 + i, SH - 0.1, z0 + i, x1 - i, ST, z1 - i, 'bt');
  k.box(lime, x0 + 0.05, ST, z0 + 0.05, x1 - 0.05, ST + 0.25, z1 - 0.05, '');
  for (const e of Object.values(E2)) k.on(e, () => {
    if (k.lo) { k.panel(niche, 0.5, SH + 0.2, e.len - 0.5, ST - 0.4, 0.06); return; }
    for (const q of [-1.15, 1.15]) shape(k, niche, opening(c2 + q, SH + 0.1, 0.85, 1.45, 0.6, k.pick(4, 2, 1)), 0.04);
    shape(k, lime, opening(c2, SH + 0.1, 0.85, 1.45, 0.6, k.pick(4, 2, 1)), 0.04);
    shape(k, glass, opening(c2, SH + 0.2, 0.55, 1.2, 0.42, k.pick(4, 2, 1)), 0.08);
  });
  const A = 2.0, cut = 1.0, y0 = ST + 0.25, y1 = 18.0;
  const oct: P2[] = [[-A + cut, A], [A - cut, A], [A, A - cut], [A, -A + cut], [A - cut, -A], [-A + cut, -A], [-A, -A + cut], [-A, A - cut]];
  oct.forEach((p, n) => {
    const q = oct[(n + 1) % 8], e = new Edge([TX + p[0], TCZ + p[1]], [TX + q[0], TCZ + q[1]]), L = e.len, m = L / 2, main = n % 2 === 0, pk = y1 + (main ? 2.1 : 1.6);
    k.wall(brick, e, y0, y1);
    k.on(e, () => {
      const g: P2[] = [[0, y1], [L, y1], [m, pk]];
      shape(k, brick, g, 0);
      for (const sg of [0, L]) {
        const t = 0.26;
        k.polyTo(lime, [[sg, y1 - 0.05, 0.08], [m, pk - 0.05, 0.08], [m, pk + t, 0.08], [sg, y1 + t, 0.08]], [0, 0, 1]);
        k.polyTo(slateD, [[sg, y1 + t, 0.08], [m, pk + t, 0.08], [m, pk + t, -1.9], [sg, y1 + t, -1.2]], [sg - m, 1, 0]);
      }
      if (main) {
        const w = 1.15, lh = 5.1, ly = y0 + 0.3;
        shape(k, limeD, opening(m, ly, w + 0.16, lh + 0.16, 0.98, k.pick(5, 3, 1)), 0.04);
        shape(k, M.shadow, opening(m, ly + 0.1, w, lh, 0.9, k.pick(5, 3, 1)), 0.08);
        if (k.mid) {
          const step = k.hi ? 0.3 : 0.6;
          for (let y = ly + 0.25; y < ly + lh - 0.3; y += step) { const r = y < ly + lh - 0.7 ? w / 2 : w / 2 * Math.max(0.2, (ly + lh + 0.05 - y) / 0.8); k.panel(louvre, m - r, y, m + r, y + step * 0.55, 0.12); }
          for (const u of [0.08, L - 0.08]) {
            k.box(limeD, u - 0.08, y0, -0.05, u + 0.08, y1, 0.1, 'nbt');
            if (k.hi) k.box(lime, u - 0.14, y1 - 0.35, -0.05, u + 0.14, y1 - 0.1, 0.16, 'n');
          }
        }
      } else slit(k, m, y1 - 1.5, 0.3, 1.9, k.hi);
    });
  });
  if (k.mid) for (const [px, pz] of [[x0 + 0.4, z0 + 0.4], [x1 - 0.4, z0 + 0.4], [x1 - 0.4, z1 - 0.4], [x0 + 0.4, z1 - 0.4]]) k.lathe(lime, px, y0, pz, [[0.45, 0], [0, 0.7]], 4, { flat: true, a0: PI / 4, a1: PI / 4 + 2 * PI });
  const o = { flat: true, a0: PI / 8, a1: PI / 8 + 2 * PI };
  k.lathe(slateD, TX, 0, TCZ, [[2.25, y1], [1.85, y1 + 1.9], [0.08, 30.8]], 8, o);
  if (k.mid) { k.cyl(verd, TX, 30.4, TCZ, 0.18, 0.6, 6, 0.08); crossOn(k, verd, TX, 30.9, TCZ, 1.2); }
}

function slope(k: Kit, a: V3, b: V3, c: V3, d: V3, m = slate) {
  k.polyTo(m, [a, b, c, d], [0, 1, 0]);
  if (!k.hi || m !== slate) return;
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
  const sx = (d[0] - a[0]), sy = d[1] - a[1], sz = d[2] - a[2], S = Math.hypot(sx, sy, sz), H = Math.hypot(sx, sz);
  const nrm: V3 = [(-sx / H) * (sy / S), H / S, (-sz / H) * (sy / S)];
  for (let i = 0; i < L * 0.9; i++) {
    const t = 0.4 + k.rnd() * (L - 1.6), v = 0.08 + k.rnd() * 0.84, len = 0.5 + k.rnd() * 0.6, dv = 0.4 / S;
    const P = (tt: number, vv: number): V3 => [a[0] + ux * tt + sx * vv + nrm[0] * 0.04, a[1] + sy * vv + nrm[1] * 0.04, a[2] + uz * tt + sz * vv + nrm[2] * 0.04];
    k.polyTo(fleck, [P(t, v), P(t + len, v), P(t + len, v + dv), P(t, v + dv)], [0, 1, 0]);
  }
}

function gableEnd(k: Kit, e: Edge, eave: number, apex: number, inner = e.len / 2) {
  const c = e.len / 2;
  k.on(e, () => {
    const l: P2 = [c - inner, eave + 0.15], r: P2 = [c + inner, eave + 0.15], top: P2 = [c, apex];
    k.panel(brick, 0, eave - 0.05, e.len, eave + 0.2, 0);
    if (k.lo) shape(k, brick, [l, r, top], 0.02); else k.extrude(brick, [[l[0], eave], [r[0], eave], r, top, l], -0.5, 0);
    cope(k, l, top, 0.35); cope(k, top, r, 0.35);
  });
}

function roofs(k: Kit) {
  const o = 0.35, yo = EAVE - o * PITCH, zc = TCZ - TS / 2 + 0.3;
  slope(k, [XW, EAVE, ZN + 0.2], [XW, EAVE, zc], [CX, RIDGE, zc], [CX, RIDGE, ZN + 0.2]);
  slope(k, [CX - 4.1, RIDGE - 4.1 * PITCH, zc], [CX - 4.1, RIDGE - 4.1 * PITCH, ZF - 0.3], [CX, RIDGE, ZF - 0.3], [CX, RIDGE, zc]);
  slope(k, [XE + o, yo, ZF - 0.45], [XE + o, yo, ZN + 0.2], [CX, RIDGE, ZN + 0.2], [CX, RIDGE, ZF - 0.45]);
  const yo2 = EAVE - (o * (RIDGE - EAVE)) / (HS - HZ);
  slope(k, [CX, EAVE, HS], [HX - 0.2, EAVE, HS], [HX - 0.2, RIDGE - 0.03, HZ], [CX, RIDGE - 0.03, HZ], shingle);
  slope(k, [HX - 0.2, EAVE, HN], [CX, EAVE, HN], [CX, RIDGE - 0.03, HZ], [HX - 0.2, RIDGE - 0.03, HZ], shingle);
  for (const [sg, zw] of [[1, HS], [-1, HN]]) for (const [a, b] of [[sg > 0 ? XE : 862.7, HALL[0] - 1.8], [HALL[0] + 1.8, HALL[1] - 1.8], [HALL[1] + 1.8, HX - 0.2]]) {
    k.polyTo(shingle, [[a, yo2, zw + sg * o], [b, yo2, zw + sg * o], [b, EAVE, zw], [a, EAVE, zw]], [0, 1, 0]);
    k.polyTo(limeD, [[a, yo2, zw], [b, yo2, zw], [b, yo2, zw + sg * o], [a, yo2, zw + sg * o]], [0, -1, 0]);
    if (k.mid) k.box(white, a, yo2 - 0.12, Math.min(zw + sg * o, zw + sg * (o + 0.1)), b, yo2 + 0.06, Math.max(zw + sg * o, zw + sg * (o + 0.1)), '');
  }
  const cuts = [ZN, ...WEST.flatMap((z) => [z - 1.75, z + 1.75]), zc];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i], b = cuts[i + 1];
    k.polyTo(slate, [[XW - o, yo, a], [XW - o, yo, b], [XW, EAVE, b], [XW, EAVE, a]], [0, 1, 0]);
    if (k.mid) { k.polyTo(limeD, [[XW, yo, a], [XW - o, yo, a], [XW - o, yo, b], [XW, yo, b]], [0, -1, 0]); k.box(spout, XW - o - 0.1, yo - 0.12, a, XW - o, yo + 0.06, b, ''); }
  }
  if (k.mid) {
    k.polyTo(limeD, [[XE, yo, ZN], [XE + o, yo, ZN], [XE + o, yo, ZF - 0.45], [XE, yo, ZF - 0.45]], [0, -1, 0]);
    k.beam(ridgeM, [CX, RIDGE + 0.05, ZN], [CX, RIDGE + 0.05, ZF - 0.5], 0.25);
    k.beam(ridgeM, [CX, RIDGE + 0.02, HZ], [HX - 0.3, RIDGE + 0.02, HZ], 0.25);
  }
  k.cap(deck, rect(XW, ZN, XE, ZF - 0.4), EAVE - 0.1);
  k.cap(deck, rect(XE, HN, HX, HS), EAVE - 0.2);
}

function doorAt(k: Kit, s: Site, e: Edge, u: number) {
  if (k.lo) { k.on(e, () => k.panel(M.shadow, u - 0.8, 0, u + 0.8, 2.4, 0.2)); return; }
  const g = groundAt(s, e.at(u, 2.5)), y = Math.max(g, -0.6) + 0.3, w = 1.6;
  k.door({ edge: e, u, main: false, done: true, at: e.at(u), home: e }, { w, h: 2.5, y, trim: limeD, leaf: wood, lamps: false });
  k.on(e, () => {
    stair(k, u, w + 1.0, y, Math.min(g, y - 0.17), 1.2, false);
    for (const sg of [-1, 1]) k.lantern(u + sg * 1.5, y + 2.3);
  });
}

export default {
  key: 'st_patrick_urbana',
  name: 'St. Patrick Catholic Church',
  ids: ['osm:way/358727577'],
  ref: [845.2, -815.3, 901.9, -781.4],
  match: /(?!)/,
  height: 16,
  ownCollision: true,
  datum: [CX, -779.5],
  view: [0.5, 1],
  doors: [{ at: [CX, ZF], main: true }],
  doorStyle: { leaf: wood, trim: limeD, arch: true },
  build(k, s) {
    const tz0 = TCZ - TS / 2, NX = 862.7, NZ = -809.6, SEAT = 5.4, CAPY = 9.0, LOWX = 898.5;
    const west = new Edge([XW, ZN], [XW, tz0]);
    const north = new Edge([XE, ZN], [XW, ZN]);
    const neN = new Edge([NX, ZN], [XE, ZN]), neE = new Edge([NX, NZ], [NX, ZN]);
    const hallN = new Edge([HX, HN], [NX, HN]), hallS = new Edge([XE, HS], [HX, HS]), hallE = new Edge([HX, HS], [HX, HN]);
    const eastS = new Edge([XE, UZ], [XE, HS]);
    const x0 = HX, lz0 = -805.0, lz1 = -790.4, lx = 901.7, gz0 = HZ - 3.8, gz1 = HZ + 3.8;
    const lowN = new Edge([LOWX, lz0], [x0, lz0]), lowS = new Edge([x0, lz1], [888.9, lz1]);
    const lowNE = new Edge([LOWX, gz0], [LOWX, lz0]), lowSE = new Edge([LOWX, -791.4], [LOWX, gz1]);
    const endN = new Edge([lx, gz0], [LOWX, gz0]), endS = new Edge([LOWX, gz1], [lx, gz1]), endE = new Edge([lx, gz1], [lx, gz0]);

    const hosts = [west, north, neE, hallN, hallS, eastS, lowN, lowS, endE];
    for (const d of s.doors) if (Math.abs(d.at[0] - CX) < 9 && Math.abs(d.at[1] - ZF) < 5) d.done = true;
    s.adopt(hosts, 20);
    const extra = new Map<Edge, number[]>();
    for (const d of s.doors) {
      if (d.done) continue;
      d.done = true;
      if (!hosts.includes(d.edge)) {
      d.edge = hosts.reduce((a, b) => { const off = (e: Edge) => { const p = e.at(Math.min(Math.max(e.u(...d.at), 0), e.len)); return Math.hypot(p[0] - d.at[0], p[1] - d.at[1]); }; return off(b) < off(a) ? b : a; });
      d.u = d.edge.u(...d.at);
    }
      d.u = Math.min(Math.max(d.u, 2), d.edge.len - 2);
      extra.set(d.edge, [...(extra.get(d.edge) ?? []), d.u]);
    }
    const clearOf = (e: Edge) => (u: number, w: number) => (extra.get(e) ?? []).every((q) => Math.abs(q - u) > w / 2 + 1.4);
    const gapsOf = (e: Edge) => (extra.get(e) ?? []).map((u): P2 => [u - 1.1, u + 1.1]);
    for (const [e, us] of extra) for (const u of us) doorAt(k, s, e, u);

    k.solid(XW, -3, ZN, XE, EAVE, ZF);
    k.solid(XE, -3, HN, HX, EAVE, HS);
    k.solid(XE, -3, ZN, NX, EAVE, HN);
    k.solid(x0, -3, lz0, LOWX, SEAT, lz1);
    k.solid(LOWX, -3, gz0, lx, SEAT, gz1);
    k.solidQuad([XW, EAVE, ZN], [CX, RIDGE, ZN], [CX, RIDGE, ZF], [XW, EAVE, ZF]);
    k.solidQuad([CX, RIDGE, ZN], [XE, EAVE, ZN], [XE, EAVE, ZF], [CX, RIDGE, ZF]);
    k.solidQuad([CX, RIDGE, HZ], [CX, EAVE, HS], [HX, EAVE, HS], [HX, RIDGE, HZ]);
    k.solidQuad([CX, RIDGE, HZ], [HX, RIDGE, HZ], [HX, EAVE, HN], [CX, EAVE, HN]);
    k.solidQuad([x0, CAPY, HZ], [x0, 4.2, gz1], [lx, 4.2, gz1], [lx, CAPY, HZ]);
    k.solidQuad([x0, CAPY, HZ], [lx, CAPY, HZ], [lx, 4.2, gz0], [x0, 4.2, gz0]);

    roofs(k);
    front(k, s);
    turret(k);
    tower(k, s);

    run(k, west, EAVE, { gaps: gapsOf(west), ext: [1, 0] });
    const wc = WEST.map((z) => z - ZN), ok = clearOf(west);
    bays(k, west, wc, [4.4, (wc[0] + wc[1]) / 2, (wc[1] + wc[2]) / 2], true, ok);
    k.on(west, () => {
      if (ok(0.4, 0.8)) buttress(k, 0.4);
      const a = wc[2] + 2.15, L = west.len, m = (a + L) / 2;
      if (!ok(m, L - a)) return;
      for (const q of [-0.6, 0.6]) lancet(k, m + q, 4.5, 0.7, 1.55, { sill: false, rows: 1 });
      k.box(brick, a, FL, 0, L, 3.5, 0.75, 'bne');
      k.box(base, a, -3, 0, L, FL + 0.1, 0.83, 'bne');
      k.solid(a, -3, 0, L, 3.5, 0.75);
      k.polyTo(slateD, [[a - 0.1, 3.5, 0.95], [L, 3.5, 0.95], [L, 4.3, 0], [a - 0.1, 4.3, 0]], [0, 1, 1]);
      k.polyTo(brick, [[a, 3.5, 0], [a, 3.5, 0.75], [a, 4.2, 0]], [-1, 0, 0]);
      k.at(0, 0, 0.75, 0, () => {
        for (const q of [-0.75, 0, 0.75]) { k.panel(white, m + q - 0.25, 2.3, m + q + 0.25, 3.25, 0.03); if (k.mid) k.panel(glass, m + q - 0.17, 2.38, m + q + 0.17, 3.17, 0.06); }
        k.box(limeD, a, 3.35, 0, L, 3.5, 0.2, 'n');
      });
    });

    run(k, north, EAVE, { gaps: gapsOf(north), eave: false, ext: [0, 1] });
    gableEnd(k, north, EAVE, RIDGE + 0.5);
    k.on(north, () => {
      const c = north.len / 2, okN = clearOf(north);
      if (okN(north.len - 0.4, 0.8)) buttress(k, north.len - 0.4);
      for (const q of [-3.6, 3.6]) if (okN(c + q, 2.2)) pair(k, c + q);
      lancet(k, c, 8.5, 1.2, 3.2, { rows: 3 });
    });
    k.cbox(brick, CX, RIDGE - 3, ZN + 0.6, 2.4, 4.3, 1.1);
    if (k.mid) k.cbox(lime, CX, RIDGE + 1.3, ZN + 0.6, 2.6, 0.22, 1.3);
    run(k, neN, EAVE - 0.3, { ext: [1, 0] });
    run(k, neE, EAVE - 0.3, { gaps: gapsOf(neE), eave: false, ext: [1, 1] });
    const nc = (ZN + NZ) / 2, np = 9.0;
    gableEnd(k, neE, EAVE - 0.3, np + 0.3);
    slope(k, [XE - 2.5, EAVE - 0.4, ZN + 0.05], [NX - 0.2, EAVE - 0.4, ZN + 0.05], [NX - 0.2, np, nc], [XE - 2.5, np, nc]);
    slope(k, [NX - 0.2, EAVE - 0.4, NZ + 0.2], [XE - 2.5, EAVE - 0.4, NZ + 0.2], [XE - 2.5, np, nc], [NX - 0.2, np, nc]);
    k.cap(deck, rect(XE, ZN, NX, NZ), EAVE - 0.5);
    k.on(neE, () => {
      const c = neE.len / 2;
      for (const q of [-1.3, 1.3]) if (clearOf(neE)(c + q, 1)) lancet(k, c + q, SILL + 0.4, 0.85, 2.6);
      if (k.mid) { shape(k, white, disc(c, 7.4, 0.36, k.pick(14, 8, 4)), 0.05); foil(k, glass, c, 7.4, 0.28, 0.09, 4, 0); }
      if (clearOf(neE)(c, 0.4)) k.lantern(c, 5.5, 0.45);
    });
    const fill = new Edge([NX, HN], [NX, NZ]);
    run(k, fill, 5.0);
    k.cap(deck, rect(XE, NZ, NX, HN), 5.0);

    for (const e of [hallN, hallS]) {
      const us = HALL.map((x) => e.u(x, 0)).sort((p, q) => p - q);
      run(k, e, EAVE, { gaps: gapsOf(e), ext: e === hallS ? [0, 1] : [1, 0], sill: true, breaks: us });
      const mid: number[] = [(us[0] + us[1]) / 2], clear = clearOf(e);
      if (us[0] > 5.2) mid.push(us[0] - 3.6);
      if (e.len - us[1] > 5.2) mid.push(us[1] + 3.6);
      bays(k, e, us, mid, false, clear);
    }
    k.wall(brick, hallE, 3.8, EAVE);
    for (const e of [new Edge([HX, HS], [HX, lz1]), new Edge([HX, lz0], [HX, HN])]) run(k, e, EAVE, { eave: false });
    gableEnd(k, hallE, EAVE, RIDGE + 0.5);
    k.on(hallE, () => {
      const c = hallE.len / 2, y = 11.9, n = k.pick(20, 12, 6);
      shape(k, lime, disc(c, y, 1.5, n), 0.05);
      shape(k, { ...glass, glow: 0.8 }, disc(c, y, 1.25, n), 0.1);
      if (k.mid) for (let i = 0; i < 4; i++) k.at(c, y, 0.13, 0, () => k.rotZ((i * PI) / 4, () => k.panel(lime, -1.25, -0.05, 1.25, 0.05, 0)));
      if (k.hi) { shape(k, lime, disc(c, y, 0.42, 12), 0.16); shape(k, blue, disc(c, y, 0.3, 12), 0.19); }
    });
    run(k, eastS, EAVE, { gaps: gapsOf(eastS), sill: true });
    k.on(eastS, () => { const u = (UZ - 2 - HS) / 2 + 2; if (clearOf(eastS)(u, 2.2)) pair(k, u); });
    k.wall(brick, new Edge([XE, NZ], [XE, HN]), 5.0, EAVE);

    for (const e of [lowN, lowS, lowNE, lowSE, endN, endS]) {
      run(k, e, SEAT, { gaps: gapsOf(e), ext: [1, 1] });
      k.on(e, () => course(k, 0, e.len, 4.55, 0.16));
      k.on(e, () => { k.quad(brick, [e.len, 4, -0.35], [0, 4, -0.35], [0, SEAT, -0.35], [e.len, SEAT, -0.35]); k.cap(lime, rect(0, -0.35, e.len, 0.02), SEAT); });
    }
    const party = new Edge([888.9, lz1], [LOWX, lz1]);
    k.wall(brick, party, -3, SEAT);
    k.wall(brick, new Edge([LOWX, lz1], [LOWX, -791.4]), -3, SEAT);
    k.on(party, () => { k.quad(brick, [party.len, 4, -0.35], [0, 4, -0.35], [0, SEAT, -0.35], [party.len, SEAT, -0.35]); k.cap(lime, rect(0, -0.35, party.len, 0.02), SEAT); });
    k.cap(deck, rect(x0, lz0 + 0.3, LOWX - 0.3, lz1 - 0.3), 4.1);
    if (k.hi) for (const [x, z] of [[887, -803.6], [891, -803.2], [889, -792.2], [893.5, -792.6]]) k.cyl(M.steel, x, 4.1, z, 0.18, 0.7, 8);
    run(k, endE, SEAT, { gaps: gapsOf(endE), eave: false, ext: [1, 1] });
    const lip = 4.2;
    gableEnd(k, endE, SEAT, CAPY + 0.35, 2.75);
    slope(k, [x0, lip, gz1 - 0.35], [lx - 0.2, lip, gz1 - 0.35], [lx - 0.2, CAPY, HZ], [x0, CAPY, HZ], shingle);
    slope(k, [lx - 0.2, lip, gz0 + 0.35], [x0, lip, gz0 + 0.35], [x0, CAPY, HZ], [lx - 0.2, CAPY, HZ], shingle);
    const sparse = (e: Edge, n: number) => k.on(e, () => {
      for (let i = 0; i < n; i++) { const u = (e.len * (i + 0.5)) / n; if (clearOf(e)(u, 1)) lancet(k, u, 1.6, 0.95, 2.6); }
    });
    k.on(endE, () => {
      const c = endE.len / 2;
      for (const u of [c - 2.6, c + 2.6]) if (clearOf(endE)(u, 1)) lancet(k, u, 1.6, 0.95, 2.6);
      if (k.mid) { shape(k, white, disc(c, 6.6, 0.5, k.pick(14, 8, 4)), 0.05); foil(k, glass, c, 6.6, 0.4, 0.09, 4, 0); }
    });
    sparse(lowNE, 1);
    sparse(lowN, 4); sparse(lowS, 2);
  },
} satisfies Model;
