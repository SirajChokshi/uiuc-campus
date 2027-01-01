import { Edge, M, mat, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bays, course, halfHip, lite as fullLite, pane, roofAt } from './_util.ts';

const brick = mat('brick', 0x7d5f50);
const white = mat('plain', 0xece9e1, { r: 0.6 });
const slate = mat('slate', 0xb4bab6, { r: 0.85 });
const glass = mat('glass', 0x3f4a54, { r: 0.15, m: 0.35 });
const flat = mat('concrete', 0x4a484c);
const tan = mat('concrete', 0x8a7a64);
const hedge = mat('foliage', 0x4a6634);
const grass = mat('foliage', 0x7c8650);
const pave = mat('pavers', 0x8c6a5c);
const stone = mat('plain', 0xcbbd9c, { r: 0.7 });
const iron = mat('plain', 0x3a2c28, { r: 0.5, m: 0.4 });
const copper = mat('plain', 0x6f8a7c, { r: 0.6 });
const shadeW = tint(white, 0.86);

const CX = 403.2, HW = 9.6, ZN = 807, ZS = 816, F = 1.2, EAVE = 8.8, WING = 7.9;
const prof: P2[] = [[ZS + 0.2, EAVE], [814.8, 10.9], [813.6, 12.1], [811.5, 12.8], [809.4, 12.1], [808.2, 10.9], [ZN - 0.2, EAVE]];

const shadeG = tint(grass, 0.8), cheek = tint(slate, 0.85), soffit = tint(white, 0.8), railLo = tint(white, 0.75), parLo = tint(white, 0.7);
const tones = [tint(brick, 0.72), tint(brick, 0.82), tint(brick, 1.1)];
const grasses = [0.92, 0.98, 1.04, 1.1].map((f) => tint(grass, f));

function lite(k: Kit, g: Mat, fr: Mat, cx: number, y: number, w: number, h: number, cols = 2, rows = 2, lit = 0.4, z = 0.04) {
  fullLite(k, g, fr, cx, y, w, h, k.hi ? cols : 1, rows, lit, z);
}

function roof(k: Kit) {
  const x0 = CX - HW + 0.4, x1 = CX + HW - 0.4, t = 0.18;
  for (let i = 0; i < prof.length - 1; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
    k.quad(slate, [x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]);
  }
  if (k.lo) return;
  const [zs, ys] = prof[0], [zn, yn] = prof[prof.length - 1];
  k.quad(white, [x0, ys - t, zs], [x1, ys - t, zs], [x1, ys, zs], [x0, ys, zs]);
  k.quad(white, [x1, yn - t, zn], [x0, yn - t, zn], [x0, yn, zn], [x1, yn, zn]);
}

function hood(k: Kit, r: number, z0: number, z1: number, y: number, h: number, o = 0.12, end = true) {
  const yo = y - (o * h) / r, w = r + o, a = z0 - o, b = z1 + o;
  k.quad(slate, [w, yo, b], [w, yo, a], [0, y + h, a], [0, y + h, b]);
  k.quad(slate, [-w, yo, a], [-w, yo, b], [0, y + h, b], [0, y + h, a]);
  if (k.hi) {
    const u = tint(white, 0.7);
    k.quad(u, [0, y + h - 0.05, b], [0, y + h - 0.05, a], [w, yo - 0.05, a], [w, yo - 0.05, b]);
    k.quad(u, [0, y + h - 0.05, a], [0, y + h - 0.05, b], [-w, yo - 0.05, b], [-w, yo - 0.05, a]);
  }
  if (end) k.poly(white, [[-r, y, z1], [r, y, z1], [0, y + h, z1]]);
}

function arch(k: Kit, m: Mat, cx: number, y: number, w: number, h: number, z: number, n: number, rise = w / 2) {
  const r = w / 2, ys = y + h - rise, pts: V3[] = [[cx - r, y, z], [cx + r, y, z]];
  for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([cx + Math.cos(a) * r, ys + Math.sin(a) * rise, z]); }
  k.poly(m, pts);
}

const shaft = (k: Kit, m: Mat, x: number, y: number, z: number, r: number, h: number, seg: number, r1 = r) => k.lathe(m, x, y, z, [[r, 0], [r1, h]], seg);

function flightOf(k: Kit, u: number, w: number, top: number, d0: number, run = 0.34, foot?: number | 'ground') {
  if (k.lod !== 1) return k.steps(M.concrete, u, w, top, d0, run, foot);
  let yb = typeof foot === 'number' ? foot : 0;
  if (foot === 'ground') for (let i = 0; i < 2; i++) { const z = d0 + (Math.max(0, top - yb) / 0.16) * run; yb = Math.max(-4, Math.min(k.terrain(u - w / 2, z), k.terrain(u, z), k.terrain(u + w / 2, z))); }
  else if (foot === undefined) { const o = k.world([u, 0, d0 + (top / 0.16) * run]), g = k.groundAt(o[0], o[2]) - o[1]; if (Math.abs(o[1]) < 0.05 && g < -0.05) yb = Math.max(g, -3); }
  const rise = top - yb, n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run, m = Math.ceil(n / 2), x0 = u - w / 2, x1 = u + w / 2;
  if (d0 > 0) k.box(M.concrete, x0, yb - 0.6, 0, x1, top, d0, 'bn');
  for (let i = 0; i < m; i++) k.box(M.concrete, x0, yb - 0.6, d0 + (i * (end - d0)) / m, x1, yb + (rise * (m - i)) / m, d0 + ((i + 1) * (end - d0)) / m, 'bn');
  return end;
}

