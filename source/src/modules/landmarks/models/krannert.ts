
import type { XZ } from '../../../core/data.ts';
import { Edge, M, area, edgesOf, mat, offset, rect, sides, tint, triangulate, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0xa65a44);
const brickD = mat('brick', 0x8c4a38);
const conc = mat('concrete', 0xc9bba6);
const concD = mat('concrete', 0x9d9384);
const pave = mat('concrete', 0xb4ada3);
const paver = mat('pavers', 0x7d5c50);
const tread = mat('plain', 0xb3a48e);
const marble = mat('plain', 0xf2efe8, { r: 0.55 });
const marbleD = mat('plain', 0xe6e2da, { r: 0.6 });
const marbleS = mat('plain', 0xa9a49b, { r: 0.7 });
const brz = mat('plain', 0x3e3129, { r: 0.5, m: 0.3 });
const roofW = mat('plain', 0xd9dce0);
const roofB = mat('concrete', 0x5f5258);
const glass = mat('glass', 0x3b4650, { glow: 0.5 });
const drape = mat('plain', 0xa39a88, { r: 0.8, glow: 0.35 });
const juniper = mat('foliage', 0x3a5230);
const lawn = mat('grass', 0x5d7440);
const globe = mat('plain', 0xc9d3d8, { r: 0.1, m: 0.5, glow: 2.2 });

const DK = 4.4, SOF = 3.05, STG = 0.9;
const TX0 = 322, TX1 = 429, TZ0 = -123.3, TZ1 = 11.4;
const DX0 = 338.4, DX1 = 389.4, DZ0 = -120.4, DZ1 = 1.2, REC = 2.3;
const AX = 339.3, AZ = -56.3, ARX = 17.4, ARZ = 12.6;
const HZ0 = -69.6, HZ1 = -43.0, GAL = 3.2, WALK = 4.2, HX1 = 425;
const WST: [number, number][] = [[-80, -70.2], [-42.1, -32.2]];
const EST: [number, number][] = [[-85, -77.6], [-35, -27.6]];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const v3 = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const ell = (s: number, a: number): XZ => [AX + ARX * s * Math.cos(a), AZ + ARZ * s * Math.sin(a)];

function slopeCap(k: Kit, m: Mat, r: XZ[], h: (x: number, z: number) => number) {
  const { pts, tris } = triangulate([r]);
  for (const t of tris) k.polyTo(m, t.map((i) => v3(pts[i], h(pts[i][0], pts[i][1]))), [0, 1, 0]);
}

function loft(k: Kit, m: Mat, top: Mat | null, base: XZ[], up: XZ[], y0: number, hs: number[] | number) {
  const H = typeof hs === 'number' ? up.map(() => hs) : hs, sg = area(up) > 0 ? 1 : -1;
  for (let i = 0; i < up.length; i++) {
    const j = (i + 1) % up.length, dx = up[j][0] - up[i][0], dz = up[j][1] - up[i][1];
    k.polyTo(m, [v3(base[i], y0), v3(base[j], y0), v3(up[j], H[j]), v3(up[i], H[i])], [dz * sg, 0, -dx * sg]);
  }
  if (top) k.polyTo(top, up.map((p, i) => v3(p, H[i])), [0, 1, 0]);
}

function wedge(k: Kit, m: Mat, top: Mat, x0: number, z0: number, x1: number, z1: number, y0: number, ha: number, hb: number, axis: 'x' | 'z' = 'x', lean: [number, number] = [0, 0]) {
  const up = rect(x0, z0, x1, z1);
  const base = axis === 'x' ? rect(x0 - lean[0], z0, x1 + lean[1], z1) : rect(x0, z0 - lean[0], x1, z1 + lean[1]);
  loft(k, m, top, base, up, y0, axis === 'x' ? [ha, hb, hb, ha] : [ha, ha, hb, hb]);
}

function bar(k: Kit, m: Mat, a: V3, b: V3, w: number) {
  if (k.hi) return k.beam(m, a, b, w);
  const h = w / 2;
  k.quad2(m, [a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]);
}

function rail(k: Kit, pts: V3[], h = 1, mid = true) {
  if (k.lo) return;
  const up = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.05) continue;
    bar(k, brz, up(a, h), up(b, h), 0.07);
    if (!k.hi) continue;
    if (mid) bar(k, brz, up(a, h * 0.4), up(b, h * 0.4), 0.05);
    const n = Math.max(1, Math.round(L / 2.2));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
      k.box(brz, x - 0.035, y - 0.05, z - 0.035, x + 0.035, y + h, z + 0.035, 'bt');
    }
  }
}

function stair(k: Kit, w: number, top: number, bot: number, flights: number, land: number, base: number, o: { run?: number; cheeks?: boolean; centre?: number[]; m?: Mat; ground?: (z: number) => number } = {}) {
  const run = o.run ?? 0.36, m = o.m ?? tread, riser = tint(m, 0.86), x0 = -w / 2, x1 = w / 2;
  const N = Math.max(flights, Math.round((top - bot) / 0.16));
  const prof: P2[] = [[0, top]];
  let z = 0, y = top;
  for (let f = 0; f < flights; f++) {
    const n = Math.round((N * (f + 1)) / flights) - Math.round((N * f) / flights), za = z, ya = y, zb = za + n * run;
    y = top - ((top - bot) * Math.round((N * (f + 1)) / flights)) / N;
    if (o.ground && f < flights - 1) y = Math.min(ya - 0.16, Math.max(y, o.ground(zb) + 0.12, o.ground(zb + land) + 0.12));
    const r = (ya - y) / n, g = k.lo ? n : k.hi ? 1 : 3;
    if (k.lo) k.quad(m, [x0, y, zb], [x1, y, zb], [x1, ya, za], [x0, ya, za]);
    else for (let i = 0; i < n; i += g) {
      const c = Math.min(g, n - i), zz = za + i * run, yy = ya - i * r, yl = yy - c * r;
      k.quad(riser, [x0, yl, zz], [x1, yl, zz], [x1, yy, zz], [x0, yy, zz]);
      k.quad(m, [x0, yl, zz + c * run], [x1, yl, zz + c * run], [x1, yl, zz], [x0, yl, zz]);
    }
    k.ramp(x0, x1, za, zb, ya, y);
    if (o.centre) for (const cx of o.centre) rail(k, [[cx, ya, za + 0.2], [cx, y, zb - 0.1]], 0.95, false);
    z = zb; prof.push([z, y]);
    if (f < flights - 1) {
      k.quad(pave, [x0, y, z + land], [x1, y, z + land], [x1, y, z], [x0, y, z]);
      k.ramp(x0, x1, z, z + land, y, y);
      z += land; prof.push([z, y]);
    }
  }
  if (o.cheeks === false) {
    for (const [x, d] of [[x0, -1], [x1, 1]]) k.polyTo(riser, [[x, base, 0], [x, base, z], [x, y, z], [x, top, 0]], [d, 0, 0]);
    return z;
  }
  for (const s of [-1, 1]) {
    const xa = s < 0 ? x0 - 0.4 : x1, xb = xa + 0.4, xo = s < 0 ? xa : xb;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [za, ya] = prof[i], [zb, yb] = prof[i + 1], A = ya + 0.3, C = yb + 0.3;
      k.quad(conc, [xa, base, za], [xa, base, zb], [xa, C, zb], [xa, A, za]);
      k.quad(conc, [xb, base, zb], [xb, base, za], [xb, A, za], [xb, C, zb]);
      k.quad(conc, [xa, C, zb], [xb, C, zb], [xb, A, za], [xa, A, za]);
      k.solidQuad([xa, A, za], [xb, A, za], [xb, C, zb], [xa, C, zb]);
      k.solidQuad([xo, base, za], [xo, base, zb], [xo, C, zb], [xo, A, za]);
    }
    k.panel(conc, xa, base, xb, y + 0.3, z);
    rail(k, prof.map(([pz, py]): V3 => [(xa + xb) / 2, py + 0.3, pz]), 0.75);
  }
  return z;
}

