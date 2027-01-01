import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF: Surf = { s: SURF.membrane, c: 0x505154 };
const SIDING: Surf = { s: SURF.siding, c: 0xd3cbb8 };
const TRIM: Surf = { s: SURF.plain, c: 0xf1f0ea };
const LOUVER: Surf = { s: SURF.louver, c: 0x9a9a96 };
const UNIT: Surf = { s: SURF.plain, c: 0x7c7e7f };
const DARK: Surf = { s: SURF.plain, c: 0x3a3b3d };
const SLAB: Surf = { s: SURF.concrete, c: 0xb5aa9a };

const DORMERS: [number, number, number, number, number][] = [[0, 333.8, 1873, -1, 0], [0, 333.8, 1889, -1, 0], [0, 348.2, 1873, 1, 0], [1, 354, 1889.6, 0, -1]];
const WX0 = 351.8, WX1 = 356.4, WZ0 = 1899.4, WZ1 = 1902.6;
const STACKS: [number, number, number][] = [[0, 338.3, 1891.5], [1, 343.2, 1892.2], [1, 341.9, 1894.6], [1, 342.4, 1898.4]];

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod ? quad(k, e, s0, s1, y0, y1, o) : k.m.relief(e, s0, s1, y0, y1, o));

function dormer(k: MassSite, x: number, z: number, nx: number, nz: number) {
  const m = k.m, R = k.detail.roof, y = R.heightAt(x, z) - 0.1, hw = 1.25, H = 1.5, G = 0.75, L = 7.4;
  const tx = -nz, tz = nx;
  const P = (s: number, h: number, o: number): P3 => [x + tx * s + nx * o, y + h, z + tz * s + nz * o];
  const F = (s0: number, s1: number, h0: number, h1: number, o: number) => m.faceTo([P(s0, h0, o), P(s1, h0, o), P(s1, h1, o), P(s0, h1, o)], nx, 0, nz);
  m.paint(SIDING);
  m.faceTo([P(-hw, 0, 0), P(hw, 0, 0), P(hw, H, 0), P(0, H + G, 0), P(-hw, H, 0)], nx, 0, nz);
  for (const d of [-1, 1]) m.faceTo([P(d * hw, 0, 0), P(d * hw, 0, -L), P(d * hw, H, -L), P(d * hw, H, 0)], tx * d, 0, tz * d);
  m.paint(ROOF);
  for (const d of [-1, 1]) m.faceTo([P(0, H + G + 0.08, 0.25), P(d * (hw + 0.2), H - 0.04, 0.25), P(d * (hw + 0.2), H - 0.04, -L), P(0, H + G + 0.08, -L)], 0, 1, 0);
  if (k.lod === 2) return;
  m.paint(TRIM); F(-0.85, 0.85, 0.3, 1.3, 0.03);
  m.paint(LOUVER); F(-0.74, 0.74, 0.4, 1.2, 0.06);
  m.paint(TRIM);
  for (const d of [-1, 1]) {
    m.faceTo([P(0, H + G + 0.08, 0.26), P(d * (hw + 0.2), H - 0.04, 0.26), P(d * (hw + 0.2), H - 0.2, 0.26), P(0, H + G - 0.08, 0.26)], nx, 0, nz);
    m.faceTo([P(d * (hw + 0.2), H - 0.04, 0.25), P(d * (hw + 0.2), H - 0.04, -L), P(d * (hw + 0.2), H - 0.2, -L), P(d * (hw + 0.2), H - 0.2, 0.25)], tx * d, 0, tz * d);
  }
  if (k.lod === 0) {
    for (const d of [-1, 1]) F(d * hw - 0.07, d * hw + 0.07, 0, H, 0.03);
    m.paint({ s: 0, c: 0x5c5d5e });
    for (let i = 0; i < 6; i++) { const h = 0.47 + i * 0.12; F(-0.7, 0.7, h, h + 0.04, 0.08); }
  }
}

