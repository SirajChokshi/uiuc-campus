
import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe6e6e2 };
const BASE: Surf = { s: SURF.concrete, c: 0x8c8c88 };
const PIER: Surf = { s: SURF.plain, c: 0x5d636a };
const CAP: Surf = { s: SURF.concrete, c: 0xa8a59e };
const IRON: Surf = { s: SURF.plain, c: 0x3a3d40 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb9b5ac };
const TIN: Surf = { s: SURF.seam, c: 0xc4c8cc };
const X0 = -1597.6, X1 = -1591.0, ZW = 1607.5, ZP = 1604.4, H = 3.4;
const PX0 = -1612.6, PX1 = -1598.2, PZ = 1605.1, PW = 1607.7, BAYS = 5;

function post(k: MassSite, x: number, dir: number) {
  const m = k.m, g = k.groundY(x, ZP), y = k.mass.y0 + H;
  if (k.col) { m.box(x, g - 0.2, ZP, 0.45, y - g + 0.2, 0.45); return; }
  const o = x - dir * 0.2, i0 = x + dir * 0.2, i1 = x + dir * 0.55, z0 = ZP - 0.18, z1 = ZP + 0.18;
  m.paint(WHITE);
  for (const [z, d] of [[z0, -1], [z1, 1]]) m.faceTo([[o, g, z], [i0, g, z], [i1, y, z], [o, y, z]], 0, 0, d);
  m.faceTo([[o, g, z0], [o, g, z1], [o, y, z1], [o, y, z0]], -dir, 0, 0);
  m.faceTo([[i0, g, z0], [i0, g, z1], [i1, y, z1], [i1, y, z0]], dir, -0.1, 0);
  if (k.lod < 2) m.paint(BASE).box(x, g - 0.2, ZP, 0.5, 0.45, 0.46);
}

function pergola(k: MassSite) {
  post(k, X0, 1); post(k, X1, -1);
  if (k.col) return;
  const m = k.m, y = k.mass.y0 + H, cx = (X0 + X1) / 2, w = X1 - X0;
  m.paint(WHITE).box(cx, y, ZP, w + 0.4, 0.45, 0.36, 1, 0, 0);
  m.box(cx, y, ZW - 0.25, w + 0.4, 0.45, 0.3, 1, 0, 0);
  const n = [11, 7, 3][k.lod], len = ZW - ZP + 0.7;
  for (let i = 0; i < n; i++) m.box(X0 + (w * i) / (n - 1), y + 0.45, ZW - 0.1 - len / 2, k.lod === 2 ? 0.3 : 0.16, 0.36, len, 1, 0, 0);
  if (k.lod) return;
  m.paint({ s: SURF.lamp, c: 0xffd9a0 });
  for (let i = 1; i < 12; i++) m.box(X0 + (w * i) / 12, y - 0.25 - 0.2 * Math.sin((Math.PI * i) / 12), ZP + 0.6, 0.08, 0.1, 0.08, 1, 0, 0);
}

function fence(k: MassSite, ax: number, az: number, bx: number, bz: number, y: number) {
  const m = k.m, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, cx = (ax + bx) / 2, cz = (az + bz) / 2;
  if (k.col) { m.box(cx, y - 0.3, cz, L, 1.4, 0.2, ux, uz); return; }
  m.paint(IRON);
  m.box(cx, y + 1.0, cz, L, 0.06, 0.06, ux, uz, 0);
  m.box(cx, y + 0.12, cz, L, 0.05, 0.05, ux, uz, 0);
  if (k.lod) { m.box(cx, y + 0.8, cz, L, 0.05, 0.05, ux, uz, 0); return; }
  m.box(cx, y + 0.85, cz, L, 0.04, 0.04, ux, uz, 0);
  const n = Math.round(L / 0.18);
  for (let i = 1; i < n; i++) m.box(ax + (ux * L * i) / n, y + 0.15, az + (uz * L * i) / n, 0.03, 0.86, 0.03, ux, uz, 3);
}

