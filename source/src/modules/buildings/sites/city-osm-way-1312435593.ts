import { SURF, at, pt2, shade, type City, type Door, type Model, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';
const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CONCRETE = paint(0xb4afa5, SURF.concrete);
const P = (e: Edge, s: number, y: number, o = 0): P3 => at(e, s, y, o);
function front(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { m.faceTo([P(e, s0, y, o0), P(e, s1, y, o0), P(e, s1, y, o1), P(e, s0, y, o1)], 0, up, 0); }
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { m.faceTo([P(e, s, y0, o0), P(e, s, y0, o1), P(e, s, y1, o1), P(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir); }
function bar(m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, w: number, o: number) {
  const L = Math.hypot(s1 - s0, y1 - y0) || 1, a = (-(y1 - y0) / L) * w / 2, b = ((s1 - s0) / L) * w / 2;
  m.faceTo([P(e, s0 + a, y0 + b, o), P(e, s1 + a, y1 + b, o), P(e, s1 - a, y1 - b, o), P(e, s0 - a, y0 - b, o)], e.nx, 0, e.nz);
}
function slabOn(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else front(k.m, e, s0, s1, y0, y1, d);
}
function gableRoof(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, o0: number, o1: number, roof: Surf, face: Surf, trim: Surf, ov = 0.3, back = false) {
  const { m, lod } = k, sl = rise / hw, x = hw + ov, ye = y - ov * sl, of = o1 + ov;
  for (const sg of [-1, 1]) {
    const q = [P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c, y + rise, of), P(e, c, y + rise, o0)];
    m.paint(roof).faceTo(q, e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod < 2) {
      const dn = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
      m.paint(trim).faceTo([q[1], q[2], dn(q[2], 0.24), dn(q[1], 0.24)], e.nx, 0, e.nz);
      m.faceTo([q[0], q[1], dn(q[1], 0.18), dn(q[0], 0.18)], e.tx * sg, 0, e.tz * sg);
      if (lod === 0) m.paint(paint(shade(trim.c, 0.9))).faceTo([P(e, c + sg * x, ye - 0.2, o1), P(e, c + sg * x, ye - 0.2, of), P(e, c, y + rise - 0.2, of), P(e, c, y + rise - 0.2, o1)], -e.tx * sg * sl, -1, -e.tz * sg * sl);
    }
  }
  m.paint(face).faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c, y + rise, o1)], e.nx, 0, e.nz);
  if (back) m.faceTo([P(e, c - hw, y, o0), P(e, c + hw, y, o0), P(e, c, y + rise, o0)], -e.nx, 0, -e.nz);
}
function vent(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, trim: Surf, o = 0) {
  if (k.lod > 1) return;
  const { m } = k;
  m.paint(trim); front(m, e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.1, y + h + 0.1, o + 0.03);
  m.paint(paint(0x6e6c68, SURF.louver)); front(m, e, c - w / 2, c + w / 2, y, y + h, o + 0.05);
}
const REACH = new WeakMap<Door, number>();
function findWalks(city: City, model: Model) {
  for (const d of model.doors ?? []) for (let t = 0.5; t < 20; t += 0.1) {
    const [x, z] = pt2(d.wall.e, d.s, t);
    if (city.geo.roadsNear(x, z, 4).some((h) => h.road.kind === 'footway' && h.dist < h.road.width / 2)) { REACH.set(d, t); break; }
  }
}
function walk(k: MassSite, d: Door, c: number, hw: number, from: number) {
  const to = REACH.get(d);
  if (k.col || k.lod > 1 || to === undefined || to - from < 0.3) return;
  const { m } = k, e = d.wall.e, n = Math.max(1, Math.ceil((to - from) / (k.lod ? 4 : 1.5)));
  const G = (s: number, o: number, up: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + up, z]; };
  m.paint(CONCRETE);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - 0.05 - from) * i) / n, b = from + ((to - 0.05 - from) * (i + 1)) / n;
    m.faceTo([G(c - hw, a, 0.04), G(c + hw, a, 0.04), G(c + hw, b, 0.04), G(c - hw, b, 0.04)], 0, 1, 0);
    if (k.lod === 0) for (const sg of [-1, 1]) { const s = c + sg * hw; m.faceTo([G(s, a, -0.2), G(s, b, -0.2), G(s, b, 0.04), G(s, a, 0.04)], e.tx * sg, 0, e.tz * sg); }
  }
}
const BACK = new WeakMap<Wall, (s: number) => number | undefined>();
function findBacks(city: City, model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) {
    const seen = new Map<number, number | undefined>();
    BACK.set(w, (s) => {
      if (!seen.has(s)) {
        seen.set(s, undefined);
        for (let t = 1; t < 12; t += 0.2) {
          const [x, z] = pt2(w.e, s, t);
          if (city.geo.roadsNear(x, z, 4).some((h) => h.road.kind === 'footway' && h.dist < h.road.width / 2)) { seen.set(s, t); break; }
        }
      }
      return seen.get(s);
    });
  }
}
function backPatio(k: MassSite, w: Wall, c: number, hw: number, d: number, links: number[] = [c]): number {
  const { m } = k, e = w.e, g = k.groundY(...pt2(e, c, 1.2)), y = Math.max(g + 0.1, Math.min(k.model.base + 0.15, g + 0.3));
  if (k.lod > 1 && !k.col) return y;
  m.paint(CONCRETE); m.ebox(e, c - hw, c + hw, g - 0.6, y, 0, d, 1);
  if (k.col) return y;
  for (const s of links) {
    const to = BACK.get(w)?.(s);
    if (to === undefined || to - d < 0.3) continue;
    const G = (q: number, o: number, up: number): P3 => { const [x, z] = pt2(e, q, o); return [x, k.groundY(x, z) + up, z]; };
    const n = Math.max(1, Math.ceil((to - d) / (k.lod ? 5 : 1.5)));
    for (let i = 0; i < n; i++) {
      const a = d - 0.05 + ((to - d) * i) / n, b = d - 0.05 + ((to - d) * (i + 1)) / n;
      m.faceTo([G(s - 0.6, a, 0.04), G(s + 0.6, a, 0.04), G(s + 0.6, b, 0.04), G(s - 0.6, b, 0.04)], 0, 1, 0);
      if (k.lod === 0) for (const sg of [-1, 1]) m.faceTo([G(s + sg * 0.6, a, -0.2), G(s + sg * 0.6, b, -0.2), G(s + sg * 0.6, b, 0.04), G(s + sg * 0.6, a, 0.04)], e.tx * sg, 0, e.tz * sg);
    }
  }
  return y;
}
function backDoor(k: MassSite, e: Edge, c: number, y: number, wall: Surf, trim: Surf, side = 0) {
  const { m, lod } = k, top = y + 2.4, d = 1.3, rise = 0.5, hw = side ? 1.0 : 0.8, a = c - hw, b = c + hw;
  const sw = c + side * (hw - 0.1);
  if (k.col) { if (side) m.ebox(e, sw - 0.08, sw + 0.08, y, top, 0, d - 0.1, 1); return; }
  if (lod > 1) return;
  m.paint(trim); slabOn(k, e, c - 0.6, c + 0.6, y, y + 2.22, 0.05);
  m.paint(paint(0x5b4638)); front(m, e, c - 0.47, c + 0.47, y, y + 2.1, 0.07);
  if (lod === 0) {
    m.paint(paint(0x2c3238, SURF.glass)); front(m, e, c - 0.3, c + 0.3, y + 1.0, y + 1.92, 0.08);
    m.paint(paint(0x3a3a3a, SURF.metal)).relief(e, c + 0.36, c + 0.41, y + 0.95, y + 1.05, 0.12, true);
  }
  m.paint(k.detail.style.roof).faceTo([P(e, a, top, d), P(e, b, top, d), P(e, b, top + rise, 0), P(e, a, top + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  m.paint(trim); front(m, e, a, b, top - 0.16, top, d);
  for (const [s, dir] of [[a, -1], [b, 1]]) m.faceTo([P(e, s, top - 0.16, 0), P(e, s, top - 0.16, d), P(e, s, top, d), P(e, s, top + rise, 0)], e.tx * dir, 0, e.tz * dir);
  if (lod === 0) { m.paint(paint(shade(trim.c, 0.88))); flat(m, e, a, b, top - 0.16, 0, d, -1); }
  if (side) {
    m.paint(wall).ebox(e, sw - 0.08, sw + 0.08, y, top - 0.16, 0, d - 0.1, 3);
    m.paint(trim); front(m, e, sw - 0.09, sw + 0.09, y, top - 0.16, d - 0.08);
    const q = c - side * (hw - 0.12);
    if (lod === 0) m.ebox(e, q - 0.07, q + 0.07, y, top - 0.16, d - 0.26, d - 0.12, 3); else front(m, e, q - 0.07, q + 0.07, y, top - 0.16, d - 0.12);
  } else if (lod === 0) {
    m.paint(trim);
    for (const q of [a + 0.1, b - 0.1]) { m.beam(P(e, q, top - 0.85, 0.05), P(e, q, top - 0.16, d * 0.75), 0.09); m.relief(e, q - 0.05, q + 0.05, top - 0.95, top - 0.16, 0.1, true); }
  }
}

const CFG: { u: number[]; n: number[]; main: number; wings: { p: number; out: number }[]; pw: number; inner: number; outer: number; bend: number; link: number; depth: number; trim: number; peak: number; pier: number; plinth: number; rise: number } = {"u": [-0.00862, -0.99996], "n": [0.99996, -0.00862], "main": 0, "wings": [{"p": 1, "out": -1}, {"p": 2, "out": 1}], "pw": 12.0, "inner": 2.2, "outer": 5.65, "bend": 4.2, "link": 0.0, "depth": 3.0, "trim": 14999506, "peak": 14207400, "pier": 11311497, "plinth": 0.9, "rise": 3.6};
const TRIM = paint(CFG.trim), SOFT = paint(shade(CFG.trim, 0.88)), PIER = paint(CFG.pier, SURF.brick2);
const JOIST = paint(0xa98458, SURF.wood), DECKING = paint(0x8c6c4a, SURF.wood);
const DUPLEX = CFG.wings.length === 0;
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];
const along = (e: Edge) => Math.sign(e.tx * CFG.u[0] + e.tz * CFG.u[1]);

function post(k: MassSite, e: Edge, s: number, o: number, r: number, y0: number, y1: number) {
  if (k.lod > 1 && !k.col) { front(k.m, e, s - r, s + r, y0, y1, o + r); return; }
  k.m.ebox(e, s - r, s + r, y0, y1, o - r, o + r, 3);
}
function joist(m: MeshBuf, e: Edge, s: number, r: number, y0: number, y1: number, o0: number, o1: number) {
  cheek(m, e, s - r, y0, y1, o0, o1, -1); cheek(m, e, s + r, y0, y1, o0, o1, 1); flat(m, e, s - r, s + r, y0, o0, o1, -1);
}
function rail(k: MassSite, w: Wall, a: D.FloorPt, b: D.FloorPt) {
  D.railing(k, w, { path: [a, b], kind: 'picket', h: 1.0, color: TRIM, pitch: 4 });
  if (k.lod > 1) return;
  const e = w.e, s = (a[0] + b[0]) / 2, o = (a[2] + b[2]) / 2, y = a[1];
  k.m.paint(TRIM);
  if (k.lod === 0) { k.m.ebox(e, s - 0.07, s + 0.07, y, y + 1.04, o - 0.07, o + 0.07, 1); }
  else if (a[2] === b[2]) front(k.m, e, s - 0.07, s + 0.07, y, y + 1.0, o + 0.03);
  else for (const sg of [-1, 1]) cheek(k.m, e, s + sg * 0.03, y, y + 1.0, o - 0.07, o + 0.07, sg);
}
function pitched(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, wall: Surf, inset = 0.15) {
  const { m, lod } = k, roof = k.detail.style.roof, sl = rise / d, Y = (o: number) => y + (d - o) * sl;
  const Q = (dn: number, o0: number, o1: number): P3[] => [P(e, a, Y(o1) - dn, o1), P(e, b, Y(o1) - dn, o1), P(e, b, Y(o0) - dn, o0), P(e, a, Y(o0) - dn, o0)];
  m.paint(roof).faceTo(Q(0, 0, d), e.nx * sl, 1, e.nz * sl);
  if (lod > 1) return;
  m.paint(TRIM); front(m, e, a, b, y - 0.18, y, d);
  m.paint(SOFT).faceTo(Q(0.18, 0, d), -e.nx * sl, -1, -e.nz * sl);
  m.paint(TRIM);
  for (const [s, dir] of [[a, -1], [b, 1]]) m.faceTo([P(e, s, y - 0.18, d), P(e, s, y, d), P(e, s, y + rise, 0), P(e, s, y + rise - 0.18, 0)], e.tx * dir, 0, e.tz * dir);
  if (inset < 0) return;
  m.ebox(e, a + inset, b - inset, y - 0.36, y - 0.05, d - 0.4, d - 0.15, 2);
  m.paint(wall);
  for (const [s, dir] of [[a + inset, -1], [b - inset, 1]]) m.faceTo([P(e, s, y - 0.3, 0), P(e, s, y - 0.3, d - 0.2), P(e, s, Y(d - 0.2) - 0.1, d - 0.2), P(e, s, y + rise - 0.1, 0)], e.tx * dir, 0, e.tz * dir);
  m.paint(TRIM);
  for (const [s, dir] of [[a + inset - 0.02, -1], [b - inset + 0.02, 1]]) cheek(m, e, s, y - 0.36, y - 0.14, 0, d - 0.15, dir);
}
function clipped(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, o0: number, o1: number, wall: Surf, cut = 0.72, ov = 0.35) {
  const { m, lod } = k, roof = k.detail.style.roof, sl = rise / hw, x = hw + ov, ye = y - ov * sl, of = o1 + ov;
  const yc = y + rise * cut, xc = hw * (1 - cut), oc = of - (rise - rise * cut) / sl;
  for (const sg of [-1, 1]) {
    m.paint(roof).faceTo([P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c, y + rise, oc), P(e, c, y + rise, o0)], e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod < 2) {
      m.paint(TRIM).faceTo([P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c + sg * xc, yc - 0.25, of), P(e, c + sg * x, ye - 0.25, of)], e.nx, 0, e.nz);
      cheek(m, e, c + sg * x, ye - 0.2, ye, o0, of, sg);
      if (lod === 0) m.paint(SOFT).faceTo([P(e, c + sg * x, ye - 0.2, o1), P(e, c + sg * x, ye - 0.2, of), P(e, c + sg * xc, yc - 0.2, of), P(e, c + sg * xc, yc - 0.2, o1)], 0, -1, 0);
    }
  }
  m.paint(roof).faceTo([P(e, c - xc, yc, of), P(e, c + xc, yc, of), P(e, c, y + rise, oc)], e.nx * sl, 1, e.nz * sl);
  if (lod < 2) { m.paint(TRIM); front(m, e, c - xc, c + xc, yc - 0.2, yc, of); flat(m, e, c - xc, c + xc, yc - 0.2, o1, of, -1); }
  m.paint(wall).faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c + xc, yc, o1), P(e, c - xc, yc, o1)], e.nx, 0, e.nz);
  if (lod > 0) return;
  m.paint(TRIM);
  const knee = (s: number, top: number) => {
    m.ebox(e, s - 0.05, s + 0.05, top - 0.5, top, o1, o1 + 0.08, 3);
    m.ebox(e, s - 0.05, s + 0.05, top - 0.1, top, o1, of - 0.03, 2);
    m.beam(P(e, s, top - 0.42, o1 + 0.05), P(e, s, top - 0.08, of - 0.08), 0.08);
  };
  for (const sg of [-1, 1]) { knee(c + sg * xc * 0.6, yc - 0.2); knee(c + sg * hw * 0.62, y + rise * 0.38 - 0.2); }
}

