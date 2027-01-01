
import { SURF, at, edgeAB, shade, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF: Surf = { s: SURF.membrane, c: 0x9c9f9e };
const SPOUT: Surf = { s: SURF.metal, c: 0x2f3a33 };
const FASCIA: Surf = { s: SURF.plain, c: 0xc8c8c2 };
const UNDER: Surf = { s: SURF.plain, c: 0x8e8c86 };

const CX = 1183.7, CZ = 1817.4, R = 4.26, W = R * Math.sqrt(3);
const OVER = 0.55, RISE = 1.45, LIFT = 0.4, CROWN = 2.2, LIP = 0.15;
const SIX = [0, 1, 2, 3, 4, 5];
const dir = (a: number): XZ => [Math.cos(a), Math.sin(a)];
const centre = (i: number): XZ => { const [u, v] = dir((i * Math.PI) / 3); return [CX + W * u, CZ + W * v]; };
const corner = (c: XZ, r: number, j: number): XZ => { const [u, v] = dir(Math.PI / 6 + (j * Math.PI) / 3); return [c[0] + r * u, c[1] + r * v]; };
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function open(i: number, j: number) {
  const k = (((j - i) % 6) + 6) % 6;
  if (k !== 4 && k !== 5 && k !== 0) return false;
  if (i === 2 && k === 0) return false;
  if (i === 3 && (k === 4 || k === 5)) return false;
  return true;
}

function edge(k: MassSite, a: XZ, b: XZ, ya: number, yb: number, nx: number, nz: number, c: XZ) {
  const m = k.m, lo = Math.min(ya, yb) - LIP;
  m.paint(FASCIA).faceTo([P(a, ya), P(b, yb), P(b, lo), P(a, lo)], nx, 0, nz);
  m.paint(UNDER).faceTo([P(a, lo), P(b, lo), P(mix(b, c, 0.3), lo), P(mix(a, c, 0.3), lo)], 0, -1, 0);
}

function hips(k: MassSite, solid: boolean) {
  const m = k.m, y = k.mass.y1 + 0.08, fine = !solid && k.lod < 2, grow = solid ? 0 : (OVER * 2) / Math.sqrt(3);
  const drop = (OVER * 2 * RISE) / (R * Math.sqrt(3));
  for (const i of SIX) {
    const c = centre(i), top = P(c, y + RISE);
    const rim = SIX.map((j): [XZ, number] => {
      const l = open(i, j + 5), r = open(i, j);
      if (!grow || (!l && !r)) return [corner(c, R, j), y];
      if (l && r) return [corner(c, R + grow, j), y - drop];
      const [u, v] = dir(Math.PI / 6 + (j * Math.PI) / 3), p = corner(c, R, j);
      const both = (i === 2 && j === 2) || (i === 3 && j === 3);
      const d = both ? OVER : grow;
      return [[p[0] + u * d, p[1] + v * d], y - drop];
    });
    for (const j of SIX) {
      const [a, ya] = rim[j], [b, yb] = rim[(j + 1) % 6], [nx, nz] = dir(((j + 1) * Math.PI) / 3);
      m.paint(ROOF).faceTo([P(a, ya), P(b, yb), top], nx, 10, nz);
      if (!fine) continue;
      if (open(i, j)) edge(k, a, b, ya, yb, nx, nz, c);
    }
  }
  const c: XZ = [CX, CZ], y0 = y + LIFT, apex = y + CROWN;
  const capR = solid ? 0 : 1.25, capY = apex - (CROWN * capR) / R;
  for (const j of SIX) {
    const a = corner(c, R, j), b = corner(c, R, j + 1), [nx, nz] = dir(((j + 1) * Math.PI) / 3);
    m.paint(FASCIA).faceTo([P(a, y), P(b, y), P(b, y0), P(a, y0)], nx, 0, nz);
    if (solid) { m.paint(ROOF).faceTo([P(a, y0), P(b, y0), P(c, apex)], nx, 10, nz); continue; }
    const A = corner(c, capR, j), B = corner(c, capR, j + 1);
    m.paint(ROOF).faceTo([P(a, y0), P(b, y0), P(B, capY), P(A, capY)], nx, 10, nz);
    m.paint(FASCIA).faceTo([P(A, capY), P(B, capY), P(B, capY + 0.3), P(A, capY + 0.3)], nx, 0, nz);
    m.paint(ROOF).faceTo([P(corner(c, capR + 0.15, j), capY + 0.28), P(corner(c, capR + 0.15, j + 1), capY + 0.28), P(c, capY + 0.75)], nx, 10, nz);
  }
  const s = corner(centre(2), R, 2), w = corner(centre(3), R, 2), o = solid ? 0 : 0.3, z = 1825.3 + o;
  const link: XZ[] = [[1172, z], [s[0] + 0.3, s[1] + o], corner(centre(2), R, 3), [1172, w[1]]];
  m.paint(ROOF).faceTo(link.map((p) => P(p, y + 0.02)), 0, 1, 0);
  if (fine) edge(k, link[0], link[1], y + 0.02, y + 0.02, 0, 1, [1174.5, 1822]);
}

function spouts(k: MassSite) {
  if (k.lod === 2) return;
  for (const w of k.detail.walls) {
    const e = w.e, d = Math.hypot(e.b[0] - CX, e.b[1] - CZ);
    if (Math.abs(d - 2 * R) > 0.3 || e.b[0] < 1177) continue;
    k.m.paint(SPOUT, 0, k.gr).ebox(e, e.len - 0.22, e.len - 0.12, k.mass.foot - 0.3, k.mass.y1 - 0.3, 0.03, 0.13, 3);
  }
}


const PAVE: Surf = { s: SURF.concrete, c: 0xaeaaa1 }, JOINT: Surf = { s: SURF.plain, c: 0x8c887f };
const BED: Surf = { s: SURF.gravel, c: 0x5f574e };
type Strip = { at: [XZ, XZ][]; up?: number[];   ease?: boolean };
const LIE = 0.06, MEET = 0.035;

const drive = (x: number) => (x < 1181.3 ? 1799.4 - ((x - 1104.4) * 1.9) / 76.9 : 1797.5 + ((x - 1181.3) * 1.2) / 13.4) + 1.3;
const kerb = (x: number): XZ => [x, drive(x)];
const back = (x: number): XZ => [x, drive(x) + 2.15];
const W0 = 1172.4, W1 = 1174.3;

const STRIPS: Strip[] = [
  { at: [[kerb(1163.5), back(1163.5)], [kerb(W0), back(W0)], [kerb(W1), back(W1)], [kerb(1181.3), back(1181.3)], [[1183.6, 1800.6], [1182.6, 1802.2]], [[1192.6, 1806.6], [1190.9, 1807.4]], [[1193.6, 1808.2], [1190.9, 1808.2]]], ease: true },
  { at: [[back(W0), back(W1)], [[W0, 1808.0], [W1, 1808.0]]] },
  { at: [[[1167.4, 1810.25], [1167.4, 1812.45]], [[1169.4, 1810.25], [1169.4, 1812.45]]], up: [MEET, LIE] },
  { at: [[[1192.9, 1826.0], [1194.8, 1826.0]], [[1186.9, 1837.6], [1188.6, 1838.3]], [[1186.0, 1839.2], [1188.2, 1840.3]]], up: [LIE, LIE, MEET] },
  { at: [[[1152.6, 1822.0], [1152.6, 1824.0]], [[1153.2, 1822.0], [1153.2, 1824.0]], [[1154.8, 1822.0], [1154.8, 1824.0]]], up: [MEET, LIE, LIE] },
];

const SLABS: [XZ[], XZ[]][] = [
  [[[W0, 1808.0], [1169.4, 1809.6], [1169.4, 1814.8], [1171.8, 1816.2]], [[W1, 1808.0], [1176.6, 1809.0], [1176.6, 1813.3], [1172.0, 1816.2]]],
  [[[1190.9, 1808.0], [1190.9, 1825.0], [1192.9, 1826.0]], [[1193.4, 1808.0], [1197.6, 1809.0], [1199.6, 1811.6], [1199.0, 1816.5], [1198.8, 1819.6], [1197.6, 1821.4], [1194.8, 1826.0]]],
];

const BEDS: Strip[] = [
  { at: [[[1152.4, 1814.2], [1154.8, 1814.2]], [[1152.4, 1822.05], [1154.8, 1822.05]]] },
  { at: [[[1152.4, 1823.95], [1154.8, 1823.95]], [[1152.6, 1829.0], [1154.8, 1829.1]], [[1154.0, 1830.6], [1155.0, 1829.1]], [[1166.0, 1830.6], [1166.0, 1828.8]], [[1169.0, 1830.8], [1170.0, 1828.7]], [[1171.0, 1831.2], [1171.1, 1831.1]]] },
];

const dist = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lift = (k: MassSite) => (k.lod ? 0.06 : 0);
const on = (k: MassSite, x: number, z: number, h: number): P3 => [x, k.groundY(x, z) + h, z];
function skirt(k: MassSite, p: P3, r: P3, nx: number, nz: number) {
  k.m.faceTo([p, r, [r[0], r[1] - 0.35, r[2]], [p[0], p[1] - 0.35, p[2]]], nx, 0, nz);
}
const tone = (surf: Surf, i: number) => shade(surf.c, 0.975 + ((((i * 7) % 5) + 5) % 5) * 0.01);

function strip(k: MassSite, s: Strip, surf: Surf, h0: number, joints: boolean, seed: number) {
  const m = k.m, fine = k.lod === 0, step = fine ? 1.6 : 6;
  const up = (i: number) => (s.up ? s.up[i] : h0) + lift(k);
  for (let i = 0; i + 1 < s.at.length; i++) {
    const [a0, b0] = s.at[i], [a1, b1] = s.at[i + 1];
    const len = Math.max(dist(a0, a1), dist(b0, b1)), n = Math.max(1, Math.round(len / step));
    const ease = s.ease && i < 3 ? 0.25 : 0;
    const Q = (t: number, u: number, h = 0) => { const p = mix(mix(a0, a1, t), mix(b0, b1, t), u); return on(k, p[0], p[1], (ease && !u ? 0.03 + lift(k) : up(i) + (up(i + 1) - up(i)) * t) + h); };
    const mid = mix(mix(a0, b0, 0.5), mix(a1, b1, 0.5), 0.5);
    for (let j = 0; j < n; j++) {
      const t0 = j / n, t1 = (j + 1) / n;
      m.paint(surf);
      if (fine) m.col = tone(surf, seed + i * 3 + j);
      m.faceTo([Q(t0, ease), Q(t0, 1), Q(t1, 1), Q(t1, ease)], 0, 1, 0);
      if (ease) m.faceTo([Q(t0, 0), Q(t0, ease), Q(t1, ease), Q(t1, 0)], 0, 1, 0);
      if (!fine) continue;
      m.col = shade(surf.c, 0.85);
      for (const u of ease ? [1] : [0, 1]) { const p = Q(t0, u), r = Q(t1, u); skirt(k, p, r, (p[0] + r[0]) / 2 - mid[0], (p[2] + r[2]) / 2 - mid[1]); }
      if (!joints || len < 1) continue;
      const dt = 0.03 / len;
      m.paint(JOINT).faceTo([Q(t0, ease, 0.008), Q(t0, 1, 0.008), Q(t0 + dt, 1, 0.008), Q(t0 + dt, ease, 0.008)], 0, 1, 0);
    }
  }
  if (!fine) return;
  m.paint(surf); m.col = shade(surf.c, 0.85);
  const last = s.at.length - 1;
  for (const [i, o] of [[0, 1], [last, last - 1]]) {
    const [a, b] = s.at[i], [c, d] = s.at[o];
    skirt(k, on(k, a[0], a[1], up(i)), on(k, b[0], b[1], up(i)), a[0] + b[0] - c[0] - d[0], a[1] + b[1] - c[1] - d[1]);
  }
}

function xAt(l: XZ[], z: number) {
  for (let i = 0; i + 1 < l.length; i++) if (z <= l[i + 1][1]) return l[i][0] + ((l[i + 1][0] - l[i][0]) * (z - l[i][1])) / (l[i + 1][1] - l[i][1]);
  return l[l.length - 1][0];
}

function slab(k: MassSite, [L, R]: [XZ[], XZ[]]) {
  const m = k.m, fine = k.lod === 0, g = fine ? 1.8 : 5.4, h = LIE + lift(k), j = 0.03;
  const z0 = L[0][1], z1 = L[L.length - 1][1];
  const cuts = [...L, ...R].map((p) => p[1]);
  for (let z = Math.ceil(z0 / g) * g; z < z1; z += g) cuts.push(z);
  const zs = cuts.sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.01);
  const G = (x: number, z: number, e = 0) => on(k, x, z, h + e);
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i], b = zs[i + 1], l0 = xAt(L, a), r0 = xAt(R, a), l1 = xAt(L, b), r1 = xAt(R, b);
    const row = Math.floor((a + b) / 2 / g);
    m.paint(PAVE);
    if (!fine) { m.faceTo([G(l0, a), G(r0, a), G(r1, b), G(l1, b)], 0, 1, 0); continue; }
    const cl = (x: number, l: number, r: number) => Math.min(r, Math.max(l, x));
    for (let c = Math.floor(Math.min(l0, l1) / g); c * g < Math.max(r0, r1); c++) {
      const p = c * g, q = p + g, A = cl(p, l0, r0), B = cl(q, l0, r0), C = cl(q, l1, r1), E = cl(p, l1, r1);
      if (B - A < 1e-3 && C - E < 1e-3) continue;
      m.paint(PAVE); m.col = tone(PAVE, c * 3 + row);
      m.faceTo(B - A < 1e-3 ? [G(A, a), G(C, b), G(E, b)] : C - E < 1e-3 ? [G(A, a), G(B, a), G(C, b)] : [G(A, a), G(B, a), G(C, b), G(E, b)], 0, 1, 0);
      m.paint(JOINT);
      if (Math.abs(a / g - Math.round(a / g)) < 1e-6 && B - A > 0.05) m.faceTo([G(A, a, 0.008), G(B, a, 0.008), G(B, a + j, 0.008), G(A, a + j, 0.008)], 0, 1, 0);
      if (p > Math.max(l0, l1) && p + j < Math.min(r0, r1)) m.faceTo([G(p, a, 0.008), G(p + j, a, 0.008), G(p + j, b, 0.008), G(p, b, 0.008)], 0, 1, 0);
    }
    m.paint(PAVE); m.col = shade(PAVE.c, 0.85);
    skirt(k, G(l0, a), G(l1, b), -1, 0); skirt(k, G(r0, a), G(r1, b), 1, 0);
  }
}

