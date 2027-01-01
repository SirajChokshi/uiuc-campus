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

const CFG: { u: number[]; n: number[]; main: number; wings: { p: number; out: number }[]; pw: number; sp: number; depth: number; trim: number; peak: number; pier: number; plinth: number; rise: number } = {"u": [-0.94299, -0.33282], "n": [0.33282, -0.94299], "main": 0, "wings": [{"p": 1, "out": -1}, {"p": 2, "out": 1}], "pw": 12.0, "sp": 3.767, "depth": 3.0, "trim": 10130054, "peak": 13218428, "pier": 11311497, "plinth": 0.9, "rise": 3.5};
const TRIM = paint(CFG.trim), SOFT = paint(shade(CFG.trim, 0.88)), PIER = paint(CFG.pier, SURF.brick2);
const DUPLEX = CFG.wings.length === 0;
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];

function post(k: MassSite, e: Edge, s: number, o: number, r: number, y0: number, y1: number) {
  if (k.lod > 1 && !k.col) { front(k.m, e, s - r, s + r, y0, y1, o + r); return; }
  k.m.ebox(e, s - r, s + r, y0, y1, o - r, o + r, 3);
}
function rail(k: MassSite, w: Wall, a: D.FloorPt, b: D.FloorPt) {
  D.railing(k, w, { path: [a, b], kind: 'picket', h: 1.0, color: TRIM, pitch: 4 });
}
function shed(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number) {
  const { m, lod } = k, roof = k.detail.style.roof;
  m.paint(roof).faceTo([P(e, a, y, d), P(e, b, y, d), P(e, b, y + rise, 0), P(e, a, y + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  if (lod > 1) return;
  m.paint(TRIM); front(m, e, a, b, y - 0.2, y, d);
  m.paint(SOFT); flat(m, e, a, b, y - 0.2, 0, d, -1);
  m.paint(TRIM);
  for (const [s, dir] of [[a, -1], [b, 1]]) m.faceTo([P(e, s, y - 0.2, 0), P(e, s, y - 0.2, d), P(e, s, y, d), P(e, s, y + rise, 0)], e.tx * dir, 0, e.tz * dir);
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
}

function porch(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, B = k.model.base, c = e.len / 2, hw = CFG.pw / 2, sp = CFG.sp, d = CFG.depth, po = d - 0.35;
  const g = k.groundY(...pt2(e, c, d)), fl = Math.max(g + 0.1, k.doors[0] ? k.doors[0].ground + 0.03 : g), deck = B + 3.15, y = B + 6.2;
  const wall = w.style.wall, roof = k.detail.style.roof;
  const posts = [-1.5, -0.5, 0.5, 1.5].map((i) => c + i * sp);
  m.paint(PIER);
  for (const s of posts) post(k, e, s, po, 0.25, g - 0.6, deck - 0.3);
  if (lod < 2 && !k.col) for (const s of posts) post(k, e, s, 0.2, 0.22, g - 0.6, deck - 0.3);
  if (k.col) return;
  if (k.doors[0]) walk(k, k.doors[0], c, 0.9, d - 0.05);
  m.paint(CONCRETE); m.ebox(e, c - hw, c + hw, g - 0.6, Math.max(g + 0.06, fl - 0.05), 0, d, 1);
  for (const sg of [-1, 1]) {
    const a = c + sg * sp - sp / 2 - 0.3, b = a + sp + 0.6;
    m.paint(TRIM);
    if (lod > 1) front(m, e, a, b, deck - 0.3, deck, d); else m.ebox(e, a, b, deck - 0.3, deck, 0, d);
    const inner = c + sg * sp * 0.5, outer = c + sg * sp * 1.5;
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
  else { m.ebox(e, c - hw, c + hw, y - 0.35, y, 0, d, 2); }
  const rise = CFG.rise;
  if (DUPLEX) {
    clipped(k, e, c, hw, y, rise, -5.5, d, wall);
    m.paint(paint(shade(TRIM.c, 0.8))); front(m, e, c - 1.15, c + 1.15, y + 1.15, y + 2.0, d + 0.03);
    m.paint(paint(0x6b675f, SURF.louver)); front(m, e, c - 1.05, c + 1.05, y + 1.25, y + 1.9, d + 0.05);
    if (lod === 0) {
      m.paint(TRIM);
      for (const s of posts) for (const sg of [-1, 1]) if (Math.abs(s + sg - c) < hw) m.beam(P(e, s, y - 1.0, po), P(e, s + sg * 0.6, y - 0.35, po), 0.1);
    }
  } else {
    gableRoof(k, e, c, hw, y, rise, -5.5, d, roof, wall, TRIM, 0.4);
    if (lod < 2) {
      const Y = (f: number) => y + rise * f, X = (f: number) => hw * (1 - f), o = d + 0.04;
      m.paint(TRIM);
      bar(m, e, c - X(0.58), Y(0.58), c + X(0.58), Y(0.58), 0.18, o);
      bar(m, e, c - X(0.76), Y(0.76), c + X(0.76), Y(0.76), 0.16, o);
      bar(m, e, c, Y(0.7), c, Y(0.98), 0.14, o + 0.01);
      for (const sg of [-1, 1]) bar(m, e, c + sg * X(0.78) * 0.75, Y(0.48), c + sg * X(0.78) * 0.75, Y(0.82), 0.16, o + 0.01);
    }
  }

  const hh = sp / 2 - 0.27, hy = Math.min(deck - 0.2, fl + 2.8), hd = 2.6, hr = Math.max(0.9, deck + 0.65 - hy);
  pitched(k, e, c - hh, c + hh, hy, hd, hr, wall, -1);
  if (lod < 2) {
    m.paint(TRIM);
    for (const sg of [-1, 1]) {
      const s = c + sg * (hh - 0.06), o = 1.6, yt = hy + ((hd - o) / hd) * hr - 0.2;
      if (lod === 0) { m.beam(P(e, s, hy - 0.75, 0.05), P(e, s, yt, o), 0.12); m.ebox(e, s - 0.06, s + 0.06, hy - 0.85, hy + hr - 0.3, 0, 0.12, 3); }
      else m.faceTo([P(e, s, hy - 0.8, 0), P(e, s, hy - 0.6, 0), P(e, s, yt, o), P(e, s, yt - 0.2, o)], -e.tx * sg, 0, -e.tz * sg);
    }
  }
  for (const o of k.doors) D.entrance(k, o, { kind: 'casing', head: 'plain', width: 0.1, color: TRIM });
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
  const f = 0.22, yn = y + rise * f, xn = hw * (1 - f);
  for (const sg of [-1, 1]) {
    m.paint(roof).faceTo([P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c, y + rise, oc), P(e, c, y + rise, o0)], e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod > 1) continue;
    m.paint(TRIM).faceTo([P(e, c + sg * x, ye, of), P(e, c + sg * xc, yc, of), P(e, c + sg * xc, yc - 0.22, of), P(e, c + sg * x, ye - 0.22, of)], e.nx, 0, e.nz);
    cheek(m, e, c + sg * x, ye - 0.2, ye, o0, of, sg);
    m.faceTo([P(e, c + sg * hw, y - 0.3, o1 + 0.02), P(e, c + sg * xn, y - 0.3, o1 + 0.02), P(e, c + sg * xn, yn, o1 + 0.02), P(e, c + sg * hw, y, o1 + 0.02)], e.nx, 0, e.nz);
    if (lod === 0) m.paint(SOFT).faceTo([P(e, c + sg * x, ye - 0.2, 0), P(e, c + sg * x, ye - 0.2, of), P(e, c + sg * xc, yc - 0.2, of), P(e, c + sg * xc, yc - 0.2, 0)], 0, -1, 0);
  }
  m.paint(roof).faceTo([P(e, c - xc, yc, of), P(e, c + xc, yc, of), P(e, c, y + rise, oc)], e.nx * sl, 1, e.nz * sl);
  m.paint(paint(CFG.peak, wall.s)).faceTo([P(e, c - xn, yn, o1), P(e, c + xn, yn, o1), P(e, c + xc, yc, o1), P(e, c - xc, yc, o1)], e.nx, 0, e.nz);
  m.paint(wall);
  if (lod > 1) { m.faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c + xn, yn, o1), P(e, c - xn, yn, o1)], e.nx, 0, e.nz); return; }
  front(m, e, c - xn, c + xn, y - 0.3, yn, o1);
  m.paint(TRIM); front(m, e, c - xc, c + xc, yc - 0.2, yc, of); front(m, e, c - xn, c + xn, yn - 0.08, yn + 0.08, o1 + 0.03);
  flat(m, e, c - xc, c + xc, yc - 0.2, o1, of, -1);
}