function bentWalk(k: MassSite, door: Door, c: number, hw: number, from: number) {
  const to = REACH.get(door);
  if (k.lod > 1 || to === undefined) return;
  const { m } = k, e = door.wall.e, dir = along(e), n = Math.max(2, Math.ceil((to - from) / (k.lod ? 4 : 1.5)));
  const S = (o: number) => { const f = Math.min(1, Math.max(0, (o - from - 1.5) / (to - from - 3))); return c + dir * CFG.bend * f * f * (3 - 2 * f); };
  const G = (s: number, o: number, up: number): P3 => { const [x, z] = pt2(e, S(o) + s, o); return [x, k.groundY(x, z) + up, z]; };
  m.paint(CONCRETE);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - 0.05 - from) * i) / n, b = from + ((to - 0.05 - from) * (i + 1)) / n;
    m.faceTo([G(-hw, a, 0.04), G(hw, a, 0.04), G(hw, b, 0.04), G(-hw, b, 0.04)], 0, 1, 0);
    if (k.lod === 0) for (const sg of [-1, 1]) m.faceTo([G(sg * hw, a, -0.2), G(sg * hw, b, -0.2), G(sg * hw, b, 0.04), G(sg * hw, a, 0.04)], e.tx * sg, 0, e.tz * sg);
  }
}