function well(k: MassSite) {
  const m = k.m, R = k.detail.roof, H = (z: number) => R.heightAt((WX0 + WX1) / 2, z), y = H(WZ1) - 0.9;
  const P = (x: number, h: number, z: number): P3 => [x, h, z];
  m.paint({ s: SURF.membrane, c: 0x626365 }).faceTo([P(WX0, y, WZ0), P(WX1, y, WZ0), P(WX1, y, WZ1), P(WX0, y, WZ1)], 0, 1, 0);
  m.paint({ s: 0, c: 0x6e7072 });
  m.faceTo([P(WX0, y, WZ0), P(WX1, y, WZ0), P(WX1, H(WZ0) + 0.12, WZ0), P(WX0, H(WZ0) + 0.12, WZ0)], 0, 0, 1);
  m.faceTo([P(WX0, y, WZ1), P(WX1, y, WZ1), P(WX1, H(WZ1) + 0.12, WZ1), P(WX0, H(WZ1) + 0.12, WZ1)], 0, 0, -1);
  m.paint({ s: 0, c: 0x66686a });
  m.faceTo([P(WX0, y, WZ0), P(WX0, y, WZ1), P(WX0, H(WZ1) + 0.12, WZ1), P(WX0, H(WZ0) + 0.12, WZ0)], 1, 0, 0);
  m.faceTo([P(WX1, y, WZ0), P(WX1, y, WZ1), P(WX1, H(WZ1) + 0.12, WZ1), P(WX1, H(WZ0) + 0.12, WZ0)], -1, 0, 0);
  m.paint({ s: 0, c: 0x7a7c7d });
  const r = 0.16, F = (x: number, z: number, h = 0.12) => P(x, H(z) + h, z);
  m.faceTo([F(WX0 - r, WZ0 - r), F(WX1 + r, WZ0 - r), F(WX1 + r, WZ0), F(WX0 - r, WZ0)], 0, 1, 0);
  m.faceTo([F(WX0 - r, WZ1), F(WX1 + r, WZ1), F(WX1 + r, WZ1 + r), F(WX0 - r, WZ1 + r)], 0, 1, 0);
  for (const x of [WX0 - r, WX1]) m.faceTo([F(x, WZ0), F(x + r, WZ0), F(x + r, WZ1), F(x, WZ1)], 0, 1, 0);
  m.faceTo([F(WX0 - r, WZ1 + r, -0.05), F(WX1 + r, WZ1 + r, -0.05), F(WX1 + r, WZ1 + r), F(WX0 - r, WZ1 + r)], 0, 0, 1);
  if (k.lod < 2) for (const [x, d] of [[WX0 - r, -1], [WX1 + r, 1]]) m.faceTo([F(x, WZ0 - r, -0.05), F(x, WZ1 + r, -0.05), F(x, WZ1 + r), F(x, WZ0 - r)], d, 0, 0);
  if (k.lod === 2) { m.paint(UNIT).box(353.95, y + 0.9, 1900.6, 3.7, 0.6, 1.3, 1, 0, 1); return; }
  for (const [x, z] of [[352.8, 1900.6], [355.1, 1900.6]]) {
    m.paint(UNIT).box(x, y, z, 1.4, 1.5, 1.3);
    m.paint(DARK).cyl(x, y + 1.5, z, 0.48, 0.48, 0.04, k.lod ? 6 : 10);
    if (k.lod === 0) m.paint(LOUVER).box(x, y + 0.4, z + 0.66, 1.2, 0.8, 0.03);
  }
  m.paint(UNIT).cyl(353.95, y, 1899.8, 0.22, 0.22, 3.2, k.lod ? 6 : 10);
  m.paint({ s: 0, c: 0x747677 }).box(354.1, y, 1901.9, 3.4, 0.7, 0.6); m.box(356.0, y, 1901.2, 0.5, 0.7, 2.0);
}

function stack(k: MassSite, x: number, z: number) {
  if (k.lod === 2) return;
  const y = k.detail.roof.heightAt(x, z), n = k.lod ? 6 : 10;
  k.m.paint({ s: 0, c: 0x9a9c9d }).cyl(x, y - 0.3, z, 0.2, 0.17, 1.3, n, k.lod > 0);
  if (k.lod === 0) {
    k.m.cyl(x, y - 0.3, z, 0.34, 0.2, 0.5, n, false);
    k.m.cyl(x, y + 1.0, z, 0.26, 0.08, 0.18, n);
  }
}

