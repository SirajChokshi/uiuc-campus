

import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import type { Light } from '../realism/mf-craft-windows.ts';
import { material, SURF as S, TRIM as BITS, type Surf } from './_api.ts';
import { afar, clutter, condenser, deck, fence, guard, hash, joinWalls, lantern, rakes, refit } from './_the-courtyard-on-randolph-craft.ts';
import { L, R, Rails, SLAB, T, brush, craft, dim, downlight, fitted, flight, inset, mailbank, mat, meters, paint, pillar, rails, roofOn, spread, type Entry, type Face, type Look, type Opening, type Work } from './_the-courtyard-on-randolph-kit.ts';

const F0 = 0.3, FH = 2.7, FLOORS = [F0, F0 + FH, F0 + 2 * FH];
const RAIL = paint(0xc4c1b8), POST = paint(0xb5b1a7), DECK = paint(0x8d877c), BRONZE = paint(0x4a4038, S.metal);
const SASH: Look = { frame: 0xd2cec4, cols: 1, rows: 2, recess: 0.16, frameW: 0.055, lit: 0.5, trim: 0xd6d1c6, trimBits: BITS.surround | BITS.sill };
const WIDE: Look = { ...SASH, cols: 2, rows: 1 };
const SLIDE: Look = { ...SASH, cols: 2, rows: 1, frameW: 0.06, recess: 0.16, trimBits: BITS.surround };

interface Pal { brick: Surf; lap: Surf; roof: Surf }
const seedOf = (F: Face, s: number, h = 0) => s * 3.1 + h * 7.3 + F.e.a[0] * 0.37 + F.e.a[1] * 0.91;

function dress(F: Face, list: Opening[], rich: boolean) {
  refit(F, list, (o) => {
    const k = seedOf(F, o.s0, o.h0), r = (i: number) => hash(k, i), drop = r(1) < 0.6 ? 0.15 + r(2) * 0.8 : 0;
    const one = (j: number): Light => ({ kind: 'hung', ...(drop ? { blinds: Math.min(1, drop * (0.8 + 0.4 * r(3 + j))) } : {}) });
    return { lights: o.win.cols > 1 ? [one(0), one(1)] : [one(0)], frameW: 0.055, mullion: 0.07, plain: !rich, blindSurf: [0xb8b2a2, 0xa39a86, 0x8f969a][Math.floor(r(9) * 3)] };
  });
}

const storeys = (F: Face) => (F.top > 7 ? 3 : 2);

function strip(F: Face, P: Pal, c: number, w = 0.95, look = SASH, rich = false) {
  const lap = dim(P.lap, 0.95 + 0.08 * hash(seedOf(F, c), 4));
  dress(F, F.grid(c, w, F0, 0.8, 1.45, FH, storeys(F), look, 1, w + 0.3, lap), rich);
}

function stack(F: Face, P: Pal, c: number, w: number, D: number, fenced = false, to?: number) {
  const W = F.W, a = c - w / 2, z = c + w / 2, g0 = F.g(c, D / 2), seed = seedOf(F, c), up = FLOORS.slice(1, storeys(F));
  const doors = F.grid(c, 1.8, F0 - 0.05, 0.1, 2.05, FH, storeys(F), SLIDE, 1, 2.2, dim(P.lap, 0.96 + 0.06 * hash(seed, 5)));
  if (to !== undefined) spread(F, to);
  refit(F, doors, (o) => {
    const k = seed + o.row * 11, r = (i: number) => hash(k, i), drop = r(1) < 0.65 ? 0.3 + r(2) * 0.7 : 0;
    return { lights: [{ kind: 'fixed', ...(drop ? { blinds: drop } : {}) }, { kind: 'slide', ...(drop && r(3) < 0.5 ? { blinds: drop * 0.8 } : {}) }], frameW: 0.06, mullion: 0.07, plain: !fenced, blindSurf: 0xb3ad9e };
  });
  const ps = [a + 0.08, z - 0.08], po = D - 0.08;
  F.on((k, b) => {
    const g = brush(k, b, F);
    if (k.lod > 1) {
      afar(g, a, z, up, D, RAIL, DECK, F0 - 0.02);
      if (fenced) {
        const e = D + 0.23, y1 = g0 + 1.74;
        g.use(RAIL, 0.95).front(a, z, F0 + 0.58, y1, e);
        for (const [s, d] of [[a, -1], [z, 1]]) g.q([s, g0, 0], [s, g0, e], [s, y1, e], [s, y1, 0], [d, 0, 0]);
      }
      return;
    }
    g.use(POST);
    const head = up[up.length - 1] + 1.05;
    for (const s of ps) pillar(g, s, po, g0 - 0.3, head, 0.07);
    for (const f of up) {
      deck(g, a, z, f, D, RAIL, DECK, fenced);
      guard(g, [a + 0.15, po], [z - 0.15, po], f, RAIL, fenced);
      for (const s of ps) guard(g, [s, 0.02], [s, po - 0.07], f, RAIL, fenced);
    }
    g.use(SLAB).box(a, z, g0 - 0.4, F0 - 0.02, 0, D + 0.2, 0.01, L | R | T);
    if (fenced) {
      const e = D + 0.23, y0 = g0 - 0.2, y1 = g0 + 1.7;
      fence(g, [a + 0.03, 0.02], [a + 0.03, e], y0, y1, RAIL, 1);
      fence(g, [a + 0.03, e], [z - 0.03, e], y0, y1, RAIL, 40);
      fence(g, [z - 0.03, e], [z - 0.03, 0.02], y0, y1, RAIL, 80);
    } else guard(g, [a + 0.15, po], [z - 0.15, po], F0 - 0.02, RAIL, false, 0.9);
    doors.forEach((o, i) => {
      const y = i ? FLOORS[i] : F0 - 0.02;
      if (fenced || hash(seed, 20 + i) < 0.5) lantern(g, o.s1 + 0.4, o.h1 - 0.25, !g.close && !fenced);
      if (!(fenced && i) && hash(seed, 30 + i) < 0.85) clutter(g, a + 0.15, z - 0.15, y, D, seed + i * 17, !g.close && !i, !i);
    });
  });
  W.solid((b) => F.box(b, a, z, g0 - 0.4, g0 + (fenced ? 1.7 : 0.9), 0, D + 0.2), F.i);
  if (fenced) {
    rails(W, F, (h) => up.forEach((f, i) => Rails.furnish(h, a + 0.2, z - 0.2, 0.1, D - 0.2, f, { kind: 'balcony', chance: 1, seed: seed + i * 7.7 })), { i: F.i, upto: 0, solid: false });
    W.light(F.p(c + 1.2, FLOORS[1] + 1.6, 1.0), { intensity: 3, range: 9 });
  }
}