function glaze(k: Kit, x0: number, x1: number, ys: number[], panes: number, o: { heavy?: number; drape?: number; g?: Mat; depth?: number } = {}) {
  const y0 = ys[0], y1 = ys[ys.length - 1], g = o.g ?? glass;
  if (k.lo) return k.panel(g, x0, y0, x1, y1, 0.06);
  const pw = (x1 - x0) / panes, heavy = o.heavy ?? 0, dep = o.depth ?? 0.14;
  for (let i = 0; i < panes; i++) {
    const a = x0 + i * pw;
    for (let j = 0; j + 1 < ys.length; j++) {
      const f = 0.9 + ((i * 7 + j * 3) % 5) * 0.05;
      k.panel({ ...g, c: tint(g, f).c, glow: (g.glow ?? 0) * (0.7 + ((i + j * 2) % 3) * 0.2) }, a, ys[j], a + pw, ys[j + 1], 0.04);
    }
    if (o.drape && k.mid) {
      const dw = pw * o.drape;
      const left = i % 2 === 0;
      k.panel(drape, left ? a + 0.05 : a + pw - dw, y0 + 0.1, left ? a + dw : a + pw - 0.05, y1 - 0.05, 0.07);
    }
  }
  for (let i = 0; i <= panes; i++) {
    const x = x0 + i * pw, hv = heavy > 0 && i % heavy === 0, w = hv ? 0.09 : 0.04;
    if (hv) k.relief(brz, x - w, y0, x + w, y1, dep * 2.2);
    else if (k.hi) k.relief(brz, x - w, y0, x + w, y1, dep);
    else k.panel(brz, x - 0.06, y0, x + 0.06, y1, 0.1);
  }
  for (const y of ys) {
    if (k.hi) k.relief(brz, x0, y - 0.05, x1, y + 0.05, dep * 1.2);
    else k.panel(brz, x0, y - 0.07, x1, y + 0.07, 0.13);
  }
}

function lamp(k: Kit, x: number, y: number, z: number, light = false) {
  if (k.lo) return;
  const h = 4.3;
  k.cyl(brz, x, y, z, 0.09, h + 0.3, 8, 0.07);
  if (light) k.light([x, y + h, z], 0xffd9a0, 1, 16);
  if (!k.hi) return k.cbox(globe, x, y + h, z, 1.3, 0.5, 1.3, '');
  k.cyl(brz, x, y, z, 0.25, 0.08, 10);
  k.ball(globe, x, y + h + 0.55, z, 0.26, 0.3, 0.26, 10);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6, gx = x + Math.cos(a) * 0.85, gz = z + Math.sin(a) * 0.85;
    k.beam(brz, [x, y + h - 0.3, z], [gx, y + h - 0.2, gz], 0.06, 0.12);
    k.cyl(brz, gx, y + h - 0.25, gz, 0.08, 0.15, 6, 0.16);
    k.ball(globe, gx, y + h + 0.12, gz, 0.24, 0.28, 0.24, 10);
  }
}

function planting(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, h: (x: number, z: number) => number, thick: number, base: number) {
  const cell = k.pick(1.1, 3, 100), nx = Math.max(1, Math.round((x1 - x0) / cell)), nz = Math.max(1, Math.round((z1 - z0) / cell));
  const P = (i: number, j: number): V3 => {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
    const edge = i === 0 || j === 0 || i === nx || j === nz;
    const bump = k.hi ? Math.sin(x * 1.7 + z * 0.9) * 0.08 + Math.sin(z * 2.3 - x * 1.1) * 0.06 : 0;
    return [x, h(x, z) + (edge && k.mid ? thick * 0.55 : thick + bump), z];
  };
  const rows = Array.from({ length: nz + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => P(i, j)));
  k.grid(m, rows, { flip: true, flat: k.lo });
  const skirt = (a: V3, b: V3, d: V3) => k.polyTo(tint(m, 0.8), [[a[0], base, a[2]], [b[0], base, b[2]], b, a], d);
  const st = k.lo ? 1 : Math.max(1, Math.round(nx / 4)), sz = k.lo ? 1 : Math.max(1, Math.round(nz / 4));
  for (let i = 0; i < nx; i += st) { const i2 = Math.min(nx, i + st); skirt(rows[0][i], rows[0][i2], [0, 0, -1]); skirt(rows[nz][i], rows[nz][i2], [0, 0, 1]); }
  for (let j = 0; j < nz; j += sz) { const j2 = Math.min(nz, j + sz); skirt(rows[j][0], rows[j2][0], [-1, 0, 0]); skirt(rows[j][nx], rows[j2][nx], [1, 0, 0]); }
}

interface Theatre { x: number; z: number; yaw: number; depth: number; len: number; hw: number; top: number; f0: number; f1: number; fan: P2[]; tail: number; back: [number, number, number, number] }

