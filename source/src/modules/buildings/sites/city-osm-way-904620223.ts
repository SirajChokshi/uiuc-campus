
import { SURF, pt2, type Detail, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CELL: Surf = { s: SURF.solar, c: 0x414752 };
const FRAME: Surf = { s: SURF.plain, c: 0x6f747a };
const EDGE: Surf = { s: SURF.plain, c: 0x3a3d42 };
const CAP: Surf = { s: SURF.concrete, c: 0x857f76 };
const FLUE: Surf = { s: SURF.plain, c: 0x2a2624 };
const PAVE: Surf = { s: SURF.concrete, c: 0xa9a59b };
const SCORE: Surf = { s: SURF.concrete, c: 0x7c786f };

const WX = 705.6, EX = 712.4, NZ = 870.6, SZ = 885.4, RIDGE = 709;
const GX = 706.6, GZ = 890.6, GRIDGE = 709.5;
const CX = 704, CZ = 878.6, CRIDGE = 882;

type Lay = (u: number, v: number, lift: number) => P3;

function array(k: MassSite, lay: Lay, len: number, dep: number, cols: number, rows: number) {
  const { m, lod } = k, lift = lod ? 0.1 : 0.07;
  const quad = (u0: number, u1: number, v0: number, v1: number, h: number) => m.faceTo([lay(u0, v0, h), lay(u1, v0, h), lay(u1, v1, h), lay(u0, v1, h)], 0, 1, 0);
  if (lod) { m.paint(CELL); quad(0, len, 0, dep, lift); return; }
  m.paint(FRAME); quad(0, len, 0, dep, lift);
  m.paint(EDGE);
  const ring: [number, number][] = [[0, 0], [len, 0], [len, dep], [0, dep]], mid = lay(len / 2, dep / 2, 0);
  ring.forEach(([u, v], i) => {
    const [u2, v2] = ring[(i + 1) % 4], a = lay(u, v, lift), b = lay(u2, v2, lift);
    m.faceTo([a, b, lay(u2, v2, -0.02), lay(u, v, -0.02)], (a[0] + b[0]) / 2 - mid[0], 0, (a[2] + b[2]) / 2 - mid[2]);
  });
  m.paint(CELL);
  const g = 0.025, du = len / cols, dv = dep / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) quad(i * du + g, (i + 1) * du - g, j * dv + g, (j + 1) * dv - g, lift + 0.012);
}

function valley(k: MassSite, x0: number, z0: number, z1: number, eave: number, top: number, roof: Surf) {
  const zc = (z0 + z1) / 2, B = k.model.base;
  for (const z of [z0, z1]) k.m.paint(roof).faceTo([[x0, B + eave, z], [RIDGE, B + eave, z], [RIDGE, B + top, zc], [x0, B + top, zc]], 0, 1, z - zc);
}

function chimney(k: MassSite, x: number, z: number, sx: number, sz: number, top: number, wall: Surf) {
  const { m, lod } = k, B = k.model.base, y0 = B + 5.8, y1 = B + top;
  m.paint(wall).box(x, y0, z, sx, y1 - y0, sz);
  if (lod) return;
  m.paint(CAP).box(x, y1, z, sx + 0.12, 0.1, sz + 0.12, 1, 0, 0);
  m.paint(FLUE).box(x, y1 + 0.1, z, sx * 0.45, 0.22, sz * 0.45);
}

const walk = (z: number) => 697.8 + (z - 861.4) / 72.5 + 0.75;

function path(k: MassSite, z: number) {
  if (k.lod > 1) return;
  const n = k.lod ? 1 : 4, x0 = walk(z), x1 = WX - 1.5, lift = k.lod ? 0.08 : 0.04;
  const P = (i: number, dz: number): P3 => { const x = x0 + ((x1 - x0) * i) / n; return [x, k.groundY(x, z + dz) + lift, z + dz]; };
  k.m.paint(PAVE);
  for (let i = 0; i < n; i++) k.m.faceTo([P(i, -0.6), P(i + 1, -0.6), P(i + 1, 0.6), P(i, 0.6)], 0, 1, 0);
}