function grounds(k: MassSite) {
  if (k.lod === 2) return;
  STRIPS.forEach((s, i) => strip(k, s, PAVE, LIE, true, i));
  for (const q of SLABS) slab(k, q);
  BEDS.forEach((s, i) => strip(k, s, BED, 0.035, false, i));
}

const TABLES: XZ[] = [[1197.6, 1812.6], [1197.4, 1814.8]];
const WOOD: Surf = { s: SURF.wood, c: 0x8a7460 }, IRON: Surf = { s: SURF.plain, c: 0x2e3032 };
function tables(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, ux = 0.857, uz = 0.515, vx = -uz, vz = ux;
  for (const [x, z] of TABLES) {
    const y = k.groundY(x, z) + LIE;
    const T = (a: number, b: number, h: number): P3 => [x + ux * a + vx * b, y + h, z + uz * a + vz * b];
    if (k.col) { m.box(x, y - 0.2, z, 2.0, 0.96, 1.5, ux, uz); continue; }
    m.paint(WOOD);
    if (k.lod) {
      m.box(x, y + 0.7, z, 2.0, 0.06, 0.75, ux, uz);
      for (const b of [-0.62, 0.62]) { const p = T(0, b, 0.4); m.box(p[0], p[1], p[2], 2.0, 0.05, 0.26, ux, uz); }
      continue;
    }
    for (let i = -2; i <= 2; i++) { const p = T(0, i * 0.152, 0.72); m.box(p[0], p[1], p[2], 2.0, 0.045, 0.14, ux, uz, 0); }
    for (const b of [-0.69, -0.55, 0.55, 0.69]) { const p = T(0, b, 0.41); m.box(p[0], p[1], p[2], 2.0, 0.045, 0.13, ux, uz, 0); }
    m.paint(IRON);
    for (const a of [-0.7, 0.7]) {
      m.beam(T(a, -0.74, 0.38), T(a, 0.74, 0.38), 0.06);
      m.beam(T(a, -0.36, 0.69), T(a, 0.36, 0.69), 0.06);
      for (const q of [-1, 1]) m.beam(T(a, q * 0.6, -0.02), T(a, q * 0.25, 0.7), 0.06);
    }
  }
}

