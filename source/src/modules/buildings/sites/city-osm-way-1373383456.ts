import { SURF, pt2, type Door, type P3, type Site } from './_api.ts';

const reach = new WeakMap<Door, number>();

export default {
  id: 'osm:way/1373383456',
  keepCorrections: true,
  arrange(city, model) {
    for (const o of model.doors ?? []) {
      if (o.kind !== 'garage') continue;
      let d = 6, walk = 0;
      for (let t = 1; t < 11.5; t += 0.25) {
        const [x, z] = pt2(o.wall.e, o.s, t), near = city.geo.roadsNear(x, z, 8).filter((h) => h.road.kind !== 'rail' && h.dist < Math.max(0.8, (h.road.width || 1.6) / 2));
        if (!near.length) continue;
        if (near.some((h) => h.road.kind !== 'footway' && h.road.kind !== 'path')) { d = t + 0.1; walk = 0; break; }
        if (!walk) walk = t;
      }
      if (walk) d = 11.5;
      reach.set(o, d);
    }
  },
  draw(k) {
    for (const o of k.doors) {
      const d = reach.get(o);
      if (!d) continue;
      const e = o.wall.e, hw = o.w / 2 + 0.3, n = k.lod === 2 ? 1 : Math.ceil(d / 1.5);
      const P = (s: number, i: number): P3 => { const [x, z] = pt2(e, s, (d * i) / n); return [x, k.groundY(x, z) + 0.06, z]; };
      k.m.paint({ s: SURF.concrete, c: 0xb5b1a8 });
      for (let i = 0; i < n; i++) k.m.faceTo([P(o.s - hw, i), P(o.s + hw, i), P(o.s + hw, i + 1), P(o.s - hw, i + 1)], 0, 1, 0);
    }
  },
} satisfies Site;