function drive(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, near = k.lod === 0, z0 = SZ + 0.5, z1 = GZ + 0.9, x1 = GX;
  const nx = near ? 4 : 2, nz = near ? 3 : 1, lift = near ? 0.04 : 0.08;
  const P = (u: number, v: number): P3 => { const z = z0 + (z1 - z0) * v, x0 = walk(z), x = x0 + (x1 - x0) * u; return [x, k.groundY(x, z) + lift, z]; };
  const cell = (u0: number, u1: number, v0: number, v1: number) => m.faceTo([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], 0, 1, 0);
  const edge = (p: P3, q: P3, dx: number, dz: number) => m.faceTo([p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], dx, 0, dz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const u0 = i / nx, u1 = (i + 1) / nx, v0 = j / nz, v1 = (j + 1) / nz, du = near && i ? 0.005 : 0, dv = near && j ? 0.006 : 0;
    m.paint(PAVE); cell(u0 + du, u1, v0 + dv, v1);
    if (!near) continue;
    if (!i) edge(P(0, v0), P(0, v1), -1, 0);
    if (!j) edge(P(u0, 0), P(u1, 0), 0, -1);
    if (j === nz - 1) edge(P(u0, 1), P(u1, 1), 0, 1);
    m.paint(SCORE);
    if (du) cell(u0, u0 + du, v0, v1);
    if (dv) cell(u0 + du, u1, v0, v0 + dv);
  }
}

function onSlope(k: MassSite, axis: 'x' | 'z', lo: number, hi: number, a: number, b: number, y: (c: number) => number, cols: number, rows: number) {
  const B = k.model.base;
  array(k, (u, v, h) => {
    const c = lo + ((hi - lo) * v) / Math.abs(hi - lo);
    return axis === 'z' ? [c, B + y(c) + h, a + u] : [a + u, B + y(c) + h, c];
  }, b - a, Math.abs(hi - lo), cols, rows);
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  const st = k.detail.style;
  valley(k, WX, CZ, SZ, 3.3, 7.0, st.roof);
  valley(k, EX, 873.8, 880.6, 3.0, 6.6, st.roof);
  chimney(k, RIDGE, NZ + 0.5, 1.0, 0.75, 8.7, st.wall);
  chimney(k, RIDGE - 0.3, SZ - 0.55, 0.75, 0.7, 8.3, st.wall);
  drive(k);
  for (const o of k.doors) if (o.main) path(k, pt2(o.wall.e, o.s)[1]);
  if (k.lod > 1) return;
  const main = (x: number) => 7.5 - (Math.abs(x - RIDGE) * 4.2) / (RIDGE - WX);
  const cross = (z: number) => 7.0 - (Math.abs(z - CRIDGE) * 3.7) / (CRIDGE - CZ);
  const garage = (x: number) => 6.5 - (Math.abs(x - GRIDGE) * 3.5) / (GRIDGE - GX);
  onSlope(k, 'z', WX + 0.8, WX + 2.2, 873.2, 877.4, main, 4, 1);
  onSlope(k, 'z', EX - 1.1, EX - 2.4, 872.6, 875.2, main, 3, 1);
  onSlope(k, 'z', EX - 1.1, EX - 2.4, 879.2, 885.0, main, 6, 1);
  onSlope(k, 'x', SZ - 0.7, SZ - 2.1, CX + 0.6, CX + 2.6, cross, 2, 1);
  onSlope(k, 'z', GX + 0.9, GX + 2.2, SZ + 0.4, SZ + 2.5, garage, 2, 1);
  onSlope(k, 'z', EX - 0.5, EX - 2.5, 887.3, 890.2, garage, 3, 2);
}

const clampZ = (q: P3, lo: number, hi: number): P3 => [q[0], q[1], Math.min(hi, Math.max(lo, q[2]))];

export default {
  id: 'osm:way/904620223',
  arrange(_city, model) {
    const det = (n: number): Detail | undefined => model.detail?.[model.masses.findIndex((q) => q.part === n)];
    const main = det(0), garage = det(2), cross = det(3);
    if (!main || !garage || !cross) return;
    main.roof = { ...main.roof, eaves: main.roof.eaves.map((v) => (v.rake ? v : { ...v, q: v.q.map((q) => clampZ(q, -Infinity, CZ)) })) };
    const B = model.base, ov = 0.25;
    const eaves = [...cross.roof.eaves];
    for (const [z, sg] of [[CZ, -1], [SZ, 1]]) {
      const y = B + 3.3, yo = y - (ov * 3.7) / (CRIDGE - CZ);
      eaves.push({ rake: false, q: [[CX - ov, y, z], [WX, y, z], [WX, yo, z + sg * ov], [CX - ov, yo, z + sg * ov]] });
    }
    cross.roof = { ...cross.roof, eaves };
    const ge = garage.roof.eaves.map((v) => ({ ...v, q: v.q.map((q) => clampZ(q, SZ, GZ + ov)) }));
    for (const sg of [-1, 1]) {
      const x = GRIDGE + sg * (GRIDGE - GX + ov), y = B + 3.0 - (ov * 3.5) / (GRIDGE - GX), t = B + 6.5;
      ge.push({ rake: true, q: [[x, y, GZ], [GRIDGE, t, GZ], [GRIDGE, t, GZ + ov], [x, y, GZ + ov]] });
    }
    garage.roof = { ...garage.roof, eaves: ge };
  },
  draw: build,
} satisfies Site;