function theatre(k: Kit, t: Theatre, B: number) {
  k.at(t.x, 0, t.z, t.yaw, () => {
    const { depth: D, len: L, hw, top: H } = t;
    const lean = (H + 1) / 7;
    wedge(k, brick, roofB, -hw + 1.1, -D, hw - 1.1, 0, B, H, H, 'z', [lean * ((H - B) / (H + 1)), 0]);
    for (const s of [-1, 1]) {
      const a = s < 0 ? -hw : hw - 1.3, b = a + 1.3;
      wedge(k, brick, brz, a, -D - 0.7, b, 0.35, B, H + 0.4, H + 0.4, 'z', [lean * ((H - B) / (H + 1)) + 0.2, 0]);
      if (k.hi) k.box(brz, a - 0.04, H + 0.28, -D - 0.72, b + 0.04, H + 0.44, 0.39, 'b');
    }
    if (k.mid) {
      k.box(brz, -hw + 1.3, H - 0.12, -0.3, hw - 1.3, H + 0.06, 0.06);
      k.box(brz, -hw + 1.3, H - 0.12, -D - 0.06, hw - 1.3, H + 0.06, -D + 0.3);
    }
    k.solid(-hw, B, -D - lean * 0.8, hw, H, 0);

    const hr = (z: number) => t.f0 + ((t.f1 - t.f0) * z) / L;
    const half = (z: number) => {
      const F = t.fan;
      for (let i = 0; i + 1 < F.length; i++) if (z <= F[i + 1][0]) return F[i][1] + ((F[i + 1][1] - F[i][1]) * clamp((z - F[i][0]) / (F[i + 1][0] - F[i][0]), 0, 1));
      return F[F.length - 1][1];
    };
    const n = k.pick(12, 6, 3), z0 = -t.tail, z1 = L - 0.4, fb = L - 2.8, th = 1;
    const zs = [z0, ...Array.from({ length: n + 1 }, (_, i) => (z1 * i) / n)];
    for (const s of [-1, 1]) {
      const O = (z: number, y: number, d = 0): V3 => [s * (half(z) + d), y, z];
      const I = (z: number, y: number): V3 => [s * (half(z) - th), y, z];
      const wt = (z: number) => hr(z) + 0.5;
      const foot = (z: number, p: V3): V3 => (z === z0 ? [p[0], p[1], p[2] - 1.6] : p);
      const run = zs.slice(1);
      k.grid(brick, [run.map((z) => O(z, B)), run.map((z) => O(z, wt(z)))], { flip: s < 0 });
      k.grid(brick, [run.map((z) => I(z, B)), run.map((z) => I(z, wt(z)))], { flip: s > 0 });
      k.polyTo(brick, [foot(z0, O(z0, B)), O(0, B), O(0, wt(0)), O(z0, wt(z0))], [s, 0, 0]);
      k.polyTo(brick, [foot(z0, I(z0, B)), I(0, B), I(0, wt(0)), I(z0, wt(z0))], [-s, 0, 0]);
      for (let i = 0; i + 1 < zs.length; i++) k.polyTo(brz, [O(zs[i], wt(zs[i])), O(zs[i + 1], wt(zs[i + 1])), I(zs[i + 1], wt(zs[i + 1])), I(zs[i], wt(zs[i]))], [0, 1, 0]);
      k.polyTo(brick, [foot(z0, O(z0, B)), foot(z0, I(z0, B)), I(z0, wt(z0)), O(z0, wt(z0))], [0, 0, -1]);
      k.polyTo(brick, [O(z1, B), I(z1, B), I(z1, wt(z1)), O(z1, wt(z1))], [0, 0, 1]);
      k.box(brickD, s * (hw - 0.5), B, z0 + 1.5, s * (half(z0) - 0.6), hr(z0) - 0.5, 0.2, 'b', roofB);
    }
    const hb = half(fb) - th - 2.1, m = k.pick(14, 8, 4);
    const arc: XZ[] = Array.from({ length: m + 1 }, (_, i) => { const x = -hb + (2 * hb * i) / m; return [x, fb + 2.8 * (1 - (x / hb) ** 2)]; });
    const ft = (z: number) => hr(z) + 0.3;
    k.grid(brick, [arc.map((p) => v3(p, 0)), arc.map((p) => v3(p, ft(p[1])))]);
    if (k.mid) {
      const inner = arc.map(([x, z]): XZ => [x, z - 0.4]);
      for (let i = 0; i < m; i++) {
        k.polyTo(brz, [v3(arc[i], ft(arc[i][1])), v3(arc[i + 1], ft(arc[i + 1][1])), v3(inner[i + 1], ft(arc[i + 1][1])), v3(inner[i], ft(arc[i][1]))], [0, 1, 0]);
        k.polyTo(brickD, [v3(inner[i], hr(inner[i][1]) - 0.1), v3(inner[i + 1], hr(inner[i + 1][1]) - 0.1), v3(inner[i + 1], ft(arc[i + 1][1])), v3(inner[i], ft(arc[i][1]))], [0, 0, -1]);
      }
    }
    const gz = fb - 1.2, side = zs.filter((z) => z > 0 && z < gz);
    const outline: XZ[] = [[-half(0) + 0.5, 0], ...side.map((z): XZ => [-half(z) + 0.5, z]), [-half(gz) + 0.5, gz], [-hb, gz], ...arc, [hb, gz], [half(gz) - 0.5, gz], ...[...side].reverse().map((z): XZ => [half(z) - 0.5, z]), [half(0) - 0.5, 0]];
    slopeCap(k, roofB, outline, (_, z) => hr(z));
    for (const s of [-1, 1]) {
      const a = s < 0 ? -half(gz) + th - 0.05 : hb, b = s < 0 ? -hb : half(gz) - th + 0.05, gt = hr(gz);
      k.at(0, 0, gz, 0, () => glaze(k, a, b, [DK, DK + 2.5, gt], 2, { g: { ...glass, glow: 0.6 } }));
      k.box(brick, s * hb - 0.2, DK - 0.1, gz - 0.1, s * hb + 0.2, ft(fb), fb + 0.05);
      k.box(brz, a, gt - 0.5, gz - 0.2, b, gt + 0.08, gz + 0.25, '');
      k.box(brickD, a, -0.5, gz - 0.3, b, DK, gz - 0.05);
    }
    const cz = [z0, 0, L * 0.5, fb];
    k.solidPrism([...cz.map((z): XZ => [-half(z), z]), [0, L], ...[...cz].reverse().map((z): XZ => [half(z), z])], B, t.f1);

    const [bw, bl, b0, b1] = t.back, bz0 = -D - bl, bz1 = -D - 0.5;
    wedge(k, brick, roofB, -bw, bz0, bw, bz1, B, b0, b1, 'z');
    if (k.mid) for (const s of [-1, 1]) {
      const a = s < 0 ? -bw - 0.15 : bw - 0.6;
      wedge(k, brick, brz, a, bz0 - 0.3, a + 0.75, bz1, B, b0 + 0.35, b1 + 0.35, 'z');
    }
    if (k.mid) wedge(k, brz, brz, -bw + 0.6, bz0 - 0.05, bw - 0.6, bz0 + 0.25, b0 - 0.2, b0 + 0.05, b0 + 0.05 + ((b1 - b0) * 0.25) / (bz1 - bz0), 'z');
    k.solid(-bw, B, bz0, bw, b0, bz1);
  });
}

