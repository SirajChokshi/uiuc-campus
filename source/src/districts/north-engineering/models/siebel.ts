import type { XZ } from '../../../core/data.ts';
import { Edge, M, circle, edgesOf, mat, mix, offset, rect, shade, tint, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x8a4a38);
const stone = mat('stone', 0xc3baa8);
const cope = mat('plain', 0xc8c0b0);
const conc = mat('concrete', 0xb9b5ac);
const pier = mat('stone', 0xcdc6b8);
const pavers = mat('pavers', 0x80604f);
const roof = mat('metal', 0x4d5358, { r: 0.6, m: 0.25 });
const eave = mat('plain', 0x45484b, { r: 0.5, m: 0.3 });
const soffit = mat('plain', 0x8a857c);
const deck = mat('concrete', 0x44474d);
const terrace = mat('concrete', 0xa3a09a);
const alu = mat('plain', 0xb4b9bb, { r: 0.45, m: 0.35 });
const metal = mat('plain', 0x9ea4a6, { r: 0.5, m: 0.3 });
const galv = mat('plain', 0xa9aeb0, { r: 0.45, m: 0.4 });
const dark = mat('plain', 0x3b3532, { r: 0.5, m: 0.3 });
const glass = mat('glass', 0x4a5e68, { r: 0.18, m: 0.4 });
const cw = mat('glass', 0x627678, { r: 0.16, m: 0.4 })
const mull = mat('plain', 0x8a9092, { r: 0.45, m: 0.35 });
const frost = mat('glass', 0x8c9c9c, { r: 0.35, m: 0.15, glow: 0.25 });
const red = mat('plain', 0x6e3a38, { r: 0.5, glow: 0.25 });
const lit = mat('glass', 0x3c4a50, { glow: 1.0 });
const copper = 0x5a938b;

const ST = 4.7, F1 = 1.8, F = (i: number) => F1 + ST * i;
const F2 = F(1), F3 = F(2), F4 = F(3);
const WALL = 21.0, EAVE = 21.35, RIDGE = 26.8, BASE = 5.7, FLAT = 20.1;
const XW = 149.0, XE = 167.0, ZN = -756.9, ZC = -712.4, ZS = -693.6, XR = 253.9, OV = 1.6;

const nS = (x0: number, x1: number, z: number) => new Edge([x0, z], [x1, z]);
const nN = (x0: number, x1: number, z: number) => new Edge([x1, z], [x0, z]);
const nE = (x: number, z0: number, z1: number) => new Edge([x, z1], [x, z0]);
const nW = (x: number, z0: number, z1: number) => new Edge([x, z0], [x, z1]);
const part = (e: Edge, u0: number, u1: number, d = 0) => new Edge(e.at(u0, d), e.at(u1, d));
const v3 = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const gnd = (s: Site, e: Edge, u: number, d = 1.5) => s.ground(...e.at(u, d));

function pave(k: Kit, s: Site, m: Mat, x0: number, z0: number, x1: number, z1: number) {
  if (k.lo || !s.surveyed) return;
  const st = k.pick(2.5, 6, 6), nx = Math.ceil((x1 - x0) / st), nz = Math.ceil((z1 - z0) / st);
  const P = (i: number, j: number): V3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, s.ground(x, z) + 0.09, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.quad(m, P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j));
}

function walk(k: Kit, s: Site, x0: number, z0: number, x1: number, z1: number, axis: 'x' | 'z') {
  const a0 = axis === 'x' ? x0 : z0, a1 = axis === 'x' ? x1 : z1, n = Math.max(1, Math.round((a1 - a0) / 5)), l = (a1 - a0) / n;
  const seg = (m: Mat, a: number, b: number) => (axis === 'x' ? pave(k, s, m, a, z0, b, z1) : pave(k, s, m, x0, a, x1, b));
  for (let i = 0; i < n; i++) {
    seg(pavers, a0 + i * l, a0 + (i + 1) * l - 0.7);
    seg(mat('pavers', 0x94867a), a0 + (i + 1) * l - 0.7, a0 + (i + 1) * l);
  }
}

function strip(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, z = 0) {
  if (k.hi) k.box(m, x0, y0, z, x1, y1, z + d, 'n');
  else if (k.mid) k.panel(m, x0, y0, x1, y1, z + 0.08);
}
function rail(k: Kit, a: V3, b: V3, h = 1.05, m: Mat = galv) {
  if (k.lo) return;
  const up = (p: V3, t: number): V3 => [p[0], p[1] + t, p[2]];
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (!k.hi) {
    if (L > 0.01) k.quad2(m, up(a, h - 0.1), up(b, h - 0.1), up(b, h), up(a, h));
    return;
  }
  const bar = (p: V3, q: V3, w: number) => {
    const t: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], hl = Math.hypot(t[0], t[2]) || 1;
    const s: V3 = [(-t[2] / hl) * w, 0, (t[0] / hl) * w];
    const A: V3 = [p[0] - s[0], p[1] + w, p[2] - s[2]], B: V3 = [p[0] + s[0], p[1] + w, p[2] + s[2]], C: V3 = [p[0], p[1] - w, p[2]];
    const o = (v: V3): V3 => [v[0] + t[0], v[1] + t[1], v[2] + t[2]];
    k.polyTo(m, [A, B, o(B), o(A)], [0, 1, 0]);
    k.polyTo(m, [A, C, o(C), o(A)], [-s[0], -0.01, -s[2]]);
    k.polyTo(m, [B, C, o(C), o(B)], [s[0], -0.01, s[2]]);
  };
  bar(up(a, h), up(b, h), 0.035);
  for (const t of [0.35, 0.7]) bar(up(a, h * t), up(b, h * t), 0.018);
  const n = Math.max(1, Math.round(L / 1.8));
  for (let i = 0; i <= n; i++) {
    const p: V3 = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n];
    const w = 0.03;
    k.quad2(m, [p[0] - w, p[1], p[2] - w], [p[0] + w, p[1], p[2] + w], [p[0] + w, p[1] + h, p[2] + w], [p[0] - w, p[1] + h, p[2] - w]);
  }
}

function win(k: Kit, c: number, y: number, w = 1.35, h = 2.05, fr: Mat = alu) {
  const x0 = c - w / 2, x1 = c + w / 2, g = k.glassFor({ glass, lit: 0.35 });
  if (!k.hi) return k.panel(g, x0, y, x1, y + h, 0.06);
  k.panel(fr, x0 - 0.07, y, x1 + 0.07, y + h + 0.07, 0.04);
  const t = y + h * 0.74;
  k.panel(g, x0, y, x1, t - 0.04, 0.08);
  k.panel(g, x0, t + 0.04, c - 0.04, y + h, 0.08);
  k.panel(g, c + 0.04, t + 0.04, x1, y + h, 0.08);
  k.box(cope, x0 - 0.12, y - 0.12, 0, x1 + 0.12, y, 0.16, 'nb');
}
function slot(k: Kit, c: number, y: number, w: number, h: number, g: Mat = lit) {
  k.panel(g, c - w / 2, y, c + w / 2, y + h, 0.06);
  if (k.hi) {
    k.box(dark, c - w / 2 - 0.06, y, 0, c - w / 2, y + h, 0.1, 'nbt');
    k.box(dark, c + w / 2, y, 0, c + w / 2 + 0.06, y + h, 0.1, 'nbt');
    k.box(dark, c - w / 2 - 0.06, y + h, 0, c + w / 2 + 0.06, y + h + 0.06, 0.1, 'nt');
  }
}

