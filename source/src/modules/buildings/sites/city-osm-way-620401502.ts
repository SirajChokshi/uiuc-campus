import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { c: 0xececea, s: SURF.plain };
const UNDER: Surf = { c: 0xa9a9a8, s: SURF.plain };
const RED: Surf = { c: 0x7a4442, s: SURF.plain };
const TRUSS: Surf = { c: 0x9a6662, s: SURF.plain };
const INK: Surf = { c: 0x3e2c2c, s: SURF.plain };
const FLUE: Surf = { c: 0x55585c, s: SURF.metal };

const front = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const bar = (k: MassSite, e: Edge, s0: number, y0: number, s1: number, y1: number, w: number, o: number) => {
  const l = Math.hypot(s1 - s0, y1 - y0), ds = (-(y1 - y0) / l) * w / 2, dy = ((s1 - s0) / l) * w / 2;
  k.m.faceTo([at(e, s0 + ds, y0 + dy, o), at(e, s1 + ds, y1 + dy, o), at(e, s1 - ds, y1 - dy, o), at(e, s0 - ds, y0 - dy, o)], e.nx, 0, e.nz);
};
const square = (k: MassSite, e: Edge, c: number, y: number, r: number, o: number, w = 0.07) => {
  bar(k, e, c - r, y - r, c + r, y - r, w, o); bar(k, e, c - r, y + r, c + r, y + r, w, o);
  bar(k, e, c - r, y - r, c - r, y + r, w, o); bar(k, e, c + r, y - r, c + r, y + r, w, o);
};

