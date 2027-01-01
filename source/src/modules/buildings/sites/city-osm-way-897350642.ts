import { SURF, at, edgeAB, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const SCREEN: Surf = { s: SURF.plain, c: 0x4a4a46 };
const WOOD: Surf = { s: SURF.wood, c: 0x8a6a52 };
const REAR = edgeAB([1277.8, 709.4], [1268.0, 709.4]);
const SIDE = edgeAB([1268.0, 709.4], [1268.0, 712.2]);
const WING = edgeAB([1282.6, 711.0], [1277.8, 711.0]);
const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, d);

function screens(k: MassSite, e: Edge, n: number) {
  const m = k.m, y = k.model.base, a = 0.3, b = e.len - 0.3, y0 = y + 0.9, y1 = y + 3.2, w = (b - a) / n;
  m.paint(SCREEN); quad(k, e, a, b, y0, y1, 0.03);
  m.paint(WHITE);
  if (k.lod === 2) return;
  m.relief(e, a - 0.1, b + 0.1, y0 - 0.25, y0, 0.08, k.lod > 0);
  m.relief(e, a - 0.1, b + 0.1, y1, y1 + 0.25, 0.08, k.lod > 0);
  for (let i = 0; i <= n; i++) { const s = a + i * w; m.relief(e, s - 0.1, s + 0.1, y0, y1, 0.08, k.lod > 0); }
  quad(k, e, a, b, y0 + 0.9, y0 + 0.97, 0.05);
  if (!k.lod) for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * w; quad(k, e, s - 0.03, s + 0.03, y0, y0 + 0.9, 0.05); }
}

function deck(k: MassSite) {
  const m = k.m, y = k.model.base;
  m.paint(WOOD).box(1273.3, y - 0.6, 708.4, 17, 0.8, 1.8, 1, 0, 1);
  if (k.col || k.lod) return;
  for (let x = 1265.2; x < 1282; x += 2.4) m.box(x, y + 0.2, 707.55, 0.1, 0.9, 0.1, 1, 0, 3);
  m.box(1273.6, y + 1.05, 707.55, 16.9, 0.08, 0.14, 1, 0, 0);
}

function build(k: MassSite) {
  const p = k.mass.part, y = k.model.base;
  if (p === 0) {
    const door = D.mainDoor(k), front = D.frontWall(k);
    D.stoop(k, door, { width: 2.4 });
    D.hood(k, door, { kind: 'gable', width: 2.6, depth: 1.0 });
    D.entrance(k, door, { kind: 'pilaster', head: 'cornice' });
    D.surround(k, D.windows(k, front), { head: 'keystone', sill: 'stone' });
    return;
  }
  if (p === 1) { deck(k); if (!k.col) { screens(k, REAR, 4); screens(k, SIDE, 1); } return; }
  if (p === 2 && !k.col) {
    k.m.paint(WHITE); quad(k, WING, 2.4, 3.5, y + 0.2, y + 2.3, 0.03);
    if (k.lod < 2) { k.m.paint({ s: SURF.glass, c: 0x4a5258 }); quad(k, WING, 2.6, 3.3, y + 1.75, y + 2.1, 0.04); }
  }
}

export default {
  id: 'osm:way/897350642',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
