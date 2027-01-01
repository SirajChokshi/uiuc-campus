import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win, type Wall } from './_api.ts';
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
      if (lod === 0) m.faceTo([q[0], q[1], dn(q[1], 0.18), dn(q[0], 0.18)], e.tx * sg, 0, e.tz * sg);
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
  m.paint(trim); if (k.lod === 0) front(m, e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.1, y + h + 0.1, o + 0.03);
  m.paint(paint(0x6e6c68, SURF.louver)); front(m, e, c - w / 2, c + w / 2, y, y + h, o + 0.05);
}
function shedHood(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, roof: Surf, trim: Surf) {
  const { m, lod } = k;
  m.paint(roof).faceTo([P(e, a, y, d), P(e, b, y, d), P(e, b, y + rise, 0), P(e, a, y + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  if (lod > 1) return;
  m.paint(trim); front(m, e, a, b, y - 0.16, y, d);
  m.paint(paint(shade(trim.c, 0.88))); flat(m, e, a, b, y - 0.16, 0, d, -1);
  m.paint(trim);
  if (lod === 0) for (const [s, dir] of [[a, -1], [b, 1]]) {
    m.faceTo([P(e, s, y - 0.16, 0), P(e, s, y - 0.16, d), P(e, s, y, d), P(e, s, y + rise, 0)], e.tx * dir, 0, e.tz * dir);
    if (lod === 0) { const q = s - dir * 0.12; m.beam(P(e, q, y - 0.85, 0.05), P(e, q, y - 0.16, d * 0.75), 0.09); m.relief(e, q - 0.05, q + 0.05, y - 0.95, y - 0.16, 0.1, true); }
  }
}
interface Sec { p: number; j: number; gf: number; doors: { at: number[]; kind: string }[]; gable: { u: number; hw: number; rise: number; vent: boolean } | null; back: number }
const CFG: { u: number[]; n: number[]; o: number[]; fh: number; secs: Sec[] } = {"u": [-0.94414, -0.32955], "n": [0.32955, -0.94414], "o": [598.0, -1070.3], "fh": 3.2, "secs": [{"p": 0, "j": 0, "gf": 1, "doors": [{"at": [596.24, -1070.91], "kind": "hip"}, {"at": [587.4, -1074.0], "kind": "pair"}, {"at": [586.08, -1074.46], "kind": "pair"}], "gable": {"u": 3.76, "hw": 3.76, "rise": 2.3, "vent": true}, "back": 6.36}, {"p": 1, "j": 1, "gf": 2, "doors": [{"at": [578.14, -1076.49], "kind": "hip"}], "gable": null, "back": 5.66}, {"p": 2, "j": 2, "gf": 1, "doors": [{"at": [570.76, -1079.81], "kind": "pair"}, {"at": [569.44, -1080.27], "kind": "pair"}, {"at": [561.13, -1083.17], "kind": "pair"}, {"at": [559.81, -1083.63], "kind": "pair"}, {"at": [565.29, -1081.72], "kind": "gable"}], "gable": {"u": 34.65, "hw": 6.13, "rise": 2.6, "vent": false}, "back": 6.36}, {"p": 3, "j": 0, "gf": 1, "doors": [{"at": [556.98, -1084.62], "kind": "hip"}, {"at": [548.14, -1087.7], "kind": "pair"}, {"at": [546.82, -1088.16], "kind": "pair"}], "gable": {"u": 45.34, "hw": 3.76, "rise": 2.3, "vent": true}, "back": 6.36}, {"p": 4, "j": 1, "gf": 2, "doors": [{"at": [538.89, -1090.19], "kind": "hip"}], "gable": null, "back": 5.66}, {"p": 5, "j": 2, "gf": 1, "doors": [{"at": [531.51, -1093.51], "kind": "pair"}, {"at": [530.19, -1093.97], "kind": "pair"}, {"at": [526.03, -1095.42], "kind": "gable"}], "gable": {"u": 76.23, "hw": 6.13, "rise": 2.6, "vent": false}, "back": 6.36}]};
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
  const roof = k.detail.style.roof;
  if (kind === 'hip' || kind === 'gable') {
    const g = kind === 'gable';
    const from = k.m.ni, p = D.porch(k, d, { width: g ? 2.9 : 2.8, depth: g ? 1.8 : 1.5, height: 2.45, roof: g ? 'gable' : 'hip', rise: g ? 0.75 : 0.5, posts: 'square', spacing: 6, rail: 'none', color: TRIM, roofColor: roof, deck: CONCRETE, base: CONCRETE, steps: CONCRETE });
    if (p) { if (k.lod === 1 && !k.col) thin(k, d.wall.e, from); if (k.lod === 0) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.15, color: TRIM }); return; }
  }
  if (k.lod === 0 && !k.col) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
  const mate = k.doors.find((o) => o !== d && o.wall === d.wall && Math.abs(o.s - d.s) < 2);
  if (mate && mate.s < d.s) return;
  const o = mate ?? d, fl = Math.max(d.ground + d.rise, o.ground + o.rise);
  const from = k.m.ni;
  if (k.lod < 2 || k.col) D.steps(k, d.wall, { s0: d.s - 0.8, s1: o.s + 0.8, top: fl + 0.015, ground: Math.min(d.ground, o.ground), landing: 1.0, rails: 'none', color: CONCRETE });
  if (k.lod === 1 && !k.col) thin(k, d.wall.e, from);
  if (k.col) return;
  shedHood(k, d.wall.e, d.s - 0.75, o.s + 0.75, fl + d.h + 0.3, 1.1, 0.4, METAL, TRIM);
}