interface Glaze { open?: boolean; bay?: number; floors?: number[]; red?: number; fins?: boolean; frosty?: number; frame?: Mat; glow?: number; band?: number }
function glaze(k: Kit, e: Edge, y0: number, y1: number, o: Glaze = {}) {
  const w = e.len, h = y1 - y0;
  if (w < 0.3 || h < 0.3) return;
  const n = Math.max(1, Math.round(w / (o.bay ?? 1.6))), bw = w / n, fr = o.frame ?? mull, glow = o.glow ?? 0.75;
  const lines = [y0, ...(o.floors ?? [F1, F2, F3, F4]).filter((y) => y > y0 + 1 && y < y1 - 1), y1];
  k.on(e, () => {
    if (k.lo) {
      const r = Math.max(1, Math.round(h / ST)), c = Math.max(1, Math.round(w / 1.6));
      k.panel({ s: 'curtain', c: cw.c, glow: 0.5 }, 0, y0, w, y1, 0.04, [[0, 0], [c, 0], [c, r], [0, r]]);
      return;
    }
    const bandH = o.band ?? 0.42;
    for (let f = 0; f < lines.length - 1; f++) {
      const a = lines[f], b = lines[f + 1];
      if (k.hi) {
        for (let i = 0; i < n;) {
          const m = Math.min(n - i, 2 + Math.floor(k.rnd() * 4)), on = k.rnd() < glow ? 0.3 + k.rnd() * 0.5 : 0.06;
          const g: Mat = { ...cw, c: shade(cw.c, 0.82 + k.rnd() * 0.36), glow: on };
          const u0 = i * bw, u1 = (i + m) * bw;
          if (b - a > 3 && !o.open) {
            k.panel({ ...g, c: shade(g.c, 0.9), glow: on * 0.55 }, u0, a, u1, a + 1.5, 0);
            k.panel(g, u0, a + 1.5, u1, b - 0.9, 0);
            k.panel({ ...g, c: shade(g.c, 1.08), glow: on * 0.5 }, u0, b - 0.9, u1, b, 0);
          } else k.panel(g, u0, a, u1, b, 0);
          if (o.frosty && b - a > 3 && k.rnd() < o.frosty) k.panel({ ...frost, glow: on * 0.7 }, i * bw, a, (i + m) * bw, a + 1.05, 0.04);
          i += m;
        }
        if (o.red) for (let u = o.red * 0.6; u < w - 0.5; u += o.red) k.panel(red, u - 0.13, a, u + 0.13, b, 0.08);
        const rows = Math.max(1, Math.round((b - a) / 1.15));
        for (let r = 1; r < rows; r++) {
          const y = a + ((b - a) * r) / rows;
          if (o.fins) k.box(fr, 0, y - 0.035, 0.1, w, y + 0.035, 0.32, 'nwe');
          else k.box(fr, 0, y - 0.04, 0.1, w, y + 0.04, 0.18, 'nwet');
        }
      } else {
        const r = Math.max(1, Math.round((b - a) / 2.3));
        k.panel({ s: 'curtain', c: cw.c, glow: glow * 0.9 }, 0, a, w, b, 0, [[0, 0], [n, 0], [n, r], [0, r]]);
      }
      if (f > 0) {
        if (k.hi) k.box(fr, 0, a - bandH * 0.6, 0, w, a + bandH * 0.4, 0.3, 'n');
        else k.panel(fr, 0, a - bandH * 0.6, w, a + bandH * 0.4, 0.08);
      }
    }
    if (k.hi) {
      for (let i = 1; i < n; i++) k.box(fr, i * bw - 0.04, y0, 0, i * bw + 0.04, y1, 0.16, 'nbt');
      k.box(fr, 0, y0, 0, 0.14, y1, 0.34, 'nbt'); k.box(fr, w - 0.14, y0, 0, w, y1, 0.34, 'nbt');
      k.box(fr, 0, y1 - 0.2, 0, w, y1 + 0.03, 0.34, 'n');
    } else if (w > 3) {
      k.panel(fr, 0, y0, 0.16, y1, 0.12); k.panel(fr, w - 0.16, y0, w, y1, 0.12);
    }
  });
}

function doors(k: Kit, c: number, y: number, w: number, h = 2.4, tr = 0.7, z = 0.2, fr: Mat = dark) {
  if (k.lo) return;
  const x0 = c - w / 2, x1 = c + w / 2, n = Math.max(1, Math.round(w));
  k.panel(lit, x0, y, x1, y + h + tr, z);
  if (!k.hi) return;
  const b = (a: number, p: number, c2: number, q: number) => k.box(fr, a, p, 0, c2, q, z + 0.08, 'n');
  b(x0 - 0.12, y, x0 + 0.06, y + h + tr + 0.12); b(x1 - 0.06, y, x1 + 0.12, y + h + tr + 0.12);
  b(x0, y + h + tr - 0.05, x1, y + h + tr + 0.1); b(x0, y + h - 0.06, x1, y + h + 0.12);
  b(x0, y, x1, y + 0.25);
  for (let i = 1; i < n; i++) { const u = x0 + (w * i) / n; b(u - 0.06, y, u + 0.06, y + h + tr); }
  for (let i = 0; i < n; i++) { const u = x0 + (w * i) / n; k.box(M.steel, u + 0.12, y + 1, z, u + w / n - 0.12, y + 1.06, z + 0.1, 'n'); }
}

function stoop(k: Kit, s: Site, e: Edge, x0: number, x1: number, n: number, land = 1.2, top?: number) {
  const c = (x0 + x1) / 2, g = gnd(s, e, c, land + n * 0.34 + 0.5);
  const y = top ?? Math.max(g + n * 0.16, gnd(s, e, c, 0.3) + 0.03);
  const cnt = Math.max(1, Math.round((y - g) / 0.16)), run = 0.36, end = land + cnt * run;
  k.on(e, () => {
    k.box(conc, x0, -3, 0, x1, y, land, 'bn');
    k.solid(x0, -3, 0, x1, y, land);
    if (k.lo) k.quad(conc, [x0, g, end], [x1, g, end], [x1, y, land], [x0, y, land]);
    else for (let i = 0; i < cnt; i++) k.box(conc, x0, -3, land + i * run, x1, y - ((y - g) * (i + 0.5)) / cnt, land + (i + 1) * run, 'bn');
    k.ramp(x0, x1, land, end, y, g);
    k.ramp(x0, x1, end, end + 1, g, g - 0.3);
    if (n >= 3) for (const x of [x0 + 0.1, x1 - 0.1]) {
      rail(k, [x, y, 0.3], [x, y, land], 0.9, M.steel);
      rail(k, [x, y, land], [x, g + 0.1, end], 0.9, M.steel);
    }
  });
  return y;
}