const THEATRES: Theatre[] = [
  { x: 338.2, z: -96.6, yaw: Math.PI / 2, depth: 14.6, len: 24.1, hw: 12.9, top: 21.5, f0: 8.0, f1: 11.1, tail: 6,
    fan: [[-6, 16.1], [0, 16.9], [7, 17], [14, 16.2], [19, 15.4], [24.3, 13.8]], back: [7.5, 11.6, 4.6, 6.0] },
  { x: 362, z: -4.6, yaw: Math.PI, depth: 15.6, len: 26.2, hw: 12.1, top: 23.1, f0: 7.4, f1: 10.5, tail: 6,
    fan: [[-6, 15.9], [0, 16.3], [8, 16.6], [16, 16], [21, 15.3], [26.5, 13.8]], back: [7.3, 12.4, 3.6, 5.3] },
];

export default {
  key: 'krannert',
  name: 'Krannert Center for the Performing Arts',
  ref: [312.9, -138.6, 446.6, 22.9],
  match: /^(the )?krannert( cent(er|re))?( (for )?(the )?perf?(orming)? arts)?$|^kcpa$/,
  alias: ['krannert_center', 'krannert_center_for_the_performing_arts', 'kcpa'],
  height: 23,
  ownCollision: true,
  view: [-1, 0.3],
  doors: [{ at: [338, -37], main: true }, { at: [339.2, -75] }, { at: [387.5, -75.5] }, { at: [388.1, -38] }, { at: [381, 0.5] }],
  doorStyle: { w: 2.4, h: 2.5, trim: brz, leaf: brz, lamps: false },
  build(k, s) {
    const g = (x: number, z: number) => { const v = s.ground(x, z); return Number.isFinite(v) ? v : 0; };
    const samples: number[] = [];
    for (let x = TX0 + 3; x < TX1 - 2; x += 8) for (let z = TZ0 + 3; z < TZ1 - 2; z += 8) samples.push(g(x, z));
    const gT = Math.max(...samples), gW = Math.min(g(302, -75), g(302, -37));
    const T = Math.max(gT + 0.1, Math.min(gW + 1.3, Math.max(gT + 0.1, 1.3)));
    const G = (x: number, z: number) => g(x, z) - T;
    let low = 0;
    for (const [x, z] of [[300, -150], [300, 35], [455, -150], [455, 35], [374, -142], [452, -56], [310, -97], [362, 25], [TX0, TZ0], [TX1, TZ1], [TX0, TZ1], [TX1, TZ0]]) low = Math.min(low, G(x, z));
    const B = Math.min(-3 - T, low - 1);
    k.ao = 0.12;
    k.at(0, T, 0, 0, () => build(k, s.doors, G, B));
  },
} satisfies Model;

interface Host { e: Edge; y: number; lobby?: { drape?: (u: number) => boolean } }

function build(k: Kit, doors: Door[], G: (x: number, z: number) => number, B: number) {
  const hosts: Host[] = [];
  const lobby = (a: XZ, b: XZ, drape?: (u: number) => boolean) => hosts.push({ e: new Edge(a, b), y: 0, lobby: { drape } });
  const wallHost = (e: Edge, y: number) => hosts.push({ e, y });
  const gx0 = DX0 + REC, gx1 = DX1 - REC, gz0 = DZ0 + REC, gz1 = DZ1 - REC;
  const WN = -79.4, WS = AZ + ARZ + 0.4, WNN = AZ - ARZ - 0.4;
  const EN = HZ0 - GAL - WALK, ES = HZ1 + GAL + WALK;
  lobby([gx0, WN], [gx0, WNN - 0.6]);
  lobby([gx0, WS + 0.6], [gx0, gz1 - 0.4], (u) => u > 24);
  lobby([gx1, HZ0 - GAL - 0.4], [gx1, gz0 + 0.4]);
  lobby([gx1, gz1 - 0.4], [gx1, HZ1 + GAL + 0.4], (u) => u < 12);
  lobby([364.2, gz0], [gx0 + 0.4, gz0]);
  lobby([gx0 + 0.4, gz1], [345.6, gz1]);
  lobby([378.4, gz1], [gx1 - 0.4, gz1]);
  const hall = sides(DX1 + 1, HZ0 - GAL, 408, HZ1 + GAL);
  wallHost(hall.N, 0); wallHost(hall.S, 0);
  const out = (x: number, z: number) => clamp(G(x, z), -5, 0);
  wallHost(new Edge([443.5, HZ0 + 1.18], [434, HZ0 - 0.7]), out(438, HZ0 - 3));
  wallHost(new Edge([434, HZ1 + 0.7], [443.5, HZ1 - 1.18]), out(438, HZ1 + 3));
  const studio = sides(365, -139.5, 384, -116.5);
  wallHost(studio.E.sub(3, 15), out(386, -130)); wallHost(studio.W.sub(8, 20), out(363, -130));
  wallHost(new Edge([312, -102], [312, -91]), out(310, -97));
  wallHost(new Edge([357, 23.4], [367, 23.4]), out(362, 25));

  for (const d of doors) {
    let best = hosts[0], bd = Infinity;
    for (const h of hosts) {
      const p = h.e.at(clamp(h.e.u(d.at[0], d.at[1]), 0, h.e.len));
      const dd = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) + (1 - (h.e.nx * d.home.nx + h.e.nz * d.home.nz)) * 1.5 - (h.lobby ? 1 : 0);
      if (dd < bd) { bd = dd; best = h; }
    }
    d.edge.doors = d.edge.doors.filter((q) => q !== d);
    d.edge = best.e; d.u = clamp(best.e.u(d.at[0], d.at[1]), 1.6, best.e.len - 1.6); best.e.doors.push(d);
  }

  terrace(k, G, B);
  deck(k, hosts, B, { gx0, gx1, gz0, gz1, WN, WS, WNN, EN, ES });
  amphitheatre(k);
  for (const t of THEATRES) theatre(k, t, B);
  greatHall(k, B);
  studioBox(k, B, out(374, -141));

  for (const h of hosts) {
    if (h.lobby) continue;
    let last = -9;
    for (const d of [...h.e.doors].sort((a, b) => a.u - b.u)) {
      if (d.u - last < 3.6) { d.done = true; continue; }
      last = d.u;
      k.door(d, { w: 2.2, h: 2.4, y: h.y, trim: brz, leaf: brz, lamps: false, canopy: h.e !== hall.N && h.e !== hall.S });
      if (h.y < -0.05) k.on(h.e, () => { k.box(conc, d.u - 1.8, B, -0.1, d.u + 1.8, h.y, 1.6, 'bn'); k.solid(d.u - 1.8, B, 0, d.u + 1.8, h.y, 1.6); });
    }
  }

  lamp(k, 327, 0, -82.5, true); lamp(k, 333, 0, -67); lamp(k, 333, 0, -45.6); lamp(k, 327, 0, -29.5, true); lamp(k, 328, 0, -6);
  lamp(k, 345.5, DK, -73.5); lamp(k, 345.5, DK, -39); lamp(k, 372.5, DK, -74, true); lamp(k, 372.5, DK, -38.5, true);
  lamp(k, 423, 0, -87); lamp(k, 423, 0, -26.6);
}