function dormer(k: MassSite, e: Edge, c: number, hw: number, wall: Surf) {
  const { m, lod } = k, R = k.detail.roof, roof = k.detail.style.roof;
  const hAt = (o: number) => R.heightAt(...pt2(e, c, o));
  const of = -1.0, ob = -5.4, y0 = hAt(of) - 0.1, y1 = y0 + 1.15, y2 = Math.max(y1 + 0.35, hAt(ob) - 0.05);
  m.paint(roof).faceTo([P(e, c - hw - 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y2, ob), P(e, c - hw - 0.15, y2, ob)], 0, 1, 0);
  m.paint(wall);
  front(m, e, c - hw, c + hw, y0 - 0.3, y1, of);
  if (lod < 2) for (const sg of [-1, 1]) m.faceTo([P(e, c + sg * hw, y0 - 0.3, of), P(e, c + sg * hw, y2, ob), P(e, c + sg * hw, y1, of)], e.tx * sg, 0, e.tz * sg);
  if (lod > 1) return;
  m.paint(paint(0x3a3b3d, SURF.louver)); front(m, e, c - hw + 0.35, c + hw - 0.35, y0 + 0.3, y1 - 0.25, of + 0.03);
  m.paint(TRIM); if (lod === 0) front(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, y1, of + 0.25);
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
  const levels = (xs: number[]) => xs.sort((p, q) => p - q).filter((x, i, l) => !i || x - l[i - 1] > 0.02);
  const ys = levels(old.flatMap((p) => [p.y0, p.y1]));
  const done: Patch[] = [];
  let open: Patch[] = [];
  for (let r = 0; r + 1 < ys.length; r++) {
    const y0 = ys[r], y1 = ys[r + 1], mid = (y0 + y1) / 2;
    const row = old.filter((p) => p.y0 < mid && p.y1 > mid).sort((p, q) => p.s0 - q.s0).map((p) => ({ ...p, y0, y1 }));
    const cells: Patch[] = [];
    for (const p of row) {
      const l = cells[cells.length - 1];
      if (l && p.s0 < l.s1 - 0.02) return;
      if (l && Math.abs(p.s0 - l.s1) < 0.02) {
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
  if (k.lod >= 1 && !k.col) for (const q of k.detail.walls) retile(k, q);
  const sec = CFG.secs.find((s) => s.p === k.mass.part);
  if (!sec) return;
  const w = k.detail.walls.find((q) => facing(q) > 0.9);
  if (!w) return;
  const { m, lod } = k, e = w.e, B = k.model.base, top = k.mass.y1, st = k.detail.style;
  for (const d of k.doors) {
    const [x, z] = pt2(d.wall.e, d.s, 0);
    const hit = sec.doors.reduce((a, b) => (Math.hypot(b.at[0] - x, b.at[1] - z) < Math.hypot(a.at[0] - x, a.at[1] - z) ? b : a));
    entry(k, d, hit.kind);
  }
  if (k.col) return;
  D.budget(k, [1500, 260, 60]);
  const wall = w.style.wall, c = e.len / 2;
  if (sec.gable) {
    const g = sec.gable, gc = sOf(e, g.u);
    gableRoof(k, e, gc, g.hw, top, g.rise, -sec.back, 0, st.roof, wall, TRIM, 0.35);
    if (lod < 2) { m.paint(TRIM); slabOn(k, e, gc - g.hw, gc + g.hw, top - 0.15, top + 0.15, 0.08); }
    if (g.vent) vent(k, e, gc, top + 0.55, 0.6, 0.75, TRIM);
    else truss(k, e, gc, g.hw, top, g.rise, 0.03, 0.55, TRIM, paint(shade(wall.c, 0.7)));
  }
  if (sec.j === 1) for (const sg of [-1, 1]) dormer(k, e, c + sg * 3.3, 2.2, wall);
  m.paint(TRIM);
  for (const q of k.detail.walls) for (const r of q.runs) for (const f of [1, 2]) {
    const y = B + f * CFG.fh;
    if (r.hide > y || lod > 1 || (lod && r.s1 - r.s0 < 2)) continue;
    if (lod === 0) m.relief(q.e, r.s0, r.s1, y - 0.13, y + 0.13, 0.06); else front(m, q.e, r.s0, r.s1, y - 0.13, y + 0.13, 0.05);
  }
  if (lod > 1) return;
  const ends = k.detail.walls.filter((q) => Math.abs(facing(q)) < 0.1 && q.runs.some((r) => r.hide < B + 1 && r.s1 - r.s0 > 6));
  D.eaves(k, [w, ...ends], { frieze: 0.28, color: TRIM });
  m.paint(TRIM);
  const y0 = B + sec.gf * CFG.fh;
  if (lod === 0) for (const s of [0, e.len - 0.16]) slabOn(k, e, s, s + 0.16, y0, top - 0.3, 0.04);
  const wins = D.windows(k, [w, ...ends]);
  if (lod === 1) return;
  D.surround(k, wins.filter((o) => o.floor >= sec.gf), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
  D.surround(k, wins.filter((o) => o.floor < sec.gf), { casing: 0.12, head: false, sill: { kind: 'stone', h: 0.1 }, color: TRIM });
}

export default {
  id: 'osm:way/1312435598',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' }); },
  draw: build,
  collide: build,
} satisfies Site;
