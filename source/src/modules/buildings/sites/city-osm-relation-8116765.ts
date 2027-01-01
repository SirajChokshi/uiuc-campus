import { SURF, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CON: Surf = { s: SURF.concrete, c: 0x6c675f };
const LEAF: Surf = { s: SURF.plain, c: 0x3b3835 };
const FRAME: Surf = { s: SURF.metal, c: 0x2a2826 };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9ea0 };
const FAN: Surf = { s: SURF.metal, c: 0x7c8082 };
const MULLION: Surf = { s: SURF.plain, c: 0xa8a59e };
const WALK: Surf = { s: SURF.concrete, c: 0x9a968e };

const HEAD = 2.9, DEPTH = 0.55, JAMB = 0.3, OPEN = 2.5;

function box(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (k.col || k.lod === 0) k.m.ebox(e, s0, s1, y0, y1, o0, o1, 1); else k.m.relief(e, s0, s1, y0, y1, o1);
}

function pier(k: MassSite, e: Edge, c: number, g: number) {
  const { m } = k, brick = k.detail.style.wall, a = c - OPEN / 2, b = c + OPEN / 2, top = k.top + 1.0, head = g + HEAD;
  m.paint(brick);
  if (k.lod === 2 && !k.col) { m.relief(e, a - JAMB, b + JAMB, g, top, DEPTH, true); return; }
  box(k, e, a - JAMB, a, g - 0.5, top, 0, DEPTH);
  box(k, e, b, b + JAMB, g - 0.5, top, 0, DEPTH);
  if (k.col) return;
  m.ebox(e, a, b, head, top, 0, DEPTH);
  if (k.lod < 2) m.paint(CON).ebox(e, a - JAMB - 0.04, b + JAMB + 0.04, top, top + 0.1, 0, DEPTH + 0.04, 1);
  m.paint(LEAF).wall(e, a, b, g + 2.5, head, 0, 0, 0.06);
  if (k.lod < 2) {
    m.wall(e, a, c - 1.1, g - 0.2, g + 2.5, 0, 0, 0.06); m.wall(e, c + 1.1, b, g - 0.2, g + 2.5, 0, 0, 0.06);
    m.paint(FRAME).relief(e, a, b, g + 2.48, g + 2.6, 0.1, true);
  }
  if (k.lod === 0) {
    m.paint(brick);
    m.ebox(e, a - JAMB, a - JAMB + 0.12, head, top, DEPTH, DEPTH + 0.05, 0);
    m.ebox(e, b + JAMB - 0.12, b + JAMB, head, top, DEPTH, DEPTH + 0.05, 0);
  }
}

