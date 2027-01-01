import { SURF, at, edgeAB, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const GREEN: Surf = { s: SURF.plain, c: 0x4a6e5c };
const FRAME: Surf = { s: SURF.plain, c: 0xb0a48e };
const ROOF: Surf = { s: SURF.shingle, c: 0x8a8078 };
const FRONT = edgeAB([994.3, -455.6], [1003.6, -455.6]);

function roof(k: MassSite) {
  const b = k.m, e = FRONT, y = k.mass.y1 + 0.12, L = e.len, o = 0.3, back = -2.95, up = y + 0.5, hip = 1.4;
  const A = at(e, -o, y, o), B = at(e, L + o, y, o), C = at(e, L + o, y, back), Dd = at(e, -o, y, back);
  const P = at(e, hip, up, back), Q = at(e, L - hip, up, back);
  b.paint(ROOF);
  b.faceTo([A, B, Q, P], 0, 1, 0.3);
  b.faceTo([A, P, Dd] as P3[], -1, 1, 0);
  b.faceTo([B, C, Q] as P3[], 1, 1, 0);
  if (k.lod === 2) return;
  b.paint(GREEN).ebox(e, -o, L + o, y - 0.2, y, back, o, 2);
}

function boards(k: MassSite) {
  if (k.lod === 2) return;
  const b = k.m.paint(GREEN), y = k.model.base;
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (w.e.nz < -0.9) continue;
    for (const h of [3.5, 6.4]) if (r.hide < y + h) b.relief(w.e, r.s0, r.s1, y + h, y + h + 0.16, 0.05, true);
  }
}

const stoop = (k: MassSite) => D.stoop(k, D.mainDoor(k), { rails: 'both', rail: 'iron', railColor: 0x2a2a2a });

export default {
  id: 'osm:way/904629549',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg); },
  draw(k) {
    if (k.mass.part <= 1) boards(k);
    if (k.mass.part === 0) {
      const y = k.model.base;
      k.m.paint({ s: SURF.brick, c: 0x8a5544 }).box(993.4, y - 0.5, -463.6, 0.8, 12.7, 1.4);
      if (k.lod < 2) k.m.paint({ s: SURF.concrete, c: 0x6a5a54 }).box(993.4, y + 12.2, -463.6, 0.95, 0.15, 1.55);
      return;
    }
    if (k.mass.part !== 3) return;
    roof(k);
    stoop(k);
    if (k.lod === 0) D.entrance(k, D.mainDoor(k), { kind: 'casing', color: FRAME, width: 0.1, head: 'none' });
  },
  collide(k) {
    if (k.mass.part === 0) k.m.box(993.4, k.model.base - 0.5, -463.6, 0.8, 12.7, 1.4);
    if (k.mass.part === 3) stoop(k);
  },
} satisfies Site;