function balcony(k: MassSite, e: Edge, a: number, b: number, deck: number, d: number) {
  const { m, lod } = k, lo = deck - 0.3;
  m.paint(TRIM);
  if (lod > 1) { front(m, e, a, b, lo, deck, d); return; }
  if (lod === 1) { m.ebox(e, a, b, lo, deck, 0, d, 1); m.paint(DECKING); flat(m, e, a, b, lo, 0, d, -1); return; }
  m.ebox(e, a, b, lo, deck, 0, d, 1);
  const r = 0.14, under = deck - 0.08;
  flat(m, e, a, b, lo, d - r, d, -1); flat(m, e, a, a + r, lo, 0, d - r, -1); flat(m, e, b - r, b, lo, 0, d - r, -1);
  m.faceTo([P(e, a + r, lo, d - r), P(e, b - r, lo, d - r), P(e, b - r, under, d - r), P(e, a + r, under, d - r)], -e.nx, 0, -e.nz);
  cheek(m, e, a + r, lo, under, 0, d - r, 1); cheek(m, e, b - r, lo, under, 0, d - r, -1);
  m.paint(DECKING); flat(m, e, a + r, b - r, under, 0, d - r, -1);
  m.paint(JOIST);
  const n = Math.round((b - a) / 0.45);
  for (let i = 1; i < n; i++) joist(m, e, a + ((b - a) * i) / n, 0.03, lo + 0.04, under, 0, d - r);
}

