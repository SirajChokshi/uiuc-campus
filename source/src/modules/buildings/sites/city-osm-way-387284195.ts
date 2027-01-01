import { SURF, at, pt2, type Edge, type MassSite, type Site, type Surf, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

function shut(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, sw: number, col: Surf) {
  if (k.col || k.lod === 2) return;
  k.m.paint(col);
  for (const sg of [-1, 1]) { const a = c + sg * (w / 2 + 0.1 + sw / 2); k.m.relief({ ...e }, a - sw / 2, a + sw / 2, y0, y1, 0.07, k.lod > 0); }
}

function letters(k: MassSite, e: Edge, s: number, y: number, h: number, o: number) {
  const S2 = [[-0.62, 0.5, -0.12, 0.5], [-0.12, 0.5, -0.62, -0.5], [-0.62, -0.5, -0.12, -0.5], [0.37, -0.5, 0.37, 0.5], [0.12, 0.5, 0.12, 0.1], [0.12, 0.1, 0.37, -0.08], [0.62, 0.5, 0.62, 0.1], [0.62, 0.1, 0.37, -0.08]];
  for (const [u0, v0, u1, v1] of S2) {
    const l = Math.hypot(u1 - u0, v1 - v0), t = 0.06, nu = (-(v1 - v0) / l) * t, nv = ((u1 - u0) / l) * t;
    const P = (u: number, v: number) => at(e, s + u * h, y + v * h, o);
    k.m.faceTo([P(u0 + nu, v0 + nv), P(u1 + nu, v1 + nv), P(u1 - nu, v1 - nv), P(u0 - nu, v0 - nv)], e.nx, 0, e.nz);
  }
}

function build(k: MassSite) {
  const m = k.m, y = k.model.base, wh = { s: SURF.plain, c: 0xf2f0ea }, br = { s: SURF.brick, c: 0x9a5440 }, cap = { s: SURF.concrete, c: 0x8f8a80 }, iron = { s: SURF.metal, c: 0x232323 };
  const fine = !k.col && k.lod < 2;
  if (k.mass.part === 1) {
    if (!fine) return;
    const t = k.mass.y1;
    m.paint(wh).box(790.35, t - 0.3, 673.1, 5.4, 0.35, 3.5);
    const w = k.detail.walls.find((q) => q.e.nx > 0.9);
    if (w) { const s0 = w.e.a[1] - 671.3, s1 = w.e.a[1] - 674.7 + 0.1; D.railing(k, w, { path: [[s0, t, -0.1], [s1, t, -0.1], [s1, t, -5.0], [s0, t, -5.0]], kind: 'cross', color: wh, h: 0.95 }); }
    return;
  }
  const d = D.mainDoor(k);
  if (!d) return;
  const e = { ...d.wall.e }, c = d.s, fl = d.ground + d.rise, top = y + 4.3, hw = 1.9, dep = 2.3;
  m.paint(br).ebox(e, c - hw, c + hw, d.ground - 0.5, fl, 0, dep, 1);
  D.steps(k, d.wall, { s0: c - 1.5, s1: c + 1.5, top: fl, ground: d.ground, out: dep, landing: 0, rails: 'both', rail: 'iron', color: '#8a5a4c' });
  const seg = k.lod === 2 ? 4 : k.lod || k.col ? 6 : 12;
  m.paint(wh);
  for (const o of [-1.6, 1.6]) {
    const [x, z] = pt2(e, c + o, dep - 0.3);
    m.cyl(x, fl, z, 0.17, 0.14, top - 0.5 - fl, seg, false);
    if (fine && !k.lod) { m.ebox(e, c + o - 0.22, c + o + 0.22, fl, fl + 0.18, dep - 0.52, dep - 0.08, 1); m.ebox(e, c + o - 0.22, c + o + 0.22, top - 0.65, top - 0.5, dep - 0.52, dep - 0.08, 2); m.ebox(e, c + o - 0.16, c + o + 0.16, fl, top - 0.5, 0, 0.1, 3); }
  }
  const G = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
  {
    const s = c + 5.0, o = 8.0, g = G(s, o), pw = 1.0;
    m.paint(br); for (const sg of [-1, 1]) m.ebox(e, s + sg * pw - 0.25, s + sg * pw + 0.25, g - 0.5, g + 1.55, o - 0.25, o + 0.25, 1);
    if (k.col) m.ebox(e, s - 0.8, s + 0.8, g, g + 1.3, o - 0.06, o + 0.06);
    else if (fine) {
      const n = k.lod ? 4 : 10;
      const shape = (r: number, q: number): P3[] => [at(e, s - r, g + 1.1 - r, q), at(e, s + r, g + 1.1 - r, q), ...Array.from({ length: n + 1 }, (_, j) => at(e, s + r * Math.cos((j / n) * Math.PI), g + 1.05 + r * 0.6 * Math.sin((j / n) * Math.PI), q))];
      m.paint(cap); for (const sg of [-1, 1]) m.ebox(e, s + sg * pw - 0.3, s + sg * pw + 0.3, g + 1.55, g + 1.64, o - 0.3, o + 0.3);
      m.paint({ s: SURF.plain, c: 0x1c1c1c }).faceTo(shape(0.78, o + 0.05), e.nx, 0, e.nz); m.faceTo(shape(0.78, o - 0.05), -e.nx, 0, -e.nz);
      m.paint(wh).faceTo(shape(0.69, o + 0.065), e.nx, 0, e.nz);
      m.paint({ s: SURF.plain, c: 0x1c1c1c }).wall(e, s - 0.36, s + 0.36, g + 0.62, g + 1.14, 0, 0, o + 0.08);
      if (!k.lod) { m.paint({ s: SURF.plain, c: 0xc9a24a }); letters(k, e, s, g + 0.88, 0.36, o + 0.095); }
      if (k.lod === 0) k.signs.push({ text: 'ALPHA EPSILON CHAPTER', p: at(e, s, g + 0.52, o + 0.09), nx: e.nx, nz: e.nz, w: 1.2, h: 0.13, fg: 0x1c1c1c, bg: 0xf2f0ea, serif: true, lit: false });
    }
  }
  if (k.col) return;
  if (k.lod === 2) { m.paint(wh).ebox(e, c - hw - 0.1, c + hw + 0.1, top - 0.5, top, 0, dep + 0.1); return; }
  m.paint(wh).ebox(e, c - hw, c + hw, top - 0.5, top - 0.14, 0, dep);
  m.ebox(e, c - hw - 0.15, c + hw + 0.15, top - 0.14, top, 0, dep + 0.15);
  D.railing(k, d.wall, { path: [[c - hw + 0.1, top, 0.1], [c - hw + 0.1, top, dep - 0.1], [c + hw - 0.1, top, dep - 0.1], [c + hw - 0.1, top, 0.1]], kind: 'iron', color: iron, h: 0.95 });
  if (!k.lod) for (const sg of [-1, 1]) D.railing(k, d.wall, { path: [[c + sg * (hw - 0.08), fl, 0.1], [c + sg * (hw - 0.08), fl, dep - 0.5]], kind: 'iron', color: iron, h: 0.9 });
  D.entrance(k, d, { kind: 'pilaster', head: 'cornice', sidelights: 0.28, color: wh });
  for (const [s, ww, a, b, sh] of [[3.5, 1.9, 4.9, 6.5, 0.45], [3.5, 1.5, 1.75, 3.35, 0.45], [5.75, 0.55, 2.2, 3.3, 0.26], [13.5, 1.9, 4.9, 6.5, 0.45], [13.5, 1.5, 1.75, 3.35, 0.45], [11.25, 0.55, 2.2, 3.3, 0.26], [8.5, 2.6, 4.35, 6.4, 0.4]]) shut(k, e, s, ww, y + a, y + b, sh, { s: SURF.louver, c: 0x2c4638 });
  D.eaves(k, d.wall, { frieze: 0.3, color: wh });
  m.paint(wh);
  for (const s of [0.09, e.len - 0.09]) m.relief(e, s - 0.09, s + 0.09, y + 0.7, k.mass.y1, 0.04, true);
}

export default {
  id: 'osm:way/387284195',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, cornice: true, bands: true, noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
