import { SURF, shade, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CX = -1484, CZ = 1894.75, R = 13.47, RISE = 3.0, SKIN = 0xa9aeb3;
const RIM: Surf = { s: SURF.metal, c: 0xa9aeb2 };
const WALK: Surf = { s: SURF.plain, c: 0x7c8286 };

function dome(k: MassSite) {
  const m = k.m, y0 = k.mass.y1, lift = k.lod === 2 ? 0.4 : 0.3;
  const H = (r: number) => y0 + RISE * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) + lift;
  const P = (r: number, a: number, up = 0): P3 => [CX + Math.cos(a) * r, H(r) + up, CZ + Math.sin(a) * r];
  let n = 0;
  const tri = (a: P3, b: P3, c: P3) => {
    n++;
    m.paint({ s: SURF.plain, c: shade(SKIN, 0.9 + (((n * 2654435761) >>> 8) % 100) / 100 * 0.18) }).faceTo([a, b, c], 0, 1, 0);
  };
  const f = [4, 4, 2][k.lod];
  for (let s = 0; s < 6; s++) {
    const a0 = (s * Math.PI) / 3;
    const V = (i: number, j: number) => P(R * Math.sin(((i / f) * Math.PI) / 2) ** 0.85, a0 + (i ? (j / i) * (Math.PI / 3) : 0));
    for (let i = 0; i < f; i++) for (let j = 0; j <= i; j++) {
      tri(V(i, j), V(i + 1, j), V(i + 1, j + 1));
      if (j < i) tri(V(i, j), V(i + 1, j + 1), V(i, j + 1));
    }
  }
  m.paint(RIM).cyl(CX, y0 - 0.3, CZ, R + 0.06, R + 0.06, 0.3 + lift, 6 * f, false);
  if (k.lod === 2) return;
  m.cyl(CX, H(0) - 0.2, CZ, 0.8, 0.7, 0.8, 10);
  const a = 3.0, ux = Math.cos(a), uz = Math.sin(a), w = 0.3;
  const Q = (r: number, s: number): P3 => { const p = P(r, a, 0.2); return [p[0] - uz * s, p[1], p[2] + ux * s]; };
  m.paint(WALK);
  for (let i = 0; i < 8; i++) {
    const r0 = Math.max(0.5, R * Math.sin((i / 8) * (Math.PI / 2))), r1 = R * Math.sin(((i + 1) / 8) * (Math.PI / 2));
    m.faceTo([Q(r0, -w), Q(r1, -w), Q(r1, w), Q(r0, w)], 0, 1, 0);
  }
}

export default { id: 'osm:way/138383870', keepCorrections: true, draw(k) { if (k.index === 0) dome(k); } } satisfies Site;