function casing(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h, j = 0.13;
  if (lod > 1) return;
  m.paint(TRIM);
  slabOn(k, e, a - j, a, y - 0.1, t, 0.08); slabOn(k, e, b, b + j, y - 0.1, t, 0.08); slabOn(k, e, a - j, b + j, t, t + 0.16, 0.08);
}

function porch(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, B = k.model.base, c = e.len / 2, hw = CFG.pw / 2, d = CFG.depth, po = d - 0.35;
  const g = k.groundY(...pt2(e, c, d)), fl = Math.max(g + 0.1, k.doors[0] ? k.doors[0].ground + 0.03 : g), deck = B + 3.15, y = B + 6.2;
  const wall = w.style.wall, roof = k.detail.style.roof;
  const posts = [-CFG.outer, -CFG.inner, CFG.inner, CFG.outer].map((i) => c + i);
  m.paint(PIER);
  for (const s of posts) post(k, e, s, po, 0.25, g - 0.6, deck - 0.3);
  if (lod < 2 && !k.col) for (const s of posts) post(k, e, s, 0.2, 0.22, g - 0.6, deck - 0.3);
  if (k.col) return;
  let hi = g;
  for (const i of [-1, -0.5, 0, 0.5, 1]) for (const o of [0.3, d / 2, d]) hi = Math.max(hi, k.groundY(...pt2(e, c + i * hw, o)));
  const slab = Math.max(fl, hi + 0.07);
  m.paint(CONCRETE); m.ebox(e, c - hw, c + hw, g - 0.6, slab, 0, d, 1);
  if (k.doors[0]) { if (CFG.bend) bentWalk(k, k.doors[0], c, 0.95, d - 0.05); else walk(k, k.doors[0], c, 0.9, d - 0.05); }
  for (const sg of [-1, 1]) {
    const inner = c + sg * CFG.inner, outer = c + sg * CFG.outer;
    balcony(k, e, Math.min(inner, outer) - 0.3, Math.max(inner, outer) + 0.3, deck, d);
    rail(k, w, [inner, deck, po], [outer, deck, po]);
    rail(k, w, [inner, deck, 0.05], [inner, deck, po]);
    rail(k, w, [outer, deck, 0.05], [outer, deck, po]);
  }
  m.paint(TRIM);
  for (const s of posts) {
    post(k, e, s, po, 0.13, deck, y - 0.35);
    if (lod === 0) { m.ebox(e, s - 0.17, s + 0.17, deck, deck + 0.25, po - 0.17, po + 0.17, 1); m.ebox(e, s - 0.16, s + 0.16, y - 0.5, y - 0.35, po - 0.16, po + 0.16, 2); }
  }
  m.paint(TRIM);
  if (lod > 1) front(m, e, c - hw, c + hw, y - 0.35, y, d);
  else if (lod === 1) m.ebox(e, c - hw, c + hw, y - 0.35, y, 0, d, 2);
  else {
    const up = y - 0.1, r = 0.45;
    m.ebox(e, c - hw, c + hw, y - 0.35, y, 0, d, 3);
    flat(m, e, c - hw, c + hw, y - 0.35, d - r, d, -1);
    m.faceTo([P(e, c - hw, y - 0.35, d - r), P(e, c + hw, y - 0.35, d - r), P(e, c + hw, up, d - r), P(e, c - hw, up, d - r)], -e.nx, 0, -e.nz);
    m.paint(SOFT); flat(m, e, c - hw, c + hw, up, 0, d - r, -1);
    m.paint(TRIM);
    for (const s of posts) joist(m, e, s, 0.12, y - 0.35, up, 0, d - r);
    for (const sg of [-1, 1]) { const s = c + sg * (hw - 0.06); joist(m, e, s, 0.06, y - 0.35, up, 0, d - r); }
    front(m, e, c - hw, c + hw, y - 0.35, up, 0.12); flat(m, e, c - hw, c + hw, y - 0.35, 0, 0.12, -1);
  }
  const rise = CFG.rise;
  if (DUPLEX) {
    clipped(k, e, c, hw, y, rise, -5.5, d, wall);
    if (lod < 2) { m.paint(paint(shade(TRIM.c, 0.8))); front(m, e, c - 1.15, c + 1.15, y + 0.95, y + 1.75, d + 0.03); }
    m.paint(paint(0x6b675f, SURF.louver)); front(m, e, c - 1.05, c + 1.05, y + 1.05, y + 1.65, d + 0.05);
    if (lod < 2) {
      m.paint(paint(shade(TRIM.c, 0.8)));
      for (const i of [-1, 0, 1]) front(m, e, c + i * 0.52 - 0.03, c + i * 0.52 + 0.03, y + 1.05, y + 1.65, d + 0.07);
      front(m, e, c - 1.05, c + 1.05, y + 1.32, y + 1.38, d + 0.07);
    }
  } else {
    gableRoof(k, e, c, hw, y, rise, -5.5, d, roof, wall, TRIM, 0.4);
    if (lod < 2) {
      const Y = (f: number) => y + rise * f, X = (f: number) => hw * (1 - f), o = d + 0.04;
      m.paint(TRIM);
      const member = (s0: number, y0: number, s1: number, y1: number, t: number, q: number) => {
        if (lod) { bar(m, e, s0, y0, s1, y1, t, q); return; }
        if (y0 === y1) m.ebox(e, s0, s1, y0 - t / 2, y0 + t / 2, d, q + 0.04); else m.ebox(e, s0 - t / 2, s0 + t / 2, y0, y1, d, q + 0.04);
      };
      member(c - X(0.58), Y(0.58), c + X(0.58), Y(0.58), 0.18, o);
      member(c - X(0.76), Y(0.76), c + X(0.76), Y(0.76), 0.16, o);
      member(c, Y(0.7), c, Y(0.97), 0.14, o + 0.02);
      for (const sg of [-1, 1]) member(c + sg * X(0.78) * 0.75, Y(0.48), c + sg * X(0.78) * 0.75, Y(0.82), 0.16, o + 0.02);
    }
  }
  const doorTop = k.doors[0] ? k.doors[0].ground + k.doors[0].rise + k.doors[0].h : B + 2.2;
  const hh = CFG.inner - (DUPLEX ? 0.28 : 0.4), hy = Math.max(deck - 0.45, doorTop + 0.45), hd = 2.4, hr = Math.max(0.75, deck + 0.45 - hy);
  pitched(k, e, c - hh, c + hh, hy, hd, hr, wall, -1);
  if (lod < 2) {
    m.paint(TRIM);
    const under = (o: number) => hy + ((hd - o) / hd) * hr - 0.18;
    for (const sg of [-1, 1]) {
      const s = c + sg * (hh - 0.1), o = 1.6, foot = under(0) - 1.35;
      if (lod === 0) {
        m.ebox(e, s - 0.06, s + 0.06, foot - 0.15, under(0.06), 0, 0.12, 2);
        m.beam(P(e, s, under(0.1) - 0.06, 0.1), P(e, s, under(o + 0.3) - 0.06, o + 0.3), 0.11);
        m.beam(P(e, s, foot, 0.08), P(e, s, under(o) - 0.08, o), 0.1);
      } else for (const f of [-1, 1]) m.faceTo([P(e, s, foot - 0.1, 0), P(e, s, foot + 0.1, 0), P(e, s, under(o), o + 0.1), P(e, s, under(o) - 0.15, o)], e.tx * f, 0, e.tz * f);
    }
  }
  for (const o of k.doors) casing(k, o);
}

