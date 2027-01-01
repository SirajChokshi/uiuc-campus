import { SURF, at, pt2, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const e = d.wall.e, m = k.m, fl = d.ground + d.rise, ceil = fl + 2.5, a = 0.8, b = e.len - 0.8, c = e.len / 2, dep = 2.6, sw = 1.1;
  const wh = { s: SURF.plain, c: 0xf0eee8 }, roof = k.detail.style.roof;
  m.paint(k.detail.style.wall).ebox(e, a, b, d.ground - 0.6, fl - 0.12, 0, dep, 3);
  m.paint({ s: SURF.concrete, c: 0xa8a398 }).ebox(e, a - 0.03, b + 0.03, fl - 0.12, fl, 0, dep + 0.03, 1);
  D.steps(k, d.wall, { s0: c - sw, s1: c + sw, top: fl, ground: d.ground, out: dep, landing: 0, rails: 'none', cheeks: true, color: '#a8a398' });
  const posts = [a + 0.2, c - sw - 0.2, c + sw + 0.2, b - 0.2];
  m.paint(wh);
  for (const s of posts) {
    const [x, z] = pt2(e, s, dep - 0.25);
    m.cyl(x, fl, z, 0.15, 0.13, ceil - fl, k.lod || k.col ? 6 : 10, false);
    if (!k.col && k.lod === 0) m.ebox(e, s - 0.2, s + 0.2, fl, fl + 0.18, dep - 0.45, dep - 0.05, 1);
  }
  for (const [u, v, o] of [[posts[0], posts[1], -1], [posts[2], posts[3], 1]]) {
    const end = o < 0 ? u : v;
    const path: [number, number, number][] = o < 0 ? [[end, fl, 0.05], [u, fl, dep - 0.25], [v, fl, dep - 0.25]] : [[u, fl, dep - 0.25], [v, fl, dep - 0.25], [end, fl, 0.05]];
    D.railing(k, d.wall, { path, kind: 'picket', color: wh, h: 0.85 });
  }
  if (k.col) return;
  const t = ceil + 0.24, A = a - 0.2, Z = b + 0.2, O = dep + 0.2, rise = 0.55;
  m.paint(wh).ebox(e, a, b, ceil, t, 0, dep);
  m.paint(roof);
  m.faceTo([at(e, A, t, O), at(e, Z, t, O), at(e, Z - 1.6, t + rise, 0), at(e, A + 1.6, t + rise, 0)], e.nx, 1.5, e.nz);
  m.faceTo([at(e, A, t, O), at(e, A + 1.6, t + rise, 0), at(e, A, t, 0)], -e.tx, 1.5, -e.tz);
  m.faceTo([at(e, Z, t, O), at(e, Z - 1.6, t + rise, 0), at(e, Z, t, 0)], e.tx, 1.5, e.tz);
  if (k.lod < 2) m.paint(wh).faceTo([at(e, A, t - 0.01, 0), at(e, Z, t - 0.01, 0), at(e, Z, t - 0.01, O), at(e, A, t - 0.01, O)], 0, -1, 0);
  for (const o of k.doors) D.entrance(k, o, { kind: 'casing', color: wh });
  D.surround(k, D.windows(k, d.wall), { head: 'stone', color: '#d6cfc0' });
}

export default {
  id: 'osm:way/897350494',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' }); },
  draw: build,
  collide: build,
} satisfies Site;
