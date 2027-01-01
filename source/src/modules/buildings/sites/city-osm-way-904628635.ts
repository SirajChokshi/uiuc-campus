import { SURF, pt2, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

export default {
  id: 'osm:way/904628635',
  keepCorrections: true,
  draw(k) {
    const d = D.mainDoor(k);
    if (!d || k.lod >= 2) return;
    const P = (u: number, o: number): [number, number, number] => { const [x, z] = pt2(d.wall.e, d.s + u, o); return [x, k.groundY(x, z) + 0.06, z]; };
    k.m.paint({ c: 0xa8a49a, s: SURF.concrete });
    const rows = [1.2, 3.2, 5.2, 7.3];
    for (let i = 1; i < rows.length; i++) k.m.faceTo([P(-0.65, rows[i - 1]), P(0.65, rows[i - 1]), P(0.65, rows[i]), P(-0.65, rows[i])], 0, 1, 0);
  },
} satisfies Site;
