import { SURF, at, pt2, shade, type City, type Door, type Model, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';
const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CONCRETE = paint(0xb4afa5, SURF.concrete);
type Hole = [number, number, number, number];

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
function shedHood(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, roof: Surf, trim: Surf) {
  const { m, lod } = k;
  m.paint(roof).faceTo([P(e, a, y, d), P(e, b, y, d), P(e, b, y + rise, 0), P(e, a, y + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  if (lod > 1) return;
  m.paint(trim); front(m, e, a, b, y - 0.16, y, d);
  m.paint(paint(shade(trim.c, 0.88))); flat(m, e, a, b, y - 0.16, 0, d, -1);
  m.paint(trim);
  for (const [s, dir] of [[a, -1], [b, 1]]) {
    m.faceTo([P(e, s, y - 0.16, 0), P(e, s, y - 0.16, d), P(e, s, y, d), P(e, s, y + rise, 0)], e.tx * dir, 0, e.tz * dir);
    if (lod === 0) { const q = s - dir * 0.12; m.beam(P(e, q, y - 0.85, 0.05), P(e, q, y - 0.16, d * 0.75), 0.09); m.relief(e, q - 0.05, q + 0.05, y - 0.95, y - 0.16, 0.1, true); }
  }
}
function battens(k: MassSite, w: Wall, s0: number, s1: number, y0: number, y1: number, holes: Hole[], pitch = 0.5) {
  if (k.lod > 1) return;
  const { m } = k, e = w.e, step = k.lod ? pitch * 2 : pitch;
  for (let s = s0 + step / 2; s < s1 - 0.1; s += step) {
    let segs: [number, number][] = [[y0, y1]];
    for (const h of holes) if (s > h[0] - 0.2 && s < h[1] + 0.2) segs = segs.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, h[2] - 0.18)], [Math.max(a, h[3] + 0.22), b]]);
    for (const [a, b] of segs) if (b - a > 0.15) { if (k.lod) front(m, e, s - 0.05, s + 0.05, a, b, 0.03); else m.relief(e, s - 0.035, s + 0.035, a, b, 0.03, true); }
  }
}
function houseNo(k: MassSite, e: Edge, c: number, y: number, o: number, n: number) {
  if (k.lod > 0 || k.col) return;
  const { m } = k, t = String(n), w = 0.075, h = 0.12, gap = 0.035, th = 0.018, L = t.length * (w + gap) - gap;
  const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  m.paint(paint(0x2b2d30)); front(m, e, c - L / 2 - 0.05, c + L / 2 + 0.05, y - 0.04, y + h + 0.04, o);
  m.paint(paint(0xe8e4da));
  [...t].forEach((ch, i) => {
    const x = c - L / 2 + i * (w + gap), q = o + 0.01;
    for (const g of SEG[+ch]) {
      if ('agd'.includes(g)) { const yy = y + (g === 'a' ? h - th : g === 'g' ? (h - th) / 2 : 0); front(m, e, x, x + w, yy, yy + th, q); }
      else { const xx = 'fe'.includes(g) ? x : x + w - th, yy = 'fb'.includes(g) ? y + h / 2 : y; front(m, e, xx, xx + th, yy, yy + h / 2, q); }
    }
  });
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

const CFG: { u: number[]; n: number[]; o: number[]; fh: number; pl: number; step: number; seams: number[]; porch: boolean; col: number; brick: number; first?: number } = {"u": [-0.01389, -0.9999], "n": [0.9999, -0.01389], "o": [644.2, -1095.275], "fh": 3.2, "pl": 0.7, "step": 0.9, "seams": [6.2, 29.8], "porch": true, "col": 10132624, "brick": 9071192, "first": 601};
const TRIM = paint(0xe2ddd0), SOFT = paint(0xc8c3b6);
const alongU = (x: number, z: number) => (x - CFG.o[0]) * CFG.u[0] + (z - CFG.o[1]) * CFG.u[1];
const sOf = (e: Edge, u: number) => (u - alongU(e.a[0], e.a[1])) * (e.tx * CFG.u[0] + e.tz * CFG.u[1]);
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];