function gableVents(k: MassSite) {
  if (k.lod === 2) return;
  const w = k.detail.walls.find((q) => q.e.nx > 0.9);
  if (!w) return;
  const e = w.e, m = k.m, c = along(e, 371.4, 1897.15), y = k.detail.roof.eave + 0.9;
  for (const d of [-2.6, 2.6]) {
    const s = c + d;
    m.paint(TRIM); bar(k, e, s - 0.85, s + 0.85, y - 0.1, y + 0.75, 0.05);
    m.paint(LOUVER); quad(k, e, s - 0.75, s + 0.75, y, y + 0.65, 0.07);
    if (k.lod === 0) { m.paint({ s: 0, c: 0x5c5d5e }); for (let i = 0; i < 5; i++) quad(k, e, s - 0.7, s + 0.7, y + 0.07 + i * 0.12, y + 0.11 + i * 0.12, 0.09); }
  }
}

function vents(k: MassSite) {
  if (k.lod) return;
  for (const [x, z] of [[358.5, 1898.8], [361.5, 1898.8], [359, 1895.4], [363, 1895.4], [367, 1895.4]]) {
    const y = k.detail.roof.heightAt(x, z);
    k.m.paint({ s: 0, c: 0x6a6b6e }).box(x, y - 0.15, z, 0.5, 0.4, 0.5);
  }
}

function ridges(k: MassSite) {
  if (k.lod === 2) return;
  for (const [A, B] of k.detail.roof.ridges) {
    const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (L < 2) continue;
    const nx = -(B[2] - A[2]) / L, nz = (B[0] - A[0]) / L;
    const P = (q: P3, o: number, h: number): P3 => [q[0] + nx * o, q[1] + h, q[2] + nz * o];
    k.m.paint({ s: 0, c: shade(ROOF.c, 1.18) });
    for (const d of [-1, 1]) k.m.faceTo([P(A, 0, 0.05), P(B, 0, 0.05), P(B, d * 0.22, -0.05), P(A, d * 0.22, -0.05)], 0, 1, 0);
  }
}

function condensers(k: MassSite) {
  const m = k.m, x = 339.6, z = 1912, y = k.groundY(x, z);
  if (k.col) { m.box(x, y - 0.3, z, 2.2, 2.1, 5.4); return; }
  m.paint({ s: 0, c: 0x9fa19f }).box(x, y + 0.35, z, 2.2, 1.4, 5.4);
  if (k.lod === 2) return;
  m.paint({ s: SURF.gravel, c: 0x9a9386 }).box(x + 0.8, y - 0.3, z, 4.6, 0.37, 6.2);
  m.paint(DARK).box(x, y, z, 1.9, 0.36, 5.0);
  m.paint(DARK);
  for (let i = 0; i < 5; i++) for (const d of [-0.52, 0.52]) m.cyl(x + d, y + 1.75, z - 2.1 + i * 1.05, 0.4, 0.4, 0.03, k.lod ? 5 : 10);
  if (k.lod === 0) {
    m.paint(LOUVER);
    for (const d of [-1, 1]) m.box(x + d * 1.11, y + 0.5, z, 0.03, 1.1, 5.0);
    m.box(x, y + 0.5, z + 2.71, 1.9, 1.1, 0.03);
  }
}

const ALU: Surf = { s: SURF.plain, c: 0xc4c7c8 };
const ROCK: Surf = { s: SURF.gravel, c: 0x8f8578 };
const ORANGE = 0xe84a27, NAVY = 0x13294b;
const KERB = 2.95, WALK_END = 1896;

const gy = (k: MassSite, e: Edge, s: number, o: number) => { const p = pt2(e, s, o); return k.groundY(p[0], p[1]); };
const rnd = (i: number) => { const v = Math.sin(i * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const blk = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => (k.lod ? quad(k, e, s0, s1, y0, y1, o1) : k.m.ebox(e, s0, s1, y0, y1, o0, o1, 1));
const glass = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, frame: number) =>
  k.pane(e, s0, s1, y0, y1, o, { ...k.detail.style.win, frame, cols: 1, rows: 1 }, MODE.punched);

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, surf: Surf, lift = 0.09) {
  const n = Math.max(1, Math.ceil((s1 - s0) / (k.lod ? 12 : 2.5)));
  const G = (s: number, o: number, h = lift) => at(e, s, gy(k, e, s, o) + h, o);
  k.m.paint(surf);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.faceTo([G(a, o0), G(b, o0), G(b, o1), G(a, o1)], 0, 1, 0);
    if (!k.lod) k.m.faceTo([G(a, o1, -0.2), G(b, o1, -0.2), G(b, o1), G(a, o1)], e.nx, 0, e.nz);
  }
  if (!k.lod) for (const [s, d] of [[s0, -1], [s1, 1]]) k.m.faceTo([G(s, o0, -0.2), G(s, o1, -0.2), G(s, o1), G(s, o0)], e.tx * d, 0, e.tz * d);
}