function trim(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, z = 0) {
  if (k.hi) k.relief(m, x0, y0, x1, y1, d, z); else k.panel(m, x0, y0, x1, y1, z + Math.max(0.06, d));
}

function sash(k: Kit, u: number, y: number, w: number, h: number, cols = 3, rows = 4) {
  lite(k, glass, white, u, y, w, h, cols, rows);
  if (k.hi) k.panel(white, u - w / 2, y + h / 2 - 0.05, u + w / 2, y + h / 2 + 0.05, 0.09);
  if (k.hi) {
    k.relief(white, u - w / 2 - 0.1, y + h, u + w / 2 + 0.1, y + h + 0.12, 0.08);
    for (const s of [-1, 1]) k.box(white, u + s * (w / 2), y, 0, u + s * (w / 2 + 0.09), y + h, 0.08, 'nbt');
  }
}

function shuttered(k: Kit, u: number, y: number, w: number, h = 1.55) {
  sash(k, u, y, w, h, 3, 4);
  if (k.lo) return k.panel(white, u - w / 2 - 0.58, y - 0.05, u + w / 2 + 0.58, y + h + 0.05, 0.04);
  for (const s of [-1, 1]) {
    const a = u + s * (w / 2 + 0.1), b = a + s * 0.48, l = Math.min(a, b), r = Math.max(a, b);
    if (k.hi) k.box(white, l, y - 0.05, 0, r, y + h + 0.05, 0.07, 'nt'); else k.panel(white, l, y - 0.05, r, y + h + 0.05, 0.07);
    if (k.hi) for (const [p, q] of [[0.12, 0.7], [0.85, h - 0.12]]) k.panel(shadeW, l + 0.08, y + p, r - 0.08, y + q, 0.075);
  }
  if (k.hi) trim(k, white, u - w / 2 - 0.12, y - 0.18, u + w / 2 + 0.12, y - 0.06, 0.13);
}

function french(k: Kit, u: number, hooded = false, w = 1.4) {
  const r = w / 2;
  k.panel(white, u - r - 0.12, F + 0.1, u + r + 0.12, F + 2.75, k.lo ? 0.06 : 0.02);
  if (k.hi) {
    lite(k, glass, white, u, F + 0.5, w, 2.1, 4, 6, 0.5, 0.04);
    k.panel(white, u - 0.06, F + 0.45, u + 0.06, F + 2.65, 0.1);
  } else k.panel(pane(k, glass, 0.5), u - r, F + 0.5, u + r, F + 2.6, k.lo ? 0.14 : 0.05);
  if (hooded && k.mid) {
    if (k.hi) for (const s of [-1, 1]) trim(k, white, u + s * (r + 0.15) - 0.13, F, u + s * (r + 0.15) + 0.13, F + 2.8, 0.14);
    trim(k, white, u - r - 0.35, F + 2.75, u + r + 0.35, F + 3.1, 0.2);
    if (k.hi) k.relief(white, u - r - 0.45, F + 3.1, u + r + 0.45, F + 3.22, 0.3);
  } else if (k.hi) trim(k, white, u - r - 0.16, F + 2.7, u + r + 0.16, F + 2.95, 0.1);
}

function archLight(k: Kit, u: number, y: number, w: number, h: number) {
  if (k.lo) return k.panel(glass, u - w / 2, y, u + w / 2, y + h, 0.06);
  const g = { ...glass, glow: k.rnd() < 0.5 ? 0.8 : 0.1 };
  if (!k.hi) return arch(k, g, u, y, w, h, 0.04, 4);
  k.archPanel(g, u, y, w, h, 0.04);
  const R = w / 2, ys = y + h - R, P = (i: number, o: number, z: number): V3 => { const a = (Math.PI * i) / 8; return [u + Math.cos(a) * (R + o), ys + Math.sin(a) * (R + o), z]; };
  for (let i = 0; i < 8; i++) { k.quad(white, P(i, 0, 0.1), P(i, 0.09, 0.1), P(i + 1, 0.09, 0.1), P(i + 1, 0, 0.1)); k.quad(white, P(i, 0, 0.1), P(i + 1, 0, 0.1), P(i + 1, 0, 0), P(i, 0, 0)); }
  k.panel(white, u - 0.025, y, u + 0.025, y + h - 0.03, 0.07);
  for (const yy of [y + 0.45, y + h - w / 2]) k.panel(white, u - w / 2, yy - 0.03, u + w / 2, yy + 0.03, 0.072);
}

function dormer(k: Kit, cx: number, w = 1.6, back = -1.05) {
  const r = w / 2, y = 8.8, h = 1.95, g = w * 0.32;
  k.at(cx, 0, back, 0, () => {
    k.box(cheek, -r, y, -2.8, r, y + h, 0, 'bnst');
    if (k.lo) {
      hood(k, r, -2.8, 0, y + h, g, 0, false);
      k.poly(white, [[-r, y, 0], [r, y, 0], [r, y + h, 0], [0, y + h + g, 0], [-r, y + h, 0]]);
    } else { hood(k, r, -2.8, 0.05, y + h, g); k.panel(white, -r, y, r, y + h, 0); }
    const gw = w * 0.56;
    archLight(k, 0, y + 0.85, gw, h - 0.85 + gw / 2 - 0.1);
    if (!k.hi) return;
    for (const sg of [-1, 1]) {
      trim(k, white, sg * (r - 0.12) - 0.12, y, sg * (r - 0.12) + 0.12, y + h, 0.12);
      if (k.hi) k.relief(white, sg > 0 ? gw / 2 + 0.05 : -r - 0.1, y + h - 0.12, sg > 0 ? r + 0.1 : -gw / 2 - 0.05, y + h + 0.02, 0.18);
    }
    if (k.hi) for (const sg of [-1, 1]) k.beam(white, [sg * (r + 0.12), y + h - 0.05, 0.18], [0, y + h + g + 0.03, 0.18], 0.08, 0.12);
  });
}