interface Masonry { bays?: number; at?: number[]; ground?: boolean; top?: number; rows?: number[]; low?: Site; skip?: (u: number, r: number) => boolean; spout?: number }
function masonry(k: Kit, e: Edge, o: Masonry = {}) {
  const top = o.top ?? WALL, rows = o.rows ?? [F2, F3, F4], base = o.ground !== false;
  if (base) k.wall(stone, e, -3, BASE);
  k.wall(brick, e, BASE, top);
  const m = Math.min(1.4, e.len * 0.12), n = o.bays ?? Math.max(1, Math.round((e.len - 2 * m) / 3.4));
  const us = o.at ?? (n ? Array.from({ length: n }, (_, i) => m + ((e.len - 2 * m) * (i + 0.5)) / n) : []);
  const gs = o.low ? us.map((u) => gnd(o.low!, e, u, 1)) : [];
  k.on(e, () => {
    if (!us.length) return;
    if (k.lo) {
      const fm: Mat = { s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.6 };
      k.panel(fm, m, rows[0], e.len - m, rows[rows.length - 1] + ST, 0.08, [[0, 0], [us.length, 0], [us.length, rows.length], [0, rows.length]]);
      return;
    }
    us.forEach((u, i) => {
      rows.forEach((y, r) => { if (!o.skip?.(u, r)) win(k, u, y + 1.05); });
      if (base) {
        const y0 = o.low ? 3.2 : F1 + 1.0;
        win(k, u, y0, 1.2, o.low ? 1.6 : 1.8, metal);
        if (o.low && gs[i] < 0.6) k.panel(glass, u - 0.6, Math.max(gs[i] + 0.4, 0.2), u + 0.6, Math.max(gs[i] + 1.3, 1.1), 0.06);
      }
      if (o.spout && i % o.spout === o.spout - 1 && i < us.length - 1) {
        const d = (u + us[i + 1]) / 2;
        strip(k, M.iron, d - 0.07, BASE, d + 0.07, top, 0.14);
      }
    });
  });
}

function rafters(k: Kit, e: Edge, over = OV, every = 2.4) {
  if (!k.hi) return;
  const n = Math.max(1, Math.round(e.len / every));
  k.on(e, () => {
    for (let i = 0; i < n; i++) for (const d of [-0.2, 0.2]) {
      const u = (e.len * (i + 0.5)) / n + d;
      k.box(eave, u - 0.06, WALL - 0.32, 0, u + 0.06, WALL, over - 0.1, 'nt');
    }
  });
}

function hipRoof(k: Kit) {
  const x0 = XW - OV, x1 = XE + OV, x2 = XR + OV + 0.2, z0 = ZN - OV, z1 = ZC - OV, z2 = ZS + OV;
  const rx = (x0 + x1) / 2, rz = (z1 + z2) / 2, hw = (x1 - x0) / 2, hd = (z2 - z1) / 2;
  const P = (x: number, z: number): V3 => [x, EAVE, z];
  const A = P(x0, z0), B = P(x0, z2), C = P(x2, z2), D = P(x2, z1), I = P(x1, z1), G = P(x1, z0);
  const R1: V3 = [rx, RIDGE, z0 + hw], R2: V3 = [rx, RIDGE, rz], R3: V3 = [x2 - hd, RIDGE, rz];
  const faces: V3[][] = [[A, G, R1], [B, A, R1, R2], [C, B, R2, R3], [D, C, R3], [I, D, R3, R2], [G, I, R2, R1]];
  for (const f of faces) k.polyTo(roof, f, [0, 1, 0]);
  const ring: XZ[] = [A, B, C, D, I, G].map((p) => [p[0], p[2]]);
  for (const e of edgesOf(ring)) k.wall(eave, e, WALL, EAVE);
  if (k.mid) k.cap(soffit, ring, WALL, true);
  if (k.hi) {
    const cap = tint(roof, 0.8);
    for (const [a, b] of [[R1, R2], [R2, R3], [A, R1], [G, R1], [B, R2], [C, R3], [D, R3]] as [V3, V3][]) k.beam(cap, a, b, 0.22, 0.12);
  }
}

function southSide(k: Kit, s: Site) {
  const x0 = 162.0, x1 = 243.2, z = -687.8, n0 = 201.2, n1 = 205.8, nz = -691.0;
  const e = nS(x0, x1, z), uc = e.u(203.5, z);
  const wide = (u: number, r: number) => Math.abs(u - uc) < (r === 0 ? 9.2 : 3);
  masonry(k, e, { top: F4, rows: [F2, F3], bays: 24, low: s, skip: wide, spout: 5 });
  k.on(e, () => {
    for (const [c, w] of [[uc - 5.8, 3.4], [uc, 4.6], [uc + 5.8, 3.4]]) wideWin(k, c, F2 + 0.25, w, 2.9);
    wideWin(k, uc, F3 + 1.05, 4.6, 2.05);
    k.relief(cope, 0, F4 - 0.1, e.len, F4 + 0.3, 0.2);
  });
  const ua = e.u(n0, z), ub = e.u(n1, z);
  for (const [a, b] of [[0, ua], [ub, e.len]]) ribbon(k, part(e, a, b, -0.5));
  glaze(k, nS(n0, n1, nz), F4, FLAT - 0.2, { bay: 1.5 });
  k.wall(metal, nE(n0, nz, z - 0.5), F4, FLAT); k.wall(metal, nW(n1, nz, z - 0.5), F4, FLAT);
  k.cap(terrace, rect(n0, nz, n1, z), F4 + 0.05);
  rail(k, [n0, F4 + 0.3, z + 0.1], [n1, F4 + 0.3, z + 0.1]);
  masonry(k, nW(x0, ZS, z), { top: F4, rows: [F2, F3], at: [] });
  masonry(k, nE(x1, ZS, z), { top: F4, rows: [F2, F3], bays: 1 });
  k.on(nW(x0, ZS, z), () => k.relief(cope, 0, F4 - 0.1, z - ZS, F4 + 0.3, 0.2));
  k.on(nE(x1, ZS, z), () => k.relief(cope, 0, F4 - 0.1, z - ZS, F4 + 0.3, 0.2));
  ribbon(k, nW(x0 + 0.5, ZS, z - 0.5)); ribbon(k, nE(x1 - 0.5, ZS, z - 0.5));
  const lid: XZ[] = [[x0 - 0.4, ZS], [x1 + 0.4, ZS], [x1 + 0.4, z + 0.5], [n1, z + 0.5], [n1, nz], [n0, nz], [n0, z + 0.5], [x0 - 0.4, z + 0.5]];
  k.prism(eave, lid, FLAT - 0.35, FLAT, deck, k.mid);
  k.solid(x0, -3, ZS, x1, FLAT, z);
  k.box(cope, 194.5, F2 - 0.15, z, 212.1, F2 + 0.2, -685.4, 'n');
  rail(k, [194.6, F2 + 0.2, -685.5], [212, F2 + 0.2, -685.5]);
  for (const x of [194.6, 212]) rail(k, [x, F2 + 0.2, z], [x, F2 + 0.2, -685.5]);

  const d = nS(x1, XR, ZS);
  k.wall(stone, d, -3, BASE);
  masonry(k, d, { bays: 2, ground: false });
  rafters(k, d);
  const u = d.u(250.2, ZS), g = gnd(s, d, u, 1.5), dY = gnd(s, d, 1.9, 1.2);
  k.on(d, () => {
    if (k.lo) return;
    k.panel(dark, u - 2.0, g - 0.2, u + 2.0, g + 3.5, 0.2);
    k.panel(mat('metal', 0xb0aca4, { m: 0.2, r: 0.6 }), u - 1.8, g - 0.2, u + 1.8, g + 3.3, 0.24);
    if (k.hi) for (let y = g + 0.5; y < g + 3.3; y += 0.55) k.panel(metal, u - 1.8, y, u + 1.8, y + 0.05, 0.28);
    doors(k, 1.9, dY, 1.2, 2.3, 0.3);
  });
}
function wideWin(k: Kit, c: number, y: number, w: number, h: number) {
  k.panel({ ...glass, glow: 0.7 }, c - w / 2, y, c + w / 2, y + h, k.lo ? 0.14 : 0.06);
  if (k.lo) return;
  const n = Math.round(w / 1.15);
  for (let i = 0; i <= n; i++) { const u = c - w / 2 + (w * i) / n; strip(k, alu, u - 0.06, y, u + 0.06, y + h, 0.12); }
  strip(k, alu, c - w / 2, y + h - 0.7, c + w / 2, y + h - 0.6, 0.1);
  strip(k, alu, c - w / 2, y + h - 0.05, c + w / 2, y + h + 0.08, 0.12);
  strip(k, cope, c - w / 2 - 0.1, y - 0.12, c + w / 2 + 0.1, y, 0.16);
}
function ribbon(k: Kit, e: Edge) {
  const y1 = FLAT - 0.35;
  glaze(k, e, F4 + 0.3, y1, { bay: 1.6, glow: 0.5 });
  k.on(e, () => {
    k.box(cope, -0.3, F4, 0, e.len + 0.3, F4 + 0.3, 0.5, 'nb');
    if (!k.hi) return;
    const y = y1 - 0.9;
    for (const d of [0.35, 0.6, 0.85]) k.box(alu, 0, y, d, e.len, y + 0.05, d + 0.2, 'we');
    for (let u = 0.5; u < e.len; u += 4.8) k.box(galv, u, y - 0.1, 0, u + 0.08, y, 1.1, 'nt');
  });
}

