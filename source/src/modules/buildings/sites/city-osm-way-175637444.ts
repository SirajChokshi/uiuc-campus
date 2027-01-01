import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { SURF, at, type Edge, type MassSite, type Site, type Surf, type Wall, type Win } from './_api.ts';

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

const WOOD: Surf = { s: SURF.plain, c: 0x5a3a2e };

function stair(k: MassSite, e: Edge, s0: number, s1: number, d: number) {
  const m = k.m.paint(WOOD), y0 = k.mass.y0, fh = (k.mass.y1 - y0) / 3, c = (s0 + s1) / 2;
  for (const s of [c - 0.9, c + 0.9]) m.ebox(e, s - 0.1, s + 0.1, y0 - 0.5, k.mass.y1, -0.25, -0.05, 3);
  m.ebox(e, c - 0.8, c + 0.8, y0 + 2.4, k.mass.y1, -0.2, -0.1, 3);
  for (let f = 1; f < 3; f++) {
    const y = y0 + f * fh;
    m.ebox(e, s0, s1, y - 0.3, y, d, -0.05);
    for (const [a, b] of [[s0, c - 1], [c + 1, s1]]) {
      const n = k.lod ? 1 : 4;
      for (let i = 0; i < n; i++) {
        const lo = k.lod ? y + 0.3 : y + 0.15 + i * 0.26, hi = k.lod ? y + 1.05 : lo + 0.16;
        if (k.lod) { m.wall(e, a, b, lo, hi, 0, 0, -0.1); continue; }
        m.ebox(e, a, b, lo, hi, -0.16, -0.1);
      }
    }
  }
  if (!k.lod) m.beam(at(e, s0 + 0.6, y0, d + 0.8), at(e, c - 1, y0 + fh, d + 0.8), 0.3);
}

export default {
  id: 'osm:way/175637444',
  keepCorrections: true,
  draw(k) {
    if (k.lod > 1) return;
    for (const w of k.detail.walls) {
      for (const p of w.fit?.panels ?? []) if (p.depth < -1) stair(k, w.e, p.s0, p.s1, p.depth);
      if (k.lod) continue;
      k.m.paint(WOOD);
      for (const a of openings(k, w)) if (!a.o) { const c = (a.s0 + a.s1) / 2; block(k, w.e, c - 0.16, c + 0.16, a.y0 - 0.05, a.y1 + 0.05, 0.06); }
    }
  },
} satisfies Site;