const notch = (e: Edge) => (e.len / 2 - 0.35) * 0.78;
function openEaves(model: Model) {
  (model.detail ?? []).forEach((d, i) => {
    if (!CFG.wings.some((q) => q.p === model.masses[i].part)) return;
    const w = d.walls.find((q) => facing(q) > 0.9);
    if (!w) return;
    const e = w.e, s0 = e.len / 2 - notch(e), s1 = e.len / 2 + notch(e);
    const S = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
    const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
    d.roof = { ...d.roof, eaves: d.roof.eaves.flatMap((v) => {
      const q = v.q, a = S(q[0]), b = S(q[1]);
      if (v.rake || Math.abs(O(q[0])) > 0.5 || Math.abs(O(q[1])) > 0.5 || Math.abs(b - a) < 0.1 || Math.max(a, b) <= s0 || Math.min(a, b) >= s1) return [v];
      const piece = (t0: number, t1: number) => ({ ...v, q: [mix(q[0], q[1], t0), mix(q[0], q[1], t1), mix(q[3], q[2], t1), mix(q[3], q[2], t0)] });
      const [t0, t1] = [(s0 - a) / (b - a), (s1 - a) / (b - a)].sort((x, y) => x - y);
      return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
    }) };
  });
}
function wingGable(k: MassSite, e: Edge, c: number, wall: Surf) {
  const { m, lod } = k, roof = k.detail.style.roof, y = k.mass.y1, hw = e.len / 2 - 0.35, rise = 2.15, sl = rise / hw;
  const ov = 0.25, x = hw + ov, ye = y - ov * sl, o0 = -5.5, o1 = 0.08, of = o1 + 0.3;
  const cut = 0.88, yc = y + rise * cut, xc = hw * (1 - cut), oc = of - (rise * (1 - cut)) / sl;
  const f = 0.22, yn = y + rise * f, xn = hw * (1 - f), peak = paint(CFG.peak, wall.s);
  if (lod > 1) {
    for (const sg of [-1, 1]) m.paint(roof).faceTo([P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c, y + rise, of), P(e, c, y + rise, o0)], e.tx * sg * sl, 1, e.tz * sg * sl);
    m.paint(peak).faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c, y + rise, o1)], e.nx, 0, e.nz);
    return;
  }
  for (const sg of [-1, 1]) {
    m.paint(roof).faceTo([P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c, y + rise, oc), P(e, c, y + rise, o0)], e.tx * sg * sl, 1, e.tz * sg * sl);
    m.paint(TRIM).faceTo([P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c + sg * xc, yc - 0.22, of), P(e, c + sg * x, ye - 0.22, of)], e.nx, 0, e.nz);
    cheek(m, e, c + sg * x, ye - 0.2, ye, o0, of, sg);
    m.faceTo([P(e, c + sg * hw, y - 0.3, o1 + 0.02), P(e, c + sg * xn, y - 0.3, o1 + 0.02), P(e, c + sg * xn, yn, o1 + 0.02), P(e, c + sg * hw, y, o1 + 0.02)], e.nx, 0, e.nz);
    if (lod === 0) m.paint(SOFT).faceTo([P(e, c + sg * x, ye - 0.2, 0), P(e, c + sg * x, ye - 0.2, of), P(e, c + sg * xc, yc - 0.2, of), P(e, c + sg * xc, yc - 0.2, 0)], 0, -1, 0);
  }
  m.paint(roof).faceTo([P(e, c - xc, yc, of), P(e, c + xc, yc, of), P(e, c, y + rise, oc)], e.nx * sl, 1, e.nz * sl);
  m.paint(peak).faceTo([P(e, c - xn, yn, o1), P(e, c + xn, yn, o1), P(e, c + xc, yc, o1), P(e, c - xc, yc, o1)], e.nx, 0, e.nz);
  m.paint(wall);
  front(m, e, c - xn, c + xn, y - 0.3, yn, o1);
  m.paint(TRIM); front(m, e, c - xc, c + xc, yc - 0.2, yc, of); front(m, e, c - xn, c + xn, yn - 0.08, yn + 0.08, o1 + 0.03);
  flat(m, e, c - xc, c + xc, yc - 0.2, o1, of, -1);
}

