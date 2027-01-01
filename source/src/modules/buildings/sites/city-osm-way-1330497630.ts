import { SURF, at, pt2, type Door, type MassSite, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe4e3de };
const FLOOR: Surf = { s: SURF.wood, c: 0xb9b6ae };
const DEEP = 2.3, GAP = 0.8, TREAD = 0.3;

const frame = (o: Door) => {
  const e = o.wall.e, y = o.ground + o.rise + 0.02, n = Math.max(2, Math.round(o.rise / 0.18));
  return { e, y, n, a: -0.1, b: e.len + 0.1, g0: o.s - GAP, g1: o.s + GAP };
};

function deck(k: MassSite, o: Door) {
  const { e, y, n, a, b, g0, g1 } = frame(o), m = k.m, near = k.lod === 0, far = k.lod === 2, foot = o.ground - 0.4;
  m.paint(FLOOR).ebox(e, a, b, y - 0.04, y, 0, DEEP, 1);
  m.paint(WHITE).ebox(e, a, b, y - 0.26, y - 0.04, 0, DEEP, 2);
  const posts = [a + 0.1, (a + g0) / 2, g0, g1, (g1 + b) / 2, b - 0.1];
  for (const s of posts) {
    if (far) m.wall(e, s - 0.07, s + 0.07, foot, y + 1, 0, 0, DEEP - 0.05);
    else m.ebox(e, s - 0.07, s + 0.07, foot, y + 1, DEEP - 0.17, DEEP - 0.03, 1);
  }
  const rails: [number, number, number, number][] = [[a + 0.1, g0, DEEP - 0.1, DEEP - 0.1], [g1, b - 0.1, DEEP - 0.1, DEEP - 0.1], [a + 0.1, a + 0.1, 0, DEEP - 0.1], [b - 0.1, b - 0.1, 0, DEEP - 0.1]];
  for (const [s0, s1, o0, o1] of rails) for (const h of far ? [0.95] : [0.95, 0.6, 0.25]) {
    const t = h > 0.9 ? 0.07 : 0.03;
    m.ebox(e, s0 - t, s1 + t, y + h - 0.05, y + h + 0.04, o0 - 0.05, o1 + 0.05, near ? 0 : 1);
  }
  const r = (y - o.ground) / n;
  for (let i = 1; i < n; i++) {
    const o0 = DEEP + (i - 1) * TREAD, t = y - i * r;
    m.paint(FLOOR).ebox(e, g0, g1, t - 0.05, t, o0, o0 + TREAD, near ? 0 : 1);
  }
  m.paint(WHITE);
  const end = DEEP + (n - 1) * TREAD;
  for (const s of near ? [g0 + 0.08, o.s, g1 - 0.08] : [g0 + 0.08, g1 - 0.08]) {
    m.beam(at(e, s, y - 0.12, DEEP - 0.05), at(e, s, o.ground, end), 0.1);
    if (s === o.s) continue;
    m.ebox(e, s - 0.06, s + 0.06, foot, y - r * (n - 1) + 0.95, end - 0.12, end, 1);
    m.beam(at(e, s, y + 0.95, DEEP - 0.1), at(e, s, y - r * (n - 1) + 0.9, end - 0.06), 0.08);
  }
}

export default {
  id: 'osm:way/1330497630',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (!o) return;
    const e = o.wall.e;
    model.terraces = [{ at: pt2(e, o.s, 1.1), tx: e.tx, tz: e.tz, hw: 4, hd: 1.1 }];
  },
  draw(k) { for (const o of k.doors) if (o.main && o.rise > 0.2) deck(k, o); },
  collide(k) {
    for (const o of k.doors) {
      if (!o.main || o.rise <= 0.2) continue;
      const { e, y, n, a, b, g0, g1 } = frame(o), m = k.m, end = DEEP + n * TREAD;
      m.ebox(e, a, b, o.ground - 0.5, y, 0, DEEP, 1);
      m.faceTo([at(e, g0, y, DEEP), at(e, g1, y, DEEP), at(e, g1, o.ground, end), at(e, g0, o.ground, end)], 0, 1, 0);
      for (const [s0, s1, o0, o1] of [[a, g0, DEEP - 0.15, DEEP], [g1, b, DEEP - 0.15, DEEP], [a, a + 0.15, 0, DEEP], [b - 0.15, b, 0, DEEP]]) m.ebox(e, s0, s1, y, y + 1, o0, o1, 1);
    }
  },
} satisfies Site;