function stack(k: MassSite, w: Wall, a: number, b: number, d: number, decks: number[]) {
  const m = k.m, e = w.e, st = k.detail.style, c = (a + b) / 2, gap = 0.9, lo = decks[0], last = decks[decks.length - 1];
  const eave = Math.min(k.mass.y1 - 0.4, last + 3.1), rise = 1.35, ch = 0.95, cf = -0.35, cb = -1.4;
  const wall: Surf = { c: shade(st.wall.c, 1.12), s: st.wall.s }, dim: Surf = { c: shade(st.wall.c, 0.58), s: st.wall.s };
  const top = eave + rise + 2.7, f = d + 0.15, back = -4;
  const slope = (s: number, dy: number): P3[] => [at(e, s, eave + dy, back), at(e, s, eave + dy, f), at(e, c, eave + rise + dy, f), at(e, c, eave + rise + dy, back)];
  const gable = (o: number, dy = 0) => m.faceTo([at(e, a - 0.2, eave + dy, o), at(e, b + 0.2, eave + dy, o), at(e, c, eave + rise + dy, o)], e.nx, 0, e.nz);

  if (k.col) { m.ebox(e, a, b, lo - 0.5, lo + 1.1, 0, d); return; }
  m.paint(wall);
  if (k.lod > 1) { front(k, e, c - ch, c + ch, eave, top, cf); cheek(k, e, c - ch, eave, top, cb, cf, -1); cheek(k, e, c + ch, eave, top, cb, cf, 1); }
  else {
    m.ebox(e, c - ch, c + ch, eave, top, cb, cf, 1);
    m.paint({ c: shade(st.wall.c, 0.55), s: st.wall.s }).ebox(e, c - 0.8, c + 0.8, lo, eave, 0, 0.25, 3);
  }
  m.paint(st.roof);
  for (const s of [a - 0.2, b + 0.2]) m.faceTo(slope(s, 0.2), 0, 1, 0);
  if (k.lod > 1) {
    m.paint(WHITE);
    front(k, e, a, b, lo, last + 1.1, d);
    gable(f);
    return;
  }
  m.paint(UNDER);
  for (const s of [a - 0.2, b + 0.2]) m.faceTo(slope(s, 0), 0, -1, 0);
  m.paint(dim);
  front(k, e, a, b, lo, eave, 0.015);
  gable(0.015);
  m.paint(WHITE);
  for (const s of [a - 0.2, b + 0.2]) m.faceTo([at(e, s, eave - 0.05, f), at(e, c, eave + rise - 0.05, f), at(e, c, eave + rise + 0.22, f), at(e, s, eave + 0.22, f)], e.nx, 0, e.nz);
  for (const [u, v] of [[a, a + 0.2], [b - 0.2, b]]) m.ebox(e, u, v, lo - 0.6, eave, d - 0.2, d + 0.02, 3);
  m.ebox(e, a, b, eave - 0.2, eave, d - 0.2, d + 0.02, 2);
  if (k.lod) front(k, e, c - ch, c + ch, top - 0.15, top, cf + 0.02);
  else {
    m.ebox(e, c - ch - 0.06, c + ch + 0.06, top - 0.14, top + 0.04, cb - 0.06, cf + 0.06, 1);
    m.paint(FLUE);
    for (const s of [c - 0.6, c + 0.6]) { const [x, z] = pt2(e, s, (cb + cf) / 2); m.cyl(x, top, z, 0.13, 0.13, 0.28, 8, false); m.cyl(x, top + 0.28, z, 0.2, 0.06, 0.12, 8, false); }
  }
  m.paint(TRUSS);
  const o = d - 0.1, q = eave + 0.55, reach = ((b - a) / 2) * (1 - 0.55 / rise);
  square(k, e, c, q, 0.3, o);
  bar(k, e, c, eave, c, q - 0.3, 0.08, o); bar(k, e, c, q + 0.3, c, eave + rise, 0.08, o);
  bar(k, e, c - reach, q, c - 0.3, q, 0.08, o); bar(k, e, c + 0.3, q, c + reach, q, 0.08, o);
  const r = last + 1.1, c0 = r + 0.3, c1 = r + 0.72, c2 = r + 1.12, hw = 0.88, cq = r + 0.72;
  m.paint({ c: shade(st.wall.c, 1.2), s: st.wall.s });
  m.faceTo([at(e, c - hw, c0, o - 0.03), at(e, c + hw, c0, o - 0.03), at(e, c + hw, c1, o - 0.03), at(e, c, c2, o - 0.03), at(e, c - hw, c1, o - 0.03)], e.nx, 0, e.nz);
  m.paint(INK);
  square(k, e, c, cq, 0.3, o, k.lod ? 0.09 : 0.06);
  bar(k, e, c, r, c, cq - 0.3, 0.06, o); bar(k, e, c, cq + 0.3, c, eave - 0.2, 0.06, o);
  bar(k, e, c - hw, c1, c, c2, 0.06, o); bar(k, e, c + hw, c1, c, c2, 0.06, o);
  if (!k.lod) {
    bar(k, e, c - hw, c0, c + hw, c0, 0.05, o);
    for (const g of [-1, 1]) bar(k, e, c + g * hw, c0, c + g * hw, c1, 0.05, o);
  }

  const win = { ...st.win, frame: WHITE.c };
  decks.forEach((y, i) => {
    const y0 = y - (i ? 0.45 : 0.6), y1 = y + 1.1, notch = y + 0.4;
    for (const g of [-1, 1]) { const s = c + g * 1.5; k.pane(e, s - 0.5, s + 0.5, y + 0.3, y + 2.2, 0.03, win, 1); }
    m.paint(WHITE);
    if (k.lod) {
      front(k, e, a, c - gap, y0, y1, d); front(k, e, c + gap, b, y0, y1, d); front(k, e, c - gap, c + gap, y0, notch, d);
      cheek(k, e, a, y0, y1, 0, d, -1); cheek(k, e, b, y0, y1, 0, d, 1);
      m.paint(RED); front(k, e, c - gap, c + gap, y1 - 0.12, y1, d); front(k, e, c - gap, c + gap, notch + 0.28, notch + 0.38, d);
      return;
    }
    m.ebox(e, a + 0.2, c - gap, y0, y1, d - 0.12, d);
    m.ebox(e, c + gap, b - 0.2, y0, y1, d - 0.12, d);
    m.ebox(e, c - gap, c + gap, y0, notch, d - 0.12, d);
    m.ebox(e, a + 0.02, a + 0.14, y0, y1, 0, d - 0.2);
    m.ebox(e, b - 0.14, b - 0.02, y0, y1, 0, d - 0.2);
    m.paint(UNDER).faceTo([at(e, a, y - 0.32, 0), at(e, b, y - 0.32, 0), at(e, b, y - 0.32, d - 0.1), at(e, a, y - 0.32, d - 0.1)], 0, -1, 0);
    m.paint(RED);
    for (const t of [0.22, 0.45, 0.7]) m.ebox(e, c - gap, c + gap, notch + t - 0.08, notch + t, d - 0.09, d - 0.03, 1);
  });
}

function build(k: MassSite) {
  for (const w of k.detail.walls) {
    const all = (w.fit?.balconies ?? []).filter((b) => b.kind === 'balcony' && !b.access);
    for (const s0 of new Set(all.map((b) => b.s0))) {
      const col = all.filter((b) => b.s0 === s0).sort((p, q) => p.y - q.y);
      stack(k, w, s0, col[0].s1, col[0].depth, col.map((b) => b.y));
    }
  }
}

export default { id: 'osm:way/620401502', keepCorrections: true, draw: build, collide: build } satisfies Site;
