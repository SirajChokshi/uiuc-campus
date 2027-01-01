
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xcfcfc8 };
const WALK: Surf = { s: SURF.concrete, c: 0x9a968e };
const G = { c: 368.8, hw: 4.3, rise: 2.1, depth: 3.2 };
const OV = 0.45, SIDEWALK = 1079.4;

type Plan = MassSite['detail']['roof'];

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const { m, mass: q, lod } = k, e = d.wall.e, c = (G.c - e.a[1]) * e.tz, a = c - G.hw, b = c + G.hw, dep = G.depth;
  const p = D.porch(k, d, { s0: a, s1: b, depth: dep, roof: 'none', rail: 'picket', stair: 2.0, color: WHITE });
  if (!p) return;
  const R = k.detail.roof, drop = (OV * (R.top - R.eave)) / ((q.box.maxX - q.box.minX) / 2);
  const under = q.y1 - drop - 0.2, beam = under - 0.12, o = dep - 0.16;
  m.paint(WHITE);
  for (const s of [a + 0.16, d.s - 1.15, d.s + 1.15, b - 0.16]) {
    if (lod === 2 && !k.col) m.wall(e, s - 0.12, s + 0.12, p.floor, beam, 0, 0, o + 0.1);
    else m.ebox(e, s - 0.11, s + 0.11, p.floor, beam, o - 0.11, o + 0.11, 3);
    if (lod === 0 && !k.col) {
      m.ebox(e, s - 0.15, s + 0.15, p.floor, p.floor + 0.25, o - 0.15, o + 0.15, 1);
      m.ebox(e, s - 0.15, s + 0.15, beam - 0.12, beam, o - 0.15, o + 0.15, 2);
    }
  }
  if (k.col) return;
  m.ebox(e, a, b, beam, q.y1, o - 0.14, dep - 0.04, 2);
  m.paint(k.detail.style.wall).wall(e, a, b, beam + 0.26, q.y1 + 0.01, a, q.y1, dep);
  m.paint(WHITE).ebox(e, a - 0.03, b + 0.03, beam, beam + 0.26, o - 0.14, dep + 0.03, 0);
  if (lod < 2) for (const [s0, s1] of [[a, a + 0.3], [b - 0.3, b]]) m.ebox(e, s0, s1, beam, q.y1, 0, o - 0.14, 2);
  if (lod < 2) m.paint(SOFFIT).faceTo([at(e, a, beam + 0.1, 0), at(e, b, beam + 0.1, 0), at(e, b, beam + 0.1, o), at(e, a, beam + 0.1, o)], 0, -1, 0);
  if (lod === 2) return;
  m.paint(WHITE).ebox(e, c - 0.5, c + 0.5, q.y1 + 0.45, q.y1 + 1.15, dep - 0.02, dep + 0.06, 3);
  m.paint({ s: SURF.louver, c: 0x8d8f8c }).wall(e, c - 0.4, c + 0.4, q.y1 + 0.55, q.y1 + 1.05, 0, 0, dep + 0.08);

  const n0 = Math.ceil(d.rise / 0.17), o0 = dep + Math.max(0, n0 - 1) * 0.32 - 0.1, o1 = SIDEWALK - e.a[0], n = lod ? 2 : 8, u = d.s - 0.7, v = d.s + 0.7;
  const P = (s: number, i: number, h = 0.06): P3 => { const [x, , z] = at(e, s, 0, o0 + ((o1 - o0) * i) / n); return [x, k.groundY(x, z) + h, z]; };
  m.paint(WALK);
  for (let i = 0; i < n; i++) {
    m.faceTo([P(u, i), P(v, i), P(v, i + 1), P(u, i + 1)], 0, 1, 0);
    for (const [s, g] of [[u, -1], [v, 1]]) m.faceTo([P(s, i), P(s, i + 1), P(s, i + 1, -0.3), P(s, i, -0.3)], e.tx * g, 0, e.tz * g);
  }
  m.faceTo([P(u, n), P(v, n), P(v, n, -0.3), P(u, n, -0.3)], e.nx, 0, e.nz);
}

export default {
  id: 'osm:way/897350646',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', bands: true });
    const A = model.masses[0].box, dm = model.detail![0], w = dm.walls.find((v) => v.e.nx > 0.9);
    if (!w) return;
    const O = dm.roof, y = O.eave, pitch = (O.top - y) / ((A.maxX - A.minX) / 2), drop = OV * pitch, lo = y - drop;
    const X = A.maxX, F = X + G.depth, g0 = G.c - G.hw, g1 = G.c + G.hw, top = y + G.rise, end = X - G.rise / pitch - 0.12, side = (drop * G.hw) / G.rise;
    const R: Plan = { ...O, faces: [...O.faces], walls: [...O.walls], ridges: [...O.ridges], eaves: O.eaves.filter((v) => v.rake || !v.q.every((p) => p[0] > X - 0.01)) };
    const put = (q: P3[], rake = false) => R.eaves.push({ q, rake });
    put([[X, y, g1], [X, y, A.maxZ + OV], [X + OV, lo, A.maxZ + OV], [X + OV, lo, g1 + side]]);
    put([[X, y, A.minZ - OV], [X, y, g0], [X + OV, lo, g0 - side], [X + OV, lo, A.minZ - OV]]);
    for (const s of [-1, 1]) {
      const z = G.c + s * G.hw, zo = z + s * side;
      R.faces.push([[F, y, z], [F, top, G.c], [end, top, G.c], [X - 0.12, y, z]]);
      put([[F, lo, zo], [F, top, G.c], [F + OV, top, G.c], [F + OV, lo, zo]], true);
      put([[F + OV, y, z], [X, y, z], [X + OV, lo, zo], [F + OV, lo, zo]]);
    }
    const e: Edge = { ...w.e, a: [F, w.e.a[1]], b: [F, w.e.b[1]] };
    R.ridges.push([[F, top, G.c], [end, top, G.c]]);
    R.walls.push({ e, pts: [[F, y, g1], [F, y, g0], [F, top, G.c]] });
    (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] })
      .crossings.push([A.maxZ - g1, A.maxZ - g0]);
    const H = O.heightAt;
    R.heightAt = (x, z) => (x > end && x <= X && z > g0 && z < g1 ? Math.max(H(x, z), y + G.rise * (1 - Math.abs(z - G.c) / G.hw)) : H(x, z));
    dm.roof = R;
  },
  draw: build,
  collide: build,
} satisfies Site;
