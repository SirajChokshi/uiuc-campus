import { SURF, at, pt2, shade, type City, type Door, type Model, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';
const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CONCRETE = paint(0xb4afa5, SURF.concrete);
const P = (e: Edge, s: number, y: number, o = 0): P3 => at(e, s, y, o);
function front(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { m.faceTo([P(e, s0, y, o0), P(e, s1, y, o0), P(e, s1, y, o1), P(e, s0, y, o1)], 0, up, 0); }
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
function truss(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, o: number, from: number, trim: Surf, infill: Surf) {
  if (k.lod > 1) return;
  const { m } = k, h = (f: number) => hw * (1 - f), Y = (f: number) => y + rise * f, mid = from + (1 - from) * 0.4;
  m.paint(infill).faceTo([P(e, c - h(from), Y(from), o), P(e, c + h(from), Y(from), o), P(e, c, Y(1), o)], e.nx, 0, e.nz);
  m.paint(trim);
  bar(m, e, c - h(from), Y(from), c + h(from), Y(from), 0.16, o + 0.02);
  bar(m, e, c, Y(from), c, Y(0.97), 0.14, o + 0.02);
  if (k.lod === 0) {
    bar(m, e, c - h(mid), Y(mid), c + h(mid), Y(mid), 0.12, o + 0.02);
    for (const sg of [-1, 1]) bar(m, e, c + sg * h(mid) * 0.7, Y(from), c + sg * h(mid) * 0.7, Y(mid), 0.12, o + 0.02);
  }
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
interface Sec { p: number; j: number; gf: number; doors: { at: number[]; kind: string }[]; gable: { u: number; hw: number; rise: number; vent: boolean } | null; back: number; c: number; hw: number; col: number }
const CFG: { u: number[]; n: number[]; o: number[]; fh: number; secs: Sec[]; pw: number; dh: number; dcol: number } = {"u": [-0.94264, -0.33382], "n": [0.33382, -0.94264], "o": [513.9, -1099.0], "fh": 3.2, "secs": [{"p": 0, "j": 0, "gf": 1, "doors": [{"at": [437.72, -1125.98], "kind": "hip"}, {"at": [447.3, -1122.58], "kind": "pair"}, {"at": [445.98, -1123.05], "kind": "pair"}], "gable": {"u": 79.52, "hw": 3.77, "rise": 2.5, "vent": false}, "back": 12.97, "c": 76.35, "hw": 6.94, "col": 10726054}, {"p": 0, "j": 1, "gf": 2, "doors": [{"at": [454.78, -1119.19], "kind": "hip"}], "gable": null, "back": 12.27, "c": 62.47, "hw": 6.94, "col": 9406596}, {"p": 0, "j": 2, "gf": 1, "doors": [{"at": [463.95, -1116.69], "kind": "pair"}, {"at": [462.63, -1117.16], "kind": "pair"}, {"at": [473.57, -1113.28], "kind": "pair"}, {"at": [472.25, -1113.75], "kind": "pair"}, {"at": [468.1, -1115.22], "kind": "gable"}], "gable": {"u": 48.59, "hw": 4.94, "rise": 2.7, "vent": false}, "back": 12.97, "c": 48.59, "hw": 6.94, "col": 8364968}, {"p": 0, "j": 0, "gf": 1, "doors": [{"at": [476.97, -1112.08], "kind": "hip"}, {"at": [486.56, -1108.68], "kind": "pair"}, {"at": [485.24, -1109.15], "kind": "pair"}], "gable": {"u": 37.88, "hw": 3.77, "rise": 2.5, "vent": false}, "back": 12.97, "c": 34.7, "hw": 6.94, "col": 10726054}, {"p": 0, "j": 1, "gf": 2, "doors": [{"at": [494.04, -1105.29], "kind": "hip"}], "gable": null, "back": 12.27, "c": 20.82, "hw": 6.94, "col": 9406596}, {"p": 0, "j": 2, "gf": 1, "doors": [{"at": [503.21, -1102.79], "kind": "pair"}, {"at": [501.89, -1103.25], "kind": "pair"}, {"at": [507.36, -1101.32], "kind": "gable"}], "gable": {"u": 6.94, "hw": 4.94, "rise": 2.7, "vent": false}, "back": 12.97, "c": 6.94, "hw": 6.94, "col": 8364968}], "pw": 2.9, "dh": 1.5, "dcol": 12893358};
const TRIM = paint(0xdcd8cc), METAL = paint(0x3c3e42, SURF.seam);

const alongU = (x: number, z: number) => (x - CFG.o[0]) * CFG.u[0] + (z - CFG.o[1]) * CFG.u[1];
const sOf = (e: Edge, u: number) => (u - alongU(e.a[0], e.a[1])) * (e.tx * CFG.u[0] + e.tz * CFG.u[1]);
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];

function thin(k: MassSite, e: Edge, from: number, under = false) {
  const { m } = k, { f, idx } = m;
  let to = from;
  for (let i = from; i < m.ni; i += 3) {
    const a = idx[i] * 10, ny = f[a + 4];
    if ((Math.abs(ny) < 0.1 && Math.abs(f[a + 3] * e.tx + f[a + 5] * e.tz) > 0.9) || (under && ny < -0.9)) continue;
    idx[to] = idx[i]; idx[to + 1] = idx[i + 1]; idx[to + 2] = idx[i + 2]; to += 3;
  }
  m.ni = to;
}

function entry(k: MassSite, d: Door, kind: string) {
  if (kind === 'hip' || kind === 'gable') {
    const g = kind === 'gable';
    const from = k.m.ni, p = D.porch(k, d, { width: CFG.pw, depth: g ? 1.8 : 1.5, height: 2.45, roof: g ? 'gable' : 'hip', rise: g ? 0.75 : 0.5, posts: 'square', spacing: 6, rail: 'none', color: TRIM, roofColor: k.detail.style.roof, deck: CONCRETE, base: CONCRETE, steps: CONCRETE });
    if (p) {
      if (k.lod === 1 && !k.col) thin(k, d.wall.e, from);
      walk(k, d, d.s, 0.75, p.depth - 0.05);
      if (k.lod === 0) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.15, color: TRIM });
      return;
    }
  }
  if (k.lod === 0 && !k.col) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
  const mate = k.doors.find((o) => o !== d && o.wall === d.wall && Math.abs(o.s - d.s) < 2);
  if (mate && mate.s < d.s) return;
  const o = mate ?? d, fl = Math.max(d.ground + d.rise, o.ground + o.rise);
  const from = k.m.ni;
  const f = k.lod < 2 || k.col ? D.steps(k, d.wall, { s0: d.s - 0.8, s1: o.s + 0.8, top: fl + 0.015, ground: Math.min(d.ground, o.ground), landing: 1.0, rails: 'none', color: CONCRETE }) : null;
  if (k.col) return;
  if (k.lod === 1) thin(k, d.wall.e, from);
  walk(k, d, (d.s + o.s) / 2, 0.9, (f?.end ?? 1) - 0.1);
  shedHood(k, d.wall.e, d.s - 0.75, o.s + 0.75, fl + d.h + 0.22, 1.25, 0.55, METAL, TRIM);
}