function streets(k: Kit, s: Site) {
  const west = nW(XW, ZN, -711), north = nN(XW, XE, ZN), east = nE(XR, -713.1, ZS), inner = nE(XE, ZN, -754);
  masonry(k, west, { bays: 13, spout: 4 });
  masonry(k, north, { at: [2.6, 5.9, 9.2, 15.0] });
  k.on(north, () => k.mid && strip(k, M.iron, 12.0, F1 + 1, 12.14, WALL, 0.14));
  masonry(k, east, { bays: 5, spout: 3 });
  masonry(k, inner, { at: [] });
  for (const e of [west, north, east]) rafters(k, e);

  const niche = (e: Edge, land: number) => {
    const w = e.len;
    const y = stoop(k, s, e, 0.05, w - 0.05, 4, land);
    k.wall(stone, e, -3, y);
    glaze(k, e, y, WALL, { bay: 1.1, glow: 1, band: 0.2 });
    k.on(e, () => { doors(k, w / 2, y, Math.min(1.8, w - 0.3), 2.4, 1.0); if (k.mid) k.light([w / 2, y + 3, land + 1], 0xffc98a, 0.9, 12); });
  };
  niche(nN(XE, 168.9, -754), 1.4);
  k.cap(soffit, rect(251.4, -717.5, XR, -713.1), WALL - 0.05, true);
  niche(nE(251.4, -716.7, -713.1), 1.6);
  k.wall(stone, nN(251.4, XR, -713.1), -3, BASE); k.wall(brick, nN(251.4, XR, -713.1), BASE, WALL);
}