function tripleDormer(k: Kit) {
  const y = 9.1, h = 1.95, r = 1.5, c = 0.8;
  k.at(0, 0, -0.95, 0, () => {
    k.box(cheek, -r, y - 0.5, -3.2, r, y + h, 0, 'bnst');
    k.box(white, -r - 0.1, y + h, -3, r + 0.1, y + h + 0.15, 0.15, k.hi ? 'n' : 'bn', slate);
    k.box(cheek, -c, y + h, -3, c, y + h + 0.35, 0.02, 'bnst');
    hood(k, c, -3, 0.07, y + h + 0.35, 0.55);
    k.panel(white, -r, y - 0.5, r, y + h, 0);
    k.panel(white, -c, y + h, c, y + h + 0.35, 0.03);
    archLight(k, 0, y + 1.1, 0.95, 1.5);
    for (const sg of [-1, 1]) {
      k.panel(pane(k, glass, 0.4), sg * 1.1 - 0.17, y + 1.15, sg * 1.1 + 0.17, y + h - 0.2, 0.04);
      if (k.hi) for (const u of [0.7, 1.42]) trim(k, white, sg * u - 0.1, y, sg * u + 0.1, y + h, 0.12);
      if (k.hi) {
        k.beam(white, [sg * (c + 0.12), y + h + 0.28, 0.2], [0, y + h + 0.93, 0.2], 0.08, 0.12);
        k.panel(white, sg * 1.1 - 0.17, y + 1.48, sg * 1.1 + 0.17, y + 1.53, 0.07);
      }
    }
  });
}

function railing(k: Kit, m: Mat, a: V3, b: V3, h = 0.85, gap = 0.2) {
  const up = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (k.lo) {
    const q: V3[] = [up(a, 0.1), up(b, 0.1), up(b, h), up(a, h)];
    const t = m === white ? railLo : tint(m, 0.75);
    k.poly(t, q); k.poly(t, [...q].reverse());
    return;
  }
  if (k.hi) { k.beam(m, up(a, h), up(b, h), 0.09, 0.07); k.beam(m, up(a, 0.12), up(b, 0.12), 0.06); }
  else for (const [y, t] of [[h, 0.05], [0.12, 0.04]]) k.quad2(m, up(a, y - t), up(b, y - t), up(b, y + t), up(a, y + t));
  const n = Math.max(1, Math.round(len / (k.hi ? gap : gap * 4.5))), t = k.hi ? 0.022 : 0.05;
  for (let i = 0; i <= n; i++) {
    const f = i / n, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f;
    const e = i === 0 || i === n ? 0.05 : t;
    const dx = ((b[0] - a[0]) / len) * e, dz = ((b[2] - a[2]) / len) * e;
    const q: V3[] = [[x - dx, y + 0.12, z - dz], [x + dx, y + 0.12, z + dz], [x + dx, y + h, z + dz], [x - dx, y + h, z - dz]];
    k.poly(m, q); k.poly(m, [...q].reverse());
  }
}

function stoop(k: Kit, u: number, top: number, w = 1.8) {
  const d = 0.5, g = Math.max(-1.5, Math.min(top - 0.3, k.terrain(u, 2.2)));
  const end = flightOf(k, u, w, top, d, 0.28, g);
  if (k.lo) return;
  for (const sg of [-1, 1]) {
    const x = u + sg * (w / 2 - 0.06);
    if (k.hi) railing(k, white, [x, top, 0.1], [x, top, d], 0.85, 0.6);
    railing(k, white, [x, top, d], [x, g + 0.16, end - 0.14], 0.85, 0.4);
  }
}

function lattice(k: Kit, a: V3, b: V3, h = 0.95) {
  const at = (f: number, y: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + y, a[2] + (b[2] - a[2]) * f];
  if (!k.hi) return railing(k, white, a, b, h, 0.25);
  k.beam(white, at(0, h), at(1, h), 0.1, 0.07);
  k.beam(white, at(0, 0.12), at(1, 0.12), 0.07);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), span = h - 0.12, n = Math.max(2, Math.round(len / 0.36)), df = span / len;
  for (let i = -Math.ceil(df * n); i < n; i++) for (const sg of [1, -1]) {
    let f0 = i / n, f1 = f0 + df, y0 = 0.12, y1 = h;
    if (f0 < 0) { y0 += (-f0 / df) * span; f0 = 0; }
    if (f1 > 1) { y1 -= ((f1 - 1) / df) * span; f1 = 1; }
    if (f1 - f0 < 0.01) continue;
    const [p, q] = sg > 0 ? [f0, f1] : [1 - f0, 1 - f1], t = 0.025 / len;
    k.quad2(white, at(p - t, y0), at(p + t, y0), at(q + t, y1), at(q - t, y1));
  }
}