function wing(k: MassSite) {
  const m = k.m, y = k.detail.roof.flatY ?? k.mass.y1, top = k.top;
  if (k.lod < 2) {
    m.paint({ s: SURF.plain, c: 0xb9bab6 });
    m.sweep(k.mass.poly[0], k.lod ? [[0.05, top - 0.16], [0.05, top + 0.03], [-0.3, top + 0.03]] : [[0, top - 0.18], [0.05, top - 0.16], [0.05, top + 0.03], [-0.34, top + 0.03], [-0.34, top - 0.1]]);
    const body: Surf = { s: SURF.plain, c: 0xc2c4c2 };
    m.paint({ s: SURF.plain, c: 0x8c8e8e }).box(1170.6, y, 1825.4, 1.1, 0.15, 2.7);
    m.paint(body).box(1170.6, y + 0.15, 1825.4, 1.2, 0.85, 2.8);
    m.paint({ s: SURF.metal, c: 0xc8caca }).box(1170.9, y, 1819.8, 0.7, 0.6, 0.8);
    if (!k.lod) {
      m.paint({ s: SURF.louver, c: 0x55585a });
      for (const q of [-1, 1]) { const x = 1170.6 + q * 0.61; m.faceTo([[x, y + 0.3, 1824.2], [x, y + 0.3, 1826.6], [x, y + 0.85, 1826.6], [x, y + 0.85, 1824.2]], q, 0, 0); }
      m.paint({ s: SURF.plain, c: 0x3c3f41 });
      for (const z of [1824.7, 1826.1]) m.cyl(1170.6, y + 1.0, z, 0.4, 0.4, 0.03, 10);
    }
  }
  for (const d of k.doors) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.07, d: 0.12, color: { s: SURF.plain, c: 0x55585a } });
}