function pave(k: MassSite, e: Edge, s0: number, s1: number, o1: number) {
  const { m } = k, n = k.lod ? 1 : Math.ceil(Math.max(s1 - s0, o1) / 3);
  const P = (i: number, j: number): P3 => { const [x, z] = pt2(e, s0 + ((s1 - s0) * i) / n, (o1 * j) / n); return [x, k.groundY(x, z) + (k.lod ? 0.1 : 0.06), z]; };
  m.paint(WALK);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

const STACKS: [number, number, number][] = [[-1268, 1765.5, 4.8], [-1264.8, 1766, 4.4], [-1266.5, 1786.5, 5], [-1267, 1792, 4.4], [-1264.6, 1794.5, 3.2], [-1271.3, 1788.5, 3], [-1294.8, 1769, 3.4], [-1293.8, 1772, 3]];

function build(k: MassSite) {
  if (k.index !== 0) return;
  const { m } = k, y = k.mass.y0;
  for (const d of k.doors) pier(k, d.wall.e, d.s, d.ground);
  if (k.col) return;
  if (k.lod < 2) for (const d of k.doors) {
    if (d.wall.e.nz < -0.9) pave(k, d.wall.e, -4, 6.6, 6);
    else if (k.lod === 0) pave(k, d.wall.e, d.s - 1.75, d.s + 1.75, 3.5);
  }
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const e = w.e;
    m.paint(CON);
    if (k.lod === 2) m.wall(e, 0, e.len, y + 6.9, k.top + 0.02, 0, 0, 0.05);
    else m.ebox(e, -0.25, e.len + 0.25, y + 6.9, k.top + 0.03, 0, 0.25);
    if (k.lod === 2) continue;
    if (k.lod === 0) {
      m.paint({ s: SURF.plain, c: shade(CON.c, 0.7) });
      for (let s = 3.3; s < e.len - 1; s += 3.3) m.wall(e, s - 0.025, s + 0.025, y + 6.9, k.top, 0, 0, 0.26);
    }
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.blank) continue;
      const c = p.a + p.bw / 2, hw = p.win.w / 2;
      for (let r = 0; r < p.rows; r++) {
        const sill = p.base + r * p.win.floorH + p.win.sill, head = sill + p.win.h;
        m.paint({ s: SURF.concrete, c: shade(CON.c, 0.9) }).relief(e, p.s0, p.s1, sill - 0.12, sill, 0.1, true);
        if (p.win.cols < 2) continue;
        m.paint(MULLION);
        if (k.lod) m.wall(e, c - 0.05, c + 0.05, sill, head, 0, 0, 0.04);
        else {
          m.ebox(e, c - 0.045, c + 0.045, sill, head, -0.25, -0.12);
          m.wall(e, c - hw, c + hw, sill, sill + 0.06, 0, 0, 0.01);
        }
      }
      if (k.lod === 0) {
        m.paint(k.detail.style.wall);
        for (const s of [p.s0 - 0.06, p.s1 + 0.06]) m.relief(e, s - 0.06, s + 0.06, Math.max(y - 0.3, p.y0 > y + 1 ? p.y0 : -1e9), y + 6.9, 0.14);
        if (p.rows > 1 && p.win.cols > 1) m.paint({ s: SURF.plain, c: shade(CON.c, 0.75) }).wall(e, c - 0.02, c + 0.02, p.base + p.win.sill + p.win.h, p.base + p.win.floorH + p.win.sill - 0.12, 0, 0, 0.02);
      }
    }
  }
  for (const [x, z, h] of STACKS) {
    m.paint(STEEL);
    if (k.lod === 2) {
      if (h < 3.5) continue;
      m.faceTo([[x - 0.2, y + 8, z], [x + 0.2, y + 8, z], [x + 0.2, y + 8 + h, z], [x - 0.2, y + 8 + h, z]], 0, 0, 1);
      m.faceTo([[x, y + 8, z - 0.2], [x, y + 8, z + 0.2], [x, y + 8 + h, z + 0.2], [x, y + 8 + h, z - 0.2]], 1, 0, 0);
      m.faceTo([[x - 0.2, y + 8, z], [x + 0.2, y + 8, z], [x + 0.2, y + 8 + h, z], [x - 0.2, y + 8 + h, z]], 0, 0, -1);
      m.faceTo([[x, y + 8, z - 0.2], [x, y + 8, z + 0.2], [x, y + 8 + h, z + 0.2], [x, y + 8 + h, z - 0.2]], -1, 0, 0);
      continue;
    }
    m.cyl(x, y + 8, z, 0.2, 0.18, h, k.lod ? 6 : 10);
    if (k.lod === 0) {
      m.cyl(x, y + 8.9, z, 0.32, 0.2, 0.6, 10, false);
      m.paint(FAN).box(x, y + 8, z, 0.9, 0.95, 0.9);
      m.box(x + 0.8, y + 8, z, 0.8, 0.6, 0.6);
      for (const [dx, dz] of [[0.7, 0.5], [-0.7, 0.5], [0, -0.8]]) m.beam([x, y + 8 + h * 0.7, z], [x + dx, y + 8, z + dz], 0.03);
    }
  }
}

export default {
  id: 'osm:relation/8116765',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.doors ?? []) { d.w = Math.max(d.w, 2.2); d.h = 2.5; d.color = LEAF.c; }
  },
  draw: build,
  collide: build,
} satisfies Site;