function footing(F: Face, end = F.len) {
  const cuts = [0, ...(F.W.m.doors ?? []).filter((o) => o.wall === F.w).map((o) => o.s).sort((p, q) => p - q).flatMap((c) => [c - 1.3, c + 1.3]), end];
  craft(F.W, F, (g) => {
    g.use(paint(0x9a958b, S.concrete));
    for (let r = 0; r < cuts.length; r += 2) {
      const a = cuts[r], len = cuts[r + 1] - a, n = g.hi ? Math.max(1, Math.round(len / 4)) : 1;
      for (let i = 0; i < n; i++) {
        const p = a + (len * i) / n, q = a + (len * (i + 1)) / n, yp = Math.min(F0, F.g(p) + 0.25), yq = Math.min(F0, F.g(q) + 0.25);
        g.q([p, yp - 1, 0.015], [q, yq - 1, 0.015], [q, yq, 0.015], [p, yp, 0.015], [0, 0, 1], 0.2, 0.9);
      }
    }
  }, F.i, 2);
}

function entrance(W: Work, P: Pal, E: Entry) {
  const { F, c, floor } = E;
  const [a, z, , top] = inset(E, { kind: 'storefront', color: BRONZE, frame: BRONZE, sidelights: 0.3, mid: 1.0, closer: true }, 0.3, P.brick);
  flight(W, F, c - 1.3, c + 1.3, 1.4, floor, E.g, { i: F.i });
  const cy = top + 0.15;
  craft(W, F, (g) => {
    if (g.lod > 1) g.use(BRONZE).block(c - 1.4, c + 1.4, cy, cy + 0.16, 0, 1.3, 0, 1, T);
    else g.use(BRONZE).box(c - 1.4, c + 1.4, cy, cy + 0.16, 0, 1.3, 0.01);
    if (g.lod > 1) return;
    if (!g.hi) {
      g.use(BRONZE);
      for (const s of [c - 1.25, c + 1.25]) g.bar([s, cy + 0.16, 1.15], [s, cy + 0.9, 0], 0.03);
      g.use(paint(0xa9a8a2, S.metal), 0.75).front(z + 0.34, z + 0.96, floor + 0.97, floor + 1.42, 0.18);
      g.use(paint(0x8c8f92, S.metal)).front(a - 0.4, a - 0.22, floor + 1.2, floor + 1.5, 0.04);
    } else {
      for (const s of [c - 1.25, c + 1.25]) g.tube([[s, cy + 0.16, 1.15], [s, cy + 0.9, 0]], 0.015, 6, false);
      downlight(g, c, cy, 0.7);
      mailbank(g, z + 0.65, floor + 1.0, 4, 3);
      g.use(paint(0x8c8f92, S.metal)).box(a - 0.4, a - 0.22, floor + 1.2, floor + 1.5, 0, 0.04);
    }
    g.use(paint(0x1c1d1f)).front(a - 0.37, a - 0.25, floor + 1.3, floor + 1.45, 0.044); mat(g, c, floor);
  }, F.i, 2);
  W.sign(F, '713', c, cy + 0.08, 0.5, 0.13, 0xf0ece2, BRONZE.c, 1.31);
  if (E.o.main) W.light(F.p(c, cy - 0.6, 1.0), { intensity: 2, range: 10 });
  dress(F, F.grid(c, 1.4, F0 + FH, 1.05, 1.25, FH, 2, WIDE, 1, 1.7, P.lap), false);
}

