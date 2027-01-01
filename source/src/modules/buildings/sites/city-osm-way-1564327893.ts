import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CX = -307.6, CZ = 1635.7, R = 3.0;
const RIM: Surf = { s: SURF.plain, c: 0xe4e6e6 };
const GALV: Surf = { s: SURF.metal, c: 0xa9aeb2 };
const DARK: Surf = { s: SURF.metal, c: 0x6d7278 };

function chute(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, top = k.top, x = CX + R;
  const n = [24, 16, 12][k.lod];
  m.paint(RIM).cyl(CX, top - 0.75, CZ, R + 0.06, R + 0.06, 0.75, n, false);
  const lo = y0 + 2.4, hi = top - 0.1, w = 0.42, d = 0.62;
  m.paint(GALV);
  if (k.lod > 1) { m.box(x + 0.25, lo, CZ, 0.7, hi - lo, 0.8, 1, 0, 3); return; }
  const ring: [number, number][] = k.lod ? [[-0.15, -w], [d * 0.6, -w], [d, 0], [d * 0.6, w], [-0.15, w]] : [[-0.15, -w], [0.25, -w], [0.48, -0.3], [d, -0.12], [d, 0.12], [0.48, 0.3], [0.25, w], [-0.15, w]];
  const P = (i: number, y: number, g = 0): P3 => [x + ring[i][0] * (1 + g), y, CZ + ring[i][1] * (1 + g)];
  const trunk = (a: number, b: number, g: number) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const dx = ring[i + 1][0] - ring[i][0], dz = ring[i + 1][1] - ring[i][1];
      m.faceTo([P(i, a, g), P(i + 1, a, g), P(i + 1, b, g), P(i, b, g)], dz, 0, -dx);
    }
  };
  trunk(lo, hi, 0);
  m.faceTo(ring.map((_, i) => P(i, hi)), 0, 1, 0);
  m.paint(DARK).faceTo(ring.map((_, i) => P(i, lo)), 0, -1, 0);
  if (k.lod === 0) for (let y = lo + 1.4; y < hi - 0.5; y += 1.4) trunk(y, y + 0.07, 0.04);
  const lz = CZ + 0.85, lx = x + 0.12;
  m.paint(GALV);
  for (const s of [-0.22, 0.22]) {
    m.box(lx, y0 + 2.0, lz + s, 0.06, hi - y0 - 1.4, 0.06, 1, 0, 3);
    if (k.lod === 0) for (let y = y0 + 3; y < hi; y += 3) m.box(lx - 0.2, y, lz + s, 0.4, 0.05, 0.05, 1, 0, 3);
  }
  if (k.lod === 0) for (let y = y0 + 2.2; y < hi + 0.5; y += 0.4) m.box(lx, y, lz, 0.04, 0.04, 0.44, 1, 0, 3);
}

export default {
  id: 'osm:way/1564327893',
  keepCorrections: true,
  draw(k) { if (k.index === 0) chute(k); },
} satisfies Site;