function gablet(k: MassSite, e: Edge, c: number, y: number, d: number, wall: Surf) {
  const { m, lod } = k, roof = k.detail.style.roof, hw = 1.0, rise = 0.68, sl = rise / hw, of = d + 0.1, o0 = d - 1.6;
  for (const sg of [-1, 1]) {
    const q = [P(e, c + sg * (hw + 0.1), y - 0.1 * sl, o0), P(e, c + sg * (hw + 0.1), y - 0.1 * sl, of), P(e, c, y + rise, of), P(e, c, y + rise, o0)];
    m.paint(roof).faceTo(q, e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod > 1) continue;
    const dn = (p: P3): P3 => [p[0], p[1] - 0.17, p[2]];
    m.paint(TRIM).faceTo([q[1], q[2], dn(q[2]), dn(q[1])], e.nx, 0, e.nz);
    if (lod === 0) m.paint(SOFT).faceTo([dn(q[1]), dn(q[2]), P(e, c, y + rise - 0.17, d - 0.1), P(e, c + sg * (hw + 0.1), y - 0.1 * sl - 0.17, d - 0.1)], 0, -1, 0);
  }
  m.paint(wall).faceTo([P(e, c - hw, y - 0.05, d + 0.01), P(e, c + hw, y - 0.05, d + 0.01), P(e, c, y + rise, d + 0.01)], e.nx, 0, e.nz);
}