function pier(k: Kit, u: number, z: number, h = 1.05, w = 0.5, y = F) {
  if (k.lo) {
    const e = w * 0.6;
    k.quad2(brick, [u - e, y, z], [u + e, y, z], [u + e, y + h, z], [u - e, y + h, z]);
    k.quad2(brick, [u, y, z - e], [u, y, z + e], [u, y + h, z + e], [u, y + h, z - e]);
    return;
  }
  k.cbox(brick, u, y, z, w, h, w, k.hi ? 'bt' : 'b');
  if (k.hi) k.cbox(stone, u, y + h, z, w + 0.1, 0.08, w + 0.1, '');
  else if (k.mid) k.cbox(stone, u, y + h, z, w + 0.1, 0.08, w + 0.1, 'b');
}

function fence(k: Kit, a: P2, b: P2, n: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), seg = len / n;
  k.at(a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
    if (k.lo) {
      const y0 = k.terrain(0.5 * seg, 0), y1 = k.terrain(len - 0.5 * seg, 0);
      for (const z of [-0.15, 0.15]) k.polyTo(brick, [[0, y0 - 3, z], [len, y1 - 3, z], [len, y1 + 0.2, z], [0, y0 + 0.2, z]], [0, 0, z]);
      railing(k, white, [0, y0 + 0.2, 0], [len, y1 + 0.2, 0], 1.05);
    }
    for (let i = 0; i <= n; i++) {
      const y = k.terrain(Math.min(len, (i + 0.5) * seg), 0);
      pier(k, i * seg, 0, 4.4, 0.55, y - 3);
      if (i === n) continue;
      if (k.lo) { k.solid(i * seg, -3, -0.2, (i + 1) * seg, y + 1.2, 0.2); continue; }
      k.box(brick, i * seg, y - 3, -0.15, (i + 1) * seg, y + 0.2, 0.15, k.hi ? 'bew' : 'bewt');
      k.solid(i * seg, -3, -0.2, (i + 1) * seg, y + 1.2, 0.2);
      const l = i * seg + 0.28, r = (i + 1) * seg - 0.28, c = (l + r) / 2, f = y + 0.2;
      if (!k.hi) { railing(k, white, [l, f, 0], [r, f, 0], 1.05, 0.2); continue; }
      railing(k, white, [l, f, 0], [c - 0.5, f, 0], 1.05, 0.4);
      railing(k, white, [c + 0.5, f, 0], [r, f, 0], 1.05, 0.4);
      lattice(k, [c - 0.5, f, 0], [c + 0.5, f, 0], 1.05);
    }
  });
}

function mottle(k: Kit, a: number, b: number, y0: number, y1: number, n: number) {
  if (!k.hi) return;
  n = Math.round(n * 0.6);
  for (let i = 0; i < n; i++) {
    const x = a + k.rnd() * (b - a - 0.4), y = y0 + Math.floor((k.rnd() * (y1 - y0)) / 0.1) * 0.1;
    k.panel(tones[i % 3], x, y, x + (i % 2 ? 0.22 : 0.4), y + 0.08, 0.008);
  }
}

function clump(k: Kit, u: number, z: number, h: number) {
  if (k.lo) return;
  k.ball(shadeG, u, 0.1, z, 0.5, 0.5, 0.4, 6);
  const n = k.hi ? 26 : 6;
  for (let i = 0; i < n; i++) {
    const an = i * 2.4, c = Math.cos(an), s = Math.sin(an), o = 0.6 + k.rnd() * 0.7, hy = h * (0.65 + k.rnd() * 0.45), w = k.hi ? 0.09 : 0.25;
    const v = k.rnd(), m = grasses[Math.floor(v * 4)], mx = u + c * o * 0.45, mz = z + s * o * 0.3, my = hy * 0.85;
    const A: V3 = [u + c * 0.15 - s * w, 0, z + s * 0.1 + c * w], B: V3 = [u + c * 0.15 + s * w, 0, z + s * 0.1 - c * w], tip: V3 = [u + c * o, hy, z + s * o * 0.7];
    if (!k.hi) { k.poly(m, [A, B, tip]); k.poly(m, [tip, B, A]); continue; }
    const C: V3 = [mx + s * w, my, mz - c * w], D: V3 = [mx - s * w, my, mz + c * w];
    k.quad2(m, A, B, C, D);
    k.poly(m, [D, C, tip]); k.poly(m, [tip, C, D]);
  }
}

function parapet(k: Kit, a: number, b: number, y: number, z: number, n: number) {
  const p = 0.4, seg = (b - a - p) / n;
  if (k.lo) {
    k.panel(parLo, a, y, b, y + 0.58, z);
    k.box(white, a, y + 0.58, z - 0.14, b, y + 0.72, z + 0.14, 'bew');
    for (let i = 0; i <= n; i++) k.panel(white, a + i * seg, y, a + i * seg + p, y + 0.75, z + 0.2);
    return;
  }
  for (let i = 0; i <= n; i++) {
    const u = a + i * seg;
    k.box(white, u, y, z - 0.2, u + p, y + 0.75, z + 0.2, 'bn');
    if (i === n) continue;
    const l = u + p, r = u + seg;
    k.box(white, l, y + 0.58, z - 0.14, r, y + 0.7, z + 0.14, 'ew');
    k.box(white, l, y, z - 0.13, r, y + 0.12, z + 0.13, k.hi ? 'bew' : 'bewn');
    const m = Math.round((r - l) / (k.hi ? 0.3 : 0.9));
    for (const x of bays(l, r, m)) k.box(white, x - 0.06, y + 0.12, z - 0.06, x + 0.06, y + 0.58, z + 0.06, k.hi ? 'btn' : 'btnew');
  }
}

