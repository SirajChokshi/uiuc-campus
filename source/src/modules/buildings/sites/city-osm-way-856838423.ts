import { MODE, SURF, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function glaze(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: { cols?: number; rows?: number; frame?: number; glass?: number; lit?: number; fw?: number } = {}) {
  const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10, base = k.detail.style.win;
  const cols = g.cols ?? 1, rows = g.rows ?? 1, frame = g.frame ?? 0x8a8f92, glass = g.glass ?? 0x2e3a40, lit = g.lit ?? 0.45, fw = g.fw ?? 0.06;
  const id = k.kit.id(`site|${w}|${h}|${cols}|${rows}|${frame}|${glass}|${lit}|${fw}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: fw, seed: 3, lit, room: base.room, band: 0, glass, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
  k.m.paint({ s: 0, c: frame }, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

const VENT = flat(0xa9abac), DARK = flat(0x3a3d40), ROOF = flat(0x4a4b4d, SURF.membrane), OUT = 0.8;

function block(k: MassSite, W: Edge, S: Edge, wall: Surf) {
  const m = k.m, y0 = k.model.base - 0.6, y1 = k.top;
  m.paint(wall);
  m.ebox(W, W.len - 7.9, W.len + OUT, y0, y1, -0.05, OUT, 3);
  m.ebox(S, 0, 6, y0, y1, -0.05, OUT, 3);
}

export default {
  id: 'osm:way/856838423',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const m = k.m, y = k.mass.y1, B = k.model.base, W = k.detail.walls.find((w) => w.e.nx < -0.9)?.e, S = k.detail.walls.find((w) => w.e.nz > 0.9)?.e;
    if (!W || !S) return;
    block(k, W, S, k.detail.style.wall);
    m.paint(ROOF);
    m.ebox(W, W.len - 7.9, W.len + OUT, k.top - 0.02, k.top, -0.05, OUT, 1);
    m.ebox(S, 0, 6, k.top - 0.02, k.top, -0.05, OUT, 1);
    const F = edgeAB(pt2(W, W.len - 7.9, OUT), pt2(W, W.len + OUT, OUT));
    glaze(k, F, 1.0, 2.8, B + 0.7, B + 2.4, k.lod === 2 ? 0.1 : 0.03, { cols: 2, rows: 2, frame: 0x2f2c2a, glass: 0x2a3034, lit: 0.3 });
    if (k.lod === 2) return;
    m.paint(DARK);
    m.ebox(W, W.len - 7.94, W.len + OUT + 0.04, k.top - 0.12, k.top + 0.04, OUT - 0.25, OUT + 0.04, 1);
    m.ebox(W, W.len - 7.94, W.len - 7.65, k.top - 0.12, k.top + 0.04, -0.05, OUT - 0.25, 1);
    m.ebox(S, -OUT + 0.25, 6.04, k.top - 0.12, k.top + 0.04, OUT - 0.25, OUT + 0.04, 1);
    m.ebox(S, 5.75, 6.04, k.top - 0.12, k.top + 0.04, -0.05, OUT - 0.25, 1);
    if (k.lod === 0) {
      m.relief(F, 0.95, 2.85, B + 0.62, B + 0.7, 0.12);
      m.relief(F, 0.95, 2.85, B + 2.4, B + 2.48, 0.1);
      m.relief(F, 0.95, 1.02, B + 0.7, B + 2.4, 0.1);
      m.relief(F, 2.78, 2.85, B + 0.7, B + 2.4, 0.1);
      m.paint(VENT).relief(W, 4.9, 5.05, B - 0.2, y - 0.6, 0.12);
      m.relief(W, 4.75, 5.2, y - 0.6, y - 0.25, 0.22);
    }
    m.paint(VENT);
    for (const [x, z] of [[-278.6, 1099.4], [-277.2, 1101.2], [-275.4, 1098.8], [-269, 1115.5]]) {
      m.cyl(x, y, z, 0.14, 0.14, 0.5, 6, false);
      m.cyl(x, y + 0.5, z, 0.3, 0.2, 0.25, 8);
    }
    m.box(-270.5, y, 1099.2, 0.9, 0.6, 0.9);
    if (k.lod === 0) m.paint(DARK).box(-270.5, y + 0.6, 1099.2, 0.7, 0.05, 0.7);
  },
  collide(k) {
    const W = k.detail.walls.find((w) => w.e.nx < -0.9)?.e, S = k.detail.walls.find((w) => w.e.nz > 0.9)?.e;
    if (k.index === 0 && W && S) block(k, W, S, DARK);
  },
} satisfies Site;
