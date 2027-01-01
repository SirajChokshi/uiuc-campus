import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f0ea };
const DECK: Surf = { s: SURF.wood, c: 0x8a8276 };
const STEP: Surf = { s: SURF.wood, c: 0x7d756a };
const E = edgeAB([826.0, -224.6], [826.0, -220.6]);
const W = 4.0, OPEN = 3.3, DEEP = 1.7, EAVE = 3.9, RISE = 2.6;

function q(k: MassSite, p: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(p.map(([s, y, o]) => at(E, s, y, o)), E.tx * ds + E.nx * dout, dy, E.tz * ds + E.nz * dout);
}

function rail(k: MassSite, s0: number, o0: number, s1: number, o1: number, y0: number, y1 = y0) {
  const h = 0.85, a = at(E, s0, y0 + h, o0), b = at(E, s1, y1 + h, o1);
  if (k.col) { k.m.beam(a, b, 0.1); return; }
  if (k.lod === 2) return;
  k.m.paint(WHITE).beam(a, b, 0.08);
  if (y0 !== y1) return;
  k.m.beam(at(E, s0, y0 + 0.12, o0), at(E, s1, y0 + 0.12, o1), 0.06);
  if (k.lod) return;
  const n = Math.max(2, Math.round(Math.hypot(s1 - s0, o1 - o0) / 0.2));
  for (let i = 1; i < n; i++) {
    const p = at(E, s0 + ((s1 - s0) * i) / n, 0, o0 + ((o1 - o0) * i) / n);
    k.m.box(p[0], y0 + 0.12, p[2], 0.04, h - 0.12, 0.04, 1, 0, 3);
  }
}

function porch(k: MassSite) {
  if (k.mass.part !== 1) return;
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const { m, lod } = k, st = k.detail.style, b = k.model.base;
  const g = d.ground, y = g + d.rise, top = b + EAVE, ceil = Math.min(y + 2.45, top - 0.55);
  const p = at(d.wall.e, d.s, 0), c = (p[2] - E.a[1]), hw = 0.65, po = DEEP - 0.08;
  const n = Math.max(2, Math.ceil(d.rise / 0.19)), r = d.rise / n, t = 0.3, end = DEEP + (n - 1) * t;
  const posts = [0.08, c - hw, c + hw, OPEN - 0.08];
  const box = (e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) => m.ebox(e, s0, s1, y0, y1, o0, o1, open);

  if (k.col) {
    box(E, 0, OPEN, g - 0.5, y, 0, DEEP, 1);
    box(E, OPEN, W, g - 0.5, top, 0, DEEP, 1);
    q(k, [[c - hw, y, DEEP], [c + hw, y, DEEP], [c + hw, g, end + t], [c - hw, g, end + t]], 0, 1, 0);
  } else {
    m.paint(st.wall); box(E, 0, OPEN, g - 0.5, y - 0.08, 0, DEEP, 3);
    m.paint(DECK); box(E, 0, OPEN, y - 0.08, y, 0, DEEP + 0.02, 1);
    m.paint(st.wall); box(E, OPEN, W, g - 0.5, top, 0, DEEP, 3);
    m.paint(st.wall); box(E, 0, OPEN, ceil, top, 0, DEEP, 2);
    m.paint(WHITE);
    if (lod < 2) box(E, -0.02, OPEN, ceil - 0.04, ceil + 0.08, po - 0.1, DEEP + 0.02, 2);
    m.paint(st.wall);
    q(k, [[0, top, DEEP], [W, top, DEEP], [W, top + RISE, DEEP]], 0, 0, 1);
    m.paint(st.roof);
    const sl = RISE / W, ov = 0.3;
    q(k, [[-ov, top - ov * sl, DEEP + ov], [W, top + RISE, DEEP + ov], [W, top + RISE, -0.05], [-ov, top - ov * sl, -0.05]], -1, 1, 0);
    if (lod < 2) {
      m.paint(WHITE);
      q(k, [[-ov, top - ov * sl - 0.16, DEEP + ov], [W, top + RISE - 0.16, DEEP + ov], [W, top + RISE, DEEP + ov], [-ov, top - ov * sl, DEEP + ov]], 0, 0, 1);
      q(k, [[-ov, top - ov * sl - 0.16, DEEP + ov], [W, top + RISE - 0.16, DEEP + ov], [W, top + RISE - 0.16, 0], [-ov, top - ov * sl - 0.16, 0]], 1, -1, 0);
      q(k, [[-ov, top - ov * sl - 0.16, 0], [-ov, top - ov * sl - 0.16, DEEP + ov], [-ov, top - ov * sl, DEEP + ov], [-ov, top - ov * sl, 0]], -1, 0, 0);
    }
    const l = -0.3, rr = OPEN + 0.4, f = DEEP + 0.4, cy = top + 0.05, ct = cy + 0.45;
    m.paint(WHITE); box(E, l, rr, cy - 0.18, cy, 0.6, f, 2);
    m.paint(st.roof);
    q(k, [[l, cy, f], [rr, cy, f], [rr - 0.4, ct, DEEP - 0.1], [l + 0.4, ct, DEEP - 0.1]], 0, 1, 0.6);
    q(k, [[l, cy, f], [l + 0.4, ct, DEEP - 0.1], [l + 0.4, ct, 0.6], [l, cy, 0.6]], -0.6, 1, 0);
    q(k, [[rr, cy, f], [rr - 0.4, ct, DEEP - 0.1], [rr - 0.4, ct, DEEP], [rr, cy, DEEP]], 0.6, 1, 0);
    q(k, [[l + 0.4, ct, DEEP - 0.1], [rr - 0.4, ct, DEEP - 0.1], [rr - 0.4, ct, 0.6], [l + 0.4, ct, 0.6]], 0, 1, 0);
    m.paint(STEP);
    if (lod === 2) q(k, [[c - hw, y, DEEP], [c + hw, y, DEEP], [c + hw, g, end], [c - hw, g, end]], 0, 1, 0.5);
    else for (let i = 1; i < n; i++) box(E, c - hw + 0.04, c + hw - 0.04, g - 0.5, y - i * r, DEEP + (i - 1) * t, DEEP + i * t, 1);
  }
  m.paint(WHITE);
  for (const s of posts) {
    const P: P3 = at(E, s, 0, po);
    m.box(P[0], y, P[2], 0.12, ceil - y, 0.12, 1, 0, 3);
  }
  rail(k, posts[0], po, posts[1], po, y);
  rail(k, posts[2], po, posts[3], po, y);
  rail(k, posts[0], 0, posts[0], po, y);
  rail(k, posts[2], DEEP, posts[2], end, y, g + r);
}

export default {
  id: 'osm:way/904629485',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, noSign: true }); },
  draw: porch,
  collide: porch,
} satisfies Site;
