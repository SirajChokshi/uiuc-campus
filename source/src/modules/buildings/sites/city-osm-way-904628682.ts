import { MODE, SURF, TRIM, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xecebe5 }, DECK: Surf = { s: SURF.plain, c: 0x8d8a84 }, BASE: Surf = { s: SURF.concrete, c: 0x8a867e };
const X0 = 1176.6, X1 = 1186.4, Z0 = -74.0, XE = 1188.6, ZN = -76.3, ZS = -69.8, DOOR = 1181.5, STAIR = 0.9;
const PAD = 0.3, WW = 1.0, WH = 1.5, UP = 4.25;
const lights = new WeakMap<Model, number>();
const doorOf = (k: MassSite): Door | undefined => (k.index === 0 ? k.doors.find((o) => o.main) : undefined);

const POSTS: [number, number][] = [[X0 + 0.2, ZN + 0.2], [DOOR - STAIR - 0.15, ZN + 0.2], [DOOR + STAIR + 0.15, ZN + 0.2], [1185.5, ZN + 0.2], [XE - 0.2, ZN + 0.2], [XE - 0.2, -73.0], [XE - 0.2, ZS - 0.2]];
const RAILS: [number, number, number, number][] = [[X0 + 0.2, Z0, X0 + 0.2, ZN + 0.2], [...POSTS[0], ...POSTS[1]], [...POSTS[2], ...POSTS[4]], [...POSTS[4], ...POSTS[6]], [...POSTS[6], X1, ZS - 0.2]];

function slab(k: MassSite, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, open = 1) {
  k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
}
const along = (k: MassSite, r: [number, number, number, number], t: number, y0: number, y1: number, open = 0) =>
  slab(k, Math.min(r[0], r[2]) - t, Math.min(r[1], r[3]) - t, Math.max(r[0], r[2]) + t, Math.max(r[1], r[3]) + t, y0, y1, open);

function porch(k: MassSite, o: Door) {
  const { m, lod } = k, deck = o.ground + o.rise, foot = o.ground - 0.8, ceil = deck + 2.35, beam = ceil + 0.22;
  m.paint(BASE); slab(k, X0 + 0.05, ZN + 0.05, XE - 0.05, Z0, foot, deck - 0.1, 3); slab(k, X1, Z0, XE - 0.05, ZS - 0.05, foot, deck - 0.1, 3);
  m.paint(DECK); slab(k, X0, ZN, XE, Z0, deck - 0.1, deck); slab(k, X1, Z0, XE, ZS, deck - 0.1, deck);
  const n = Math.max(2, Math.round(o.rise / 0.17));
  for (let i = 1; i < n; i++) slab(k, DOOR - STAIR, ZN - i * 0.3, DOOR + STAIR, ZN - (i - 1) * 0.3, foot, deck - (i * o.rise) / n);

  const ov = 0.25, a = X0 - ov, b = XE + ov, f = ZN - ov, e = ZS + ov, lo = beam + 0.12, hi = lo + 0.6, h = 1.3;
  m.paint(WHITE);
  slab(k, X0, ZN, XE, Z0, ceil, beam, 2); slab(k, X1, Z0, XE, ZS, ceil, beam, 2);
  if (lod < 2) { slab(k, a, f, b, Z0, beam, lo, 2); slab(k, X1, Z0, b, e, beam, lo, 2); }
  m.paint(k.detail.style.roof);
  const up = (...p: P3[]) => m.faceTo(p, 0, 1, 0);
  up([a, lo, f], [b, lo, f], [X1, hi, Z0], [a + h, hi, Z0]);
  up([a, lo, Z0], [a, lo, f], [a + h, hi, Z0]);
  up([b, lo, f], [b, lo, e], [X1, hi, e - h], [X1, hi, Z0]);
  up([b, lo, e], [X1, lo, e], [X1, hi, e - h]);

  if (lod === 2) return;
  m.paint(WHITE);
  for (const [x, z] of POSTS) {
    m.box(x, deck, z, 0.18, ceil - deck, 0.18, 1, 0, 3);
    if (lod === 0) { m.box(x, deck, z, 0.26, 0.3, 0.26, 1, 0, 1); m.box(x, ceil - 0.12, z, 0.26, 0.12, 0.26, 1, 0, 2); }
  }
  for (const r of RAILS) {
    along(k, r, 0.05, deck + 0.8, deck + 0.88);
    if (lod) { along(k, r, 0.01, deck + 0.12, deck + 0.8, 3); continue; }
    along(k, r, 0.035, deck + 0.1, deck + 0.17);
    const len = Math.hypot(r[2] - r[0], r[3] - r[1]), c = Math.round(len / 0.2);
    const ux = (r[2] - r[0]) / len, uz = (r[3] - r[1]) / len, t = 0.025;
    for (let i = 1; i < c; i++) {
      const x = r[0] + (ux * len * i) / c, z = r[1] + (uz * len * i) / c;
      const q: P3[] = [[x - ux * t, deck + 0.17, z - uz * t], [x + ux * t, deck + 0.17, z + uz * t], [x + ux * t, deck + 0.8, z + uz * t], [x - ux * t, deck + 0.8, z - uz * t]];
      m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
    }
  }
}