function wing(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, B = k.model.base, c = e.len / 2, L = e.len, d = 2.3, y = B + 2.95, rise = 1.35;
  const g = k.groundY(...pt2(e, c, d)), wall = w.style.wall, roof = k.detail.style.roof, po = d - 0.28;
  const ps = [0.35, L - 0.35];
  m.paint(TRIM);
  for (const s of ps) {
    post(k, e, s, po, 0.19, g - 0.5, y - 0.3);
    if (lod === 0 && !k.col) { post(k, e, s, po, 0.23, g, g + 0.45); m.ebox(e, s - 0.22, s + 0.22, y - 0.5, y - 0.34, po - 0.22, po + 0.22, 2); }
  }
  if (k.col) return;
  m.paint(CONCRETE); m.ebox(e, 0, L, g - 0.6, g + 0.08, 0, d, 1);
  pitched(k, e, -0.05, L + 0.05, y, d, rise, wall, 0.17);
  gableRoof(k, e, c, 1.15, y, 1.05, 0, d + 0.02, roof, wall, TRIM, 0.1);
  wingGable(k, e, c, wall);
}

function dress(k: MassSite, w: Wall) {
  if (!k.col && !DUPLEX) {
    const B = k.model.base;
    k.m.paint(PIER);
    for (const q of k.detail.walls) for (const r of q.runs) {
      if (r.hide > B + 1 || (k.lod > 1 && q !== w)) continue;
      let a = r.s0;
      const gaps: [number, number][] = k.doors.filter((o) => o.wall === q).map((d) => [d.s - d.w / 2 - 0.14, d.s + d.w / 2 + 0.14]);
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
      vent(k, q.e, cc, top + 0.45, 0.5, 0.7, TRIM, 0.04);
    } else vent(k, q.e, cc, top + 0.5, 0.6, 0.8, TRIM);
    m.paint(TRIM); slabOn(k, q.e, 0, q.e.len, top - 0.3, top, 0.06);
  }
  D.surround(k, D.windows(k, w), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
  if (k.lod === 0) {
    const rest = D.windows(k, walls.filter((q) => q !== w));
    D.surround(k, rest, { casing: 0.12, head: false, sill: 'wood', color: TRIM });
  }
}

function rearDoors(k: MassSite, e: Edge) {
  const c = e.len / 2, dir = Math.sign(e.tx * CFG.u[0] + e.tz * CFG.u[1]);
  if (DUPLEX) return [-1, 1].map((sg) => ({ s: c + sg * 1.2, side: 0 }));
  if (k.mass.part === CFG.main) return [-1, 1].map((sg) => ({ s: c + sg * 2.0, side: 0 }));
  const out = dir * (CFG.wings.find((q) => q.p === k.mass.part)?.out ?? 1);
  return [{ s: c + out * 0.9, side: out }];
}
function patio(k: MassSite) {
  const w = k.detail.walls.find((q) => facing(q) < -0.9);
  if (!w) return;
  const e = w.e, c = e.len / 2, ds = rearDoors(k, e);
  const shared = DUPLEX ? backPatio(k, w, c, 4.4, 2.6) : 0;
  for (const d of ds) {
    const y = DUPLEX ? shared : d.side ? backPatio(k, w, c, 1.9, 2.5) : backPatio(k, w, d.s, 1.75, 2.5, [c + Math.sign(d.s - c) * 2.6]);
    backDoor(k, e, d.s, y, k.detail.style.wall, TRIM, d.side);
  }
}

function build(k: MassSite) {
  const w = k.detail.walls.find((q) => facing(q) > 0.9);
  if (!w) return;
  if (!k.col) D.budget(k, DUPLEX ? [1500, 350, 100] : [3000, 500, 100]);
  if (k.mass.part === CFG.main) porch(k, w);
  else { const g = CFG.wings.find((q) => q.p === k.mass.part); if (!g) return; wing(k, w); }
  dress(k, w);
  patio(k);
}

export default {
  id: 'osm:way/1312435597',
  style(st) { if (st.ground) { st.ground.frontOnly = false; st.ground.street = false; } },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: (d) => d.src?.treatment === 'flush' }); findWalks(city, model); findBacks(city, model); openEaves(model); },
  draw: build,
  collide: build,
} satisfies Site;