function terrace(k: Kit, G: (x: number, z: number) => number, B: number) {
  const gardens: [number, number, number, number][] = [[DX1, -110.1, 417.6, -87.8], [DX1, -25, 417.8, -2]];
  const slabs: [number, number, number, number][] = [[TX0, TZ0, DX1, TZ1]];
  let zc = TZ0;
  for (const [x0, z0, x1, z1] of gardens) { slabs.push([x0, zc, TX1, z0], [x1, z0, TX1, z1]); zc = z1; }
  slabs.push([DX1, zc, TX1, TZ1]);
  for (const [x0, z0, x1, z1] of slabs) {
    k.quad(pave, [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]);
    k.solid(x0, B, z0, x1, 0, z1);
  }
  for (const [x0, z0, x1, z1] of gardens) {
    let gy = -2;
    for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) gy = Math.max(gy, G(x0 + ((x1 - x0) * i) / 6, z0 + ((z1 - z0) * j) / 6) + 0.1);
    const sunk = gy < -0.6, fy = sunk ? gy : 0;
    if (sunk) {
      for (const e of edgesOf([rect(0, 0, 1, 1), rect(x0, z0, x1, z1)]).slice(4)) k.wall(concD, e, B, 0);
      k.quad(concD, [x0, fy, z1], [x1, fy, z1], [x1, fy, z0], [x0, fy, z0]);
      k.solid(x0, B, z0, x1, fy, z1);
    } else {
      k.box(conc, x0, B, z0, x1, 0.45, z1, 'b', lawn);
      k.solid(x0, B, z0, x1, 0.45, z1);
    }
    const py = sunk ? fy : 0.45;
    planting(k, lawn, x0 + 4, z0 + 4, x1 - 4, z1 - 4, () => py, 0.25, py - 0.2);
    if (k.mid) for (const [a, b, c, d] of [[6, 6, 12, 9], [16, 6, 22, 9], [8, 13, 20, 16]]) planting(k, juniper, x0 + a, z0 + b, x0 + c, z0 + d, () => py + 0.2, 0.7, py);
    if (sunk) {
      const zm = (z0 + z1) / 2;
      k.face(x1, zm, -1, 0, () => k.steps(tread, 0, 3, 0, 0, 0.36, fy));
      rail(k, [[x0 + 0.2, 0, z0 - 0.2], [x1 + 0.2, 0, z0 - 0.2], [x1 + 0.2, 0, zm - 1.6]]);
      rail(k, [[x1 + 0.2, 0, zm + 1.6], [x1 + 0.2, 0, z1 + 0.2], [x0 + 0.2, 0, z1 + 0.2]]);
    }
  }

  const field = (x0: number, z0: number, x1: number, z1: number, y = 0) => {
    if (k.lo) return k.quad(paver, [x0, y + 0.08, z1], [x1, y + 0.08, z1], [x1, y + 0.08, z0], [x0, y + 0.08, z0]);
    const nx = Math.max(1, Math.round((x1 - x0) / 7)), nz = Math.max(1, Math.round((z1 - z0) / 7)), w = (x1 - x0) / nx, d = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = x0 + i * w + 0.1, b = a + w - 0.2, c = z0 + j * d + 0.1, e = c + d - 0.2;
      k.quad(paver, [a, y + 0.03, e], [b, y + 0.03, e], [b, y + 0.03, c], [a, y + 0.03, c]);
    }
  };
  field(TX0 + 0.8, -82, DX0 - 1.2, -31);
  field(DX1 + 1.2, -87.2, TX1 - 0.8, HZ0 - GAL - WALK - 0.6);
  field(DX1 + 1.2, HZ1 + GAL + WALK + 0.6, TX1 - 0.8, -25.6);
  field(418.4, -25, TX1 - 0.8, -2); field(DX1 + 1.2, -1.4, TX1 - 0.8, TZ1 - 0.8); field(375, DZ1 + 0.8, DX1, TZ1 - 0.8);
 
  const edge = (a: XZ, b: XZ) => {
    const e = new Edge(a, b);
    k.on(e, () => {
      k.panel(concD, 0, B, e.len, -0.9, -0.6);
      k.box(conc, 0, -0.9, -0.6, e.len, 0.25, 0.05, '');
      rail(k, [[0, 0.25, -0.28], [e.len, 0.25, -0.28]], 0.85);
    });
  };
  const [w1, w2] = WST, [e1, e2] = EST;
  edge([TX0, TZ0], [TX0, -104.4]); edge([TX0, -88.8], [TX0, w1[0] - 0.4]); edge([TX0, w2[1] + 0.4], [TX0, TZ1]);
  edge([365, TZ0], [TX0, TZ0]); edge([TX1, TZ0], [384, TZ0]);
  edge([TX0, TZ1], [349.9, TZ1]); edge([374.1, TZ1], [TX1, TZ1]);
  edge([TX1, TZ1], [TX1, e2[1] + 0.4]); edge([TX1, e1[0] - 0.4], [TX1, TZ0]);
  edge([TX1, e2[0] - 0.4], [TX1, HZ1 + 1]); edge([TX1, HZ0 - 1], [TX1, e1[1] + 0.4]);

  const run = 0.38;
  const descend = (x: number, dir: number, [z0, z1]: [number, number], centre: number[], maxLen: number) => {
    const zc2 = (z0 + z1) / 2, at = (d: number) => G(x + dir * d, zc2);
    const plan = (r: number) => {
      const f = r > 3 ? 3 : r > 1.7 ? 2 : 1, n = Math.max(f, Math.round(r / 0.16)), l = f > 1 ? clamp((maxLen - n * run) / (f - 1), 1.8, 4) : 0;
      return { f, l, len: n * run + (f - 1) * l };
    };
    let foot = clamp(at(6), -7, -0.3);
    for (let i = 0; i < 3; i++) foot = clamp(at(plan(-foot).len), -7, -0.3);
    const { f, l } = plan(-foot);
    let len = 0;
    k.face(x, zc2, dir, 0, () => { len = stair(k, z1 - z0, 0, foot + 0.04, f, l, B, { run, centre, ground: at }); });
    return { len, foot };
  };
  const ws = WST.map((zr) => descend(TX0, -1, zr, [-1.8, 1.8], 19.5));
  for (const zr of EST) descend(TX1, 1, zr, [0], 8);
  const runW = Math.max(...ws.map((q) => q.len)), footW = Math.min(...ws.map((q) => q.foot));

  const za = w1[1] + 0.4, zb = w2[0] - 0.4;
  const wallTop = Math.max(0.6, G(TX0 - 1, AZ) + 1.4);
  k.box(conc, TX0 - 0.6, B, za, TX0 + 0.1, wallTop, zb);
  k.box(tint(conc, 1.06), TX0 - 0.68, wallTop, za, TX0 + 0.18, wallTop + 0.12, zb, '');
  k.solid(TX0 - 0.6, B, za, TX0 + 0.1, wallTop + 0.12, zb);
  rail(k, [[TX0 - 0.25, wallTop + 0.12, za], [TX0 - 0.25, wallTop + 0.12, zb]], 0.7);
  const bankLen = Math.max(runW, 4), bx0 = TX0 - bankLen, bx1 = TX0 - 0.6;
  const topB = Math.min(-1.0, Math.max(G(bx1 - 1, AZ), footW + 0.4));
  const bank = (x: number, z: number) => { const t = clamp((x - bx0) / (bx1 - bx0), 0, 1); return Math.max(G(x, z) + 0.05, footW + (topB - footW) * t); };
  const bankTop = bank(bx1, AZ) + 0.5;
  planting(k, juniper, bx0 + 0.3, za + 0.2, bx1, zb - 0.2, bank, 0.5, B);
  const kerbAt = (z: number) => bank(bx0 + 0.3, z) + 0.3, kerb = kerbAt(AZ);
  wedge(k, conc, conc, bx0, za, bx0 + 0.35, zb, B, kerbAt(za), kerbAt(zb), 'z');
  k.solidQuad([bx0, kerb, za], [bx0, kerb, zb], [bx1, bankTop, zb], [bx1, bankTop, za]);
  k.solidQuad([bx0, B, za], [bx0, B, zb], [bx0, kerb, zb], [bx0, kerb, za]);
  const sy = Math.max(bankTop + 0.35, (wallTop + bankTop) / 2);
  k.face(TX0 - 0.6, (za + zb) / 2, -1, 0, () => {
    const text = 'KRANNERT CENTER FOR THE PERFORMING ARTS', pitch = 0.64;
    [...text].forEach((ch, i) => { if (ch !== ' ') k.sign({ text: ch, fg: 0xd9a441, font: 'serif', glow: 0.4 }, (i - (text.length - 1) / 2) * pitch, sy, 0.6, 0.6, 0.04); });
    k.light([0, sy + 0.5, 3], 0xffd9a0, 0.6, 14);
  });

  for (const [x, z] of [[313.4, -28], [316.2, -25.4]]) {
    const y = G(x, z);
    k.cyl(brz, x, y - 0.5, z, 0.12, 17.8, 8, 0.06);
    if (k.mid) { k.cbox(conc, x, y - 0.5, z, 0.9, 0.7, 0.9); k.ball(brz, x, y + 17.35, z, 0.14, 0.14, 0.14, 6); }
    k.solid(x - 0.2, y - 1, z - 0.2, x + 0.2, y + 4, z + 0.2);
  }
}

