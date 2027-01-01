import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x3a302a };
const MAROON: Surf = { s: SURF.plain, c: 0x6e4a40 };
const GLASS: Surf = { s: SURF.glass, c: 0x2c3438 };
const WALK: Surf = { s: SURF.concrete, c: 0xbdbab3 };
const STONE: Surf = { s: SURF.stone, c: 0xcfc6b4 };

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const step = k.lod ? 8 : 2.5, nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const G = (i: number, j: number): P3 => {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
    return [x, k.groundY(x, z) + 0.06, z];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
}

function draw(k: MassSite) {
  if (k.lod === 2) return;
  const d = D.mainDoor(k), m = k.m, lite = k.lod > 0;
  if (d) {
    const e = d.wall.e, c = d.s, h = d.w / 2, y = d.ground + d.rise, head = y + d.h;
    m.paint(FRAME);
    m.relief(e, c - h - 0.1, c - h, y - 0.1, head, 0.1, lite);
    m.relief(e, c + h, c + h + 0.1, y - 0.1, head, 0.1, lite);
    m.relief(e, c - h - 0.1, c + h + 0.1, head, head + 0.1, 0.1, lite);
    m.paint(GLASS).wall(e, c - h, c + h, head + 0.1, head + 0.55, 0, 0, 0.04);
    m.paint(FRAME);
    if (!lite) for (const s of [c - h - 0.1, c - 0.04, c + h]) m.relief(e, s, s + (s === c - 0.04 ? 0.08 : 0.1), head + 0.1, head + 0.55, 0.1);
    m.paint(MAROON).relief(e, c - h - 0.2, c + h + 0.2, head + 0.55, head + 0.85, 0.14, lite);
    if (!lite) {
      const [x, , z] = at(e, c - h - 0.5, 0, 0.06);
      m.paint({ s: SURF.lamp, c: 0xffe2b0 }).box(x, head - 0.45, z, 0.16, 0.3, 0.12, e.tx, e.tz, 0);
    }
  }
  m.paint(WALK);
  pave(k, 899.6, -778.1, 902.9, -774.6);
  pave(k, 900.0, -774.6, 901.8, -756.2);
  pave(k, 880, -776.6, 899.6, -774.8);
  pave(k, 886.0, -784.5, 887.8, -776.6);
  D.surround(k, D.windows(k, D.outerWalls(k)), { sill: { kind: 'stone', h: 0.1, d: 0.08 }, head: { kind: 'soldier', h: 0.2 }, casing: false, color: STONE });
}

export default {
  id: 'osm:way/651220133',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true, noLamp: true }); },
  draw,
} satisfies Site;