function turned(k: MassSite, x: number, y: number, z: number, prof: [number, number][], n: number) {
  const m = k.m, s0 = m.nv;
  prof.forEach(([r, h], j) => {
    const A = prof[Math.max(0, j - 1)], B = prof[Math.min(prof.length - 1, j + 1)];
    const dr = B[0] - A[0], dh = B[1] - A[1], l = Math.hypot(dr, dh) || 1;
    for (let i = 0; i <= n; i++) {
      const a = (-i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = r;
      m.v(x + c * q, y + h, z + s * q, (c * dh) / l, -dr / l, (s * dh) / l, (i / n) * 3, h);
    }
  });
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const a = s0 + j * (n + 1) + i; m.q(a, a + 1, a + n + 2, a + n + 1); }
}

function knob(k: MassSite, x: number, y: number, z: number, r: number, h: number, a: number) {
  const R = [0, 1, 2, 3].map((i): P3 => [x + Math.cos(a + i * 1.5708) * r, y, z + Math.sin(a + i * 1.5708) * r]);
  for (let i = 0; i < 4; i++) { const p = R[i], q = R[(i + 1) % 4]; k.m.faceTo([p, q, [x, y + h, z]], p[0] + q[0] - 2 * x, r, p[2] + q[2] - 2 * z); }
}

function leaf(k: MassSite, x: number, y: number, z: number, a: number, L: number, rise: number) {
  const cx = Math.cos(a), cz = Math.sin(a), w = L * 0.38, mx = x + cx * L * 0.5, mz = z + cz * L * 0.5, my = y + rise * 0.5;
  const q: P3[] = [[x, y, z], [mx - cz * w, my, mz + cx * w], [x + cx * L, y + rise, z + cz * L], [mx + cz * w, my, mz - cx * w]];
  k.m.faceTo(q, cx * 0.3, 1, cz * 0.3);
}

function tuft(k: MassSite, x: number, y: number, z: number, r: number, h: number, c: number, seed: number) {
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4 + seed, cx = Math.cos(a), cz = Math.sin(a), L = r * (0.4 + rnd(seed + i) * 0.7), H = h * (0.6 + rnd(seed + i + 40) * 0.5), w = 0.028;
    k.m.paint({ s: SURF.foliage, c: shade(c, 0.8 + rnd(seed + i + 70) * 0.4) });
    const P = (d: number, u: number, s: number): P3 => [x + cx * d - cz * s, y + u, z + cz * d + cx * s];
    const q: P3[] = [P(0.06, 0, -w), P(0.06, 0, w), P(L * 0.4, H * 0.75, w * 0.8), P(L * 0.4, H * 0.75, -w * 0.8)], tip = P(L, H, 0);
    for (const f of [1, -1]) { k.m.faceTo(q, cx * f, 0.4 * f, cz * f); k.m.faceTo([q[3], q[2], tip], cx * f, 0.4 * f, cz * f); }
  }
}

