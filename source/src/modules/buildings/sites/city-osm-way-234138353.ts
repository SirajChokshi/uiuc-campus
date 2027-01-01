import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const CONC = sf(SURF.concrete, 0xb0aba0), BROWN = sf(SURF.plain, 0x4a352c), BOARD = sf(SURF.plain, 0x1f2a44), INK = sf(SURF.plain, 0xf2f0ea), LAMP = sf(SURF.lamp, 0xffe2b0), MULCH = sf(SURF.gravel, 0x6e4a36), ORANGE = sf(SURF.plain, 0xd8602a), BOLLARD = sf(SURF.plain, 0xc9a227);
const SIGN = [-915,0,-915,180,-915,180,-855,75,-855,75,-795,180,-795,180,-795,0,-735,0,-675,180,-675,180,-615,0,-714,60,-636,60,-540,0,-540,180,-465,0,-465,180,-465,180,-345,0,-345,0,-345,180,-285,180,-165,180,-225,180,-225,0,15,0,-105,0,-105,0,-105,180,-105,180,15,180,-105,90,-15,90,75,0,75,180,75,180,195,0,195,0,195,180,255,0,315,180,315,180,375,0,276,60,354,60,435,0,435,180,435,180,555,0,555,0,555,180,735,150,705,180,705,180,645,180,645,180,615,150,615,150,615,30,615,30,645,0,645,0,705,0,705,0,735,30,915,0,795,0,795,0,795,180,795,180,915,180,795,90,885,90];

function letter(k: MassSite, e: Edge, c: number, y: number, z: number) {
  const q = z / 1000;
  for (let i = 0; i < SIGN.length; i += 4) {
    const x0 = c + SIGN[i] * q, y0 = y + SIGN[i + 1] * q, x1 = c + SIGN[i + 2] * q, y1 = y + SIGN[i + 3] * q, l = Math.hypot(x1 - x0, y1 - y0);
    const ux = ((x1 - x0) / l) * 0.017 * z, uy = ((y1 - y0) / l) * 0.017 * z, o = 0.08;
    k.m.faceTo([at(e, x0 - ux + uy, y0 - uy - ux, o), at(e, x1 + ux + uy, y1 + uy - ux, o), at(e, x1 + ux - uy, y1 + uy + ux, o), at(e, x0 - ux - uy, y0 - uy + ux, o)], e.nx, 0, e.nz);
  }
}

const P = (k: MassSite, x: number, z: number, d: number): P3 => [x, k.groundY(x, z) + d, z];

function apron(k: MassSite) {
  const m = k.m, wall = -1004, lip = -1004.75, out = -1006.2, z0 = 2444.4, z1 = 2451.9, n = k.lod ? 1 : 4;
  m.paint(CONC);
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    m.faceTo([P(k, wall, a, 0.1), P(k, wall, b, 0.1), P(k, lip, b, 0.15), P(k, lip, a, 0.15)], 0, 1, 0);
    m.faceTo([P(k, lip, a, 0.15), P(k, lip, b, 0.15), P(k, out, b, 0.02), P(k, out, a, 0.02)], 0, 1, 0);
  }
  if (!k.lod) for (const [z, d] of [[z0, -1], [z1, 1]]) {
    m.faceTo([P(k, wall, z, 0.1), P(k, lip, z, 0.15), P(k, lip, z, -0.3), P(k, wall, z, -0.3)], 0, 0, d);
    m.faceTo([P(k, lip, z, 0.15), P(k, out, z, 0.02), P(k, out, z, -0.3), P(k, lip, z, -0.3)], 0, 0, d);
  }
}

function bed(k: MassSite) {
  const edge: [number, number][] = [[-1003.8, 2456.6], [-1001.5, 2456.6], [-999.8, 2456.2], [-998, 2455.0], [-995.6, 2454.3], [-992.2, 2454.3]];
  k.m.paint(MULCH);
  for (let i = 0; i < edge.length - 1; i++) {
    const [a, b] = [edge[i], edge[i + 1]];
    k.m.faceTo([P(k, a[0], 2452.3, 0.05), P(k, b[0], 2452.3, 0.05), P(k, b[0], b[1], 0.05), P(k, a[0], a[1], 0.05)], 0, 1, 0);
    if (!k.lod) k.m.faceTo([P(k, a[0], a[1], 0.05), P(k, b[0], b[1], 0.05), P(k, b[0], b[1], -0.3), P(k, a[0], a[1], -0.3)], 0, 0, 1);
  }
  if (!k.lod) for (const [[x, z], d] of [[edge[0], -1], [edge[edge.length - 1], 1]] as [[number, number], number][])
    k.m.faceTo([P(k, x, 2452.3, 0.05), P(k, x, z, 0.05), P(k, x, z, -0.3), P(k, x, 2452.3, -0.3)], d, 0, 0);
}

function sign(k: MassSite, e: Edge, c: number, y: number, z = 1) {
  const m = k.m, h = 1.15 * z;
  m.paint(BOARD).ebox(e, c - h, c + h, y, y + 0.5, 0, 0.06);
  m.paint(ORANGE).wall(e, c - h, c + h, y + 0.42, y + 0.5, 0, 0, 0.08);
  m.paint(INK); letter(k, e, c, y + 0.21 - 0.09 * z, z);
}

function draw(k: MassSite) {
  if (k.index || k.lod === 2) return;
  const m = k.m, y = k.model.base;
  apron(k);
  bed(k);
  const south = k.detail.walls.find((w) => w.e.nz > 0.7)?.e;
  if (south) sign(k, south, (-997.9 - south.a[0]) * south.tx, y + 1.35);
  const g = k.doors.find((d) => d.w > 2), d = k.doors.find((o) => o.w < 2);
  if (d && g) sign(k, d.wall.e, (g.s + g.w / 2 + 0.4 + d.s - d.w / 2) / 2, y + 1.35, 0.85);
  if (!g || k.lod) return;
  const e = g.wall.e, t = g.ground + g.rise + g.h;
  m.paint(BROWN);
  m.relief(e, g.s - g.w / 2 - 0.16, g.s - g.w / 2 - 0.02, g.ground, t + 0.16, 0.08);
  m.relief(e, g.s + g.w / 2 + 0.02, g.s + g.w / 2 + 0.16, g.ground, t + 0.16, 0.08);
  m.relief(e, g.s - g.w / 2 - 0.02, g.s + g.w / 2 + 0.02, t + 0.02, t + 0.16, 0.08);
  m.paint(LAMP).ebox(e, g.s - 0.2, g.s + 0.2, t + 0.3, t + 0.44, 0, 0.18);
  if (d) m.ebox(e, d.s - 0.15, d.s + 0.15, d.ground + d.rise + d.h + 0.25, d.ground + d.rise + d.h + 0.4, 0, 0.15);
  m.paint(BOLLARD);
  for (const s of [g.s - g.w / 2 - 0.4, g.s + g.w / 2 + 0.4]) { const p = at(e, s, 0, 0.3); m.cyl(p[0], g.ground - 0.1, p[2], 0.09, 0.09, 1.2, 8); }
}

export default {
  id: 'osm:way/234138353',
  style(st) { st.cornice = 0; st.bands = false; },
  draw,
} satisfies Site;
