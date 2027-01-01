
import { SURF, at, pt2, shade, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const GREY: Surf = { s: SURF.plain, c: 0x98a2a8 };
const PIPE: Surf = { s: SURF.plain, c: 0x8d9296 };
const WHITE: Surf = { s: SURF.plain, c: 0xe8e5dc };
const STEEL: Surf = { s: SURF.plain, c: 0x9c9fa1 };
const DARK: Surf = { s: SURF.plain, c: 0x3a3b3c };

function door(k: MassSite, W: Wall, c: number, g: number, frame: Surf, leaf: Surf, lite: boolean) {
  const m = k.m, e = W.e, w = 0.5, h = 2.15;
  m.paint(DARK).wall(e, c - w, c + w, g, g + h, 0, 0, 0.015);
  m.paint(leaf).wall(e, c - w + 0.02, c + w - 0.02, g, g + h - 0.02, 0, 0, 0.025);
  if (!D.casing(k, D.opening(W, c - w, c + w, g, g + h), { width: 0.12, d: 0.12, color: frame })) {
    m.paint(frame).relief(e, c - w - 0.12, c - w, g - 0.1, g + h, 0.12); m.relief(e, c + w, c + w + 0.12, g - 0.1, g + h, 0.12);
    m.relief(e, c - w - 0.12, c + w + 0.12, g + h, g + h + 0.12, 0.12);
  }
  if (lite) m.paint({ s: SURF.glass, c: 0x6d777c }).wall(e, c - 0.3, c + 0.3, g + 1.25, g + 1.95, 0, 0, 0.035);
  if (k.lod) return;
  m.paint({ s: SURF.concrete, c: 0x9a968e }).relief(e, c - w - 0.12, c + w + 0.12, g - 0.3, g + 0.04, 0.2);
  m.paint(STEEL).ebox(e, c + 0.3, c + 0.44, g + 1.0, g + 1.05, 0.02, 0.1);
  if (lite) {
    m.wall(e, c - w + 0.03, c + w - 0.03, g + 0.06, g + 0.75, 0, 0, 0.035);
    m.paint(WHITE);
    m.ebox(e, c - 0.34, c + 0.34, g + 1.21, g + 1.25, 0.02, 0.05); m.ebox(e, c - 0.34, c + 0.34, g + 1.95, g + 1.99, 0.02, 0.05);
    m.ebox(e, c - 0.34, c - 0.3, g + 1.25, g + 1.95, 0.02, 0.05); m.ebox(e, c + 0.3, c + 0.34, g + 1.25, g + 1.95, 0.02, 0.05);
  }
}

function service(k: MassSite, W: Wall) {
  const e: Edge = W.e, wall: Surf = W.style.wall;
  const m = k.m, g = k.groundY(...pt2(e, 5, 0.5)), top = k.top;
  m.paint(GREY).relief(e, 2.6, 4.0, g + 1.0, g + 2.1, 0.28);
  m.paint(PIPE);
  for (const s of [2.85, 3.6]) m.relief(e, s - 0.05, s + 0.05, g + 2.1, g + 3.1, 0.12, true);
  m.relief(e, 3.25, 3.31, g - 0.1, g + 1.0, 0.08, true);
  door(k, W, 5.0, g, { s: SURF.plain, c: shade(wall.c, 0.82) }, { s: SURF.plain, c: shade(wall.c, 1.1) }, false);
  door(k, W, 10.5, k.groundY(...pt2(e, 10.5, 0.5)), WHITE, { s: SURF.plain, c: 0xd9d7d0 }, true);
  D.eaves(k, W, { d: 0.3, fascia: 0.2, frieze: 0, brackets: 'none', color: { s: SURF.plain, c: 0xc9c8c2 } });
  m.paint(WHITE).relief(e, 0.4, 0.52, g - 0.1, top, 0.12, true);
  for (const s of [1.6, 4.6]) m.paint({ s: SURF.louver, c: 0x7c8084 }).relief(e, s - 0.3, s + 0.3, g + 2.85, g + 3.4, 0.05, true);
  if (k.lod) return;
  m.paint({ s: SURF.plain, c: 0x6f777c }).wall(e, 3.29, 3.31, g + 1.05, g + 2.05, 0, 0, 0.29);
  m.paint({ s: SURF.glass, c: 0x9aa3a6 }).ebox(e, 2.35, 2.55, g + 1.4, g + 1.65, 0, 0.2);
  m.paint({ s: SURF.plain, c: 0x6b5a48 }).relief(e, 4.8, 5.2, g + 2.45, g + 2.8, 0.12);
  m.paint(DARK).beam(at(e, 2.4, g + 3.2, 0.1), at(e, 2.4, g + 3.35, 0.5), 0.06);
  m.ebox(e, 2.2, 2.6, g + 3.25, g + 3.45, 0.45, 0.6);
  for (const s of [5.8, 6.3]) { const [x, z] = pt2(e, s, 0.35); m.paint({ s: SURF.plain, c: 0x8a8478 }).cyl(x, g - 0.2, z, 0.08, 0.08, 1.2, 8); }
}

export default {
  id: 'osm:way/245340129', keepCorrections: true,
  draw(k) {
    if (k.lod === 2 || k.index !== 0) return;
    const w = k.detail.walls.find((v) => v.side === 'W');
    if (w) service(k, w);
  },
} satisfies Site;