function planter(k: MassSite, x: number, z: number) {
  const y = gy0(k, x, z), m = k.m;
  if (k.col) { m.cyl(x, y - 0.2, z, 0.65, 0.65, 0.8, 8); return; }
  m.paint({ s: SURF.concrete, c: 0xa89f92 });
  turned(k, x, y, z, k.lod ? [[0.45, 0], [0.72, 0.45], [0, 0.5]] : [[0.4, 0], [0.62, 0.14], [0.73, 0.32], [0.72, 0.48], [0.64, 0.5]], k.lod ? 8 : 14);
  m.paint({ s: SURF.foliage, c: 0x2f4a1e });
  turned(k, x, y + 0.45, z, [[0.66, 0], [0.7, 0.15], [0.5, 0.36], [0, 0.45]], k.lod ? 6 : 10);
  if (k.lod) { m.paint({ s: 0, c: 0xa82a2c }); turned(k, x, y + 0.55, z, [[0.74, 0.05], [0.52, 0.28]], 8); return; }
  tuft(k, x, y + 0.8, z, 0.6, 0.75, 0x7a8a44, 1);
  const on = (i: number, grow: number): [number, number, number, number] => {
    const a = i * 2.4, t = rnd(i + 300) * 1.35, r = (0.7 + grow) * Math.cos(t * 0.85);
    return [x + Math.cos(a) * r, y + 0.5 + (0.42 + grow) * Math.sin(t), z + Math.sin(a) * r, a];
  };
  for (let i = 0; i < 170; i++) {
    const [px, py, pz, a] = on(i, -0.06);
    m.paint({ s: SURF.foliage, c: shade(0x4a6a2a, 0.75 + rnd(i + 50) * 0.5) });
    leaf(k, px, py, pz, a + (rnd(i + 60) - 0.5) * 1.6, 0.2 + rnd(i + 70) * 0.08, (rnd(i + 80) - 0.3) * 0.2);
  }
  for (let i = 0; i < 110; i++) {
    const [px, py, pz] = on(i + 500, 0.1);
    for (let j = 0; j < 3; j++) {
      m.paint({ s: 0, c: [0xb81c28, 0xcc2832, 0x9c1622, 0xc0222c][(i + j) % 4] });
      knob(k, px + (rnd(i * 3 + j) - 0.5) * 0.12, py + (rnd(i * 5 + j) - 0.5) * 0.08, pz + (rnd(i * 7 + j) - 0.5) * 0.12, 0.055, 0.05, i + j);
    }
  }
}
const gy0 = (k: MassSite, x: number, z: number) => k.groundY(x, z) + 0.08;

function storefront(k: MassSite, e: Edge, a: number, b: number, c: number, y: number, h: number, top: number, o: number, frame: Surf) {
  const m = k.m, t = 0.07;
  glass(k, e, a, b, y, y + h, o, frame.c);
  glass(k, e, b, c, y, y + h, o, frame.c);
  glass(k, e, a, b, y + h, top, o, frame.c);
  glass(k, e, b, c, y + h, top, o, frame.c);
  m.paint(frame);
  for (const s of [a, b, c]) blk(k, e, s - t, s + t, y, top, o - 0.3, o + 0.05);
  blk(k, e, a - t, c + t, y + h - 0.06, y + h + 0.06, o - 0.3, o + 0.05);
  blk(k, e, a - t, c + t, top - 0.06, top + 0.06, o - 0.3, o + 0.05);
  blk(k, e, a, c, y, y + 0.2, o, o + 0.03);
  blk(k, e, a, c, y + 0.98, y + 1.08, o, o + 0.03);
  if (k.lod) return;
  blk(k, e, a + t, a + t + 0.07, y, y + h, o, o + 0.03); blk(k, e, b - t - 0.07, b - t, y, y + h, o, o + 0.03);
  m.paint({ s: SURF.metal, c: 0x9da1a3 });
  blk(k, e, b - 0.2, b - 0.16, y + 0.85, y + 1.3, o + 0.03, o + 0.1);
  m.paint({ s: 0, c: 0xf0efea }); quad(k, e, a + 0.3, a + 0.58, y + 1.45, y + 1.8, o + 0.012);
  m.paint({ s: 0, c: 0xc23a2c }); quad(k, e, a + 0.32, a + 0.56, y + 1.72, y + 1.78, o + 0.016);
  if (c - b > 0.4) { m.paint({ s: 0, c: 0xf0efea }); quad(k, e, b + 0.14, b + 0.36, y + 1.4, y + 1.62, o + 0.012); m.paint({ s: 0, c: 0xc23a2c }); quad(k, e, b + 0.15, b + 0.35, y + 1.56, y + 1.61, o + 0.016); }
}