function shared(k: MassSite, w: Wall, ds: Door[]) {
  const { m, lod } = k, e = w.e, [d, o] = ds, c = (d.s + o.s) / 2, hw = 2.1, dep = CFG.step + 1.3;
  const fl = Math.max(d.ground + d.rise, o.ground + o.rise), y = fl + d.h + 0.5;
  const f = D.steps(k, w, { s0: c - hw, s1: c + hw, top: fl + 0.015, ground: Math.min(d.ground, o.ground), landing: dep, rails: 'none', color: CONCRETE });
  if (CFG.first) walk(k, d, c, 1.0, (f?.end ?? dep) - 0.1);
  m.paint(TRIM);
  for (const s of [c - hw + 0.15, c + hw - 0.15]) {
    if (lod > 1 && !k.col) front(m, e, s - 0.1, s + 0.1, fl, y - 0.25, dep - 0.05);
    else m.ebox(e, s - 0.1, s + 0.1, fl, y - 0.25, dep - 0.25, dep - 0.05, 3);
  }
  if (k.col) return;
  if (lod < 2) { m.ebox(e, c - hw, c + hw, y - 0.25, y, 0, dep, 2); for (const q of ds) D.entrance(k, q, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM }); }
  else front(m, e, c - hw, c + hw, y - 0.25, y, dep);
  const rise = 1.7, dark = paint(shade(CFG.col, 0.5), SURF.siding);
  gableRoof(k, e, c, hw, y, rise, 0, dep, k.detail.style.roof, dark, TRIM, 0.2);
  if (lod < 2) {
    m.paint(TRIM);
    bar(m, e, c, y, c, y + rise - 0.05, 0.14, dep + 0.03);
    for (const sg of [-1, 1]) bar(m, e, c, y + 0.1, c + sg * hw * 0.5, y + rise * 0.5, 0.12, dep + 0.03);
  }
}

function dormer(k: MassSite, e: Edge, c: number, hw: number, wall: Surf) {
  const { m, lod } = k, R = k.detail.roof;
  const hAt = (o: number) => R.heightAt(...pt2(e, c, o));
  const of = -0.6, ob = -4.6, y0 = hAt(of) - 0.1, y1 = y0 + 1.3, y2 = Math.max(y1 + 0.3, hAt(ob) - 0.05);
  m.paint(k.detail.style.roof).faceTo([P(e, c - hw - 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y2, ob), P(e, c - hw - 0.15, y2, ob)], 0, 1, 0);
  m.paint(wall); front(m, e, c - hw, c + hw, y0 - 0.3, y1, of);
  if (lod > 1) return;
  for (const sg of [-1, 1]) m.faceTo([P(e, c + sg * hw, y0 - 0.3, of), P(e, c + sg * hw, y2, ob), P(e, c + sg * hw, y1, of)], e.tx * sg, 0, e.tz * sg);
  m.paint(TRIM); front(m, e, c - hw + 0.3, c + hw - 0.3, y0 + 0.25, y1 - 0.3, of + 0.03);
  front(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, y1, of + 0.25);
  m.paint(paint(0x77756f, SURF.louver)); front(m, e, c - hw + 0.45, c + hw - 0.45, y0 + 0.38, y1 - 0.43, of + 0.05);
  if (lod === 0) { m.paint(SOFT); flat(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, of, of + 0.25, -1); }
}

function rearDoors(e: Edge) {
  const c = e.len / 2;
  return [-1, 1].flatMap((sg) => [
    { s: c + sg * (c - 3.0), p: c + sg * (c - 3.5), side: sg },
    { s: c + sg * 7.9, p: c + sg * 7.5, side: sg },
    { s: c + sg * 1.1, p: c, side: 0 },
  ]);
}
function back(k: MassSite, w: Wall) {
  const e = w.e, c = e.len / 2, wall = k.detail.style.wall, shared = backPatio(k, w, c, 4.4, 2.8, [c - 2.3, c + 2.3]);
  for (const d of rearDoors(e)) backDoor(k, e, d.s, d.p === c ? shared : backPatio(k, w, d.p, 1.8, 2.6), wall, TRIM, d.side);
}

interface Patch { s0: number; s1: number; y0: number; y1: number; surf: Surf; id: number; bay: number; u: number; v: number; win?: Win }