function fill(cuts: number[], to: number) {
  const from = cuts[cuts.length - 1], L = to - from;
  if (L < 0.01) return;
  const n = Math.max(1, Math.round(L / 5.4));
  for (let i = 1; i <= n; i++) cuts.push(from + (L * i) / n);
}

function deck(k: Kit, hosts: Host[], B: number, q: Record<'gx0' | 'gx1' | 'gz0' | 'gz1' | 'WN' | 'WS' | 'WNN' | 'EN' | 'ES', number>) {
  const ring = (n: number): XZ[] => [[DX0, DZ0], [DX1, DZ0], [DX1, DZ1], [DX0, DZ1], [DX0, AZ + ARZ],
    ...Array.from({ length: n + 1 }, (_, i) => ell(1, Math.PI / 2 - (Math.PI * i) / n)), [DX0, AZ - ARZ]];
  k.prism(conc, ring(k.pick(28, 16, 8)), SOF, DK, pave, true);
  k.solidPrism(ring(28), SOF, DK);

  const core: [number, number, number, number][] = [
    [q.gx0, q.gz0, q.gx1, AZ - ARZ], [AX + ARX + 0.3, AZ - ARZ, q.gx1, AZ + ARZ], [q.gx0, AZ + ARZ, q.gx1, q.gz1],
    [DX0 + 0.6, -113, q.gx0, q.WN], [DX0 + 0.3, q.WNN - 0.6, q.gx0, AZ - ARZ], [DX0 + 0.3, AZ + ARZ, q.gx0, q.WS + 0.6],
    [364.2, DZ0 + 0.6, DX1 - 0.6, q.gz0], [345.6, q.gz1, 378.4, DZ1 - 0.6],
    [q.gx1, HZ0 - GAL - 0.4, DX1 - 0.6, HZ1 + GAL + 0.4],
  ];
  for (const [x0, z0, x1, z1] of core) { k.box(brick, x0, B, z0, x1, SOF, z1, 'bt'); k.solid(x0, B, z0, x1, SOF, z1); }
  for (const s of [-1, 1]) {
    const pts: XZ[] = [[q.gx0, AZ + s * ARZ]];
    for (let i = 0; i <= 8; i++) { const p = ell(1.02, s * (Math.PI / 2) * (1 - i / 8)); if (p[0] > q.gx0) pts.push(p); }
    pts.push([AX + ARX + 0.3, AZ], [AX + ARX + 0.3, AZ + s * ARZ]);
    k.prism(brick, pts, B, SOF, null);
    k.solidPrism(pts, B, SOF);
  }

  for (const h of hosts) {
    if (!h.lobby) continue;
    const e = h.e, dw = Math.min(4.6, e.len), cuts: number[] = [0], doorAt = new Map<number, Door>();
    for (const d of [...e.doors].sort((p, r) => p.u - r.u)) {
      const u = clamp(d.u, dw / 2, e.len - dw / 2), prev = cuts[cuts.length - 1];
      if (u - dw / 2 < prev - 0.01) { d.done = true; continue; }
      let a = u - dw / 2, b = u + dw / 2;
      if (a - prev < 1.5) a = prev;
      if (e.len - b < 1.5) b = e.len;
      fill(cuts, a); doorAt.set(cuts.length - 1, d); cuts.push(b); d.u = (a + b) / 2;
    }
    fill(cuts, e.len);
    const leaf = (i: number) => Math.min(3.2, cuts[i + 1] - cuts[i] - 1.4);
    k.on(e, () => {
      for (let i = 0; i < cuts.length; i++) {
        const u = clamp(cuts[i], 0.45, e.len - 0.45);
        k.solid(u - 0.45, 0, 0.7, u + 0.45, SOF, 1.6);
        if (k.mid) k.box(conc, u - 0.45, 0, 0.7, u + 0.45, SOF, 1.6, 'bt');
      }
      if (k.lo) return k.panel(glass, 0, 0, e.len, SOF, 0.06);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i], b = cuts[i + 1], bw = b - a, d = doorAt.get(i);
        if (d) {
          const hw = leaf(i) / 2 + 0.3;
          glaze(k, a, d.u - hw, [0, 2.4, SOF], 1); glaze(k, d.u + hw, b, [0, 2.4, SOF], 1);
          k.light([d.u, 2.6, 1.6], 0xffc98a, 1.1, 14);
        } else glaze(k, a, b, [0, 0.45, SOF], Math.max(1, Math.round(bw / 1.35)), { drape: h.lobby!.drape?.(a + bw / 2) ? 0.8 : 0 });
        if (k.hi) k.box(M.lamp, a + bw / 2 - 0.16, SOF - 0.04, 1.7, a + bw / 2 + 0.16, SOF, 2.02, 't');
      }
    });
    for (const [i, d] of doorAt) k.door(d, { w: leaf(i), h: 2.4, y: 0, trim: brz, leaf: brz, lamps: false });
  }

  const y = DK + (k.lo ? 0.08 : 0.03);
  for (const [x0, z0, x1, z1] of [[374, -77, 388, -73.2], [374, -39.4, 388, -35.6]]) k.quad(paver, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);

  for (const s of [-1, 1]) {
    const zi = s < 0 ? HZ0 - GAL : HZ1 + GAL, zo = zi + s * WALK, z0 = Math.min(zi, zo), z1 = Math.max(zi, zo);
    k.box(conc, DX1, SOF, z0, 409, DK, z1, 'w', pave);
    k.solid(DX1, SOF, z0, 409, DK, z1);
    for (const x of [DX1 + 5, DX1 + 10, DX1 + 15, 408.5]) {
      const pz = zo - s * 0.5;
      if (k.mid) k.cbox(conc, x, 0, pz, 0.7, SOF, 0.7, 'bt');
      k.solid(x - 0.35, 0, pz - 0.35, x + 0.35, SOF, pz + 0.35);
    }
    k.face(409, (z0 + z1) / 2, 1, 0, () => stair(k, WALK - 0.8, DK, 0, 2, 2.2, -0.5, { run: 0.32 }));
    rail(k, [[DX1 - 0.2, DK, zo - s * 0.2], [409, DK, zo - s * 0.2]]);
  }

  const o = 0.2, R = (pts: XZ[]) => rail(k, pts.map((p) => v3(p, DK)), 0.95);
  R([[DX0 + o, -113.5], [DX0 + o, DZ0 + o], [365, DZ0 + o]]);
  R([[384, DZ0 + o], [DX1 - o, DZ0 + o], [DX1 - o, q.EN + o]]);
  R([[DX1 - o, q.ES - o], [DX1 - o, DZ1 - o], [378.3, DZ1 - o]]);
  R([[345.7, DZ1 - o], [DX0 + o, DZ1 - o], [DX0 + o, AZ + ARZ + 0.4]]);
  R([[DX0 + o, AZ - ARZ - 0.4], [DX0 + o, -79.8]]);
}

