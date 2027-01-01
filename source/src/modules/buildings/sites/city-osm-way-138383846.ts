import { SURF, shade, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CX = -1483.9, CZ = 1869.9, R = 9.0, RISE = 2.2;
const SKIN = 0xd3d7da;
const RIM: Surf = { s: SURF.metal, c: 0xa9aeb2 };
const WALK: Surf = { s: SURF.plain, c: 0x9a9fa3 };
const GEO: boolean = false;

function dome(k: MassSite) {
  const m = k.m, y0 = k.mass.y1, lift = k.lod === 2 ? 0.35 : 0.2;
  const H = (r: number) => y0 + RISE * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) + lift;
  const P = (r: number, a: number, up = 0): P3 => [CX + Math.cos(a) * r, H(r) + up, CZ + Math.sin(a) * r];
  const rings = GEO ? [5, 4, 3][k.lod] : [7, 5, 3][k.lod], seg = GEO ? [24, 24, 12][k.lod] : [36, 24, 12][k.lod];
  const step = (Math.PI * 2) / seg, rad = (j: number) => R * Math.sin(((j / rings) * Math.PI) / 2);
  if (GEO) {
    let n = 0;
    const tri = (a: P3, b: P3, c: P3) => m.paint({ s: SURF.plain, c: shade(SKIN, 0.86 + (((n++ * 7919 + (n >> 2) * 31) % 17) / 17) * 0.22) }).faceTo([a, b, c], 0, 1, 0);
    const off = (j: number) => (j % 2 ? step / 2 : 0);
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const r0 = rad(j), r1 = rad(j + 1), a = i * step + off(j), b = i * step + off(j + 1);
      if (j === 0) tri(P(0, 0), P(r1, b), P(r1, b + step));
      else if (j % 2 === 0) { tri(P(r0, a), P(r1, b), P(r1, b + step)); tri(P(r0, a), P(r1, b + step), P(r0, a + step)); }
      else { tri(P(r0, a), P(r1, b), P(r0, a + step)); tri(P(r0, a + step), P(r1, b), P(r1, b + step)); }
    }
  } else {
    m.paint({ s: SURF.plain, c: SKIN });
    const base = m.nv;
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const t = ((j / rings) * Math.PI) / 2, a = i * step, [x, y, z] = P(rad(j), a);
      const h = Math.sin(t) / R, v = Math.cos(t) / RISE, l = Math.hypot(h, v);
      m.v(x, y, z, (Math.cos(a) * h) / l, v / l, (Math.sin(a) * h) / l, x, z);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i, b = a + seg + 1;
      m.q(a, a + 1, b + 1, b);
    }
  }
  m.paint(RIM).cyl(CX, y0 - 0.3, CZ, R + 0.06, R + 0.06, 0.3 + lift, seg, false);
  if (k.lod === 2) return;
  m.cyl(CX, H(0) - 0.2, CZ, GEO ? 0.8 : 0.55, GEO ? 0.7 : 0.45, 0.8, 10);
  const a = 2.25, ux = Math.cos(a), uz = Math.sin(a), w = GEO ? 0.3 : 0.35;
  const Q = (r: number, s: number): P3 => { const p = P(r, a, 0.25); return [p[0] - uz * s, p[1], p[2] + ux * s]; };
  m.paint(WALK);
  for (let i = 0; i < 8; i++) {
    const r0 = rad(i / 8 * rings) + (i ? 0 : 0.5), r1 = rad(((i + 1) / 8) * rings);
    m.faceTo([Q(r0, -w), Q(r1, -w), Q(r1, w), Q(r0, w)], 0, 1, 0);
  }
}

export default { id: 'osm:way/138383846', keepCorrections: true, draw(k) { if (k.index === 0) dome(k); } } satisfies Site;
