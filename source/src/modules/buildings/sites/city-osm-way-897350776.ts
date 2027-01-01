import { at, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

function hood(k: MassSite, e: Edge, c: number, hw: number, y: number, d: number, rise: number, roof: Surf, trim: Surf) {
  const m = k.m, t = y + 0.16, inset = Math.min(hw * 0.8, d);
  m.paint(trim).ebox(e, c - hw, c + hw, y, t, 0, d);
  m.paint(roof);
  m.faceTo([at(e, c - hw, t, d), at(e, c + hw, t, d), at(e, c + hw - inset, t + rise, 0), at(e, c - hw + inset, t + rise, 0)], e.nx, 1, e.nz);
  m.faceTo([at(e, c - hw, t, d), at(e, c - hw + inset, t + rise, 0), at(e, c - hw, t, 0)], -e.tx, 1, -e.tz);
  m.faceTo([at(e, c + hw, t, d), at(e, c + hw - inset, t + rise, 0), at(e, c + hw, t, 0)], e.tx, 1, e.tz);
  if (k.lod === 0) for (const sg of [-1, 1]) m.paint(trim).beam(at(e, c + sg * (hw - 0.3), y - 0.7, 0.02), at(e, c + sg * (hw - 0.3), y, d - 0.15), 0.1);
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) {
    if (!D.porch(k, d, { s0: 0.2, s1: d.wall.e.len - 0.2, depth: 2.3, roof: 'hip', gable: false, posts: 'craftsman', rail: 'picket' })) { D.stoop(k, d); D.hood(k, d); }
    D.entrance(k, d, { kind: 'casing' });
    D.surround(k, D.windows(k, d.wall), { head: 'soldier' });
  }
}

export default {
  id: 'osm:way/897350776',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