function vestibule(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, [r0, r1] = d.room!, back = d.seat!, y = d.ground + d.rise;
  const P = d.wall.fit!.panels.find((p) => p.entered)!, top = P.y1;
  const a = r0 + 0.14, b = a + 1.15, c = r1 - 0.14, o = back + 0.27, head = top - 0.1;
  m.paint(SLAB); flat(k, e, r0, r1, y + 0.07, back, 0.05);
  storefront(k, e, a, b, c, y + 0.07, d.h - 0.07, head, o, ALU);
  m.paint(TRIM);
  quad(k, e, r0, r1, head, top, o);
  quad(k, e, r0, a, y, head, o); quad(k, e, c, r1, y, head, o);
  flat(k, e, r0, r1, top - 0.02, back, 0, -1);
  const crown = k.detail.roof.eave - 0.05;
  bar(k, e, r0 - 0.18, r0, y - 0.1, crown, 0.07); bar(k, e, r1, r1 + 0.18, y - 0.1, crown, 0.07);
  bar(k, e, r0, r1, top, crown, 0.07);
  const L = edgeAB(pt2(e, r0, 0), pt2(e, r0, back)), R = edgeAB(pt2(e, r1, back), pt2(e, r1, 0));
  m.paint(SIDING); quad(k, L, 0, L.len, y - 0.2, top, 0.01); quad(k, R, 0, R.len, y - 0.2, top, 0.01);
  const g0 = 0.5, g1 = L.len - 0.4;
  glass(k, L, g0, g1, y + 0.35, head - 0.1, 0.03, TRIM.c);
  m.paint(TRIM);
  blk(k, L, g0 - 0.08, g0, y + 0.27, head - 0.02, 0, 0.06); blk(k, L, g1, g1 + 0.08, y + 0.27, head - 0.02, 0, 0.06);
  blk(k, L, g0, g1, head - 0.1, head - 0.02, 0, 0.06); blk(k, L, g0, g1, y + 0.27, y + 0.35, 0, 0.06);
  if (k.lod) return;
  blk(k, L, g0, g1, y + 1.05, y + 1.12, 0, 0.05);
  blk(k, L, 0, 0.12, y, top, 0, 0.04); blk(k, R, R.len - 0.12, R.len, y, top, 0, 0.04);
  const [lx, , lz] = at(e, (r0 + r1) / 2, 0, back / 2 + 0.1);
  m.paint({ s: SURF.lamp, c: 0xffe2b8 }).faceTo(Array.from({ length: 8 }, (_, i): P3 => [lx + Math.cos(i * 0.785) * 0.14, top - 0.04, lz + Math.sin(i * 0.785) * 0.14]), 0, -1, 0);
  m.paint({ s: 0, c: 0x2c2c2e }); flat(k, e, a, b, y + 0.085, o + 0.08, o + 0.7);
}

function campusSign(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, r0 = d.room![0];
  const left = D.windows(k, d.wall).filter((w) => w.s1 < r0).sort((p, q) => q.s1 - p.s1)[0];
  const c = ((left ? left.s1 : r0 - 3) + r0 - 0.18) / 2, hw = 0.68, h = 0.92, sy = k.model.base + 1.4;
  m.paint({ s: 0, c: 0xf4f3ef }); bar(k, e, c - hw, c + hw, sy, sy + h, 0.05);
  m.paint({ s: 0, c: ORANGE }); quad(k, e, c - hw, c + hw, sy + h - 0.2, sy + h, 0.06);
  m.paint({ s: 0, c: NAVY }); quad(k, e, c - hw, c + hw, sy, sy + 0.1, 0.06);
  if (k.lod) return;
  k.signs.push({ text: 'Dr. John A. Coyne South Clinic', lines: ['Dr. John A. Coyne South Clinic'], p: at(e, c, sy + h - 0.1, 0.07), nx: e.nx, nz: e.nz, w: 1.32, h: 0.17, fg: 0xffffff, bg: ORANGE, serif: false, lit: false });
  k.signs.push({ text: 'Primary Care', lines: ['Primary Care', 'Zoo Med', 'Wildlife Medical Clinic', 'Urgent Care'], p: at(e, c, sy + 0.41, 0.07), nx: e.nx, nz: e.nz, w: 1.32, h: 0.6, fg: NAVY, bg: 0xf4f3ef, serif: false, lit: false });
  m.paint({ s: 0, c: 0x8d8f8e }); m.relief(e, r0 - 0.75, r0 - 0.55, sy - 0.62, sy - 0.38, 0.04);
}

