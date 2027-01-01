import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const BAYS: [number, number, number, number][] = [[-1382.8, -1372.8, 1410.8, 1419.6], [-1382.5, -1373.5, 1375.8, 1389.2]];
const SCRAP = [0x8a6a48, 0xb8b2a6, 0x6e5a48, 0x9a4a3c, 0x5d6f80, 0xc9c4b8];

function floor(k: MassSite, x0: number, x1: number, z0: number, z1: number) {
  const n = k.lod === 0 ? 4 : 2, P = (i: number, j: number): P3 => {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * j) / n;
    return [x, k.groundY(x, z) + 0.08, z];
  };
  k.m.paint({ s: SURF.concrete, c: 0x6f6e6a });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function heap(k: MassSite, x0: number, wall: number, dir: number) {
  const { m } = k, len = 6, n = k.lod === 0 ? 8 : 4, g = k.groundY(x0 + 3, wall + dir);
  const H = (i: number) => (i === n ? 0 : 2.2 * (1 - i / n) + 0.3 * Math.sin(i * 2.4));
  const W = (i: number) => 0.6 + 2.2 * (1 - i / n);
  for (let i = 0; i < n; i++) {
    const a = x0 + (len * i) / n, b = x0 + (len * (i + 1)) / n;
    m.paint({ s: SURF.gravel, c: 0x7a6c5c }).faceTo([[a, g + H(i), wall], [b, g + H(i + 1), wall], [b, g, wall + dir * W(i + 1)], [a, g, wall + dir * W(i)]], 0, 1, dir);
    if (k.lod > 0) continue;
    for (let j = 0; j < 4; j++) {
      const t = (j + 0.5) / 4, x = a + (b - a) * ((j * 0.37 + i * 0.61) % 1), f = (x - a) / (b - a);
      const h = H(i) + (H(i + 1) - H(i)) * f, w = W(i) + (W(i + 1) - W(i)) * f, r = i * 1.3 + j;
      m.paint({ s: SURF.plain, c: SCRAP[(i * 4 + j * 5) % SCRAP.length] }).box(x, g + h * (1 - t) - 0.08, wall + dir * w * t, 0.45, 0.16, 0.32, Math.cos(r), Math.sin(r));
    }
  }
}

export default {
  id: 'osm:way/563118942',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    for (const [x0, x1, z0, z1] of BAYS) {
      floor(k, x0, x1 + 4, z0, z1);
      if (k.lod < 2) { heap(k, x0 + 0.3, z0, 1); heap(k, x0 + 0.3, z1, -1); }
    }
  },
} satisfies Site;
