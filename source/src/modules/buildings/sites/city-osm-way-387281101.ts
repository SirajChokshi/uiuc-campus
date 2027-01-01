import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

function walk(k: MassSite, e: Edge, path: [number, number][], hw: number, col: Surf) {
  if (k.col || k.lod === 2) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  k.m.paint(col);
  for (let j = 0; j + 1 < path.length; j++) {
    const [s0, o0] = path[j], [s1, o1] = path[j + 1], l = Math.hypot(s1 - s0, o1 - o0), us = (s1 - s0) / l, uo = (o1 - o0) / l;
    const n = Math.max(1, Math.ceil(l / (k.lod ? 4 : 1.5))), ext = j + 2 < path.length ? hw : 0;
    for (let q = 0; q < n; q++) {
      const a = (l * q) / n, b = q === n - 1 ? l + ext : (l * (q + 1)) / n;
      const C = (t: number, w: number) => G(s0 + us * t - uo * w, o0 + uo * t + us * w);
      k.m.faceTo([C(a, -hw), C(a, hw), C(b, hw), C(b, -hw)], 0, 1, 0);
    }
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const e = d.wall.e, c = d.s, m = k.m, y = k.model.base, fl = d.ground + d.rise, top = y + 4.75, hw = 3.15, dep = 2.7;
  const wh = { s: SURF.plain, c: 0xf0eee8 }, br = k.detail.style.wall;
  if (k.lod === 2 && !k.col) m.paint(br).ebox(e, c - hw, c + hw, d.ground - 0.5, fl, 0, dep, 1); else m.paint(br).ebox(e, c - hw, c + hw, d.ground - 0.5, fl - 0.1, 0, dep, 3);
  if (k.lod < 2 || k.col) m.paint({ s: SURF.concrete, c: 0xa8a398 }).ebox(e, c - hw - 0.03, c + hw + 0.03, fl - 0.1, fl, 0, dep + 0.03, 1);
  const st = D.steps(k, d.wall, { s0: c - 1.8, s1: c + 1.8, top: fl, ground: d.ground, out: dep, landing: 0, rails: 'both', rail: 'iron' });
  walk(k, e, [[c, (st?.end ?? 4) - 0.1], [c, 12.7]], 1.3, { s: SURF.concrete, c: 0xa9a49b });
  const seg = k.lod === 2 ? 4 : k.lod || k.col ? 6 : 12;
  for (const o of [-2.8, 2.8]) {
    const [x, z] = pt2(e, c + o, dep - 0.3);
    m.paint(wh).cyl(x, fl, z, 0.19, 0.16, top - 0.55 - fl, seg, false);
    if (!k.col && k.lod < 2) { m.ebox(e, c + o - 0.25, c + o + 0.25, fl, fl + 0.2, dep - 0.55, dep - 0.05, 1); m.ebox(e, c + o - 0.25, c + o + 0.25, top - 0.72, top - 0.55, dep - 0.55, dep - 0.05, 2); }
  }
  if (!k.col && k.lod < 2) for (const o of [-2.8, 2.8]) m.paint(wh).ebox(e, c + o - 0.2, c + o + 0.2, fl, top - 0.55, 0, 0.12, 3);
  const g = edgeAB([711.8, 786], [711.8, 798.5]);
  m.paint(br).ebox(g, 5.3, 7.2, y - 0.5, y + 4.0, 0, 0.55, 1);
  m.ebox(g, 5.8, 6.7, y + 4.0, y + 12.6, 0, 0.5, 1);
  if (k.col) return;
  if (k.lod === 2) { m.paint(wh).ebox(e, c - hw - 0.1, c + hw + 0.1, top - 0.55, top, 0, dep + 0.1); return; }
  m.paint(wh).ebox(e, c - hw - 0.05, c + hw + 0.05, top - 0.55, top - 0.15, 0, dep + 0.05);
  m.ebox(e, c - hw - 0.2, c + hw + 0.2, top - 0.15, top, 0, dep + 0.2);
  if (k.lod < 2) { m.ebox(e, c - hw - 0.12, c + hw + 0.12, top - 0.24, top - 0.15, 0, dep + 0.12, 2); m.ebox(e, c - hw - 0.08, c + hw + 0.08, top - 0.55, top - 0.47, 0, dep + 0.08, 2); }
  if (k.lod === 2) return;
  m.paint(br).faceTo([at(g, 5.3, y + 4.0, 0.55), at(g, 7.2, y + 4.0, 0.55), at(g, 6.7, y + 5.0, 0.55), at(g, 5.8, y + 5.0, 0.55)], -1, 0, 0);
  m.faceTo([at(g, 5.3, y + 4.0, 0), at(g, 5.3, y + 4.0, 0.55), at(g, 5.8, y + 5.0, 0.55), at(g, 5.8, y + 5.0, 0)], 0, 0.5, -1);
  m.faceTo([at(g, 7.2, y + 4.0, 0), at(g, 7.2, y + 4.0, 0.55), at(g, 6.7, y + 5.0, 0.55), at(g, 6.7, y + 5.0, 0)], 0, 0.5, 1);
  m.faceTo([at(g, 5.8, y + 5.0, 0), at(g, 6.7, y + 5.0, 0), at(g, 6.7, y + 5.0, 0.55), at(g, 5.8, y + 5.0, 0.55)], 0, 1, 0);
  m.paint({ s: SURF.dressed, c: 0xc8c0b0 }).ebox(g, 5.72, 6.78, y + 12.2, y + 12.35, 0, 0.58);
  const red = { s: SURF.metal, c: 0x8e2e26 };
  const flights = [[9.2, 8.2, 11.6, 4.8], [11.6, 4.8, 8.2, 0.1]];
  m.paint(red).ebox(g, 7.6, 9.3, y + 8.1, y + 8.2, 0, 1.0); m.ebox(g, 11.5, 12.5, y + 4.7, y + 4.8, 0, 1.0);
  m.ebox(g, 12.35, 12.45, y - 0.3, y + 4.7, 0.85, 0.95, 3);
  for (const [a, b, h] of [[7.6, 9.2, 8.2], [11.6, 12.5, 4.8]]) {
    m.ebox(g, a, b, y + h + 0.88, y + h + 0.93, 0.93, 0.98);
    for (const s of [a + 0.03, (a + b) / 2, b - 0.03]) m.ebox(g, s - 0.025, s + 0.025, y + h, y + h + 0.9, 0.93, 0.98, 3);
  }
  m.ebox(g, 12.45, 12.5, y + 5.68, y + 5.73, 0, 0.98); m.ebox(g, 7.6, 7.65, y + 9.08, y + 9.13, 0, 0.98);
  for (const [a, ya, b, yb] of flights) for (const o of [0.2, 0.95]) {
    m.beam(at(g, a, y + ya - 0.08, o), at(g, b, y + yb - 0.08, o), 0.16);
    m.beam(at(g, a, y + ya + 0.9, o), at(g, b, y + yb + 0.9, o), 0.05);
    if (k.lod === 0) for (let j = 1; j < 5; j++) { const s = a + ((b - a) * j) / 5, h = y + ya + ((yb - ya) * j) / 5; m.ebox(g, s - 0.02, s + 0.02, h, h + 0.9, o - 0.02, o + 0.02, 3); }
  }
  for (const [a, ya, b, yb] of flights) {
    const n = k.lod ? 7 : 16;
    for (let j = 1; j < n; j++) { const s = a + ((b - a) * j) / n, h = y + ya + ((yb - ya) * j) / n; m.ebox(g, s - 0.12, s + 0.12, h - 0.05, h, 0.2, 0.95); }
  }
  D.railing(k, d.wall, { path: [[c - hw + 0.1, top, 0.1], [c - hw + 0.1, top, dep - 0.1], [c + hw - 0.1, top, dep - 0.1], [c + hw - 0.1, top, 0.1]], kind: 'baluster', color: wh, h: 0.9 });
  for (const o of [-3.05, -1, 1, 3.05]) m.paint(wh).ebox(e, c + o - 0.13, c + o + 0.13, top, top + 1.0, dep - 0.23, dep + 0.03, 1);
  D.entrance(k, d, { kind: 'casing', head: 'cornice', sidelights: 0.35, color: wh });
  D.cornice(k, d.wall, { kind: 'modillion', color: wh, h: 0.5, d: 0.5 });
  D.cornice(k, D.wallsFacing(k, 'S'), { kind: 'classic', color: wh, h: 0.5, d: 0.4 });
  D.course(k, D.outerWalls(k), { y: y + 0.9, h: 0.15, d: 0.05, color: '#b5ad9e' });
  const ws = D.windows(k, [d.wall, ...D.wallsFacing(k, 'E'), ...D.wallsFacing(k, 'W')]);
  D.sill(k, ws, { kind: 'stone', h: 0.14, ext: 0.1, color: wh });
  m.paint(wh);
  for (const o of ws) {
    const q = o.wall.e, a = o.y1 + 0.04, b = o.y1 + 0.3;
    m.faceTo([at(q, o.s - 0.07, a, 0.05), at(q, o.s + 0.07, a, 0.05), at(q, o.s + 0.11, b, 0.05), at(q, o.s - 0.11, b, 0.05)], q.nx, 0, q.nz);
    if (k.lod === 0) m.faceTo([at(q, o.s - 0.07, a, 0), at(q, o.s + 0.07, a, 0), at(q, o.s + 0.07, a, 0.05), at(q, o.s - 0.07, a, 0.05)], 0, -1, 0);
  }
}

export default {
  id: 'osm:way/387281101',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, cornice: true, bands: true, noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