function wing(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, B = k.model.base, c = e.len / 2, L = e.len, d = 2.3, y = B + 2.95, rise = 1.35;
  const g = k.groundY(...pt2(e, c, d)), wall = w.style.wall, po = d - 0.28;
  const ps = [0.35, L - 0.35];
  m.paint(TRIM);
  for (const s of ps) {
    post(k, e, s, po, 0.18, g - 0.5, y - 0.3);
    if (lod === 0 && !k.col) { post(k, e, s, po, 0.21, g, g + 0.4); m.ebox(e, s - 0.21, s + 0.21, y - 0.48, y - 0.34, po - 0.21, po + 0.21, 2); }
  }
  if (k.col) return;
  m.paint(CONCRETE); m.ebox(e, 0, L, g - 0.6, g + 0.08, 0, d, 1);
  pitched(k, e, -0.05, L + 0.05, y, d, rise, wall, 0.17);
  gablet(k, e, c, y, d, wall);
  wingGable(k, e, c, wall);
}

function gableVent(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  const { m } = k;
  m.paint(TRIM); slabOn(k, e, c - w / 2 - 0.09, c + w / 2 + 0.09, y - 0.09, y + h + 0.09, 0.04);
  m.paint(paint(0x45433f, SURF.louver)); front(m, e, c - w / 2, c + w / 2, y, y + h, 0.06);
}

