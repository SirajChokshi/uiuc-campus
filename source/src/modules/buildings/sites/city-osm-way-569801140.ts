import { SURF, at, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X = -1215.6, ZC = 1890.1, HALF = 3.5, DEEP = 4.4;
const WHITE: Surf = { s: SURF.metal, c: 0xc4c8ca };

function entry(k: MassSite) {
  const m = k.m, b = k.model.base, y = b + 5.3, x1 = X + DEEP, cx = x1 - 0.45;
  m.paint(WHITE);
  for (const z of [ZC - HALF + 0.4, ZC + HALF - 0.4]) {
    const g = k.groundY(cx, z) - 0.3;
    m.cyl(cx, g, z, 0.22, 0.22, y - g, k.col ? 6 : k.lod === 0 ? 14 : k.lod === 1 ? 6 : 4, false);
  }
  if (k.col) return;
  m.box(X + DEEP / 2, y, ZC, DEEP, 0.35, HALF * 2, 1, 0, k.lod === 2 ? 1 : 0);
  const P = (x: number, z: number, up = 0.07): P3 => [x, k.groundY(x, z) + up, z];
  if (k.lod === 2) return;
  m.paint({ s: SURF.concrete, c: 0xb5b2aa }).faceTo([P(X, 1886.5), P(-1211.0, 1886.5), P(-1211.0, ZC + HALF), P(X, ZC + HALF)], 0, 1, 0);
  m.faceTo([P(-1214.2, 1883.5), P(-1210.6, 1883.5), P(-1210.6, 1886.6), P(-1214.2, 1886.6)], 0, 1, 0);
  m.paint({ s: SURF.plain, c: 0xd8dadb }).faceTo([[X, y - 0.02, ZC - HALF + 0.1], [x1 - 0.1, y - 0.02, ZC - HALF + 0.1], [x1 - 0.1, y - 0.02, ZC + HALF - 0.1], [X, y - 0.02, ZC + HALF - 0.1]], 0, -1, 0);
  m.paint(WHITE);
  for (const z of [1890.2, 1891.9, 1893.5]) m.box(X + 0.06, b, z, 0.14, 2.8, 0.09);
  m.box(X + 0.06, b + 2.72, ZC, 0.16, 0.12, 7.0);
  if (k.lod > 0) return;
  const bx = X + 0.5, bz = ZC + 0.6, f = k.groundY(bx, bz) + 0.07;
  m.paint({ s: SURF.metal, c: 0x2a2c2e });
  m.box(bx, f + 0.42, bz, 0.5, 0.05, 1.7, 1, 0, 0);
  m.box(bx - 0.24, f + 0.47, bz, 0.05, 0.45, 1.7);
  for (const o of [-0.8, 0.8]) m.box(bx, f, bz + o, 0.45, 0.62, 0.05);
}

function courses(k: MassSite, walls: Wall[]) {
  const m = k.m, b = k.model.base;
  for (const w of walls) {
    const e = w.e, wins = D.windows(k, w);
    m.paint({ s: SURF.plain, c: 0xa9aeb0 });
    for (const o of wins) {
      const [x, , z] = at(e, o.s, 0, 0.3);
      m.wall(e, o.s0, o.s1, Math.min(b, k.groundY(x, z)) - 0.2, o.y0, 0, 0, o.o + 0.02);
    }
    if (k.lod > 0) continue;
    m.paint({ s: SURF.plain, c: 0x8f8470 });
    for (const r of w.runs) {
      if (r.hide > b + 1) continue;
      for (let y = b + 0.4; y < k.top - 0.2; y += 0.42)
        for (const [s0, s1] of D.freeSpans(k, w, y, y + 0.03, { s0: r.s0, s1: r.s1, windows: true, least: 0.1 })) m.wall(e, s0, s1, y, y + 0.025, 0, 0, 0.015);
      const n = Math.max(1, Math.round((r.s1 - r.s0) / 2.5));
      for (let i = 1; i < n; i++) {
        const s = r.s0 + ((r.s1 - r.s0) * i) / n, hit = wins.find((o) => s > o.s0 - 0.1 && s < o.s1 + 0.1);
        m.wall(e, s - 0.012, s + 0.012, hit ? hit.y1 + 0.05 : b - 0.2, k.top - 0.1, 0, 0, 0.018);
      }
    }
  }
}

function build(k: MassSite) {
  if (k.mass.part === 1) entry(k);
  if (k.col || k.lod === 2) return;
  const walls = D.outerWalls(k);
  if (k.mass.part === 0) courses(k, walls);
  if (k.lod > 0) return;
  D.sill(k, D.windows(k, walls), { kind: 'metal', color: 0x8e9496 });
}

export default {
  id: 'osm:way/569801140',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