function upper(k: MassSite, e: Edge, s: number) {
  const id = lights.get(k.model);
  if (id === undefined) return;
  const { m, lod } = k, a = s - WW / 2, b = s + WW / 2, y0 = k.mass.y0 + UP, y1 = y0 + WH, c = 0.12;
  m.paint(WHITE).relief(e, a - c, b + c, y0 - c, y1 + c, 0.06, true);
  m.paint(k.detail.style.wall, id, WW).wall(e, a, b, y0, y1, 0, PAD, lod === 2 ? 0.12 : 0.07);
  if (lod === 0) {
    m.paint(WHITE).relief(e, a - c - 0.05, b + c + 0.05, y0 - c - 0.06, y0 - c + 0.04, 0.12);
    m.relief(e, a - c - 0.05, b + c + 0.05, y1 + c - 0.02, y1 + c + 0.1, 0.12);
  }
}

export default {
  id: 'osm:way/904628682',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { trim: true });
    const src = model.detail![0].style.win;
    lights.set(model, city.addStyle({ ...src, deep: undefined, splay: undefined, slab: undefined, mode: MODE.punched, group: 1, band: 0, lift: 0, uneven: 0, fit: 0,
      trimBits: TRIM.rail, recess: 0.06, cols: 1, rows: 2, barred: true, w: WW, h: WH, sill: PAD, floorH: WH + 2 * PAD, base: undefined }));
    model.terraces = [...(model.terraces ?? []), { at: [DOOR, ZN], tx: 1, tz: 0, hw: 6, hd: 1.5 }, { at: [X1 + 1.2, -72], tx: 0, tz: 1, hw: 3, hd: 1.5 }];
  },
  draw(k) {
    const o = doorOf(k), all = D.outerWalls(k);
    if (o) { porch(k, o); D.entrance(k, o, { kind: 'casing', width: 0.14 }); }
    for (const w of k.detail.walls) {
      const e = w.e;
      if (k.index === 0 && Math.abs(e.nz) > 0.9) for (const f of [-1.45, 1.45]) upper(k, e, e.len / 2 + f);
      if (k.index === 1 && e.nx > 0.9) upper(k, e, e.len / 2);
    }
    D.eaves(k, all, { frieze: 0.22 });
    D.surround(k, D.windows(k, all), { head: false, casing: 0.12 });
  },
  collide(k) {
    const o = doorOf(k);
    if (!o) return;
    const deck = o.ground + o.rise, foot = o.ground - 0.8, n = Math.max(2, Math.round(o.rise / 0.17)), out = ZN - n * 0.3;
    slab(k, X0, ZN, XE, Z0, foot, deck); slab(k, X1, Z0, XE, ZS, foot, deck);
    k.m.faceTo([[DOOR - STAIR, deck, ZN], [DOOR + STAIR, deck, ZN], [DOOR + STAIR, o.ground, out], [DOOR - STAIR, o.ground, out]], 0, 1, 0);
    for (const r of RAILS) along(k, r, 0.08, deck, deck + 0.9);
  },
} satisfies Site;
