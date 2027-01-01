import { SURF, at, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WALK: Surf = { s: SURF.concrete, c: 0xb4b0a8 };
const TRIM: Surf = { s: SURF.plain, c: 0x4a4d50 };

export default {
  id: 'osm:way/284332676',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); },
  draw(k) {
    if (k.lod === 2) return;
    const o = D.mainDoor(k);
    if (!o) return;
    D.entrance(k, o, { kind: 'modern', head: 'plain', width: 0.12, d: 0.08, color: TRIM });
    const e = o.wall.e;
    const G = (s: number, d: number): P3 => { const p = at(e, s, 0, d); return [p[0], k.groundY(p[0], p[2]) + 0.06, p[2]]; };
    const strip = (s0: number, s1: number, d0: number, d1: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = d0 + ((d1 - d0) * i) / n, b = d0 + ((d1 - d0) * (i + 1)) / n;
        k.m.faceTo([G(s0, a), G(s1, a), G(s1, b), G(s0, b)], 0, 1, 0);
      }
    };
    k.m.paint(WALK);
    strip(o.s - 1.4, o.s + 1.4, 0, 1.4, 1);
    strip(o.s - 0.8, o.s + 0.8, 1.4, 7.4, k.lod ? 1 : 6);
    k.m.paint(TRIM);
    const top = k.model.base + 3.3;
    for (const w of D.outerWalls(k)) k.m.relief(w.e, -0.06, w.e.len + 0.06, top - 0.12, top + 0.03, 0.06, true);
  },
} satisfies Site;
