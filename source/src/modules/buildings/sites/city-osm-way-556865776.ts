import { SURF, at, edgeAB, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const X0 = 576.3, XM = 609.5, X1 = 619.0, Z0 = -536.3, Z1 = -528.3, H = 7.2, RISE = 1.1, H2 = 6.0, RISE2 = 1.0;
const ACS: [string, number, number][] = [["S",582.25,0.3],["S",582.25,2.7],["S",582.25,5.1],["N",582.25,0.3],["N",582.25,2.7],["N",582.25,5.1],["S",588.85,0.3],["S",588.85,2.7],["S",588.85,5.1],["S",598.65,0.3],["S",598.65,2.7],["S",598.65,5.1],["N",598.65,0.3],["N",598.65,2.7],["N",598.65,5.1],["S",605.25,0.3],["S",605.25,2.7],["S",605.25,5.1],["S",612.8,0.9],["S",612.8,3.3]];
const BLOCKS: number[] = [584.7,601.1];


const sf = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BROWN = sf(0x7a5040, SURF.metal), AC = sf(0xd8d6cf, SURF.metal), GRILLE = sf(0x8e8f8c, SURF.louver), MORTAR = sf(0x8e968f), BLOCK = sf(0x58766c, SURF.glass), BLOCK2 = sf(0x68867a, SURF.glass);
const S = edgeAB([X0, Z1], [X1, Z1]), N = edgeAB([X1, Z0], [X0, Z0]), W = edgeAB([X0, Z0], [X0, Z1]);
const on = (side: string, x: number): [Edge, number] => (side === 'S' ? [S, x - X0] : [N, X1 - x]);
const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);

function glassBlock(k: MassSite, base: number, x: number) {
  const m = k.m, c = x - X0, cols = 6, rows = 11, u = 0.2, a = c - (cols * u) / 2, y = base + 3.0;
  m.paint(k.lod ? BLOCK : MORTAR); front(m, S, a - 0.03, a + cols * u + 0.03, y - 0.03, y + rows * u + 0.03, 0.02);
  if (k.lod) return;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    m.paint((i * 7 + j * 3) % 5 === 0 ? BLOCK2 : BLOCK);
    front(m, S, a + i * u + 0.015, a + (i + 1) * u - 0.015, y + j * u + 0.015, y + (j + 1) * u - 0.015, 0.035);
  }
}

function spout(k: MassSite, e: Edge, s: number, top: number) {
  const [x, , z] = at(e, s, 0, 0.1);
  k.m.paint(BROWN).relief(e, s - 0.05, s + 0.05, k.groundY(x, z) - 0.1, top, 0.1);
}

function bed(k: MassSite, e: Edge, a: number, b: number, d: number) {
  const n = Math.ceil((b - a) / (k.lod ? 8 : 3));
  const P = (s: number, o: number): P3 => { const [x, , z] = at(e, s, 0, o); return [x, k.groundY(x, z) + 0.06, z]; };
  k.m.paint(sf(0xa8a296, SURF.gravel));
  for (let i = 0; i < n; i++) { const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n; k.m.faceTo([P(s0, 0), P(s1, 0), P(s1, d), P(s0, d)], 0, 1, 0); }
}

export default {
  id: 'osm:way/556865776',
  draw(k: MassSite) {
    const m = k.m, base = k.model.base;
    if (k.mass.part === 0) {
      for (const x of BLOCKS) glassBlock(k, base, x);
      if (k.lod === 2) return;
      for (const [side, x, y] of ACS) {
        const [e, s] = on(side, x), d = side === 'S' ? 1 : -1, a = Math.min(s - d * 0.35, s + d * 0.2), b = a + 0.55, lo = base + y + 0.05;
        m.paint(AC).relief(e, a, b, lo, lo + 0.36, 0.38);
        if (k.lod === 0) { m.paint(GRILLE); front(m, e, a + 0.05, b - 0.05, lo + 0.05, lo + 0.31, 0.39); }
      }
      for (const x of [X0 + 16.6]) { spout(k, S, x - X0, base + H); spout(k, N, X1 - x, base + H); }
      bed(k, W, -0.6, W.len + 0.6, 1.0);
      for (const x of BLOCKS) {
        const c = x - X0, g = k.groundY(x, Z1 + 0.4);
        m.paint(sf(0xbdb6aa, SURF.concrete)).relief(S, c - 0.9, c + 0.9, g - 0.3, Math.max(g + 0.1, base + 0.04), 0.75);
        if (k.lod === 0) {
          m.paint(sf(0xb4b8ba, SURF.metal));
          m.relief(S, c - 0.62, c - 0.54, base, base + 2.2, 0.06); m.relief(S, c + 0.54, c + 0.62, base, base + 2.2, 0.06); m.relief(S, c - 0.62, c + 0.62, base + 2.14, base + 2.24, 0.07);
        }
      }
      m.paint(BROWN).relief(W, 0, W.len, base + 0.25, base + 0.45, 0.05);
      m.paint(sf(0x9a9a96, SURF.metal));
      for (const u of [4, 14, 20, 30]) m.cyl(X0 + u, base + H + RISE - 0.15, (Z0 + Z1) / 2, 0.2, 0.16, 0.55, 8);
    } else if (k.mass.part === 1 && k.lod < 2) {
      m.paint(sf(0xa9aaa6, SURF.metal));
      for (const u of [2.6, 5.2]) for (const v of [2.6, 5.6]) m.box(XM + u, base + H2 + RISE2 * (1 - u / (X1 - XM)) - 0.1, Z0 + v, 0.5, 0.45, 0.5);
    }
  },
} satisfies Site;
