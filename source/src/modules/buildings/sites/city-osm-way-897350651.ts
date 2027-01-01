import { SURF, at, pt2, type Edge, type MassSite, type Site, type Surf, type P3 } from './_api.ts';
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

function cellar(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, frame: Surf) {
  if (k.col || k.lod === 2) return;
  k.m.paint(frame).wall(e, c - w / 2 - 0.08, c + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, 0, 0, 0.1);
  k.m.paint({ s: SURF.glass, c: 0x3a4248 }).wall(e, c - w / 2, c + w / 2, y0, y1, 0, 0, 0.115);
  if (k.lod === 0 && w > 1.2) { k.m.paint(frame); for (const t of [-1, 1]) k.m.wall(e, c + (t * w) / 6 - 0.03, c + (t * w) / 6 + 0.03, y0, y1, 0, 0, 0.13); }
}

function build(k: MassSite) {
  const m = k.m, y = k.model.base, cr = { s: SURF.plain, c: 0xece4cc }, conc = { s: SURF.concrete, c: 0xb3aea4 };
  const fine = !k.col && k.lod < 2;
  if (fine && !k.lod) {
    for (const w of D.outerWalls(k)) {
      const e = { ...w.e };
      m.paint(cr);
      for (const s of [0.1, e.len - 0.1]) m.relief(e, s - 0.1, s + 0.1, y + 1.1, k.mass.y1, 0.04, true);
      m.relief(e, 0, e.len, y + 1.0, y + 1.16, 0.1, true);
    }
  }
  if (k.mass.part === 1) {
    const w = k.detail.walls.find((q) => q.e.nz < -0.9);
    if (!w || !fine) return;
    const e = { ...w.e };
    const a = 0.3, b = 2.3, t = y + 4.0;
    m.paint(cr).ebox(e, a, b, t, t + 0.3, 0, 0.6);
    m.paint(k.detail.style.roof).faceTo([at(e, a - 0.05, t + 0.3, 0.66), at(e, b + 0.05, t + 0.3, 0.66), at(e, b + 0.05, t + 0.6, 0), at(e, a - 0.05, t + 0.6, 0)], 0, 1, -1);
    m.paint(cr);
    for (const [s, sg] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, t + 0.3, 0.6), at(e, s, t + 0.6, 0), at(e, s, t + 0.3, 0)], e.tx * sg, 0, 0);
    D.surround(k, D.windows(k, w), { casing: 0.12, head: 'cap', color: cr });
    return;
  }
  const d = D.mainDoor(k);
  if (!d) return;
  const e = { ...d.wall.e }, c = d.s, fl = d.ground + d.rise;
  const st = D.steps(k, d.wall, { s0: c - 0.95, s1: c + 0.95, top: fl, ground: d.ground, out: 0, landing: 0.7, rails: 'both', rail: 'picket', railColor: '#f2f0ea', color: '#a58f78' });
  walk(k, e, [[c, (st?.end ?? 2.2) - 0.1], [c, 7.1]], 0.7, conc);
  if (k.col) return;
  const t = fl + 2.4, hw = 1.9, dep = 1.3;
  m.paint(cr).ebox(e, c - hw, c + hw, t, t + 0.32, 0, dep);
  if (k.lod < 2) m.paint(k.detail.style.roof).faceTo([at(e, c - hw - 0.1, t + 0.32, dep + 0.1), at(e, c + hw + 0.1, t + 0.32, dep + 0.1), at(e, c + hw - 0.6, t + 0.62, 0), at(e, c - hw + 0.6, t + 0.62, 0)], 0, 1, -1);
  if (k.lod < 2) for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * (hw + 0.1), t + 0.32, dep + 0.1), at(e, c + sg * (hw - 0.6), t + 0.62, 0), at(e, c + sg * (hw + 0.1), t + 0.32, 0)], e.tx * sg, 1, 0);
  if (k.lod === 2) return;
  m.paint(cr);
  for (const sg of [-1, 1]) {
    const s = c + sg * 1.45;
    m.ebox(e, s - 0.08, s + 0.08, t - 1.0, t, 0, 0.16, 3);
    m.ebox(e, s - 0.08, s + 0.08, t - 0.16, t, 0, dep - 0.15, 2);
    m.beam(at(e, s, t - 0.95, 0.12), at(e, s, t - 0.12, dep - 0.3), 0.13);
  }
  if (k.lod === 0) {
    m.paint({ s: SURF.plain, c: 0xcfc6ac });
    for (let s = c - hw + 0.15; s < c + hw - 0.1; s += 0.2) m.wall(e, s, s + 0.04, t + 0.06, t + 0.26, 0, 0, dep + 0.01);
  }
  D.entrance(k, d, { kind: 'casing', color: cr, width: 0.16 });
  cellar(k, e, c - 3.8, 0.8, y + 0.3, y + 0.8, cr);
  cellar(k, e, c - 2.2, 1.1, y + 0.2, y + 0.65, cr);
  cellar(k, e, c + 2.9, 2.2, y + 0.2, y + 0.7, cr);
  D.surround(k, D.windows(k, d.wall), { casing: 0.13, head: 'cap', color: cr });
  D.eaves(k, d.wall, { frieze: 0.25, color: cr });
}

export default {
  id: 'osm:way/897350651',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
