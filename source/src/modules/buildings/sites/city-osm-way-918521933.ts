import { SURF, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xd8d1c1 };
const JOINT: Surf = { s: SURF.plain, c: shade(0xd8d1c1, 0.72) };
const DARK: Surf = { s: SURF.metal, c: 0x3a3c3f };
const LAMP: Surf = { s: SURF.lamp, c: 0xd8c8a8 };

function stone(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, rows: number, fine: boolean) {
  m.paint(STONE).relief(e, s0, s1, y0, y1, d, !fine);
  if (!fine) return;
  const h = (y1 - y0) / rows, n = Math.max(1, Math.round((s1 - s0) / 0.9)), w = (s1 - s0) / n;
  m.paint(JOINT);
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * h;
    if (i) m.wall(e, s0, s1, y - 0.012, y + 0.012, 0, 0, d + 0.008);
    for (let j = 0; j <= n; j++) {
      const s = s0 + (j + (i % 2) * 0.5) * w;
      if (s > s0 + 0.1 && s < s1 - 0.1) m.wall(e, s - 0.012, s + 0.012, y, y + h, 0, 0, d + 0.008);
    }
  }
}

function draw(k: MassSite) {
  if (k.index !== 0 || k.lod === 2) return;
  const m = k.m, y0 = k.mass.y0, top = k.top, fine = k.lod === 0;
  for (const d of k.doors) {
    const e = d.wall.e, c = d.s, a = Math.max(c - 2.1, ...d.wall.taken.map((t) => t[1] + 0.02)), b = c + 2.1, o = 1.5;
    const band = y0 + 4.7;
    stone(m, e, a, c - o, y0 - 0.3, band, 0.1, 10, fine);
    stone(m, e, c + o, b, y0 - 0.3, band, 0.1, 10, fine);
    stone(m, e, c - o, c + o, y0 + 2.7, band, 0.1, 4, fine);
    stone(m, e, b, e.len, y0 - 0.3, y0 + 0.82, 0.07, 2, fine);
    stone(m, e, a, e.len, band, top - 0.1, 0.1, 2, fine);
    m.paint(STONE);
    m.relief(e, b, e.len, y0 + 0.82, y0 + 0.95, 0.13);
    m.relief(e, c - o, c + o, y0 + 4.35, y0 + 4.47, 0.16);
    const wc = b + 2.3;
    m.relief(e, wc - 1.6, wc + 1.6, y0 + 3.17, y0 + 3.37, 0.1);
    m.paint(DARK);
    m.relief(e, a, e.len, top - 0.1, top + 0.03, 0.14);
    for (const s of [-1, 1]) {
      const p = c + s * 1.2;
      m.paint({ s: SURF.glass, c: 0x2a3034 }).relief(e, p - 0.3, p + 0.3, y0, y0 + 2.45, 0.04);
      m.paint(DARK).relief(e, p - 0.3, p + 0.3, y0 + 2.45, y0 + 2.7, 0.06);
    }
    if (fine) for (const s of [-1, 1]) m.paint(LAMP).ebox(e, c + s * 1.8 - 0.1, c + s * 1.8 + 0.1, y0 + 2.2, y0 + 2.55, 0.1, 0.22);
  }
}

export default { id: 'osm:way/918521933', keepCorrections: true, draw } satisfies Site;
