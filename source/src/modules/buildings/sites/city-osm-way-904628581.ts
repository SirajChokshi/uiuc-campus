import { MODE, SURF, TRIM, type Edge, type MassSite, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf0eee8, TRIMC = 0x5d6658;
const BRICK: Surf = { s: SURF.brick, c: 0x8a5244 };

function sash(k: MassSite, e: Edge, s: number, sill: number, w: number, h: number, n: number, cols: number, rows: number, trim: number, shutter = 0, sw = 0.42) {
  const src = k.detail.style.win, y = k.model.base + sill, u = w / n, a = s - w / 2, b = s + w / 2, m = k.m;
  const win: Win = { ...src, mode: MODE.punched, floorH: 4, sill: 1, h, w: u, cols, rows, group: 1, band: 0, recess: 0.04, frame: 0xeeece6, frameW: 0.05, trimBits: rows === 1 ? TRIM.rail : 0, lift: 0, uneven: 0, barred: true };
  const id = k.kit.id(`sash|${k.model.b.id}|${u}|${h}|${cols}|${rows}`, win), T: Surf = { s: SURF.plain, c: trim };
  for (let i = 0; i < n; i++) m.paint(T, id, 4).wall(e, a + i * u, a + (i + 1) * u, y, y + h, (4 - u) / 2 + 4 * ((Math.round(s) + i) % 8), 1 + 4 * Math.round(sill / 3), 0.03);
  if (k.lod > 1) return;
  const t = 0.11, lite = k.lod > 0;
  m.paint(T);
  m.relief(e, a - t, a, y, y + h, 0.07, lite); m.relief(e, b, b + t, y, y + h, 0.07, lite);
  m.relief(e, a - t, b + t, y + h, y + h + 0.14, 0.07, lite);
  m.relief(e, a - t - 0.04, b + t + 0.04, y - 0.08, y, 0.12, lite);
  if (!lite) {
    m.relief(e, a - t - 0.04, b + t + 0.04, y + h + 0.14, y + h + 0.19, 0.12);
    for (let i = 1; i < n; i++) m.relief(e, a + i * u - 0.05, a + i * u + 0.05, y, y + h, 0.06, true);
  }
  if (shutter) {
    m.paint({ s: SURF.louver, c: shutter });
    m.relief(e, a - t - sw, a - t, y, y + h, 0.04, lite); m.relief(e, b + t, b + t + sw, y, y + h, 0.04, lite);
  }
}

function build(k: MassSite) {
  if (k.mass.kind !== 'main') return;
  const door = D.mainDoor(k), front = D.frontWall(k);
  const p = D.porch(k, door, { s0: 0.2, s1: 10.3, depth: 2.4, height: 2.8, roof: 'hip', rise: 0.6, posts: 'square', spacing: 5, rail: 'picket', stair: 2.2, color: WHITE, base: BRICK });
  if (!p) D.stoop(k, door);
  if (k.col) return;
  const y = k.model.base;
  k.m.paint(BRICK).box(1377.6, y + 6.2, 119.8, 0.8, 2.6, 1.0);
  if (k.lod < 2) k.m.paint({ s: SURF.concrete, c: 0xa8a398 }).box(1377.6, y + 8.8, 119.8, 0.92, 0.1, 1.12, 1, 0, 0);
  D.entrance(k, door, { kind: 'casing', width: 0.12, color: WHITE });
  D.eaves(k, D.outerWalls(k), { frieze: 0.28, color: WHITE });
  if (!front) return;
  const e = front.e, c = e.len / 2;
  for (const s of [c - 3.1, c + 3.1]) { sash(k, e, s, 1.2, 1.6, 1.5, 2, 1, 1, TRIMC); sash(k, e, s, 4.3, 1.6, 1.4, 2, 1, 1, TRIMC); }
  sash(k, e, c, 4.3, 0.95, 1.4, 1, 1, 1, TRIMC);
}

export default {
  id: 'osm:way/904628581',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main' });
    for (const d of model.doors ?? []) if (d.main) d.rise = model.base + 0.48 - d.ground;
  },
  draw: build,
  collide: build,
} satisfies Site;
