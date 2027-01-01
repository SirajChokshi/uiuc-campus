import { gablesOf } from '../gable.ts';
import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

interface Opening { s0: number; s1: number; y0: number; y1: number; o: number; floor: number }

function openings(k: MassSite, w: Wall): Opening[] {
  const out: Opening[] = [], q = k.mass, st = w.style, ids = k.detail.ids.get(st);
  const doors = k.doors.filter((d) => d.wall === w), cuts = w.fit?.cuts ?? [];
  const u0 = q.y0 + (st.ground?.h ?? 0), uy = u0 + st.floors * st.floorH;
  const lay = (r: (typeof w.runs)[number], win: Win, id: number, y0: number, yb: number, bay: number, margin: number, force: number) => {
    if (!id || !win.mode || win.group > 1) return;
    const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force);
    for (let i = 0; i < n; i++) for (let y = y0; y < yb - 0.01; y += win.floorH) {
      const mid = a + (i + 0.5) * bw, s0 = mid - win.w / 2, s1 = mid + win.w / 2, lo = y + win.sill, hi = lo + win.h;
      if (r.hide > (win.keep ? lo : y + 0.01)) continue;
      if (doors.some((d) => Math.abs(mid - d.s) < d.w / 2 + 0.05 + win.w / 2 && lo < d.ground + d.rise + d.h + 0.5)) continue;
      if (cuts.some((c) => (!c.coat || c.blank) && c.s0 < s1 - 0.05 && c.s1 > s0 + 0.05 && c.y0 < hi && c.y1 > lo)) continue;
      out.push({ s0, s1, y0: lo, y1: hi, o: 0, floor: y });
    }
  };
  if (ids) for (const r of w.runs) {
    if (r.hide >= q.y1 - 0.05) continue;
    const g = st.ground;
    if (g) lay(r, g.win, ids[1], q.y0, u0, g.bay, zoneMargin(st, g), forced(w, r, g));
    if (st.floors > 0) lay(r, st.win, ids[0], u0, uy, st.bay, st.margin, forced(w, r));
    if (st.top) lay(r, st.top.win, ids[2], uy, uy + st.top.h, st.top.bay, zoneMargin(st, st.top), forced(w, r, st.top));
  }
  for (const p of w.fit?.panels ?? []) {
    const win = p.win;
    if (!win || !p.id || p.loft || win.group > 1) continue;
    for (let i = 0; i < p.n; i++) for (let j = 0; j < p.rows; j++) {
      const mid = p.a + (i + 0.5) * p.bw, y = p.base + j * win.floorH, s0 = mid - win.w / 2, s1 = mid + win.w / 2, lo = y + win.sill;
      if (doors.some((d) => d.s + d.w / 2 > s0 && d.s - d.w / 2 < s1 && lo < d.ground + d.rise + d.h)) continue;
      out.push({ s0, s1, y0: lo, y1: lo + win.h, o: p.depth, floor: y });
    }
  }
  return out;
}

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
  if (k.lod > 0) { k.m.wall(e, s0, s1, y0, y1, s0, y0, o + Math.max(d, 0.06)); return; }
  if (o) k.m.ebox(e, s0, s1, y0, y1, o, o + d); else k.m.relief(e, s0, s1, y0, y1, d);
}

function surround(k: MassSite, e: Edge, a: Opening, t: number, d: number) {
  block(k, e, a.s0 - t, a.s0, a.y0, a.y1, d, a.o);
  block(k, e, a.s1, a.s1 + t, a.y0, a.y1, d, a.o);
  block(k, e, a.s0 - t, a.s1 + t, a.y1, a.y1 + t, d, a.o);
  block(k, e, a.s0 - t, a.s1 + t, a.y0 - t, a.y0, d, a.o);
}

const STONE: Surf = { s: SURF.dressed, c: 0xe6dfd0 };
const GLASS: Surf = { s: SURF.glass, c: 0x4a5862 };
const BAR: Surf = { s: SURF.plain, c: 0xc9ccce };

function rake(k: MassSite, e: Edge, s0: number, y0: number, s1: number, y1: number, t: number, d: number) {
  const m = k.m, f = (s: number, y: number, o: number) => at(e, s, y, o);
  m.faceTo([f(s0, y0 - t, d), f(s1, y1 - t, d), f(s1, y1, d), f(s0, y0, d)], e.nx, 0, e.nz);
  if (k.lod > 1) return;
  m.faceTo([f(s0, y0 - t, 0), f(s1, y1 - t, 0), f(s1, y1 - t, d), f(s0, y0 - t, d)], 0, -1, 0);
  m.faceTo([f(s0, y0, 0), f(s1, y1, 0), f(s1, y1, d), f(s0, y0, d)], 0, 1, 0);
}

function frame(k: MassSite, e: Edge, a: Opening) {
  const t = 0.3, d = 0.08;
  block(k, e, a.s0 - t, a.s0, a.y0 - 0.15, a.y1, d);
  block(k, e, a.s1, a.s1 + t, a.y0 - 0.15, a.y1, d);
  block(k, e, a.s0, a.s1, a.y0 - 0.15, a.y0, d);
  block(k, e, a.s0 - t + 0.08, a.s1 + t - 0.08, a.y1, a.y1 + 0.42, d);
  if (!k.lod) k.m.relief(e, a.s0 - t, a.s1 + t, a.y1 + 0.42, a.y1 + 0.54, 0.16);
}

