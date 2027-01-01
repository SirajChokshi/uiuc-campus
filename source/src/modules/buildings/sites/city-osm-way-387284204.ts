import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const RED = { s: SURF.plain, c: 0x9a3b36 };
const BRICK = { s: SURF.brick, c: 0xb8735c };
const CONC = { s: SURF.concrete, c: 0xb8b2a6 };
const DECK = { s: SURF.concrete, c: 0x8f8a82 };
const ROOF = { s: SURF.shingle, c: 0x6f635a };
const SOFFIT = { s: SURF.plain, c: 0xcfc3a4 };

const X0 = 857.2, XW = 859.2, XE = 863.8, Z0 = 238.4, ZW = 240.8, Z1 = 245.2;
const S0 = 862.0, S1 = 863.6;
const POSTS: [number, number][] = [[861.7, 238.7], [859.7, 238.7], [857.5, 238.7], [857.5, 241.8], [857.5, 244.9]];

function B(k: MassSite, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, open = 1) {
  k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
}

function levels(k: MassSite) {
  const d = k.doors[0];
  const g = d ? d.ground : k.groundY(863, 240);
  return { g, f: g + (d ? d.rise : 0.5), top: k.model.base + 3.0 };
}

function solid(k: MassSite) {
  const { g, f } = levels(k), lo = g - 0.6;
  k.m.paint(DECK);
  B(k, X0, XE, Z0, ZW, lo, f);
  B(k, X0, XW, ZW, Z1, lo, f);
  k.m.paint(CONC);
  const n = 3;
  for (let i = 1; i < n; i++) B(k, S0, S1, Z0 - 0.32 * i, Z0 - 0.32 * (i - 1), lo, f - ((f - g) * i) / n);
  k.m.paint(BRICK);
  for (const [x, z] of POSTS) B(k, x - 0.3, x + 0.3, z - 0.3, z + 0.3, lo, f + 0.75);
}

function taper(k: MassSite, cx: number, z0: number, z1: number, w0: number, w1: number, y0: number, y1: number) {
  const m = k.m;
  const a: P3 = [cx - w0, y0, z0], b: P3 = [cx + w0, y0, z0], c: P3 = [cx + w1, y1, z0], d: P3 = [cx - w1, y1, z0];
  const A: P3 = [cx - w0, y0, z1], Bb: P3 = [cx + w0, y0, z1], C: P3 = [cx + w1, y1, z1], D: P3 = [cx - w1, y1, z1];
  m.faceTo([a, b, c, d], 0, 0, -1);
  m.faceTo([A, Bb, C, D], 0, 0, 1);
  m.faceTo([a, A, D, d], -1, 0.2, 0);
  m.faceTo([b, Bb, C, c], 1, 0.2, 0);
}

export default {
  id: 'osm:way/387284204',
  keepCorrections: true,
  collide(k) {
    if (k.index !== 0) return;
    solid(k);
    const { f, top } = levels(k);
    for (const [x, z] of POSTS) B(k, x - 0.1, x + 0.1, z - 0.1, z + 0.1, f + 0.75, top);
    B(k, 865.5, 867.1, 238.2, 238.8, k.model.base - 0.5, k.model.base + 3);
  },
  draw(k) {
    if (k.index !== 0) return;
    const m = k.m, base = k.model.base, { g, f, top } = levels(k);
    m.paint(BRICK);
    const cx = 866.3;
    if (k.lod === 2) B(k, cx - 0.7, cx + 0.7, 238.3, 239.6, base - 0.6, base + 6.7);
    else {
      taper(k, cx, 238.2, 239.6, 1.0, 0.85, base - 0.6, base + 1.6);
      taper(k, cx, 238.3, 239.6, 0.85, 0.65, base + 1.6, base + 2.5);
      B(k, cx - 0.65, cx + 0.65, 238.35, 239.6, base + 2.5, base + 6.7);
    }
    if (k.lod < 2) { m.paint(CONC); B(k, cx - 0.72, cx + 0.72, 238.29, 239.66, base + 6.7, base + 6.82, 0); }
    const e = top + 0.25, hi = base + 4.3, ox = X0 - 0.4, oz = Z0 - 0.4, ix = XW + 1.3, iz = ZW + 1.3, RX = XE;
    m.paint(ROOF);
    m.faceTo([[ox, e, oz], [RX, e, oz], [RX, hi, iz], [ix, hi, iz]], 0, 1, -0.3);
    m.faceTo([[ox, e, oz], [ix, hi, iz], [ix, hi, Z1 + 0.3], [ox, e, Z1 + 0.3]], -0.3, 1, 0);
    m.paint(SOFFIT);
    m.faceTo([[ox, e, oz], [XE, e, oz], [XE, e, ZW], [ox, e, ZW]], 0, -1, 0);
    m.faceTo([[ox, e, ZW], [XW, e, ZW], [XW, e, Z1 + 0.3], [ox, e, Z1 + 0.3]], 0, -1, 0);
    m.paint(RED);
    m.faceTo([[ox, e, Z1 + 0.3], [ix, hi, Z1 + 0.3], [ix, e, Z1 + 0.3]], 0, 0, 1);
    m.faceTo([[RX, e, oz], [RX, hi, iz], [RX, e, iz]], 1, 0, 0);
    if (k.lod === 2) {
      m.paint(DECK); B(k, X0, XE, Z0, ZW, g - 0.5, f);
      return;
    }
    solid(k);
    m.paint(RED);
    B(k, ox, RX, oz - 0.02, oz + 0.06, e - 0.18, e + 0.02, 0);
    B(k, ox - 0.02, ox + 0.06, oz, Z1 + 0.3, e - 0.18, e + 0.02, 0);
    B(k, 857.4, XE, 238.6, 238.8, top, e, 2);
    B(k, 857.4, 857.6, 238.8, Z1, top, e, 2);
    for (const [x, z] of POSTS) {
      m.paint(RED); B(k, x - 0.11, x + 0.11, z - 0.11, z + 0.11, f + 0.83, top, 3);
      m.paint(CONC); B(k, x - 0.35, x + 0.35, z - 0.35, z + 0.35, f + 0.75, f + 0.83, 0);
    }
    m.paint(RED);
    B(k, 857.5, 861.7, 238.62, 238.78, f + 0.6, f + 0.7, 0);
    B(k, 857.42, 857.58, 238.7, 244.9, f + 0.6, f + 0.7, 0);
    m.paint(BRICK);
    B(k, S1, S1 + 0.3, Z0 - 0.7, Z0 + 0.2, g - 0.6, f + 0.3);
    B(k, S0 - 0.4, S0, Z0 - 0.7, Z0, g - 0.6, f + 0.3);
    m.paint(RED);
    const z = ZW - 0.05, y = base + 3.5, run = 4.8, rise = 3.3, mid = 864.0;
    const half = (h: number) => run * (1 - h / rise);
    const bar = (x0: number, x1: number, h0: number, h1: number) => B(k, x0, x1, z - 0.03, z + 0.05, y + h0, y + h1, 0);
    bar(mid - half(2.1), mid + half(2.1), 2.0, 2.1);
    bar(mid - 0.06, mid + 0.06, 2.1, 3.2);
    if (k.lod === 0) for (const [x, zz, yy] of [[859.3, ZW, y], [863.9, 238.8, y], [868.7, 238.8, y]] as P3[]) {
      m.beam([x, yy - 0.1, zz], [x, yy - 0.1, zz - 0.5], 0.1);
      m.beam([x, yy - 0.6, zz], [x, yy - 0.12, zz - 0.45], 0.09);
    }
  },
} satisfies Site;