function porch(k: Kit, s: Site) {
  const z0 = -711, z1 = ZS, xb = 153.8, zd = -707.2;
  const g = s.ground(147, zd), y = g + 0.32, ceil = y + 3.7;
  const w = nW(XW, z0, z1), so = nS(XW, 162.0, z1);
  for (const e of [w, so]) {
    k.wall(metal, e, ceil, ceil + 0.7);
    glaze(k, e, ceil + 0.7, WALL, { bay: 1.5, fins: true, red: 6.5, band: 0.7, glow: 0.95 });
    rafters(k, e, OV, 3);
    if (k.hi) k.on(e, () => { for (let u = 1.5; u < e.len - 0.5; u += 1.5) k.panel(eave, u - 0.03, ceil, u + 0.03, ceil + 0.7, 0.04); });
  }
  const f = nW(xb, z0 + 1.2, z1);
  k.box(conc, XW - 0.4, -3, z0 + 1.2, xb, y, z1, 'bne', pavers);
  k.solid(XW - 0.4, -3, z0 + 1.2, xb, y, z1);
  const L = xb - XW + 0.4;
  k.on(f, () => {
    if (k.lo) k.quad(conc, [0, g, L + 0.9], [f.len, g, L + 0.9], [f.len, y, L], [0, y, L]);
    else { k.box(conc, 0, -3, L, f.len, y - 0.1, L + 0.45, 'bn'); k.box(conc, 0, -3, L + 0.45, f.len, y - 0.22, L + 0.9, 'bn'); }
    k.ramp(0, f.len, L, L + 1.1, y, g); k.ramp(0, f.len, L + 1.1, L + 2, g, g - 0.3);
    for (const zz of [-709.0, -706.2, -703.4, -699.5]) { const u = zz - z0 - 1.2; rail(k, [u, y, L - 0.9], [u, g + 0.1, L + 0.9], 0.9, M.steel); }
  });
  k.cap(soffit, rect(XW, z0, xb + 2, z1), ceil, true);
  k.solid(XW, ceil, z0, 162, WALL, z1);
  k.box(stone, XW, -3, z0, xb + 2, ceil, z0 + 1.2, 'btne');
  k.solid(XW, -3, z0, xb + 2, ceil, z0 + 1.2);
  const du = f.u(xb, zd);
  k.wall(stone, part(f, 0, du - 2.6), y, ceil); k.wall(stone, part(f, du + 2.6, f.len), y, ceil);
  k.wall(stone, nS(xb, 162, z1), -3, ceil);
  const vz0 = zd - 2.6, vz1 = zd + 2.6, vx = xb + 2;
  for (const e of [nS(xb, vx, vz0), nN(xb, vx, vz1)]) glaze(k, e, y, ceil, { bay: 1.0, glow: 1, floors: [] });
  k.box(conc, xb, y - 0.3, vz0, vx, y, vz1, 'bnsew');
  k.solid(vx, -3, z0, 162, ceil, z1);
  k.solid(xb, -3, vz1, vx, ceil, z1); k.solid(xb, -3, z0 + 1.2, vx, ceil, vz0); k.solid(xb, -3, vz0, vx, y, vz1);
  glaze(k, nW(vx, vz0, vz1), y, ceil, { bay: 1.3, glow: 1 });
  k.on(nW(vx, vz0, vz1), () => { doors(k, 1.5, y, 1.8, 2.4, 0.7, 0.2, metal); doors(k, 3.7, y, 1.8, 2.4, 0.7, 0.2, metal); });
  k.on(f, () => {
    if (k.lo) return;
    k.panel(mat('plain', 0xb8b2a4), du + 4.4, y, du + 5.4, y + 2.3, 0.05);
    k.box(dark, du + 4.35, y + 2.3, 0, du + 5.45, y + 2.38, 0.1, 'n');
    slot(k, du + 8.6, y + 1.2, 0.6, 1.4);
  });
  screen(k, s, [xb + 0.46, z1 - 0.5], [xb + 0.2, -686], 3.4);
  for (const cz of [-704.2, -694.9]) {
    const cx = XW + 0.5;
    k.lathe(pier, cx, y - 0.1, cz, [[0.48, 0], [0.48, ceil - y + 0.1]], 20, { sz: 1.55 });
    k.solidPrism(circle(cx, cz, 0.48, 8, 0.74), y, ceil);
  }
  walk(k, s, 141.3, -710.5, XW - 1, -693, 'x');
  pave(k, s, pavers, 141.3, -693, XW - 1, -692.5); pave(k, s, pavers, 141.3, -692.5, 161.8, -683);
  const cy = ceil - 0.12, cx0 = XW - 2.8, cz0 = z0 + 0.2, cz1 = z1 + 3.2;
  if (k.lo) k.cap(galv, rect(cx0 + 0.6, cz0, XW, cz1), cy);
  else {
    const step = k.pick(0.42, 1.0, 1), bw = k.pick(0.11, 0.3, 0.3);
    for (let x = cx0; x < XW; x += step) k.box(galv, x, cy, cz0, x + bw, cy + 0.06, cz1, 'ns');
    for (let x = XW; x < 158; x += step) k.box(galv, x, cy, z1 + 0.1, x + bw, cy + 0.06, cz1, 'ns');
    const arm = (ax: number, az: number, yaw: number, len: number) => k.at(ax, cy - 0.02, az, yaw, () => {
      for (const d of k.hi ? [-0.3, 0.3] : [0]) k.extrude(galv, [[0, -0.36], [len, -0.04], [len, 0], [0, 0]], d - 0.05, d + 0.05, [], true);
    });
    for (const az of [-710.2, -707.2, -704.2, -699.6, -694.9]) arm(xb, az, Math.PI, xb - cx0 + 0.2);
    for (const ax of [152.5, 157]) arm(ax, z1 - 0.5, -Math.PI / 2, 4);
  }
  if (k.mid) {
    if (k.hi) for (let zz = z0 + 2.4; zz < z1 - 0.5; zz += 2.2) for (const x of [150.8, 152.6]) k.cbox(M.lamp, x, ceil - 0.04, zz, 0.2, 0.04, 0.2, 'tnsew');
    k.light([151.5, ceil - 0.6, -706], 0xffd2a0, 1.6, 16); k.light([151.5, ceil - 0.6, -697], 0xffd2a0, 1.2, 14);
  }
}

 
function tower(k: Kit, cx: number, cz: number, nx: number, nz: number, w: number, d: number, slit: number, windows: boolean) {
  const top = 20.9, lan = 0.3, h = w / 2;
  const ry = (z: number) => 24.0 + z * 0.085;
  k.face(cx, cz, nx, nz, () => {
    k.box(stone, -h, -3, -d, h, top, 0, 'b');
    k.solid(-h, -3, -d, h, ry(0), 0);
    const a = -h + lan, b = h - lan, c = -d + lan, f = -lan, T = (x: number, z: number, o = 0): V3 => [x, ry(z) + o, z];
    const head = ry(c) - 0.3;
    for (const e of edgesOf(rect(a, c, b, f))) glaze(k, e, top, head, { bay: 1.3, floors: [], glow: 1, frame: dark });
    k.polyTo(dark, [[a, head, f], [b, head, f], T(b, f, -0.15), T(a, f, -0.15)], [0, 0, 1]);
    for (const x of [a, b]) k.polyTo(dark, [[x, head, f], [x, head, c], T(x, c, -0.2), T(x, f, -0.15)], [Math.sign(x), 0, 0]);
    const l = -h - 0.3, r = h + 0.3, o = 2.6, q = -d - 1.6, tf = -0.16, tr = -0.36;
    k.polyTo(mat('plain', 0x2a2c2f), [T(l, o), T(r, o), T(r, q), T(l, q)], [0, 1, 0]);
    k.polyTo(tint(eave, 1.15), [T(l, o, tf), T(r, o, tf), T(r, q, tr), T(l, q, tr)], [0, -1, 0]);
    k.polyTo(eave, [T(l, o, tf), T(r, o, tf), T(r, o), T(l, o)], [0, 0, 1]);
    k.polyTo(eave, [T(l, q, tr), T(r, q, tr), T(r, q), T(l, q)], [0, 0, -1]);
    for (const x of [l, r]) k.polyTo(eave, [T(x, o, tf), T(x, q, tr), T(x, q), T(x, o)], [Math.sign(x), 0, 0]);
    slot(k, slit, F1 - 0.4, 0.55, top - F1 + 0.4);
    if (k.hi) for (let y = F1 + 1.2; y < top - 0.5; y += 2.35) k.panel(dark, slit - 0.28, y, slit + 0.28, y + 0.22, 0.1);
    for (const sx of [-1, 1]) k.at(sx * h, 0, 0, (sx * Math.PI) / 2, () => {
      const u = -sx * 1.5;
      if (k.mid) slot(k, u, top - 2.4, 0.8, 2.4, { ...cw, glow: 0.8 });
      if (windows && sx > 0 && k.mid) for (const i of [1, 2, 3]) slot(k, u, F(i) + 1.0, 0.8, 1.35);
      if (k.hi) for (const i of [1, 2, 3]) k.panel(tint(stone, 0.72), sx > 0 ? -d : 0, F(i), sx > 0 ? 0 : d, F(i) + 0.06, 0.035);
    });
  });
}

function clad(k: Kit, e: Edge, y0: number, y1: number) {
  k.wall(metal, e, y0, y1);
  if (k.hi) k.on(e, () => {
    const j = tint(metal, 0.8);
    for (let y = y0 + 1.2; y < y1 - 0.3; y += 1.2) k.panel(j, 0, y, e.len, y + 0.04, 0.035);
  });
}