function skylight(k: MassSite, x: number, z: number, ux: number, uz: number, L: number) {
  const R = k.detail.roof, hw = 1.6, Q = (a: number, b: number, up: number): P3 => { const px = x + ux * a - uz * b, pz = z + uz * a + ux * b; return [px, R.heightAt(px, pz) + up, pz]; };
  const m = k.m;
  for (const sg of [-1, 1]) {
    m.paint(GLASS).faceTo([Q(-L / 2, 0, 0.5), Q(L / 2, 0, 0.5), Q(L / 2, sg * hw, 0.25), Q(-L / 2, sg * hw, 0.25)], 0, 1, 0);
    m.paint(BAR).faceTo([Q(-L / 2, sg * hw, -0.1), Q(L / 2, sg * hw, -0.1), Q(L / 2, sg * hw, 0.25), Q(-L / 2, sg * hw, 0.25)], -uz * sg, 0, ux * sg);
    for (const a of [-L / 2, L / 2]) m.faceTo([Q(a, 0, -0.1), Q(a, sg * hw, -0.1), Q(a, sg * hw, 0.25), Q(a, 0, 0.5)], ux * a, 0, uz * a);
    if (!k.lod) for (let i = 0; i <= 4; i++) { const a = -L / 2 + (L * i) / 4; m.beam(Q(a, 0, 0.52), Q(a, sg * hw, 0.27), 0.1); }
  }
}

function pediment(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const { m } = k, e = d.wall.e, c = d.s, hw = 5.0, y = k.mass.y0 + 4.6, rise = 2.7, o = 0.3;
  const f = (s: number, h: number, out = o) => at(e, c + s, h, out);
  m.paint(k.detail.style.wall).faceTo([f(-hw, y), f(hw, y), f(0, y + rise)], e.nx, 0, e.nz);
  m.faceTo([f(-1.7, y - 0.45), f(1.7, y - 0.45), f(1.7, y), f(-1.7, y)], e.nx, 0, e.nz);
  m.faceTo([f(-1.7, y - 0.45, 0), f(1.7, y - 0.45, 0), f(1.7, y - 0.45), f(-1.7, y - 0.45)], 0, -1, 0);
  m.paint(k.detail.style.roof);
  m.faceTo([f(-hw, y, 0), f(0, y + rise, 0), f(0, y + rise), f(-hw, y)], -e.tx, 1, -e.tz);
  m.faceTo([f(hw, y, 0), f(0, y + rise, 0), f(0, y + rise), f(hw, y)], e.tx, 1, e.tz);
  m.paint(STONE);
  const face = edgeAB([e.a[0] + e.nx * o, e.a[1] + e.nz * o], [e.b[0] + e.nx * o, e.b[1] + e.nz * o]);
  rake(k, face, c - hw, y + 0.05, c, y + rise + 0.05, 0.5, 0.1);
  rake(k, face, c, y + rise + 0.05, c + hw, y + 0.05, 0.5, 0.1);
  m.ebox(e, c - hw, c - 1.7, y - 0.45, y, 0, o + 0.1);
  m.ebox(e, c + 1.7, c + hw, y - 0.45, y, 0, o + 0.1);
}

function cornice(k: MassSite, t: number) {
  const y = k.mass.y1, ends = gablesOf(k.detail.roof);
  k.m.paint(STONE);
  for (const g of ends) {
    for (const s of g.segs) rake(k, g.e, s.s0, s.y0 + 0.05, s.s1, s.y1 + 0.05, t * 1.2, 0.2);
    if (k.mass.part === 0) {
      const gap = (g.s1 - g.s0) * 0.09;
      k.m.relief(g.e, g.s0, g.apex - gap, y - t, y, 0.18);
      k.m.relief(g.e, g.apex + gap, g.s1, y - t, y, 0.18);
    }
  }
  for (const w of k.detail.walls) {
    const e = w.e;
    if (ends.some((g) => g.e.nx * e.nx + g.e.nz * e.nz > 0.95 && Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) < 0.3)) continue;
    for (const r of w.runs) if (r.hide < y - t) k.m.relief(e, r.s0, r.s1, y - t, y, 0.18);
  }
}

export default {
  id: 'osm:relation/8636142',
  keepCorrections: true,
  draw(k) {
    const part = k.mass.part;
    if (part > 1) return;
    cornice(k, part ? 0.35 : 0.5);
    if (part === 0) {
      pediment(k);
      if (k.lod < 2) { skylight(k, 652.2, 137.8, 0, 1, 4.4); skylight(k, 632, 126.6, 1, 0, 3); }
    }
    if (k.lod > 1) return;
    k.m.paint(STONE);
    for (const w of k.detail.walls) {
      if (k.lod === 1 && w.e.nz < -0.5) continue;
      for (const a of openings(k, w)) frame(k, w.e, a);
    }
    for (const g of k.detail.gables ?? []) {
      const l = g.lights;
      if (!l) continue;
      const mid = l.a + l.bw / 2, lo = l.y + l.win.sill;
      surround(k, g.end.e, { s0: mid - l.win.w / 2, s1: mid + l.win.w / 2, y0: lo, y1: lo + l.win.h, o: 0.08, floor: l.y }, 0.25, 0.06);
    }
    for (const d of k.doors) {
      const e = d.wall.e, y = d.ground + d.rise, hw = d.w / 2 + 0.12, t = d.main ? 0.5 : 0.35;
      block(k, e, d.s - hw - t, d.s - hw, y - 0.3, y + d.h + 0.12, 0.1);
      block(k, e, d.s + hw, d.s + hw + t, y - 0.3, y + d.h + 0.12, 0.1);
      block(k, e, d.s - hw - t, d.s + hw + t, y + d.h + 0.12, y + d.h + 0.62, 0.12);
    }
  },
} satisfies Site;