const SIGN: XZ = [1170.6, 1802.6], FACE: XZ = [-0.28, -0.96];
const INK: Surf = { s: SURF.plain, c: 0x1e1c1c };
function sign(k: MassSite) {
  const hw = 0.85, tx = FACE[1], tz = -FACE[0];
  const e = edgeAB([SIGN[0] - tx * hw, SIGN[1] - tz * hw], [SIGN[0] + tx * hw, SIGN[1] + tz * hw]);
  const g = k.groundY(SIGN[0], SIGN[1]), lo = g + 0.7, hi = g + 1.95, m = k.m;
  if (k.col) { m.ebox(e, -0.05, e.len + 0.05, g - 0.3, hi, -0.06, 0.06); return; }
  m.paint(INK);
  for (const s of [0, e.len]) m.ebox(e, s - 0.05, s + 0.05, g - 0.4, hi + 0.06, -0.05, 0.05, 1);
  m.ebox(e, 0.05, e.len - 0.05, lo, hi, -0.03, 0.03);
  if (k.lod === 2) return;
  m.paint({ s: SURF.plain, c: 0x1c3f7a }).ebox(e, 0.2, e.len - 0.1, hi - 0.24, hi - 0.1, -0.04, 0.04);
  m.paint({ s: SURF.plain, c: 0xd85a1e }).ebox(e, 0.11, 0.18, hi - 0.24, hi - 0.1, -0.04, 0.04);
  if (k.lod) return;
  for (const d of [1, -1]) k.signs.push({ text: 'Orchard Downs', lines: ['Orchard Downs', 'Community', 'Center'], p: at(e, hw, g + 1.2, d * 0.045), nx: e.nx * d, nz: e.nz * d, w: 1.56, h: 0.9, fg: 0xf2f0ea, bg: 0x1e1c1c, serif: false, lit: false });
}

export default {
  id: 'osm:way/151319469',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
    model.masses.forEach((q, i) => {
      if (q.part !== 0) return;
      const d = model.detail![i];
      d.elements = [];
      d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
    });
  },
  draw(k) {
    if (k.mass.part === 1) wing(k);
    if (k.mass.part !== 0) return;
    hips(k, false);
    spouts(k);
    const trim: Surf = { s: SURF.plain, c: 0xe6e4dc };
    for (const d of k.doors) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.09, d: 0.2, color: trim });
    D.casing(k, D.windows(k, D.outerWalls(k)), { width: 0.04, d: 0.03, closed: true, color: trim });
    k.m.paint(ROOF).cap(k.mass.poly, k.mass.y1 - 0.04);
    grounds(k);
    tables(k);
    sign(k);
  },
  collide(k) { if (k.mass.part === 0) { hips(k, true); tables(k); sign(k); } },
} satisfies Site;