function column(k: Kit, u: number, z: number, top: number) {
  const h = top - F;
  if (k.lo) return k.lathe(white, u, F, z, [[0.3, 0], [0.26, h]], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI * 2.25 });
  shaft(k, white, u, F, z, 0.26, h, k.pick(12, 10, 14), 0.22);
  k.cbox(white, u, F, z, 0.66, 0.22, 0.66);
  shaft(k, white, u, top - 0.62, z, 0.24, 0.48, 10, 0.34);
  k.cbox(white, u, top - 0.14, z, 0.72, 0.14, 0.72, 't');
  if (k.hi) {
    k.cyl(white, u, F + 0.22, z, 0.31, 0.14, 10, 0.27);
    shaft(k, shadeW, u, top - 0.66, z, 0.26, 0.08, 10);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.cbox(white, u + a * 0.27, top - 0.34, z + b * 0.27, 0.14, 0.2, 0.14, '');
  }
}

function dentils(k: Kit, a: number, b: number, y: number, z: number) {
  if (!k.hi) return;
  for (let x = a + 0.15; x < b - 0.1; x += 0.5) k.box(white, x - 0.07, y - 0.12, z, x + 0.07, y, z + 0.12, 'ntew');
}

function spout(k: Kit, u: number, top: number) {
  if (!k.hi) return;
  k.box(copper, u - 0.06, 0, 0.04, u + 0.06, top - 0.3, 0.14, 'nbt');
  k.relief(copper, u - 0.16, top - 0.4, u + 0.16, top, 0.26);
}

function plainWin(k: Kit, e: Edge, rows = [1.6, 5.1], pitch = 4) {
  if (e.len < 3) return;
  k.on(e, () => {
    for (const u of bays(0.8, e.len - 0.8, Math.max(1, Math.round((e.len - 1.6) / pitch)))) for (const y of rows) {
      lite(k, glass, white, u, y, 1.1, 1.7, 3, 4);
      if (k.hi) k.relief(stone, u - 0.68, y - 0.18, u + 0.68, y - 0.06, 0.12);
    }
  });
}

