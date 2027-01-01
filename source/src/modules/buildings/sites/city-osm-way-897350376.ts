import { SURF, pt2, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  const d = D.mainDoor(k);
  if (!d) return;
  const p = D.porch(k, d, { width: 7.6, depth: 2.2, roof: 'shed', rise: 0.45, posts: 'craftsman', spacing: 3.4, rail: 'picket', height: 2.3, stair: 1.8 });
  const f = p ? null : D.stoop(k, d, { width: 2.2, landing: 1.4 });
  D.entrance(k, d, { kind: 'casing' });
  if (k.col) return;
  const m = k.m, b = k.model.base;
  m.paint({ s: SURF.brick, c: 0x7a4436 });
  m.box(1384.5, b + 4.6, 293.5, 0.7, 2.9, 0.9, 1, 0);
  if (k.lod > 1) return;
  const e = d.wall.e, a = p ? p.depth + 0.3 * Math.max(1, Math.ceil(d.rise / 0.18) - 1) - 0.2 : (f?.end ?? 1) - 0.05, end = 11.9, n = k.lod ? 3 : 8;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  m.paint({ s: SURF.concrete, c: 0xb8b4ac });
  for (let i = 0; i < n; i++) { const u = a + ((end - a) * i) / n, v = a + ((end - a) * (i + 1)) / n; m.faceTo([G(d.s - 0.75, u), G(d.s + 0.75, u), G(d.s + 0.75, v), G(d.s - 0.75, v)], 0, 1, 0); }
}

export default {
  id: 'osm:way/897350376',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
