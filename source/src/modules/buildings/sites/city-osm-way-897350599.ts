import { SURF, pt2, type MassSite, type P3, type Site } from './_api.ts';

function walk(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o || k.lod === 2) return;
  const [x, z] = pt2(o.wall.e, o.s, 0), n = k.lod ? 1 : 3;
  const P = (dx: number, i: number): P3 => { const w = z + 0.8 + ((838.3 - z - 0.8) * i) / n; return [x + dx, k.groundY(x + dx, w) + 0.07, w]; };
  k.m.paint({ s: SURF.concrete, c: 0xa4a098 });
  for (let i = 0; i < n; i++) k.m.faceTo([P(-0.7, i), P(0.7, i), P(0.7, i + 1), P(-0.7, i + 1)], 0, 1, 0);
}

export default { id: 'osm:way/897350599', keepCorrections: true, draw: walk } satisfies Site;