function westCourt(k: Kit, s: Site) {
  const x = 173.8, z0 = -752.5, zp = -740.5, xp = 178.0, pl = 6.0;
  k.cap(deck, rect(XE, -754, x - 0.8, ZC), FLAT);
  k.wall(metal, nE(XE + 0.1, -754, ZC), FLAT, WALL);
  const e = nE(x, z0, ZC), pu = e.u(x, zp);
  k.wall(stone, part(e, pu, e.len), -3, BASE);
  k.wall(stone, part(e, 0, pu), -3, pl);
  masonry(k, e, { ground: false, top: F4, rows: [F2, F3], at: Array.from({ length: 12 }, (_, i) => 5 + i * 2.85) });
  k.box(conc, x - 0.8, F4 - 0.25, z0, x + 0.5, F4 + 0.2, ZC, 'w');
  glaze(k, part(e, 0, e.len, -0.8), F4 + 0.2, FLAT - 0.5, { bay: 1.6 });
  k.box(alu, x - 1, FLAT - 0.5, z0, x + 0.6, FLAT + 0.25, ZC);
  k.solid(XE, -3, -754, x, FLAT, ZC);
  k.box(stone, x, -3, zp, xp, pl, ZC, 'bws', terrace);
  k.solid(x, -3, zp, xp, pl, ZC);
  const pe = nE(xp, zp, ZC);
  k.on(pe, () => {
    if (k.lo) return;
    for (const u of [10, 13, 16, 21, 24]) {
      const y = Math.min(Math.max(gnd(s, pe, u) + 0.9, 2.4), 3.6);
      k.panel(k.glassFor({ glass, lit: 0.5 }), u - 0.5, y, u + 0.5, y + 1.4, 0.05);
      strip(k, metal, u - 0.05, y, u + 0.05, y + 1.4, 0.1);
    }
  });
  rail(k, [xp - 0.2, pl, ZC], [xp - 0.2, pl, zp + 0.2]); rail(k, [xp - 0.2, pl, zp + 0.2], [x, pl, zp + 0.2]);

  const well: XZ[] = [[x, -758.5], [180.9, -758.1], [180.6, -738.2], [xp, -738.4], [xp, zp], [x, zp]];
  const wy = Math.min(2.8, Math.max(1.9, s.ground(182.5, -746) + 0.5));
  k.prism(stone, well, -3, wy, mat('glass', 0x4d6266, { glow: 0.3 }));
  k.solidPrism(well, -3, wy);
  if (k.hi) {
    k.parapet(cope, well, wy, 0.18, 0.3);
    for (let z = -749.5; z < zp - 0.4; z += 1.3) k.box(mull, x, wy, z, 180.3, wy + 0.08, z + 0.08, 'bwe');
  }
  const A: XZ = [175.0, -760.1], B: XZ = [181.4, -759.3], C: XZ = [180.2, -750.8], D: XZ = [173.4, -751.7];
  const bot = F2 - 0.1, top = 21.0, ring = [A, B, C, D];
  const east = new Edge(C, B), base = offset(ring, -0.8);
  k.prism(stone, base, -3, bot, null);
  glaze(k, east, bot, top, { bay: 1.45, fins: true, frosty: 0.4 });
  clad(k, new Edge(B, A), bot, top); clad(k, new Edge(D, C), bot, top); k.wall(metal, new Edge(A, D), FLAT - 0.2, top);
  k.cap(deck, ring, top); k.cap(soffit, ring, bot, true);
  k.solidPrism(base, -3, top);
  const be = part(east, 0.8, east.len - 0.8, -0.8);
  if (k.mid) k.on(be, () => { for (const u of [3.0, 4.4]) slot(k, u, wy + 0.8, 0.55, bot - wy - 1.8); });
}

function court(k: Kit, s: Site) {
  const back = nN(173.8, 221.5, ZC);
  k.wall(stone, back, -3, -2.4);
  glaze(k, part(back, back.u(204, ZC), back.len), -2.4, F4, { bay: 1.6, band: 0.8, frosty: 0.15, glow: 0.95 });
  glaze(k, back, F4, WALL, { bay: 1.6, glow: 0.95 });
  k.on(back, () => strip(k, alu, back.u(203, ZC), F4 - 0.4, back.len, F4 + 0.3, 0.3));
  rafters(k, part(back, back.u(207, ZC), back.len));
  const ce = nN(179.5, 186, ZC);
  const y = Math.max(gnd(s, ce, 4, 1), gnd(s, ce, 4, 3)) + 0.1, g = gnd(s, ce, 4, 5);
  k.on(ce, () => {
    k.box(conc, 0.5, -3, 0, 6.5, y, 3, 'bn'); k.solid(0.5, -3, 0, 6.5, y, 3);
    k.polyTo(conc, [[6.5, g - 0.1, 5], [0.5, g - 0.1, 5], [0.5, y, 3], [6.5, y, 3]], [0, 1, 0]);
    k.ramp(0.5, 6.5, 3, 5.5, y, g - 0.2);
    doors(k, 4.3, y, 1.9, 2.5, 0.8);
    k.box(galv, 0.5, y + 3.75, 0, 6.5, y + 4.1, 3.2, 'n');
    if (k.mid) { k.cbox(M.lamp, 4, y + 3.7, 1.6, 0.5, 0.05, 0.5, 't'); k.light([4, y + 3, 2], 0xffc98a, 1.2, 14); }
  });
  const B: XZ = [201.0, -718.4], C: XZ = [202.0, -715.4], link: XZ[] = [[189.5, ZC], B, C, [202.6, ZC]];
  for (const q of [new Edge(B, link[0]), new Edge(C, B)]) {
    k.wall(stone, q, -3, -2.3);
    glaze(k, q, -2.3, F2, { bay: 1.5, frame: dark, glow: 0.95 });
  }
  k.prism(alu, [[188.8, ZC], [201.15, -718.7], [202.1, -715.6], [202.8, ZC]], F2, F2 + 0.6, terrace, k.mid);
  k.solidPrism(link, -3, F2);

  const H = new Edge([222.0, -721.65], [201.9, -715.6]), rec = -1.2, hb = F2 + 0.9;
  const foot = part(H, 0.5, H.len, rec), fl = Math.min(gnd(s, foot, foot.len - 2.2, 2), hb - 4);
  const sill = fl - 0.3;
  k.wall(stone, foot, -3, sill);
  glaze(k, foot, sill, hb - 1.1, { bay: 1.5, floors: [F1 + 0.4], glow: 0.95, band: 0.7 });
  k.on(H, () => {
    k.box(frost, 0, hb - 1.1, rec, H.len, hb, 0.1, 'n', alu);
    if (k.hi) for (let u = 0; u < H.len - 0.1; u += 1.75) k.panel(alu, u, hb - 1.1, u + 0.08, hb, 0.14);
    k.box(red, 0, F4 - 0.7, 0, H.len, F4 - 0.38, 0.24, 'n');
  });
  glaze(k, H, hb, F4 - 0.6, { bay: 2.1, floors: [], open: true, red: 5.2, fins: true, glow: 1 });
  for (let i = 0; i < 4; i++) {
    const [cx, cz] = H.at(3.4 + i * 4.4, -0.45);
    k.cyl(mat('concrete', 0xc4c0b8), cx, -3, cz, 0.42, hb - 1.1 + 3, 14);
    k.solidPrism(circle(cx, cz, 0.4, 6), -3, hb - 1);
  }
  const du = H.len - 0.5 - 1.9;
  k.on(foot, () => doors(k, du, gnd(s, foot, du, 1), 1.8, 2.3, 0.4));
  const back2: XZ = [202.0, ZC], hr: XZ[] = [H.a, H.b, back2, [222.6, ZC]], west = new Edge(H.b, back2);
  k.wall(metal, west, -3, hb);
  glaze(k, west, hb, F4 - 0.35, { bay: 1.6 });
  k.prism(alu, hr, F4 - 0.35, F4, terrace, true);
  k.solidPrism([foot.a, foot.b, back2, [222.6, ZC]], -3, hb - 1);
  k.solidPrism(hr, hb - 1.1, F4);
  rail(k, v3(H.at(1.4), F4), v3(H.b, F4), 1.1); rail(k, v3(H.b, F4), v3(back2, F4), 1.1);
}

