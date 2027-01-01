import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const ROOF: Surf = { s: SURF.seam, c: 0x62656a };
const RIM: Surf = { s: SURF.plain, c: 0x55585c };
const WALL: Surf = { s: SURF.siding, c: 0x9fa1a1 };
const STONE: Surf = { s: SURF.block_split, c: 0xa99f8e };
const FRAME: Surf = { s: SURF.plain, c: 0x26282b };
const GLASS: Surf = { s: SURF.glass, c: 0x3b4650 };
const CLOTH = 0xe07a62;

const FRONT = edgeAB([-1453.1, 905.6], [-1456.7, 931.1]);
const MID = 12.67;

const seg = (u: number) => (Math.sqrt(Math.max(0, 1.45 ** 2 - u * u)) - Math.sqrt(1.45 ** 2 - 1)) / (1.45 - Math.sqrt(1.45 ** 2 - 1));

function arch(k: MassSite, half: number, y: number, rise: number, front: number, back: number) {
  const { m, lod } = k, e = FRONT, n = lod === 0 ? 14 : lod === 1 ? 8 : 5, over = 0.4, t = 0.2;
  const curve = (u: number, h: number, r: number) => y + r * seg(u / h);
  const P = (u: number, v: number, o: number): P3 => at(e, MID + u, v, o);
  const inner: P3[] = [];
  for (let i = 0; i <= n; i++) { const u = -half + (2 * half * i) / n; inner.push(P(u, curve(u, half, rise), front)); }
  m.paint(WALL).faceTo(inner, e.nx, 0, e.nz);
  m.wall(e, MID - half, MID + half, y - 0.3, y + 0.02, 0, 0, front + 0.03);
  const H = half + over, R = rise + t, o1 = front + 0.3;
  const out = (i: number): [number, number] => { const u = -H + (2 * H * i) / n; return [u, curve(u, H, R)]; };
  const low = (i: number): [number, number] => { const [u, v] = out(i); return [u, v - t]; };
  for (let i = 0; i < n; i++) {
    const [a, ya] = out(i), [b, yb] = out(i + 1), [c, yc] = low(i), [d, yd] = low(i + 1);
    const dx = e.tx * (ya - yb), dz = e.tz * (ya - yb), dy = b - a;
    m.paint(ROOF).faceTo([P(a, ya, o1), P(b, yb, o1), P(b, yb, back), P(a, ya, back)], dx, dy, dz);
    m.paint(RIM).faceTo([P(a, ya, o1), P(b, yb, o1), P(d, yd, o1), P(c, yc, o1)], e.nx, 0, e.nz);
    if (lod < 2) m.faceTo([P(c, yc, o1), P(d, yd, o1), P(d, yd, back), P(c, yc, back)], -dx, -dy, -dz);
  }
}

function transom(k: MassSite, half: number, y: number, side: number, rise: number, o: number) {
  const { m } = k, e = FRONT, n = k.lod === 0 ? 8 : 4;
  const top = (u: number) => y + side + rise * seg(u / half);
  const fill = (g: number, d: number, surf: Surf) => {
    const h = half - g, pts: P3[] = [at(e, MID - h, y + g, d), at(e, MID + h, y + g, d)];
    for (let i = 0; i <= n; i++) { const u = h - (2 * h * i) / n; pts.push(at(e, MID + u, top(u) - g, d)); }
    m.paint(surf).faceTo(pts, e.nx, 0, e.nz);
  };
  fill(0, o + 0.02, FRAME);
  fill(0.07, o + 0.04, GLASS);
  for (const u of [-half * 0.4, half * 0.4]) m.paint(FRAME).wall(e, MID + u - 0.035, MID + u + 0.035, y + 0.05, top(u) - 0.05, 0, 0, o + 0.06);
}

function awning(k: MassSite, e: Edge, c: number, y: number) {
  const { m } = k, a = c - 1.35, b = c + 1.35, d = 1.0, top = y + 3.25, lip = y + 2.45, hem = y + 2.2;
  const slope = [at(e, a, top, 0), at(e, b, top, 0), at(e, b, lip, d), at(e, a, lip, d)];
  m.paint({ s: SURF.plain, c: CLOTH }).faceTo(slope, e.nx, 1, e.nz);
  m.wall(e, a, b, hem, lip, 0, 0, d);
  if (k.lod === 2) return;
  for (const [s, g] of [[a, -1], [b, 1]]) m.paint({ s: SURF.plain, c: shade(CLOTH, 0.85) }).faceTo([at(e, s, top, 0), at(e, s, lip, d), at(e, s, hem, d), at(e, s, hem, 0)], e.tx * g, 0, e.tz * g);
  m.paint({ s: SURF.plain, c: shade(CLOTH, 0.6) }).faceTo(slope, -e.nx, -1, -e.nz);
  m.faceTo([at(e, a, hem, d), at(e, b, hem, d), at(e, b, lip, d), at(e, a, lip, d)], -e.nx, 0, -e.nz);
}

function plinth(k: MassSite, y: number) {
  k.m.paint(STONE).ebox(FRONT, 0, 10.3, y - 0.5, y + 1.05, 0, 0.06);
}

export default {
  id: 'osm:way/1092763245',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const y = k.mass.y0;
    arch(k, 2.37, y + 3.05, 0.8, 2.15, 0);
    arch(k, 2.1, y + 5.2, 0.75, 1.0, -0.2);
    if (k.lod < 2) { transom(k, 2.15, y + 2.92, 0.12, 0.62, 2.18); transom(k, 1.35, y + 4.95, 0.38, 0.3, 1.03); }
    if (k.lod < 2) plinth(k, y);
    for (const c of [4.0, 8.05]) awning(k, FRONT, c, y);
  },
} satisfies Site;