function amphitheatre(k: Kit) {
  const n = k.pick(32, 18, 10), S0 = 0.58, NT = 9, rise = (DK - STG) / NT;
  const ringAt = (s: number, a0: number, a1: number, m: number) => Array.from({ length: m + 1 }, (_, i) => ell(s, a0 + ((a1 - a0) * i) / m));
  const bowl = ringAt(1.005, -Math.PI / 2, Math.PI / 2, n);
  k.prism(conc, bowl, -0.5, STG, paver);
  k.solidPrism(ringAt(1.005, -Math.PI / 2, Math.PI / 2, 32), -0.5, STG);
  const seg = (m: Mat, si: number, so: number, a0: number, a1: number, y0: number, y1: number, cnt: number) => {
    const I = ringAt(si, a0, a1, cnt), O = ringAt(so, a0, a1, cnt);
    for (let i = 0; i < cnt; i++) {
      k.polyTo(m, [v3(I[i], y1), v3(O[i], y1), v3(O[i + 1], y1), v3(I[i + 1], y1)], [0, 1, 0]);
      const c = I[i], to: V3 = [AX - c[0], 0, AZ - c[1]], ym = k.hi ? y0 + 0.07 : y0;
      if (k.hi) k.polyTo(marbleS, [v3(I[i], y0), v3(I[i + 1], y0), v3(I[i + 1], ym), v3(I[i], ym)], to);
      k.polyTo(marbleD, [v3(I[i], ym), v3(I[i + 1], ym), v3(I[i + 1], y1), v3(I[i], y1)], to);
    }
  };
  const aisles = [-0.95, -0.35, 0.35, 0.95], aw = 0.045;
  const cuts = k.hi ? [-Math.PI / 2, ...aisles.flatMap((a) => [a - aw, a + aw]), Math.PI / 2] : [-Math.PI / 2, Math.PI / 2];
  const ds = (1 - S0) / NT;
  if (k.lo) {
    const I = ringAt(S0, -Math.PI / 2, Math.PI / 2, n), O = ringAt(1, -Math.PI / 2, Math.PI / 2, n);
    for (let i = 0; i < n; i++) k.polyTo(marble, [v3(I[i], STG), v3(O[i], DK), v3(O[i + 1], DK), v3(I[i + 1], STG)], [0, 1, 0]);
  } else for (let t = 0; t < NT; t++) {
    const si = S0 + t * ds, so = si + ds + (t === NT - 1 ? 0.01 : 0), y0 = STG + t * rise, y1 = y0 + rise + (t === NT - 1 ? 0.03 : 0);
    for (let c = 0; c + 1 < cuts.length; c++) {
      const a0 = cuts[c], a1 = cuts[c + 1];
      if (c % 2) {
        const sm = (si + so) / 2;
        seg(marbleD, si, sm, a0, a1, y0, y0 + rise / 2, 1); seg(marbleD, sm, so, a0, a1, y0 + rise / 2, y1, 1);
        for (const [a, d] of [[a0, 1], [a1, -1]]) k.polyTo(marbleD, [v3(ell(si, a), y0 + rise / 2), v3(ell(sm, a), y0 + rise / 2), v3(ell(sm, a), y1), v3(ell(si, a), y1)], [-Math.sin(a) * d, 0, Math.cos(a) * d]);
      } else seg(marble, si, so, a0, a1, y0, y1, Math.max(2, Math.round(((a1 - a0) / Math.PI) * n)));
    }
  }
  for (const s of [-1, 1]) {
    const a = s * Math.PI / 2;
    k.polyTo(marbleD, [v3(ell(S0, a), STG), v3(ell(1, a), STG), v3(ell(1, a), DK), v3(ell(S0, a), STG + (k.lo ? 0.01 : rise))], [-1, 0, 0]);
  }
  const C = 16;
  for (let i = 0; i < C; i++) {
    const a0 = -Math.PI / 2 + (Math.PI * i) / C, a1 = a0 + Math.PI / C;
    k.solidQuad(v3(ell(S0 - 0.02, a0), STG), v3(ell(S0 - 0.02, a1), STG), v3(ell(1, a1), DK), v3(ell(1, a0), DK));
  }
  for (const s of [-1, 1]) {
    const zo = AZ + s * (ARZ + 0.4), zi = AZ + s * 6.6;
    const r: XZ[] = [[AX - 0.3, zo], [AX + 4.6, zo], [AX + 4.6, zi], [AX + 1.1, zi], [AX - 0.3, zi + s * 1.4]];
    k.prism(brick, r, -0.5, 6.6, roofB);
    if (k.mid) k.prism(brz, offset(r, 0.05), 6.5, 6.66);
    k.solidPrism(r, -0.5, 6.6);
  }
  k.face(AX, AZ, -1, 0, () => stair(k, 13.2, STG, 0, 1, 0, -0.5, { run: 0.45, cheeks: false, m: marble, centre: [-5.8, 0, 5.8] }));
}