function drum(k: Kit) {
  const cx = 213.8, cz = -711.0, a = 9.3, b = 4.5, c = Math.cos(-0.23), sn = Math.sin(-0.23), y0 = F4 - 0.1, y1 = 27.4;
  const P = (t: number, g = 0): XZ => { const u = Math.cos(t) * (a + g), v = Math.sin(t) * (b + g); return [cx + u * c - v * sn, cz + u * sn + v * c]; };
  const acc = [0];
  for (let i = 1; i <= 720; i++) { const p = P(((i - 1) / 360) * Math.PI), q = P((i / 360) * Math.PI); acc.push(acc[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const th = (f: number) => {
    const d = (f % 1) * acc[720];
    let i = 0; while (acc[i + 1] < d) i++;
    return ((i + (d - acc[i]) / (acc[i + 1] - acc[i])) / 360) * Math.PI;
  };
  const N = k.pick(120, 44, 20), base = mat('metal', copper, { r: 0.62, m: 0.25 });
  const ts = Array.from({ length: N }, (_, i) => th(i / N)), ring = ts.map((t) => P(t));
  let v = 0;
  for (let i = 0; i < N; i++) {
    const e = new Edge(ring[(i + 1) % N], ring[i]);
    if (k.lo) { k.wall(base, e, y0, y1); continue; }
    const r = k.rnd(), q2 = k.rnd();
    v = v * 0.7 + (r - 0.5) * 0.45;
    const col = shade(mix(copper, 0x93b3a8, r * 0.3), 0.95 + v * 0.32), wear = q2 > 0.62 ? (q2 - 0.62) * 1.1 : 0;
    const worn = (t: number): Mat => ({ ...base, c: mix(col, 0x4a4640, t) });
    if (wear > 0 && k.hi) {
      const len = 2 + q2 * 7, st = len / 3;
      k.wall(worn(wear * 0.25), e, y0, y1 - len);
      for (let j = 0; j < 3; j++) k.wall(worn(wear * (0.5 + j * 0.25)), e, y1 - len + j * st, y1 - len + (j + 1) * st);
    } else k.wall(worn(wear * 0.6), e, y0, y1);
    const j = (i + 1) % N, p = P(ts[i], -0.3), q = P(ts[j], -0.3), lip = tint(base, 0.82);
    k.wall(lip, new Edge(p, q), y1 - 0.5, y1);
    k.polyTo(lip, [v3(ring[i], y1), v3(ring[j], y1), v3(q, y1), v3(p, y1)], [0, 1, 0]);
  }
  k.cap(mat('concrete', 0x8c9296), ring, k.lo ? y1 : y1 - 0.5);
  const slots: [number, number, number][] = [[0.68, 22.6, 1.8], [0.72, 19.6, 2.1], [0.84, 23.4, 1.7], [0.865, 20.2, 2.2], [0.89, 21.8, 1.8], [0.915, 18.0, 2.4], [0.94, 22.8, 1.9]];
  slots.forEach(([f, y, h], i) => {
    if (k.lo && i % 3) return;
    const t = th(f), [px, pz] = P(t), u = Math.cos(t) / a, w = Math.sin(t) / b, l = Math.hypot(u, w);
    k.face(px, pz, (u * c - w * sn) / l, (u * sn + w * c) / l, () => {
      k.panel(i % 2 ? mat('glass', 0x2c3d3a, { glow: 0.5 }) : lit, -0.17, y, 0.17, y + h, 0.1);
    });
  });
  k.solidPrism(ring, y0, y1);
}

function saw(k: Kit) {
  const T: [XZ, XZ][] = [[[220.5, -722.5], [234.9, -728.1]], [[235.6, -726.2], [242.5, -728.4]], [[243.5, -725.3], [249.4, -727.2]]];
  const end: XZ = [251.2, -721.4], top = 20.9;
  T.forEach(([a, b], i) => {
    glaze(k, new Edge(b, a), F2, top, { bay: 1.6, fins: true, frosty: 0.3, glow: 0.45, band: 0.55 });
    const c = new Edge(i < 2 ? T[i + 1][0] : end, b);
    clad(k, i < 2 ? c : part(c, 0, c.len - 1.2), F2, top);
    if (i === 2) glaze(k, part(c, c.len - 1.2, c.len), F2, top, { bay: 1.2 });
  });
  const cheek = new Edge(T[0][0], [222.4, -716.6]), inner = new Edge(cheek.b, [221.5, ZC]);
  clad(k, cheek, F2, top);
  k.on(cheek, () => { doors(k, 3.8, F4, 1.1, 2.3, 0.05, 0.1); doors(k, 1.6, F2 + 0.1, 1.6, 2.4, 0.4, 0.1); });
  glaze(k, inner, F2, top, { bay: 1.5 });
  const fill: XZ[] = [...T.flat(), end, [251.0, ZC], inner.b, cheek.b];
  k.cap(deck, fill, top);
  k.solidPrism(fill, F2, top);
}

function lecture(k: Kit, s: Site) {
  const T = F2 + 0.1, PAR = T + 1.0;
  const A: XZ = [216.1, -729.5], B: XZ = [239.8, -742.35], w = new Edge(B, A);
  const E0: XZ = [244.3, -733.3], E1: XZ = [238.4, -745], east = new Edge(E0, E1);
  const tip = east.at(east.len, -0.7);
  const body: XZ[] = [A, B, tip, E1, E0, [249.9, -733.4], [249.9, -738.25], [253.4, -738.25], [253.4, -721.0], [251.0, -721.0], [251.0, ZC], [219.2, ZC], [219.2, -720.8], [218.2, -726.7], [216.6, -726.5]];
  k.prism(brick, body, -3, T, terrace);
  k.solidPrism(body, -3, T);
  const para = (e: Edge) => k.on(e, () => {
    k.box(brick, 0, T, -0.4, e.len, PAR, 0);
    k.solid(0, T, -0.4, e.len, PAR + 0.3, 0);
    if (k.mid) k.box(conc, 0, PAR, -0.44, e.len, PAR + 0.08, 0.04, '');
  });
  const head = 2.0, ledge = part(w, head, w.len);
  para(ledge);
  if (k.hi) k.on(ledge, () => k.panel(tint(brick, 1.2), 0, T - 0.6, ledge.len, T - 0.45, 0.04));
  const door = nN(244.3, 249.9, -733.4);
  for (const e of [east, new Edge(B, tip), door, nW(249.9, -738.25, -733.4), nN(249.9, 253.4, -738.25), nE(253.4, -738.25, -721.2)]) para(e);

  const l0 = 7.6, l1 = 9.2, sw = 1.9, th = 0.45;
  const foot = l1 + Math.min(9, Math.max(5, (T - gnd(s, w, 15, 1)) * 0.8)), g = gnd(s, w, foot, 1), ym = (g + T) / 2;
  const under = gnd(s, w, 1, 3);
  k.on(w, () => {
    const run = (u0: number, y0: number, u1: number, y1: number) => {
      const rise = y0 - y1, n = rise < 0.05 ? 1 : k.pick(Math.round(rise / 0.17), 5, 1), r = (u1 - u0) / n, h = rise / n;
      if (n === 1) k.polyTo(conc, [[u0, y0, 0], [u1, y1, 0], [u1, y1, sw], [u0, y0, sw]], [0, 1, 0]);
      else for (let i = 0; i < n; i++) {
        const u = u0 + i * r, y = y0 - (i + 0.5) * h;
        k.box(conc, u, y - h - 0.05, 0, u + r, y, sw, 'nbw');
      }
      k.poly(conc, [[u0, y0 - th, sw + 0.04], [u1, y1 - th, sw + 0.04], [u1, y1, sw + 0.04], [u0, y0, sw + 0.04]]);
      if (n > 1 && !k.hi) k.poly(conc, [[u0, y0 - 0.9, sw + 0.04], [u1, y1 - 0.9, sw + 0.04], [u1, y1 - th, sw + 0.04], [u0, y0 - th, sw + 0.04]]);
      k.polyTo(conc, [[u0, y0 - th, 0], [u1, y1 - th, 0], [u1, y1 - th, sw], [u0, y0 - th, sw]], [0, -1, 0]);
      k.solidQuad([u0, y0, 0], [u1, y1, 0], [u1, y1, sw], [u0, y0, sw]);
      k.solidQuad([u0, -3, sw], [u1, -3, sw], [u1, y1 + 1, sw], [u0, y0 + 1, sw]);
      rail(k, [u0, y0, sw - 0.08], [u1, y1, sw - 0.08], 1.0);
      if (rise > 0.05 && k.hi) rail(k, [u0, y0, 0.15], [u1, y1, 0.15], 0.95);
    };
    run(0, T, head, T); run(head, T, l0, ym); run(l0, ym, l1, ym); run(l1, ym, foot, g);
    k.solidQuad([foot, g, 0], [foot + 1, g - 0.4, 0], [foot + 1, g - 0.4, sw], [foot, g, sw]);
    doors(k, 1.0, under, 1.3, 2.3, Math.max(0.3, T - th - under - 2.5), 0.25);
  });

  if (k.mid) {
    const tr = 10.0;
    for (const u of [3.0, 5.8, 8.6, 11.0]) {
      for (const o of k.hi ? [0, 0.4] : [0]) {
        const post = east.at(u + o, -1.6);
        k.beam(galv, v3(east.at(u + o, -0.2), tr), v3(east.at(u + o, -4.6), tr), 0.08, 0.3);
        k.beam(galv, v3(post, T), v3(post, tr), 0.1, 0.22);
      }
    }
    k.beam(galv, v3(east.at(2.6, -1.6), tr - 0.3), v3(east.at(11.8, -1.6), tr - 0.3), 0.15, 0.3);
    if (k.hi) for (const d of [-0.5, -4.3]) k.beam(galv, v3(east.at(2.6, d), tr + 0.2), v3(east.at(11.8, d), tr + 0.2), 0.08, 0.12);
  }

  const gn = gnd(s, door, 2.8, 1.5) + 0.05;
  k.on(door, () => { doors(k, 2.8, gn, 4.4, 2.5, 0.4, 0.1, metal); if (k.mid) k.light([2.8, gn + 2.8, 2], 0xffc98a, 1.4, 16); });
  const side = new Edge(A, [216.6, -726.5]), rear = new Edge([218.2, -726.7], [219.2, -720.8]);
  para(side);
  clad(k, part(side, 0, side.len, 0.05), -3, PAR);
  const gs = gnd(s, rear, 3, 1.5);
  k.on(rear, () => doors(k, 3, gs, 1.8, 2.3, 0.6, 0.1));
}

 
function screen(k: Kit, s: Site, a: XZ, b: XZ, h: number, holes: number[] = []) {
  const e = new Edge(a, b), t = 0.42;
  const gs = [0, 0.25, 0.5, 0.75, 1].map((f) => gnd(s, e, e.len * f, 0)), g = Math.max(...gs), top = g + h;
  k.on(e, () => {
    const y0 = g + 1.7, y1 = y0 + 1.15;
    if (!holes.length || k.lo) k.box(stone, 0, -3, -t, e.len, top, t, 'b', cope);
    else {
      k.box(stone, 0, -3, -t, e.len, y0, t, 'b');
      k.box(stone, 0, y1, -t, e.len, top, t, '', cope);
      let u = 0;
      for (const c of holes) { k.box(stone, u, y0, -t, c - 0.75, y1, t, 'bt'); u = c + 0.75; }
      k.box(stone, u, y0, -t, e.len, y1, t, 'bt');
    }
    k.solid(0, -3, -t, e.len, top, t);
  });
  return top;
}

function screens(k: Kit, s: Site) {
  screen(k, s, [148.25, -756.85], [148.05, -770.3], 3.7, [5.0, 10.0]);
  screen(k, s, [253.9, -693.5], [254.1, -681.9], 3.6);
  const top = screen(k, s, [253.4, -738.2], [253.6, -755.2], 3.4, [12.5]);
  screen(k, s, [253.6, -755.2], [253.4, -771.0], 3.4, [1.5, 9.5, 12]);
  k.box(stone, 253.3, -3, -738.3, 253.82, top, -721.6, 'bw', cope);
  walk(k, s, 244.2, -762, 253, -738.4, 'z'); pave(k, s, pavers, 244.2, -738.4, 249.9, -733.4);
}

export default {
  key: 'siebel',
  name: 'Siebel Center for Computer Science',
  ids: ['osm:way/138519998'],
  match: /(?!)/,
  ref: [148.1, -763.4, 258.1, -686.9],
  height: 22,
  ownCollision: true,
  view: [-1, 0.6],
  doors: [{ at: [154.2, -707.2], main: true }],
  doorStyle: { trim: cope, leaf: dark },
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.solidPrism([[XW, ZN], [XE, ZN], [XE, -754], [169, -754], [169, ZC], [251.4, ZC], [251.4, -713.1], [XR, -713.1], [XR, ZS], [162, ZS], [162, -711], [XW, -711]], -3, WALL);
    hipRoof(k);
    southSide(k, s);
    streets(k, s);
    porch(k, s);
    westCourt(k, s);
    court(k, s);
    drum(k);
    saw(k);
    lecture(k, s);
    tower(k, 172.45, -763.1, 0.0956, -0.9954, 5.9, 9.6, -0.6, true);
    tower(k, 257.6, -720.3, 0.973, -0.232, 4.3, 7.3, 0, false);
    if (s.surveyed) screens(k, s);
  },
} satisfies Model;
