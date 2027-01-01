import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x3a302a };
const MAROON: Surf = { s: SURF.plain, c: 0x6e4a40 };
const STONE: Surf = { s: SURF.stone, c: 0xcfc6b4 };

function build(k: MassSite) {
  const d = D.mainDoor(k), m = k.m, lite = k.lod > 0;
  if (d) {
    const e = d.wall.e, c = d.s, h = d.w / 2, y = d.ground + d.rise, head = y + d.h;
    for (const [a, b] of [[0, 0.4], [e.len - 0.4, e.len]]) {
      m.paint(d.wall.style.wall).ebox(e, a, b, k.mass.foot - 0.3, k.top, 0, 0.7, 3);
      if (!k.col) m.paint(MAROON).ebox(e, a - 0.03, b + 0.03, k.top - 0.14, k.top + 0.02, 0, 0.73, 1);
    }
    if (!k.col && k.lod < 2) {
      m.paint(FRAME);
      m.relief(e, c - h - 0.1, c - h, y - 0.1, head, 0.1, lite);
      m.relief(e, c + h, c + h + 0.1, y - 0.1, head, 0.1, lite);
      m.paint(MAROON).relief(e, c - h - 0.2, c + h + 0.2, head, head + 0.25, 0.12, lite);
      const G = (a: number, o: number): P3 => { const [x, , z] = at(e, a, 0, o); return [x, k.groundY(x, z) + 0.06, z]; };
      m.paint({ s: SURF.concrete, c: 0xbdbab3 }).faceTo([G(c - 1.3, 0), G(c + 1.3, 0), G(c + 1.3, 1.8), G(c - 1.3, 1.8)], 0, 1, 0);
    }
  }
  if (k.col) return;
  D.surround(k, D.windows(k, D.outerWalls(k)), { sill: { kind: 'stone', h: 0.1, d: 0.08 }, head: { kind: 'soldier', h: 0.2 }, casing: false, color: STONE });
}

export default {
  id: 'osm:way/651220136',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