function patio(k: MassSite) {
  const m = k.m, y = Math.max(k.groundY(PX0, PZ), k.groundY(PX1, PZ), k.groundY(PX0, PW), k.groundY(PX1, PW)) + 0.08;
  if (!k.col) m.paint(PAVE).box((PX0 + PX1) / 2, y - 0.6, (PZ + PW) / 2, PX1 - PX0 + 0.4, 0.6, PW - PZ + 0.2);
  const at = (i: number) => PX0 + ((PX1 - PX0) * i) / BAYS;
  for (let i = 0; i <= BAYS; i++) {
    const x = at(i);
    m.paint(PIER).box(x, y - 0.3, PZ, 0.45, 1.5, 0.45);
    if (!k.col && !k.lod) m.paint(CAP).box(x, y + 1.2, PZ, 0.55, 0.1, 0.55, 1, 0, 0);
    if (i < BAYS) fence(k, x, PZ, at(i + 1), PZ, y);
  }
  fence(k, PX0, PZ, PX0, PW, y);
  if (k.col) return;
  m.paint(IRON);
  for (const x of [-1600.6, -1604.4, -1608.2]) {
    const z = 1606.4;
    m.cyl(x, y + 0.72, z, 0.45, 0.45, 0.04, k.lod ? 6 : 10);
    if (k.lod) continue;
    m.box(x, y, z, 0.06, 0.72, 0.06, 1, 0, 3);
    for (const d of [-0.75, 0.75]) {
      m.box(x + d, y + 0.42, z, 0.42, 0.05, 0.42, 1, 0, 0);
      m.box(x + d * 1.27, y + 0.45, z, 0.04, 0.45, 0.42);
      m.box(x + d, y, z, 0.05, 0.42, 0.05, 1, 0, 3);
    }
  }
}

function awning(k: MassSite) {
  const m = k.m, x = -1591.8, z0 = 1613.3, z1 = 1622.9, D = 1.4, y0 = k.mass.y0 + 4.05, y1 = y0 - 0.5, t = 0.06;
  const A = (o: number, y: number, z: number): P3 => [x + o, y, z];
  m.paint(TIN);
  m.faceTo([A(0, y0, z0), A(0, y0, z1), A(D, y1, z1), A(D, y1, z0)], 0.3, 1, 0);
  m.paint(WHITE);
  m.faceTo([A(0, y0 - t, z0), A(0, y0 - t, z1), A(D, y1 - t, z1), A(D, y1 - t, z0)], -0.3, -1, 0);
  m.faceTo([A(D, y1 - t, z0), A(D, y1 - t, z1), A(D, y1, z1), A(D, y1, z0)], 1, 0, 0);
  for (const [z, d] of [[z0, -1], [z1, 1]]) m.faceTo([A(0, y0, z), A(D, y1, z), A(D, y1 - t, z), A(0, y0 - t, z)], 0, 0, d);
  if (k.lod === 2) return;
  const n = k.lod ? 3 : 5, seg = k.lod ? 1 : 4;
  for (let i = 0; i <= n; i++) {
    const z = z0 + 0.3 + ((z1 - z0 - 0.6) * i) / n;
    m.paint(IRON);
    let p = A(0, y1 - 0.45, z);
    for (let j = 1; j <= seg; j++) {
      const a = (j / seg) * Math.PI / 2, o = (D - 0.15) * (1 - Math.cos(a));
      const q = A(o, y1 - 0.45 + (y0 - (0.5 * o) / D - t - (y1 - 0.45)) * Math.sin(a), z);
      m.beam(p, q, 0.05); p = q;
    }
    if (k.lod || i === 0 || i === n || i % 2 === 0) continue;
    m.paint(WHITE).beam(A(0, y0 + 0.55, z), A(0.45, y0 + 0.7, z), 0.04);
    m.cyl(x + 0.5, y0 + 0.55, z, 0.16, 0.05, 0.14, 8);
  }
}

export default {
  id: 'osm:way/617099606',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) pergola(k);
    if (k.mass.part !== 0) return;
    awning(k);
    if (k.lod < 2) patio(k);
  },
  collide(k) {
    if (k.mass.part === 1) pergola(k);
    if (k.mass.part === 0) patio(k);
  },
} satisfies Site;