function cluster(F: Face, c: number, d: number, along = false) {
  const k = seedOf(F, c);
  const pts = [-1.4, 0, 1.35].map((u, i) => { const v = u + (hash(k, i) - 0.5) * 0.5, w = (hash(k, i + 5) - 0.5) * 0.9; return along ? [c + w, -d - v] : [c + v, -d - w]; });
  const hs = pts.map(([s, o]) => roofOn(F, s, o));
  craft(F.W, F, (g) => pts.forEach(([s, o], i) => condenser(g, s, hs[i], o, k + i * 3)), F.i, 1);
}

const unloadMade = () => (fitted('osm:way/618856546', (W) => {
  const Sth = W.face(-1575, -34.7, 0), E = W.face(-1545.5, -40, 0), N = W.face(-1570, -44.7, 0), Wst = W.face(-1595, -40, 0);
  const wS = W.face(-1550, -15.1, 1), wE = W.face(-1545.5, -25, 1), wW = W.face(-1555.3, -25, 1);
  const P: Pal = { brick: E.wall, lap: material('siding_fiber_cement_lap', '#bdb5a4', paint(0xbdb5a4, S.siding)), roof: E.d.style.roof };
  const R0 = wE.d.roof;
  wE.d.roof = { ...R0, eaves: R0.eaves.filter((v) => !v.rake || v.q[0][2] > -30).map((v) => (v.rake ? v : { ...v, q: v.q.map(([x, y, z]): [number, number, number] => [x, y, Math.max(z, -34.7)]) })) };

  joinWalls(W);
  strip(E, P, 3.6, 0.95, SASH, true); strip(E, P, 8.3, 0.95, SASH, true);
  stack(wE, P, 8.4, 4.2, 1.7, true);
  strip(wE, P, 3.2, 0.95, SASH, true); strip(wE, P, 14.2, 0.95, SASH, true); strip(wE, P, 17.6, 1.5, WIDE, true);

  for (const [c, w, to] of [[2.2, 3.6, 0], [17.0, 4.4], [34.0, 4.0], [47.3, 3.6, N.len]]) stack(N, P, c, w, 1.4, false, to);
  for (const c of [7.2, 11.6, 23.0, 28.2, 39.6, 43.2]) strip(N, P, c, c === 11.6 || c === 28.2 ? 1.5 : 0.95, c === 11.6 || c === 28.2 ? WIDE : SASH);

  stack(Wst, P, 5, 3.8, 1.2);
  strip(Wst, P, 1.5, 0.8); strip(Wst, P, 8.5, 0.8);

  for (const o of W.m.doors ?? []) entrance(W, P, W.entry(o, F0, 1.0, 2.1, BRONZE.c, 'glass'));
  stack(Sth, P, 3.6, 3.8, 1.5, false, 0); stack(Sth, P, 14.2, 3.6, 1.4); stack(Sth, P, 20.0, 3.4, 1.4); stack(Sth, P, 29.6, 3.8, 1.5);
  for (const c of [17.1, 34.5, 37.6]) strip(Sth, P, c, c === 34.5 ? 1.5 : 0.95, c === 34.5 ? WIDE : SASH);
  stack(wS, P, 8.0, 3.2, 1.4); strip(wS, P, 2.4); strip(wS, P, 4.8);
  stack(wW, P, 16.9, 4.0, 1.3, false, wW.len);
  for (const c of [3.5, 7.5, 11.5]) strip(wW, P, c, c === 7.5 ? 1.5 : 0.95, c === 7.5 ? WIDE : SASH);
  craft(W, wS, (g) => meters(g, 3.6, wS.g(3.6), 3, 2, 2.6), wS.i, 1);


  footing(Sth, 39.7); for (const F of [E, N, Wst, wS, wE, wW]) footing(F);
  rakes(W);
  for (const [c, d] of [[4.5, 3.0], [12.8, 2.6], [20.6, 3.2], [29.8, 2.8], [37.2, 3.1], [45.5, 2.7]]) cluster(N, c, d);
  cluster(wW, 11, 3.0);
  const vents: [number, number][] = [];
  for (let s = 2; s < 48; s += 3.1) vents.push([s, roofOn(N, s, -4.6)]);
  craft(W, N, (g) => { g.use(dim(P.roof, 1.5)); for (const [s, h] of vents) {
    if (g.hi) g.cyl(s, -4.6, h - 0.05, h + 0.15, 0.12, 6);
    else g.strip(s, h - 0.05, h + 0.15, -4.6, 0.24, 0, 1);
  } }, 0, 1);
})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/618856546',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