function postSign(k: MassSite, e: Edge, s: number, o: number) {
  const m = k.m, g = gy(k, e, s, o), y = g + 1.75;
  if (k.col) { m.ebox(e, s - 0.05, s + 0.05, g - 0.2, y, o - 0.05, o + 0.05); return; }
  m.paint({ s: SURF.metal, c: 0xa9adb0 }).ebox(e, s - 0.03, s + 0.03, g - 0.2, y + 0.3, o - 0.06, o, 1);
  m.paint({ s: 0, c: 0xf4f4f2 }).ebox(e, s - 0.3, s + 0.3, y, y + 0.4, o, o + 0.02);
  if (k.lod) return;
  m.paint({ s: 0, c: 0xc23a2c }); quad(k, e, s - 0.27, s + 0.27, y + 0.03, y + 0.37, o + 0.025);
  k.signs.push({ text: 'CLIENT PARKING', p: at(e, s, y + 0.2, o + 0.035), nx: e.nx, nz: e.nz, w: 0.52, h: 0.32, fg: 0x1d2f5a, bg: 0xf4f4f2, serif: false, lit: false });
}

function front(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, [r0, r1] = d.room!, end = along(e, 330.3, WALK_END);
  const [px, pz] = pt2(e, r1 + 1.05, 0.85);
  if (k.col) { planter(k, px, pz); postSign(k, e, r1 + 2.0, 1.8); return; }
  pave(k, e, r0 - 0.7, end, -0.05, KERB, SLAB, 0.08);
  pave(k, e, r0 - 4.6, r0 - 0.7, -0.05, 0.4, ROCK, 0.06);
  pave(k, e, r1, r1 + 3.6, -0.05, 1.9, ROCK, 0.11);
  planter(k, px, pz);
  postSign(k, e, r1 + 2.0, 1.8);
  if (k.lod) return;
  m.paint({ s: 0, c: 0x8a8174 });
  for (let s = r1; s < end - 1; s += 2.4) {
    const o0 = s < r1 + 3.6 ? 1.9 : 0;
    m.faceTo([at(e, s, gy(k, e, s, o0) + 0.09, o0), at(e, s + 0.025, gy(k, e, s, o0) + 0.09, o0), at(e, s + 0.025, gy(k, e, s, KERB) + 0.09, KERB), at(e, s, gy(k, e, s, KERB) + 0.09, KERB)], 0, 1, 0);
  }
  m.paint({ s: SURF.concrete, c: 0x9d958a });
  const g = gy(k, e, r1 + 1.8, 1.9);
  m.ebox(e, r1, r1 + 3.6, g - 0.1, g + 0.125, 1.87, 1.95, 1); m.ebox(e, r1 + 3.57, r1 + 3.65, g - 0.1, g + 0.125, 0, 1.95, 1);
  for (let i = 0; i < 2; i++) { const [x, z] = pt2(e, r1 + 2.3 + i * 0.75, 0.6 + i * 0.25); tuft(k, x, gy0(k, x, z), z, 0.45, 0.85, i ? 0x8a8a50 : 0x6a7c3a, i * 7 + 3); }
  for (let i = 0; i < 110; i++) {
    const s = r1 + 0.1 + rnd(i + 900) * 3.35, o = 0.1 + rnd(i + 1100) * 1.7, [x, z] = pt2(e, s, o);
    m.paint({ s: 0, c: [0x9d9384, 0x847c70, 0x8f7a66, 0xa69f93][i % 4] });
    knob(k, x, gy(k, e, s, o) + 0.105, z, 0.04 + rnd(i + 1300) * 0.04, 0.03, i);
  }
}

function courtDoor(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, o = 0.2;
  glass(k, e, a, b, y, y + d.h, o, TRIM.c);
  m.paint(TRIM);
  blk(k, e, a - 0.14, a + 0.06, y - 0.1, y + d.h + 0.14, 0, o + 0.05); blk(k, e, b - 0.06, b + 0.14, y - 0.1, y + d.h + 0.14, 0, o + 0.05);
  blk(k, e, a, b, y + d.h - 0.06, y + d.h + 0.14, 0, o + 0.05);
  blk(k, e, a, b, y - 0.1, y + 0.2, o - 0.1, o + 0.03); blk(k, e, a, b, y + 0.98, y + 1.07, o, o + 0.03);
}