const model: Model = {
  key: 'residence_halls_alpha_tau_omega',
  name: 'Alpha Tau Omega',
  ids: ['osm:way/401517081'],
  match: /(?!)/,
  ref: [387.7, 806.8, 418.4, 838.6],
  datum: [CX, 803],
  height: EAVE,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [CX, 806.6], main: true }],
  build(k, s) {
    const X0 = CX - HW, X1 = CX + HW, P = 2.4;
    k.box(brick, X0, -3, ZN + 1.6, X1, EAVE, ZS, 'bt');
    k.box(brick, X0, -3, ZN, CX - P, EAVE, ZN + 1.6, 'bst');
    k.box(brick, CX + P, -3, ZN, X1, EAVE, ZN + 1.6, 'bst');
    k.solid(X0, -3, ZN, X1, 11, ZS);
    roof(k);
    course(k, sides(X0, ZN, X1, ZS).S, white, EAVE - 0.5, EAVE, 0.35);
    plainWin(k, new Edge([X0, ZS], [398.6, ZS])); plainWin(k, new Edge([408.6, ZS], [X1, ZS]));
    k.face(CX, ZS, 0, 1, () => { for (const o of [-8.1, -6.1, 6.3, 8.2]) dormer(k, o, 1.3, -1.0); });

    for (const [gx, sg] of [[X0, -1], [X1, 1]]) {
      const top: [number, number][] = [[ZN, EAVE + 0.4], ...(k.lo ? [808.2, 811.5, 814.8] : [808.2, 809.4, 811.5, 813.6, 814.8]).map((z): [number, number] => [z, roofAt(prof, z) + 0.3]), [ZS, EAVE + 0.4]];
      const line = top.map((p) => [...p] as P2);
      const out: P2[] = [[ZN, EAVE - 0.6], [ZS, EAVE - 0.6], ...top.reverse()];
      k.at(gx, 0, 0, -Math.PI / 2, () => {
        if (!k.lo) return k.extrude(brick, out, sg > 0 ? -0.6 : 0, sg > 0 ? 0 : 0.6, [], true);
        const q = out.map(([x, y]): V3 => [x, y, -sg * 0.3]);
        k.polyTo(brick, q, [0, 0, 1]); k.polyTo(brick, q, [0, 0, -1]);
      });
      const cx = gx - sg * 0.5;
      if (k.mid) for (let i = 0; i < line.length - 1; i++) k.beam(stone, [gx - sg * 0.3, line[i][1] + 0.04, line[i][0]], [gx - sg * 0.3, line[i + 1][1] + 0.04, line[i + 1][0]], 0.72, 0.12);
      k.box(brick, cx - 0.5, 10, 809.7, cx + 0.5, 13.2, 813.3, k.lo ? 'bnst' : 'bns');
      if (k.mid) k.box(stone, cx - 0.56, 13.2, 809.7, cx + 0.56, 13.32, 813.3, 'bns');
      k.face(gx, 811.5, sg, 0, () => {
        arch(k, white, 0, 10.9, 1.7, 1.05, 0.04, k.pick(10, 4, 3), 0.85);
        if (k.mid) arch(k, shadeW, 0, 11.02, 1.4, 0.8, 0.07, k.pick(10, 4, 3), 0.7);
        if (k.hi) for (let i = 0; i < 4; i++) { const w = 0.66 - i * 0.12; k.panel(tint(white, 0.65), -w, 11.15 + i * 0.15, w, 11.2 + i * 0.15, 0.09); }
      });
      for (const cz of [809.7, 813.3]) {
        k.box(brick, cx - 0.52, 9, cz - 0.6, cx + 0.52, 14.2, cz + 0.6, k.lo ? 'bt' : 'b');
        if (k.mid) { k.box(tint(brick, 0.85), cx - 0.6, 13.9, cz - 0.68, cx + 0.6, 14.1, cz + 0.68, k.hi ? '' : 'bt'); if (k.hi) k.cap(M.shadow, rect(cx - 0.3, cz - 0.4, cx + 0.3, cz + 0.4), 14.22); }
      }
    }

    for (const [a, b, zb] of [[387.8, X0, 816], [X1, 418.3, 814.4]]) {
      const za = 808, w = sides(a, za, b, zb);
      k.box(brick, a, -3, za, b, WING, zb, b === X0 ? 'bte' : 'btw');
      k.solid(a, -3, za, b, 9.5, zb);
      const o = 0.45, west = b === X0, end = west ? w.W : w.E;
      halfHip(k, slate, soffit, west ? a - o : b + o, WING, (za + zb) / 2, west ? -Math.PI / 2 : Math.PI / 2, zb - za + 2 * o, b - a + o, 2.2);
      for (const e of [w.N, w.S, end]) {
        course(k, e, white, WING - 0.5, WING, 0.3);
        if (k.mid) k.on(e, () => { k.relief(white, -o, WING - 0.14, e.len + o, WING + 0.02, o); dentils(k, 0, e.len, WING - 0.14, 0.3); });
      }
      k.on(w.N, () => {
        mottle(k, 0, w.N.len, 0, WING - 0.6, 90);
        k.at(0, -0.6, 0, 0, () => french(k, w.N.len / 2, true));
        stoop(k, w.N.len / 2, F - 0.5);
        for (const u of [w.N.len * 0.27, w.N.len * 0.73]) shuttered(k, u, 5.5, 1.0, 1.5);
      });
      plainWin(k, w.S);
      k.on(end, () => {
        mottle(k, 0, end.len, 0, WING - 0.6, 90);
        if (west) {
          const L = end.len, T = F - 1.0, D = 1.8;
          for (const u of [-1.65, 0, 1.65]) k.at(0, -1.0, 0, 0, () => french(k, L / 2 + u, false, 1.15));
          k.box(brick, 0.8, -3, 0, L, T, D, 'bn', pave);
          k.solid(0.8, -3, 0, L, T, D);
          pier(k, 1.05, D - 0.25, 1.0, 0.45, T); pier(k, L - 0.25, D - 0.25, 1.0, 0.45, T);
          lattice(k, [1.27, T, D - 0.25], [L - 0.47, T, D - 0.25], 0.9);
          railing(k, white, [1.05, T, 0.1], [1.05, T, D - 0.45], 0.9, 0.3);
          k.at(L, 0, D / 2, Math.PI / 2, () => {
            const end2 = flightOf(k, 0, D - 0.1, T, 0, 0.28, 'ground');
            if (k.mid && end2 > 0.5) railing(k, white, [-D / 2 + 0.12, T, 0], [-D / 2 + 0.12, k.terrain(0, end2) + 0.16, end2 - 0.14], 0.85, 0.4);
          });
        } else for (const u of bays(0.6, end.len - 0.6, 2)) shuttered(k, u, 2.0, 1.1, 1.9);
        for (const u of [end.len * 0.25, end.len * 0.75]) shuttered(k, u, 5.5, 1.0, 1.5);
        if (k.mid) trim(k, stone, end.len / 2 - 0.3, 5.8, end.len / 2 + 0.3, 6.9, 0.05);
        if (!west) trim(k, stone, 0.5, F - 0.1, end.len - 0.5, F + 0.1, 0.15);
      });
    }

    fence(k, [387.6, 808.8], [377.75, 808.8], 3);
    fence(k, [377.75, 808.8], [377.75, 825.75], 5);

    k.face(CX, ZN, 0, -1, () => {
      for (const sg of [-1, 1]) {
        for (const o of [4.3, 7.7]) { french(k, sg * o, false, 1.3); shuttered(k, sg * o, 5.9, 1.15, 1.65); }
        spout(k, sg * 9.3, EAVE - 0.6);
        mottle(k, sg < 0 ? -HW : P, sg < 0 ? -P : HW, F, EAVE - 0.7, 130);
      }
      if (k.lo) k.box(white, -HW - 0.2, EAVE - 0.6, -1.6, HW + 0.2, EAVE + 0.15, 0.4, 'n');
      else { k.box(white, -HW - 0.1, EAVE - 0.6, -1.6, HW + 0.1, EAVE - 0.1, 0.25, 'n'); k.box(white, -HW - 0.3, EAVE - 0.1, -0.6, HW + 0.3, EAVE + 0.15, 0.5, 'n'); }
      dentils(k, -HW, -P - 0.7, EAVE - 0.1, 0.25); dentils(k, P + 0.7, HW, EAVE - 0.1, 0.25);

      const T = EAVE - 0.95;
      if (k.lo) k.box(white, -P - 0.8, T, -1.6, P + 0.8, EAVE + 0.25, 1.2, 'n');
      else { k.box(white, -P - 0.7, T, -1.6, P + 0.7, EAVE, 1.1, 'n'); k.box(white, -P - 0.9, EAVE, -1, P + 0.9, EAVE + 0.25, 1.3, 'n'); }
      dentils(k, -P - 0.7, P + 0.7, EAVE, 1.1);
      for (const sg of [-1, 1]) {
        k.box(white, sg * 1.3, EAVE + 0.25, -0.6, sg * (P + 0.6), EAVE + 0.95, 1.1, k.lo ? 'bnt' : 'bn');
        if (k.hi) k.panel(shadeW, Math.min(sg * 1.5, sg * (P + 0.4)), EAVE + 0.42, Math.max(sg * 1.5, sg * (P + 0.4)), EAVE + 0.8, 1.11);
      }
      if (k.lo) k.panel(parLo, -1.3, EAVE + 0.25, 1.3, EAVE + 0.95, 1.1);
      else { k.box(white, -1.3, EAVE + 0.82, 0.8, 1.3, EAVE + 0.95, 1.1, 'ew'); k.box(white, -1.3, EAVE + 0.25, 0.8, 1.3, EAVE + 0.4, 1.1, 'bew'); }
      if (k.mid) for (const u of bays(-1.3, 1.3, k.hi ? 9 : 5)) k.box(white, u - 0.07, EAVE + 0.4, 0.88, u + 0.07, EAVE + 0.82, 1.02, k.hi ? 'bt' : 'btnew');
      for (const sg of [-1, 1]) { column(k, sg * 2.0, 0.6, T); column(k, sg * 2.8, 0.6, T); column(k, sg * 1.95, -1.3, T); }
      parapet(k, -HW + 0.6, -P - 0.7, EAVE + 0.15, 0.1, 2); parapet(k, P + 0.7, HW - 0.6, EAVE + 0.15, 0.1, 2);
      for (const o of [-7.7, -4.3, 4.3, 7.7]) dormer(k, o);
      tripleDormer(k);

      k.at(0, 0, -1.6, 0, () => {
        arch(k, white, 0, F, 3.0, 3.55, 0.04, k.pick(10, 4, 3), 0.85);
        arch(k, { ...glass, glow: 1.1 }, 0, F + 0.6, 2.6, 2.75, 0.08, k.pick(10, 4, 3), 0.7);
        k.panel(white, -0.68, F, 0.68, F + 2.55, 0.12);
        if (k.mid) {
          trim(k, white, -1.35, F + 2.5, 1.35, F + 2.7, 0.18);
          for (const sg of [-1, 1]) trim(k, white, sg * 0.72 - 0.08, F, sg * 0.72 + 0.08, F + 2.5, 0.14);
          trim(k, stone, -0.18, F + 3.6, 0.18, F + 4.05, 0.12);
        }
        if (k.hi) {
          for (const sg of [-1, 1]) for (const [p, q] of [[0.3, 1.1], [1.3, 2.3]]) k.panel(shadeW, sg * 0.28 - 0.18, F + p, sg * 0.28 + 0.18, F + q, 0.13);
          k.relief(iron, -0.55, F + 0.9, -0.5, F + 1.4, 0.05, 0.12);
          k.relief(iron, -0.15, F + 1.15, 0.15, F + 1.22, 0.03, 0.12);
          for (const a of [-0.8, -0.4, 0, 0.4, 0.8]) k.beam(white, [a * 0.5, F + 2.7, 0.1], [a * 1.3, F + 3.3 - a * a * 0.6, 0.1], 0.04);
        }
        sash(k, 0, 6.05, 1.5, 1.6, 3, 4);
        k.box(stone, -1.15, 5.55, 0, 1.15, 6.3, 0.4, k.lo ? 'nbt' : 'n');
        if (k.mid) {
          k.box(tint(stone, 1.08), -1.25, 6.3, 0, 1.25, 6.42, 0.48, 'n');
          for (const u of [-0.8, 0.8]) trim(k, stone, u - 0.12, 5.25, u + 0.12, 5.55, 0.3);
        }
        if (k.hi) for (const u of bays(-1.0, 1.0, 4)) k.panel(tint(stone, 0.82), u - 0.18, 5.7, u + 0.18, 6.15, 0.41);
        k.light([0, 6.5, 1.2], 0xffd090, 1.2, 14);
      });

      const T0 = -HW, T1 = HW, D = 3.6;
      k.box(brick, T0, -2, -1.7, T1, F, D, 'bn', pave);
      k.solid(T0, -3, -1.7, T1, F, D);
      for (const sg of [-1, 1]) {
        const [a, b] = sg < 0 ? [T0, -1.6] : [1.6, T1];
        const piers = [a + 0.25, b - 0.25];
        for (const u of piers) pier(k, u, D - 0.25, 0.95, 0.46);
        railing(k, white, [piers[0] + 0.23, F, D - 0.25], [piers[1] - 0.23, F, D - 0.25], 0.8);
        if (k.hi) for (const f of [1 / 3, 2 / 3]) k.cbox(white, a + (b - a) * f, F, D - 0.25, 0.1, 0.85, 0.1);
        for (const [f, h] of sg < 0 ? [[0.2, 1.5], [0.62, 1.9], [0.8, 1.2]] : [[0.3, 1.7], [0.72, 1.3]]) {
          const u = a + (b - a) * f;
          clump(k, u, D + 0.7, h);
          k.solid(u - 0.4, -1, D + 0.3, u + 0.4, 0.9, D + 1.1);
        }
        railing(k, white, [sg * (HW - 0.25), F, 2.3], [sg * (HW - 0.25), F, D - 0.6]);
      }
      k.at(0, 0, D, 0, () => flightOf(k, 0, 3.2, F, 0));
      for (const sg of [-1, 1]) k.at(sg * HW, 0, 1.2, (sg * Math.PI) / 2, () => flightOf(k, 0, 2, F, 0));
    });

    const neck = sides(398.6, ZS, 408.6, 827.4);
    k.box(brick, 398.6, -3, ZS, 408.6, 8, 827.4, 'bnst');
    halfHip(k, slate, soffit, 403.6, 8, 827.4, 0, 10.6, 827.4 - 813.6, 3.3);
    k.solid(398.6, -3, ZS, 408.6, 10, 827.4);
    for (const e of [neck.E, neck.W]) course(k, e, white, 7.6, 8, 0.3);
    plainWin(k, neck.E.sub(1, 10.4));
    plainWin(k, neck.W.sub(1, 10.4), [5.1]);
    k.box(brick, 392, -3, ZS, 398.6, 2.9, 827.4, 'bnse', tan);
    k.solid(392, -3, ZS, 398.6, 2.9, 827.4);
    k.hvac(396.5, 2.9, 822.5, 1.4, 1.2, 1.1);
    const low = sides(392, ZS, 398.6, 827.4).W;
    course(k, low, white, 2.7, 3.0, 0.1);
    k.on(low, () => { for (const u of [3, 6, 9]) sash(k, u, 0.6, 1.6, 1.5, 2, 2); });

    const add = sides(390, 827.4, 409.6, 838.6);
    k.box(brick, 390, -3, 827.4, 409.6, 8.6, 838.6, 'b', flat);
    k.band(white, rect(390, 827.4, 409.6, 838.6), 8.2, 8.75, 0.12);
    if (k.hi) k.band(white, rect(390, 827.4, 409.6, 838.6), 6.75, 6.95, 0.03);
    else for (const e of [add.N, add.S, add.E, add.W]) k.wall(white, e, 6.75, 6.95, 0.03);
    k.solid(390, -3, 827.4, 409.6, 8.6, 838.6);
    for (const e of [add.S, add.E, add.N.sub(11.2, add.N.len)]) plainWin(k, e, [0.9, 4.95], 4.4);
    
    k.on(add.W, () => {
      const y = 4.0, g = Math.max(-1.5, Math.min(0, k.terrain(4, 2))), mid = (y + g) / 2, u0 = 3.4, u1 = 5.0, u2 = 8.2;
      if (k.mid) k.panel(white, 3.6, y, 4.8, y + 2.2, 0.03);
      k.panel(mat('plain', 0x6a3a30), 3.7, y, 4.7, y + 2.1, 0.06);
      if (k.lo) k.quad2(iron, [u0, y, 0], [u1, y, 0], [u1, y, 1.2], [u0, y, 1.2]);
      else k.box(iron, u0, y - 0.12, 0, u1, y, 1.2, 'n');
      if (k.lo) k.quad2(iron, [u2, mid, 0.1], [u2 + 1.2, mid, 0.1], [u2 + 1.2, mid, 2.4], [u2, mid, 2.4]);
      else k.box(iron, u2, mid - 0.12, 0.1, u2 + 1.2, mid, 2.4, '');
      k.solid(u0, y - 0.3, 0, u1, y, 1.2);
      k.solid(u2, mid - 0.3, 0.1, u2 + 1.2, mid, 2.4);
      const flight = (from: number, to: number, z: number, hi: number, lo: number) => {
        const run = Math.abs(to - from);
        k.at(from, 0, z, to > from ? Math.PI / 2 : -Math.PI / 2, () => {
          if (!k.hi) k.quad2(iron, [-0.5, lo, run], [0.5, lo, run], [0.5, hi, 0], [-0.5, hi, 0]);
          else for (let i = 1; i < 12; i++) { const f = i / 12, yy = hi + (lo - hi) * f; k.box(iron, -0.5, yy - 0.05, f * run - 0.14, 0.5, yy, f * run + 0.14, 'bew'); }
          k.ramp(-0.5, 0.5, 0, run, hi, lo);
        });
        if (k.mid) for (const o of k.hi ? [-0.52, 0.52] : [0.52]) {
          k.beam(iron, [from, hi - 0.1, z + o], [to, lo - 0.1, z + o], 0.06, 0.25);
          railing(k, iron, [from, hi, z + o], [to, lo, z + o], 0.95, 0.8);
        }
      };
      flight(u1, u2, 0.65, y, mid);
      flight(u2, u1, 1.85, mid, g);
      if (k.mid) {
        for (const [u, z, t] of [[u0 + 0.1, 1.15, y], [u1, 1.15, y], [u2 + 1.1, 0.2, mid], [u2 + 1.1, 2.35, mid], [u2 + 0.1, 2.35, mid]]) k.cbox(iron, u, g - 0.3, z, 0.12, t - g + 0.3, 0.12, 'bt');
        railing(k, iron, [u0 + 0.05, y, 0.1], [u0 + 0.05, y, 1.17], 0.95, 0.5);
        railing(k, iron, [u0 + 0.05, y, 1.17], [u1, y, 1.17], 0.95, 0.5);
        railing(k, iron, [u2, mid, 2.37], [u2 + 1.17, mid, 2.37], 0.95, 0.6);
        railing(k, iron, [u2 + 1.17, mid, 2.37], [u2 + 1.17, mid, 0.15], 0.95, 0.6);
      }
      for (const yy of [0.9, 4.95]) { sash(k, 1.7, yy, 1.1, 1.7, 3, 4); sash(k, 10.2, yy, 1.0, 1.7, 3, 4); }
    });
    if (k.mid) {
      k.box(M.steel, 401, 8.6, 834.5, 406, 9.2, 835.2);
      k.box(M.steel, 401, 8.6, 835.2, 401.7, 9.2, 838);
      k.hvac(408.3, 8.6, 828.6, 1.2, 1.0, 1.0);
    }

    for (const d of s.doors) d.done = true;
  },
};
export default model;