function dress(k: MassSite, w: Wall) {
  if (!k.col && !DUPLEX) {
    const B = k.model.base;
    k.m.paint(PIER);
    for (const q of k.detail.walls) for (const r of q.runs) {
      if (r.hide > B + 1 || (k.lod > 1 && q !== w)) continue;
      let a = r.s0;
      const gaps: [number, number][] = k.lod > 1 ? [] : k.doors.filter((o) => o.wall === q).map((d) => [d.s - d.w / 2 - 0.13, d.s + d.w / 2 + 0.13]);
      if (facing(q) < -0.9) for (const r2 of rearDoors(k, q.e)) gaps.push([r2.s - 0.6, r2.s + 0.6]);
      gaps.sort((x, y) => x[0] - y[0]);
      for (const d of [...gaps, null]) {
        const b = d ? d[0] : r.s1;
        if (b - a > 0.05) slabOn(k, q.e, a, b, B - 0.6, B + CFG.plinth, 0.05);
        if (d) a = d[1];
      }
    }
  }
  if (k.col || k.lod > 1) return;
  const { m } = k, B = k.model.base, top = k.mass.y1;
  const walls = D.outerWalls(k, { min: 3 });
  const wingW = k.mass.part !== CFG.main;
  D.eaves(k, wingW ? walls.filter((q) => q !== w) : walls, { frieze: 0.25, color: TRIM, rakes: false });
  m.paint(TRIM);
  if (wingW) { const e = w.e, n = notch(e); slabOn(k, e, 0, e.len / 2 - n, top - 0.3, top, 0.05); slabOn(k, e, e.len / 2 + n, e.len, top - 0.3, top, 0.05); }
  for (const q of walls) for (const r of q.runs) {
    const y0 = Math.max(B + CFG.plinth, r.hide);
    if (top - y0 < 1) continue;
    if (r.s0 < 0.05) slabOn(k, q.e, 0, 0.15, y0, top - 0.3, 0.04);
    if (r.s1 > q.e.len - 0.05) slabOn(k, q.e, q.e.len - 0.15, q.e.len, y0, top - 0.3, 0.04);
  }
  if (DUPLEX) for (const q of k.detail.walls) for (const f of [1, 2]) slabOn(k, q.e, 0, q.e.len, B + f * 3 - 0.11, B + f * 3 + 0.11, 0.05);
  const R = k.detail.roof;
  for (const q of walls) {
    if (Math.abs(facing(q)) > 0.1) continue;
    const rise = R.top - top, cc = q.e.len / 2;
    if (DUPLEX) {
      if (k.lod === 0) {
        m.paint(paint(shade(w.style.wall.c, 0.9)));
        for (let s = 1.0; s < q.e.len - 0.9; s += 0.45) {
          const h = Math.min(rise * 0.62, rise * (1 - Math.abs(s - cc) / cc)) - 0.2;
          if (h > 0.2 && Math.abs(s - cc) > 0.45) front(m, q.e, s - 0.03, s + 0.03, top, top + h, 0.03);
        }
      }
      gableVent(k, q.e, cc, top + 0.4, 0.5, 0.75);
    } else gableVent(k, q.e, cc, top + 0.35, 0.55, 1.0);
    m.paint(TRIM); slabOn(k, q.e, 0, q.e.len, top - 0.3, top, 0.06);
  }
  D.surround(k, D.windows(k, w), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
  if (k.lod === 0) {
    const rest = D.windows(k, walls.filter((q) => q !== w));
    D.surround(k, rest, { casing: 0.12, head: false, sill: 'wood', color: TRIM });
  }
}

function rearDoors(k: MassSite, e: Edge) {
  const c = e.len / 2;
  if (DUPLEX) return [-1, 1].map((sg) => ({ s: c + sg * 1.0, side: 0 }));
  if (k.mass.part === CFG.main) return [-1, 1].map((sg) => ({ s: c + sg * 2.0, side: 0 }));
  const out = along(e) * (CFG.wings.find((q) => q.p === k.mass.part)?.out ?? 1);
  return [{ s: c + out * 0.9, side: out }];
}
function patio(k: MassSite) {
  const w = k.detail.walls.find((q) => facing(q) < -0.9);
  if (!w) return;
  const e = w.e, c = e.len / 2, ds = rearDoors(k, e);
  const shared = DUPLEX ? backPatio(k, w, c, 4.4, 2.6, [c + along(e) * CFG.link]) : 0;
  for (const d of ds) {
    const y = DUPLEX ? shared : d.side ? backPatio(k, w, c, 1.9, 2.5) : backPatio(k, w, d.s, 1.75, 2.5, [c + Math.sign(d.s - c) * 2.6]);
    backDoor(k, e, d.s, y, k.detail.style.wall, TRIM, d.side);
  }
}

function build(k: MassSite) {
  const w = k.detail.walls.find((q) => facing(q) > 0.9);
  if (!w) return;
  if (!k.col) D.budget(k, DUPLEX ? [1500, 280, 90] : [3000, 500, 100]);
  if (k.mass.part === CFG.main) porch(k, w);
  else { const g = CFG.wings.find((q) => q.p === k.mass.part); if (!g) return; wing(k, w); }
  dress(k, w);
  patio(k);
}

export default {
  id: 'osm:way/1312435593',
  style(st) { if (st.ground) { st.ground.frontOnly = false; st.ground.street = false; } },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: (d) => d.src?.treatment === 'flush', noLamp: true }); findWalks(city, model); findBacks(city, model); openEaves(model); },
  draw: build,
  collide: build,
} satisfies Site;