function retile(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, fit = w.fit;
  if (!fit || m.facade || w.arc || w.taken.length || fit.portals.length || fit.bows.length || fit.balconies.length) return;
  const wins = new Map<number, Win>();
  for (const p of fit.panels) {
    if (p.loft || p.depth > 0.01 || p.glass !== undefined) return;
    if (!p.win || !p.id) continue;
    if (p.win.mode !== 1 || p.win.band > 0.01 || p.win.trimBits & (16 | 32) || p.win.lift) return;
    wins.set(p.id, p.win);
  }
  if (!wins.size) return;
  const { f, c, idx } = m, top = k.mass.y1 + 0.01, found: number[] = [], old: Patch[] = [];
  const S = (i: number) => (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
  const O = (i: number) => (f[i] - e.a[0]) * e.nx + (f[i + 2] - e.a[1]) * e.nz;
  const reach = e.len + 1;
  for (let i = m.ni - 3, stop = Math.max(0, m.ni - 6000); i >= stop; i -= 3) {
    const a = idx[i] * 10;
    if (Math.abs(f[a] - e.a[0]) > reach || Math.abs(f[a + 2] - e.a[1]) > reach) continue;
    if (f[a + 3] * e.nx + f[a + 5] * e.nz < 0.999 || f[a + 4] !== 0 || Math.abs(O(a)) > 0.004) continue;
    const s0 = S(a);
    if (s0 < -0.01 || s0 > e.len + 0.01 || f[a + 1] > top) continue;
    const v0 = idx[i], b = a + 10, d = a + 20, g = a + 30;
    if (i < 3 || idx[i - 3] !== idx[i] || idx[i + 1] !== v0 + 2 || idx[i + 2] !== v0 + 3 || idx[i - 2] !== v0 + 1) return;
    if (f[b + 1] !== f[a + 1] || f[d + 1] !== f[g + 1] || f[d + 1] > top) return;
    const id = f[a + 9], win = wins.get(id);
    if (id && !win) return;
    const j = v0 * 4;
    old.push({ s0, s1: S(b), y0: f[a + 1], y1: f[d + 1], surf: { c: (c[j] << 16) | (c[j + 1] << 8) | c[j + 2], s: c[j + 3] }, id, bay: f[a + 8], u: f[a + 6] - s0, v: f[a + 7] - f[a + 1], win });
    found.push(i - 3);
    i -= 3;
  }
  if (!old.some((p) => p.id)) return;
  const same = (p: Surf, q: Surf) => p.c === q.c && p.s === q.s;
  const levels = (xs: number[]) => xs.sort((p, q) => p - q).filter((x, i, l) => !i || x - l[i - 1] > 0.05);
  const ys = levels(old.flatMap((p) => [p.y0, p.y1]));
  const done: Patch[] = [];
  let open: Patch[] = [];
  for (let r = 0; r + 1 < ys.length; r++) {
    const y0 = ys[r], y1 = ys[r + 1], mid = (y0 + y1) / 2;
    const row = old.filter((p) => p.y0 < mid && p.y1 > mid).sort((p, q) => p.s0 - q.s0).map((p) => ({ ...p, y0, y1 }));
    const cells: Patch[] = [];
    for (const p of row) {
      const l = cells[cells.length - 1];
      if (l && p.s0 < l.s1 - 0.1) return;
      if (l && p.s0 < l.s1 && p.id && !l.id) l.s1 = p.s0;
      if (l && Math.abs(p.s0 - l.s1) < 0.1) {
        p.s0 = l.s1;
        if (!l.id && !p.id && same(l.surf, p.surf)) { l.s1 = p.s1; continue; }
      }
      cells.push(p);
    }
    const lone = (p?: Patch) => !!p?.win && Math.abs(p.s1 - p.s0 - p.bay) < 0.02;
    const free = cells.map(lone), grow = cells.map((p) => [p.s0, p.s1]);
    cells.forEach((p, i) => {
      if (p.id) return;
      const L = cells[i - 1], R = cells[i + 1];
      const tl = !!L && free[i - 1] && L.s1 === p.s0 && same(L.surf, p.surf), tr = !!R && free[i + 1] && R.s0 === p.s1 && same(R.surf, p.surf);
      if (tl && tr) grow[i - 1][1] = grow[i + 1][0] = (p.s0 + p.s1) / 2;
      else if (tl) grow[i - 1][1] = p.s1;
      else if (tr) grow[i + 1][0] = p.s0;
      else return;
      p.s1 = p.s0;
    });
    const next: Patch[] = [];
    cells.forEach((p, i) => {
      if (p.s1 - p.s0 < 1e-3) return;
      const [a, b] = grow[i];
      if (a !== p.s0 || b !== p.s1) {
        const mid = (p.s0 + p.s1) / 2, n = Math.floor((mid + p.u) / p.bay);
        p.bay = 2 * Math.max(mid - a, b - mid) + 0.02; p.u = (n + 0.5) * p.bay - mid; p.s0 = a; p.s1 = b;
      }
      const under = open.find((q) => Math.abs(q.s0 - p.s0) < 0.02 && Math.abs(q.s1 - p.s1) < 0.02 && q.id === p.id && same(q.surf, p.surf) && (!p.id || (Math.abs(q.bay - p.bay) < 0.02 && Math.abs(q.u - p.u) < 0.02 && Math.abs(q.v - p.v) < 0.02)));
      if (under) { under.y1 = y1; next.push(under); } else { done.push(p); next.push(p); }
    });
    open = next;
  }
  if (done.length >= old.length) return;
  found.reverse();
  let to = found[0];
  for (let i = 0; i < found.length; i++) {
    const from = found[i] + 6, end = i + 1 < found.length ? found[i + 1] : m.ni;
    idx.copyWithin(to, from, end); to += end - from;
  }
  m.ni = to;
  for (const p of done) m.paint(p.surf, p.id, p.bay).wall(e, p.s0, p.s1, p.y0, p.y1, p.s0 + p.u, p.y0 + p.v);
}

function build(k: MassSite) {
  if (k.lod > 0 && !k.col) for (const q of k.detail.walls) retile(k, q);
  const rear = k.detail.walls.find((q) => facing(q) < -0.9 && q.e.len > 20);
  if (rear) back(k, rear);
  const { m, lod } = k, B = k.model.base, top = k.mass.y1;
  const fronts = k.detail.walls.filter((q) => facing(q) > 0.9 && q.e.len > 5);
  const on = (w: Wall) => k.doors.filter((d) => d.wall === w).sort((a, b) => a.s - b.s);
  const mid = fronts.find((w) => { const ds = on(w); return ds.length === 2 && ds[1].s - ds[0].s < 3; });
  if (mid) {
    const ds = on(mid);
    if (CFG.porch) shared(k, mid, ds);
    else {
      const fl = Math.max(...ds.map((d) => d.ground + d.rise));
      D.steps(k, mid, { s0: ds[0].s - 0.9, s1: ds[1].s + 0.9, top: fl + 0.015, ground: Math.min(ds[0].ground, ds[1].ground), landing: 1.2, rails: 'none', color: CONCRETE });
      if (!k.col) {
        if (lod < 2) for (const q of ds) D.entrance(k, q, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
        shedHood(k, mid.e, ds[0].s - 0.9, ds[1].s + 0.9, fl + ds[0].h + 0.3, 1.3, 0.45, k.detail.style.roof, TRIM);
      }
    }
  }
  for (const d of k.doors) {
    if (d.wall === mid) continue;
    const rec = d.seat ? -d.seat : 1.0;
    const f = D.stoop(k, d, { width: CFG.first ? 1.6 : 1.8, landing: rec + 0.6, rails: 'none', color: CONCRETE });
    if (CFG.first) walk(k, d, d.s, 0.65, (f ? f.end - rec : 0) - 0.1);
    if (k.col || lod > 1) continue;
    const [a, b] = d.room ?? [d.s - 0.8, d.s + 0.8], e = d.wall.e, y = B + 2.75;
    if (CFG.first) { m.paint(paint(CFG.brick, SURF.brick2)); cheek(m, e, a + 0.02, B - 0.3, B + CFG.pl, -rec, 0.05, 1); cheek(m, e, b - 0.02, B - 0.3, B + CFG.pl, -rec, 0.05, -1); }
    m.paint(TRIM);
    slabOn(k, e, a - 0.16, a, B + CFG.pl, y, 0.05); slabOn(k, e, b, b + 0.16, B + CFG.pl, y, 0.05); slabOn(k, e, a - 0.16, b + 0.16, y, y + 0.18, 0.05);
  }
  if (k.col) return;
  if (CFG.first) {
    const u = (d: Door) => alongU(...pt2(d.wall.e, d.s, 0));
    [...k.doors].sort((a, b) => u(a) - u(b)).forEach((d, i) => {
      const y = d.ground + d.rise + 1.6;
      if (d.room) houseNo(k, d.wall.e, d.s < d.wall.e.len / 2 ? d.room[1] + 0.4 : d.room[0] - 0.4, y, 0.05, CFG.first! + 2 * i);
      else houseNo(k, d.wall.e, d.s + (d.s < d.wall.e.len / 2 ? -0.95 : 0.95), y, 0.05, CFG.first! + 2 * i);
    });
  }
  if (mid) for (const sg of [-1, 1]) dormer(k, mid.e, mid.e.len / 2 + sg * 2.8, 1.9, k.detail.style.wall);
  m.paint(paint(CFG.brick, SURF.brick2));
  for (const q of k.detail.walls) for (const r of q.runs) {
    if (r.hide > B + CFG.pl || (lod > 1 && facing(q) < 0.9)) continue;
    let a = r.s0;
    const gaps: [number, number, number][] = on(q).map((d) => (d.room ? [d.room[0], d.room[1], 0] : [d.s - d.w / 2 - 0.13, d.s + d.w / 2 + 0.13, 0]));
    if (q === rear) for (const d of rearDoors(q.e)) gaps.push([d.s - 0.6, d.s + 0.6, 0]);
    if (q === mid) for (const o of D.windows(k, q, { floor: 0 })) if (o.y0 < B + CFG.pl + 0.1) gaps.push([o.s0 - 0.13, o.s1 + 0.13, o.y0 - 0.08]);
    gaps.sort((x, y) => x[0] - y[0]);
    for (const d of [...gaps, null]) {
      const b = d ? d[0] : r.s1;
      if (b - a > 0.05) slabOn(k, q.e, a, b, B - 0.6, B + CFG.pl, 0.05);
      if (d) { if (d[2]) slabOn(k, q.e, d[0], d[1], B - 0.6, d[2], 0.05); a = d[1]; }
    }
  }
  if (lod > 1) return;
  D.budget(k, [4000, 300, 100]);
  m.paint(TRIM);
  for (const q of k.detail.walls) for (const r of q.runs) {
    if (r.hide > B + 1) continue;
    for (const f of [1, 2]) slabOn(k, q.e, r.s0, r.s1, B + f * CFG.fh - 0.13, B + f * CFG.fh + 0.13, 0.06);
    if (q.e.len < 5) continue;
    for (const s of [0, q.e.len - 0.16]) slabOn(k, q.e, s, s + 0.16, B + CFG.pl, top - 0.3, 0.04);
  }
  for (const w of fronts) if (w !== mid) for (const u of CFG.seams) { const s = sOf(w.e, u); if (s > 1 && s < w.e.len - 1) slabOn(k, w.e, s - 0.1, s + 0.1, B + CFG.pl, top - 0.3, 0.04); }
  D.eaves(k, k.detail.walls.filter((q) => q.e.len > 5), { frieze: 0.28, color: TRIM });
  if (mid) {
    const holes: Hole[] = [...D.windows(k, mid).map((o): Hole => [o.s0, o.s1, o.sill, o.y1]), ...on(mid).map((d): Hole => [d.s - d.w / 2, d.s + d.w / 2, B, d.ground + d.rise + d.h])];
    m.paint(paint(shade(CFG.col, lod ? 0.9 : 1.06)));
    battens(k, mid, 0.1, mid.e.len - 0.1, B + CFG.pl, top - 0.3, holes, 0.5);
  }
  D.surround(k, D.windows(k, fronts), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
  if (lod === 0) D.surround(k, D.windows(k, k.detail.walls.filter((q) => facing(q) < 0.1 && q.e.len > 5)), { casing: 0.12, head: false, sill: 'wood', color: TRIM });
}

export default {
  id: 'osm:way/1312435594',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' }); if (CFG.first) findWalks(city, model); findBacks(city, model); },
  style(st) { if (st.ground) { st.ground.frontOnly = false; st.ground.street = false; } },
  draw: build,
  collide: build,
} satisfies Site;