function greatHall(k: Kit, B: number) {
  const X0 = 376, hr = (x: number) => 18 - (x - X0) * 0.0855, gx = 377;
  wedge(k, brick, roofW, gx + 0.4, HZ0 + 1.2, HX1 + 0.5, HZ1 - 1.2, B, hr(gx + 0.4), hr(HX1 + 0.5));
  for (const z of [HZ0, HZ1 - 1.3]) wedge(k, brick, brz, X0 - 0.5, z, HX1 + 0.5, z + 1.3, B, hr(X0 - 0.5) + 0.7, hr(HX1 + 0.5) + 0.7, 'x', [0.5, 0]);
  k.solid(X0 - 0.5, B, HZ0, HX1, 16, HZ1);
  const W = HZ1 - HZ0 - 2.6, gt = 15.9;
  k.box(brick, X0 + 0.3, gt, HZ0 + 1.3, gx + 0.6, hr(X0) + 0.35, HZ1 - 1.3, '', roofW);
  if (k.mid) k.box(brz, X0 + 0.25, hr(X0) + 0.25, HZ0 + 1.3, X0 + 0.7, hr(X0) + 0.42, HZ1 - 1.3);
  k.face(gx + 0.4, AZ, -1, 0, () => {
    glaze(k, -W / 2, W / 2, [DK + 0.1, 7.3, 10.1, 12.9, gt], k.pick(18, 18, 9), { heavy: 2, drape: 0.42, g: { ...glass, c: 0x46525c, glow: 0.7 }, depth: 0.2 });
    k.light([0, 9, 6], 0xffc98a, 1.4, 22);
  });
  if (k.hi) for (let x = X0 + 8; x < HX1 - 2; x += 8) k.beam(tint(roofW, 0.9), [x, hr(x) + 0.02, HZ0 + 1.4], [x, hr(x) + 0.02, HZ1 - 1.4], 0.15, 0.06);

  const hs = (x: number) => 15.45 - (x - 378) * 0.079;
  for (const s of [-1, 1]) {
    const zi = s < 0 ? HZ0 : HZ1, zo = zi + s * GAL, zf = zo - s * 0.8;
    const [f0, f1] = [Math.min(zo, zf), Math.max(zo, zf)], [c0, c1] = [Math.min(zi, zf), Math.max(zi, zf)];
    wedge(k, brick, brz, 377.2, f0, 431, f1, B, hs(377.2) + 0.1, hs(431) + 0.1, 'x', [0.6, 0.5]);
    wedge(k, brickD, roofW, 379.5, c0, HX1 + 0.5, c1, B, hs(379.5) - 0.5, hs(HX1 + 0.5) - 0.5);
    k.solid(377.2, B, Math.min(zi, zo), HX1, 12, Math.max(zi, zo)); k.solid(HX1, B, f0, 431, 12, f1);
    const w = c1 - c0, gt2 = hs(379.5) - 0.5;
    k.face(379.5, (c0 + c1) / 2, -1, 0, () => {
      glaze(k, -w / 2, w / 2, [DK, DK + 2.4, (DK + 2.4 + gt2) / 2, gt2 - 0.9], 2, { g: { ...glass, glow: 0.6 } });
      k.box(brick, -w / 2, gt2 - 0.9, -0.1, w / 2, gt2 + 0.05, 0.3, 'n');
    });
  }

  const sh: XZ[] = [[HX1, HZ0 - 1.8], [433, HZ0 - 0.9], [444.6, HZ0 + 1.4], [444.6, HZ1 - 1.4], [433, HZ1 + 0.9], [HX1, HZ1 + 1.8]];
  k.prism(brick, sh, B, 16.7, roofW);
  k.parapet(brick, sh, 16.7, 0.45, 0.4);
  if (k.mid) k.prism(brz, [offset(sh, 0.04), offset(sh, -0.44)], 17.15, 17.22);
  k.solidPrism(sh, B, 17);
  const lean = (y: number) => (y - B) * 0.09;
  for (const s of [-1, 1]) {
    const zf = AZ + s * 11.9, zn = AZ + s * 9.2;
    wedge(k, brick, brz, 443.8, zf - 0.9, 445.9, zf + 0.9, B, 17.7, 17.7, 'x', [0, lean(17.7)]);
    wedge(k, brick, brz, 443.8, zn - 0.65, 449.3, zn + 0.65, B, 12.6, 12.6, 'x', [0, lean(12.6) * 1.4]);
  }
  wedge(k, brick, roofW, 443.8, AZ - 8.6, 448.6, AZ + 8.6, B, 12.1, 12.1, 'x', [0, lean(12.1) * 1.3]);
  if (k.mid) k.box(brz, 448.3, 12, AZ - 8.6, 448.66, 12.16, AZ + 8.6);
  k.solid(444, B, AZ - 9.85, 449.8, 12, AZ + 9.85);
  k.solid(444, B, AZ - 12.8, 446.8, 17, AZ + 12.8);
}

function studioBox(k: Kit, B: number, gy: number) {
  const x0 = 365, x1 = 384, z0 = -139.5, z1 = -116.5, H = 8.1;
  k.box(brick, x0 + 0.1, B, z0, x1 - 0.1, H, z1, 'b', roofB);
  for (const x of [x0, x1 - 0.9]) k.box(brick, x, B, z0 - 0.3, x + 0.9, H + 0.4, z1 + 0.3, 'b', brz);
  if (k.mid) for (const z of [z0, z1 - 0.3]) k.box(brz, x0 + 0.9, H - 0.1, z - 0.05, x1 - 0.9, H + 0.06, z + 0.35);
  k.solid(x0, B, z0, x1, H, z1);
  if (k.lo) return;
  k.face((x0 + x1) / 2, z0, 0, -1, () => {
    for (const c of [-4.4, 4.4]) {
      k.panel(mat('metal', 0x5a5550), c - 3, gy, c + 3, gy + 4.2, 0.05);
      k.relief(conc, c - 3.3, gy + 4.2, c + 3.3, gy + 4.6, 0.3);
      if (k.hi) for (let y = gy + 0.5; y < gy + 4.1; y += 0.5) k.panel(brz, c - 3, y, c + 3, y + 0.05, 0.09);
    }
  });
}
