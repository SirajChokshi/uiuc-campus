import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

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

const NAVY: Surf = { s: SURF.plain, c: 0x2a3570 };
const WHITE: Surf = { s: SURF.plain, c: 0xf0f0ec };
const STAIR: Surf = { s: SURF.plain, c: 0x8d877c };

function awning(k: MassSite, e: Edge, a: Opening) {
  const m = k.m.paint(NAVY), s0 = a.s0 - 0.15, s1 = a.s1 + 0.15, yt = a.y1 + 0.35, yb = a.y1 - 0.35, d = 0.75;
  const Q = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  m.faceTo([Q(s0, yt, 0), Q(s1, yt, 0), Q(s1, yb, d), Q(s0, yb, d)], e.nx, 1, e.nz);
  m.faceTo([Q(s0, yt, 0), Q(s0, yb, 0), Q(s0, yb, d)], -e.tx, 0, -e.tz);
  m.faceTo([Q(s1, yt, 0), Q(s1, yb, 0), Q(s1, yb, d)], e.tx, 0, e.tz);
  if (k.lod > 1) return;
  m.wall(e, s0, s1, yb - 0.18, yb, 0, 0, d);
  m.paint({ s: SURF.plain, c: 0x1c2348 }).faceTo([Q(s0, yb, 0), Q(s1, yb, 0), Q(s1, yb, d), Q(s0, yb, d)], 0, -1, 0);
}

function stair(k: MassSite, e: Edge) {
  const m = k.m, c = e.len / 2, y = k.mass.y0 + 0.2, F = 3.0;
  m.paint(STAIR);
  m.ebox(e, c - 1, c + 1, y + F - 0.2, y + F, -2.4, -1.6);
  const n = k.lod ? 4 : 8, L = 1.4;
  for (let i = 0; i < n; i++) {
    const o = -0.2 - (L * i) / n, h = y + ((F) * (i + 1)) / n;
    m.ebox(e, c - 1, c - 0.25, h - 0.1, h, o - L / n, o);
  }
  m.beam(at(e, c - 0.25, y + 0.1, -0.2), at(e, c - 0.25, y + F - 0.15, -1.6), 0.16);
  if (k.lod > 1) return;
  m.paint(WHITE).beam(at(e, c - 0.25, y + 1.1, -0.2), at(e, c - 0.25, y + F + 0.9, -1.6), 0.06);
  m.ebox(e, c - 0.25, c + 1, y + F + 0.9, y + F + 0.96, -1.63, -1.57);
  m.relief(e, c - 1.12, c - 1, y - 0.2, k.mass.y0 + 5.7, 0.05); m.relief(e, c + 1, c + 1.12, y - 0.2, k.mass.y0 + 5.7, 0.05);
  m.relief(e, c - 1.12, c + 1.12, k.mass.y0 + 5.7, k.mass.y0 + 5.85, 0.05);
}

export default {
  id: 'osm:way/650908959',
  keepCorrections: true,
  draw(k) {
    const q = k.mass;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (q.part === 3 && e.nx > 0.7) stair(k, e);
      if (e.nz > 0.7) for (const a of openings(k, w)) awning(k, e, a);
      if (e.nz > 0.7) for (const d of k.doors) if (d.wall === w) awning(k, e, { s0: d.s - 1.4, s1: d.s + 1.4, y0: q.y0 + 1, y1: q.y0 + 2.3, o: 0, floor: q.y0 });
      if (k.lod > 0) continue;
      k.m.paint(WHITE);
      for (const r of w.runs) {
        if (r.hide > q.y1 - 0.5) continue;
        const lo = Math.max(q.y0 + 0.4, r.hide);
        if (r.s0 < 0.1) k.m.relief(e, 0, 0.14, lo, q.y1, 0.04);
        if (r.s1 > e.len - 0.1) k.m.relief(e, e.len - 0.14, e.len, lo, q.y1, 0.04);
      }
    }
  },
} satisfies Site;