function dormer(k: MassSite, e: Edge, c: number, hw: number, wall: Surf) {
  const { m, lod } = k, R = k.detail.roof, roof = k.detail.style.roof;
  const hAt = (o: number) => R.heightAt(...pt2(e, c, o));
  const of = CFG.dh > 1.3 ? -0.8 : -1.0, ob = -5.6, y0 = hAt(of) - 0.1, y1 = y0 + CFG.dh, y2 = Math.max(y1 + 0.35, hAt(ob) - 0.05);
  m.paint(roof).faceTo([P(e, c - hw - 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y2, ob), P(e, c - hw - 0.15, y2, ob)], 0, 1, 0);
  m.paint(wall);
  front(m, e, c - hw, c + hw, y0 - 0.3, y1, of);
  if (lod < 2) for (const sg of [-1, 1]) m.faceTo([P(e, c + sg * hw, y0 - 0.3, of), P(e, c + sg * hw, y2, ob), P(e, c + sg * hw, y1, of)], e.tx * sg, 0, e.tz * sg);
  if (lod > 1) return;
  m.paint(paint(0x3a3b3d, SURF.louver)); front(m, e, c - hw + 0.35, c + hw - 0.35, y0 + 0.3, y1 - 0.25, of + 0.03);
  m.paint(TRIM); front(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, y1, of + 0.25);
  if (lod === 0) {
    flat(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, of, of + 0.25, -1);
    for (const sg of [-1, 1]) front(m, e, c + sg * hw - (sg > 0 ? 0.15 : 0), c + sg * hw + (sg < 0 ? 0.15 : 0), y0, y1 - 0.2, of + 0.03);
  }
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

function patios(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, FENCE = paint(0x9a9284, SURF.siding), UNIT = paint(0x8c8d8a, SURF.louver);
  for (const o of D.windows(k, w, { floor: 0 })) {
    const g = k.groundY(...pt2(e, o.s, 1.2)), y = Math.max(g + 0.08, Math.min(o.y0 - 0.08, g + 0.4)), hw = 1.6, d = 2.8;
    m.paint(CONCRETE);
    if (lod === 0 || k.col) m.ebox(e, o.s - hw, o.s + hw, g - 0.6, y, 0, d, 1); else flat(m, e, o.s - hw, o.s + hw, y, 0, d);
    if (lod > 0 && !k.col) continue;
    for (const sg of [-1, 1]) {
      const s0 = o.s + sg * (hw + 0.1), s1 = Math.min(e.len - 0.3, Math.max(0.3, o.s + sg * 6.6)), [a, b] = sg > 0 ? [s0, s1] : [s1, s0];
      const f = k.groundY(...pt2(e, (a + b) / 2, 1.2));
      if (k.col) { m.ebox(e, a, b, f - 0.3, f + 1.3, 0, 2.48, 1); continue; }
      m.paint(FENCE);
      m.ebox(e, a, b, f - 0.3, f + 1.3, 2.4, 2.48, 1);
      m.ebox(e, s0 - 0.04, s0 + 0.04, f - 0.3, f + 1.3, 0, 2.4, 1);
      m.ebox(e, s1 - 0.04, s1 + 0.04, f - 0.3, f + 1.3, 0, 2.4, 1);
      m.paint(UNIT);
      for (const i of [1.3, 2.5]) { const s = s0 + sg * i; m.ebox(e, s - 0.4, s + 0.4, f - 0.2, f + 0.85, 0.5, 1.3, 1); }
    }
  }
}

function build(k: MassSite) {
  if (k.lod > 0 && !k.col) for (const q of k.detail.walls) retile(k, q);
  const rear = k.detail.walls.find((q) => facing(q) < -0.9 && q.e.len > 20);
  if (rear && (k.lod < 2 || k.col)) patios(k, rear);
  const { m, lod } = k, B = k.model.base, top = k.mass.y1, st = k.detail.style;
  const all = CFG.secs.flatMap((s) => s.doors);
  for (const d of k.doors) {
    const [x, z] = pt2(d.wall.e, d.s, 0);
    entry(k, d, all.reduce((a, b) => (Math.hypot(b.at[0] - x, b.at[1] - z) < Math.hypot(a.at[0] - x, a.at[1] - z) ? b : a)).kind);
  }
  if (k.col) return;
  D.budget(k, [6000, 900, 200]);
  const fronts = k.detail.walls.filter((q) => facing(q) > 0.9 && q.e.len > 5);
  for (const sec of CFG.secs) {
    const w = fronts.find((q) => { const s = sOf(q.e, sec.c); return s > 0 && s < q.e.len; });
    if (!w) continue;
    const e = w.e, c = sOf(e, sec.c), wall = paint(sec.col, st.wall.s);
    if (sec.gable) {
      const g = sec.gable, gc = sOf(e, g.u);
      const R = k.detail.roof, mid = sec.back / 2;
      const through = [-1, 0, 1].some((i) => R.heightAt(...pt2(e, gc + i * g.hw * 0.8, -mid)) < top + g.rise * (1 - Math.abs(i) * 0.8) + 0.05);
      gableRoof(k, e, gc, g.hw, top, g.rise, through ? -sec.back : -mid, 0, st.roof, wall, TRIM, 0.35, through);
      if (lod < 2) { m.paint(TRIM); slabOn(k, e, gc - g.hw, gc + g.hw, top - 0.15, top + 0.15, 0.08); }
      if (g.vent) vent(k, e, gc, top + 0.55, 0.6, 0.75, TRIM);
      else truss(k, e, gc, g.hw, top, g.rise, 0.03, 0.55, TRIM, paint(shade(wall.c, 0.7)));
    }
    if (sec.j === 1) for (const sg of [-1, 1]) dormer(k, e, c + sg * 3.3, 2.2, CFG.dcol ? paint(CFG.dcol, st.wall.s) : wall);
    if (lod > 1) continue;
    m.paint(TRIM);
    if (lod === 0) for (const sg of [-1, 1]) {
      const s = Math.min(e.len - 0.08, Math.max(0.08, c + sg * sec.hw));
      slabOn(k, e, s - 0.08, s + 0.08, B + sec.gf * CFG.fh, top - 0.3, 0.04);
    }
    if (lod === 0) {
      const ds = Math.min(e.len - 0.3, Math.max(0.3, c + sec.hw - 0.3));
      m.paint(TRIM).relief(e, ds - 0.05, ds + 0.05, B - 0.2, top - 0.3, 0.1, true);
      const wins = D.windows(k, [w]).filter((o) => Math.abs(o.s - c) < sec.hw);
      D.surround(k, wins.filter((o) => o.floor >= sec.gf), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
      D.surround(k, wins.filter((o) => o.floor < sec.gf), { casing: 0.12, head: false, sill: { kind: 'stone', h: 0.1 }, color: TRIM });
    }
  }
  if (lod > 1) return;
  if (rear && lod === 0) {
    m.paint(TRIM);
    for (const sec of CFG.secs) { const s = sOf(rear.e, sec.c + sec.hw); if (s > 1 && s < rear.e.len - 1) slabOn(k, rear.e, s - 0.08, s + 0.08, B + CFG.fh, top - 0.3, 0.04); }
  }
  m.paint(TRIM);
  for (const q of k.detail.walls) for (const r of q.runs) for (const f of [1, 2]) {
    const y = B + f * CFG.fh;
    if (r.hide > y) continue;
    if (lod === 0) m.relief(q.e, r.s0, r.s1, y - 0.13, y + 0.13, 0.06); else front(m, q.e, r.s0, r.s1, y - 0.13, y + 0.13, 0.05);
  }
  const ends = k.detail.walls.filter((q) => Math.abs(facing(q)) < 0.1 && q.e.len > 6);
  D.eaves(k, [...fronts, ...ends, ...(rear ? [rear] : [])], { frieze: 0.28, color: TRIM });
  if (lod === 0) {
    D.surround(k, D.windows(k, ends), { casing: 0.12, head: false, sill: 'wood', color: TRIM });
    if (rear) D.surround(k, D.windows(k, rear, { floor: 0 }), { casing: 0.12, head: false, sill: false, color: TRIM });
  }
}

export default {
  id: 'osm:way/1312435599',
  style(st) { if (st.ground) { st.ground.frontOnly = false; st.ground.street = false; } },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' }); findWalks(city, model); },
  draw: build,
  collide: build,
} satisfies Site;
