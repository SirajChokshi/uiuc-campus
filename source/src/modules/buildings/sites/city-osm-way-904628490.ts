import { SURF, at, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

function shut(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, sw: number, col: Surf) {
  if (k.col || k.lod === 2) return;
  k.m.paint(col);
  for (const sg of [-1, 1]) { const a = c + sg * (w / 2 + 0.1 + sw / 2); k.m.relief({ ...e }, a - sw / 2, a + sw / 2, y0, y1, 0.07, k.lod > 0); }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const e = { ...d.wall.e }, m = k.m, dk = { s: SURF.plain, c: 0x2c302f }, wh = { s: SURF.plain, c: 0xf2f0ea };
  const fl = d.ground + d.rise, ceil = fl + 2.45, a = 0.15, b = e.len - 0.15, c = d.s, dep = 2.3, sw = 1.0, po = dep - 0.25;
  m.paint(dk).ebox(e, a, b, d.ground - 0.6, fl, 0, dep, 1);
  D.steps(k, d.wall, { s0: c - sw, s1: c + sw, top: fl, ground: d.ground, out: dep, landing: 0, rails: 'none', color: dk });
  const posts = [a + 0.25, c - sw - 0.3, c + sw + 0.3, b - 0.25];
  for (const s of posts) {
    m.paint(dk).ebox(e, s - 0.24, s + 0.24, fl, fl + 0.85, po - 0.24, po + 0.24, 3);
    m.paint(wh).ebox(e, s - 0.15, s + 0.15, fl + 0.85, ceil, po - 0.15, po + 0.15, 3);
    if (!k.col && k.lod === 0) {
      m.paint(wh).ebox(e, s - 0.28, s + 0.28, fl + 0.85, fl + 0.93, po - 0.28, po + 0.28);
      m.paint(dk).ebox(e, s - 0.18, s + 0.18, ceil - 0.12, ceil, po - 0.18, po + 0.18, 2);
      m.paint(wh).faceTo([at(e, s - 0.14, fl + 0.2, po + 0.25), at(e, s + 0.14, fl + 0.2, po + 0.25), at(e, s + 0.14, fl + 0.7, po + 0.25), at(e, s - 0.14, fl + 0.7, po + 0.25)], e.nx, 0, e.nz);
    }
  }
  if (k.col) {
    m.ebox(e, a, posts[1], fl, fl + 0.9, po - 0.05, po + 0.05); m.ebox(e, posts[2], b, fl, fl + 0.9, po - 0.05, po + 0.05);
    for (const s of [posts[0], posts[3]]) m.ebox(e, s - 0.05, s + 0.05, fl, fl + 0.9, 0, po);
    return;
  }
  const t = ceil + 0.36, A = a - 0.25, Z = b + 0.25, O = dep + 0.25, rise = 0.45;
  m.paint(dk).ebox(e, a, b, ceil, t, 0, dep, 2);
  m.paint(k.detail.style.roof);
  m.faceTo([at(e, A, t, O), at(e, Z, t, O), at(e, Z - 1.4, t + rise, 0), at(e, A + 1.4, t + rise, 0)], e.nx, 1.5, e.nz);
  m.faceTo([at(e, A, t, O), at(e, A + 1.4, t + rise, 0), at(e, A, t, 0)], -e.tx, 1.5, -e.tz);
  m.faceTo([at(e, Z, t, O), at(e, Z - 1.4, t + rise, 0), at(e, Z, t, 0)], e.tx, 1.5, e.tz);
  if (k.lod === 2) return;
  m.paint(wh).ebox(e, A, Z, t - 0.08, t + 0.02, 0, O, 2);
  for (const path of [[[posts[0], fl, 0.05], [posts[0], fl, po], [posts[1], fl, po]], [[posts[2], fl, po], [posts[3], fl, po], [posts[3], fl, 0.05]]] as [number, number, number][][])
    D.railing(k, d.wall, { path, kind: 'picket', color: wh, h: 0.8 });
  if (k.lod === 0) {
    const q = c - 1.45;
    m.paint({ s: SURF.wood, c: 0x7a5a3c }).ebox(e, q - 0.5, q + 0.5, fl + 0.4, fl + 0.47, 0.15, 0.6);
    m.ebox(e, q - 0.5, q + 0.5, fl + 0.6, fl + 0.9, 0.12, 0.17);
    for (const u of [-0.45, 0.45]) { m.ebox(e, q + u - 0.03, q + u + 0.03, fl, fl + 0.9, 0.12, 0.18, 3); m.ebox(e, q + u - 0.03, q + u + 0.03, fl, fl + 0.4, 0.52, 0.58, 3); }
  }
  D.entrance(k, d, { kind: 'casing', color: wh });
  const ws = D.windows(k, d.wall);
  D.surround(k, ws, { casing: 0.1, head: false, color: wh });
  for (const o of ws) shut(k, d.wall.e, o.s, o.width, o.y0, o.y1, 0.5, { s: SURF.louver, c: 0x2c302f });
  D.eaves(k, D.outerWalls(k), { frieze: 0.25, color: wh });
}

export default {
  id: 'osm:way/904628490',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