function entry(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise;
  if (d.main && d.room && d.seat) {
    if (k.lod === 2) { m.paint(DARK); quad(k, e, d.room[0], d.room[1], y, y + 2.8, 0.05); return; }
    front(k, d); vestibule(k, d); campusSign(k, d);
    return;
  }
  if (d.kind === 'garage') {
    if (k.lod === 2) return;
    m.paint(TRIM);
    for (const s of [-1, 1]) { const c = d.s + s * (d.w / 2 + 0.1); bar(k, e, c - 0.1, c + 0.1, y, y + d.h + 0.2, 0.08); }
    bar(k, e, d.s - d.w / 2, d.s + d.w / 2, y + d.h, y + d.h + 0.2, 0.08);
    return;
  }
  if (d.leaf === 'glass') { if (k.lod < 2) courtDoor(k, d); return; }
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.14, d: 0.08, color: TRIM });
}

function casings(k: MassSite, walls: Wall[]) {
  if (k.lod === 2) return;
  k.m.paint(TRIM);
  for (const w of D.windows(k, walls)) {
    const e = w.wall.e, t = 0.09;
    if (k.lod) { quad(k, e, w.s0 - t, w.s1 + t, w.y0 - t, w.y0, 0.04); quad(k, e, w.s0 - t, w.s1 + t, w.y1, w.y1 + t, 0.04); continue; }
    k.m.relief(e, w.s0 - t, w.s0, w.y0, w.y1, 0.05); k.m.relief(e, w.s1, w.s1 + t, w.y0, w.y1, 0.05);
    k.m.relief(e, w.s0 - t, w.s1 + t, w.y1, w.y1 + t, 0.05); k.m.relief(e, w.s0 - t - 0.03, w.s1 + t + 0.03, w.y0 - 0.07, w.y0, 0.08);
  }
}

function corners(k: MassSite, w: Wall) {
  if (k.lod) return;
  const e = w.e;
  k.m.paint(TRIM);
  for (const s of [0.08, e.len - 0.08]) {
    const q = at(e, s, 0, 0.3);
    if (k.model.masses.some((o, j) => j !== k.index && q[0] > o.box.minX - 0.2 && q[0] < o.box.maxX + 0.2 && q[2] > o.box.minZ - 0.2 && q[2] < o.box.maxZ + 0.2)) continue;
    k.m.relief(e, s - 0.08, s + 0.08, k.model.base + 0.15, k.detail.roof.eave - 0.15, 0.05);
  }
}

export default {
  id: 'osm:way/138260142',
  style(st) { st.roof = ROOF; },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: (d) => d.kind !== 'garage', trim: true, noSign: true });
    const i = model.masses.findIndex((q) => q.part === 1);
    if (i < 0) return;
    const d = model.detail![i], R = d.roof, faces: P3[][] = [];
    for (const f of R.faces) {
      const [A, B, C, E] = f;
      if (f.length !== 4 || Math.abs(A[2] - 1907) > 0.05 || Math.abs(B[2] - 1907) > 0.05) { faces.push(f); continue; }
      const P = (x: number, z: number): P3 => [x, A[1] + ((C[1] - A[1]) * (A[2] - z)) / (A[2] - C[2]), z];
      faces.push([A, P(WX0, A[2]), P(WX0, C[2]), E], [P(WX1, A[2]), B, C, P(WX1, C[2])],
        [P(WX0, A[2]), P(WX1, A[2]), P(WX1, WZ1), P(WX0, WZ1)], [P(WX0, WZ0), P(WX1, WZ0), P(WX1, C[2]), P(WX0, C[2])]);
    }
    d.roof = { ...R, faces };
  },
  draw(k) {
    const p = k.mass.part;
    for (const [q, x, z, nx, nz] of DORMERS) if (q === p) dormer(k, x, z, nx, nz);
    for (const [q, x, z] of STACKS) if (q === p) stack(k, x, z);
    if (p === 1) { well(k); gableVents(k); vents(k); }
    ridges(k);
    for (const d of k.doors) entry(k, d);
    const walls = D.outerWalls(k);
    if (p === 0) condensers(k);
    D.eaves(k, walls, { frieze: 0.16, rakes: false, color: TRIM });
    casings(k, walls);
    for (const w of walls) corners(k, w);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    condensers(k);
    for (const d of k.doors) if (d.main && d.room) front(k, d);
  },
} satisfies Site;
