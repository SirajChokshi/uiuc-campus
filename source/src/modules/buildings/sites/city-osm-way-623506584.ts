import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { offsetRing } from '../poly.ts';
import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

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

const STONE: Surf = { s: SURF.dressed, c: 0xddd3bd };
const FASCIA: Surf = { s: SURF.plain, c: 0x6c7075 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xcfc8b4 };
const STRUT: Surf = { s: SURF.plain, c: 0x7a7e82 };
const METAL: Surf = { s: SURF.plain, c: 0xa7aaac };
const UNDER: Surf = { s: SURF.plain, c: 0x77736c };
const EAVE = 1.9, DROP = 0.45, THICK = 0.4;
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function eaves(k: MassSite) {
  const { m, mass: q } = k, ring = q.poly[0], out = offsetRing(ring, EAVE), y = q.y1, yo = y - DROP, yb = yo - THICK;
  const roof = k.detail.style.roof;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length, a = ring[i], b = ring[j], A = out[i], B = out[j];
    const nx = (A[0] + B[0] - a[0] - b[0]) / 2, nz = (A[1] + B[1] - a[1] - b[1]) / 2;
    m.paint(roof).faceTo([P(a, y), P(b, y), P(B, yo), P(A, yo)], 0, 1, 0);
    m.paint(FASCIA).faceTo([P(A, yb), P(B, yb), P(B, yo), P(A, yo)], nx, 0, nz);
    m.paint(SOFFIT).faceTo([P(a, yb), P(b, yb), P(B, yb), P(A, yb)], 0, -1, 0);
  }
  if (k.lod > 0) return;
  m.paint(STRUT);
  for (const w of k.detail.walls) {
    const e = w.e, n = e.len > 30 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const s = e.len > 30 ? (e.nx > 0 ? 0.8 + 4.6 * [0, 3, 6, 10][i] : 4.73 * [0, 3, 7, 10][i]) : i ? e.len - 0.5 : 0.5;
      const c = Math.min(e.len - 0.4, Math.max(0.4, s));
      m.beam(at(e, c, yb - 1.5, 0.05), at(e, c, yb - 0.05, EAVE - 0.15), 0.12);
      if (e.len > 30 && (i === 2 || (i === 1 && e.nx < 0))) m.relief(e, c - 0.08, c + 0.08, q.y0, yb - 1.4, 0.14);
    }
  }
}

function canopyPlan(n: number): [number, number][] {
  const hw = 3.7, D = 7.0, R = 1.5, pts: [number, number][] = [[-hw, 0]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([-hw + R - R * Math.cos(a), D - R + R * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([hw - R + R * Math.sin(a), D - R + R * Math.cos(a)]); }
  pts.push([hw, 0]);
  return pts;
}
const POSTS: [number, number][] = [[-3.0, 2.2], [3.0, 2.2], [-3.0, 5.9], [3.0, 5.9]];

function canopy(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const { m } = k, e = d.wall.e, y0 = k.mass.y0 + 3.95, y1 = y0 + 0.6;
  const plan: [number, number][] = k.lod > 1 ? [[-3.7, 0], [-3.7, 6.6], [3.7, 6.6], [3.7, 0]] : canopyPlan(k.lod ? 2 : 6), ring = plan.map(([s, o]) => pt2(e, d.s + s, o));
  const c = pt2(e, d.s, 3.5);
  m.paint(METAL);
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    m.faceTo([P(a, y0), P(b, y0), P(b, y1), P(a, y1)], (a[0] + b[0]) / 2 - c[0], 0, (a[1] + b[1]) / 2 - c[1]);
  }
  m.paint({ s: SURF.seam, c: 0x9a9da0 }).faceTo(ring.map((p) => P(p, y1)), 0, 1, 0);
  m.paint(UNDER).faceTo(ring.map((p) => P(p, y0)), 0, -1, 0);
  m.paint(STONE);
  for (const [s, o] of POSTS) {
    const [x, z] = pt2(e, d.s + s, o), g = k.groundY(x, z);
    if (k.lod > 1) { if (o > 5) m.box(x, g - 0.3, z, 0.4, y0 - g + 0.3, 0.4, e.tx, e.tz, 3); continue; }
    m.box(x, g - 0.3, z, 0.7, 0.95, 0.7, e.tx, e.tz);
    m.cyl(x, g + 0.65, z, 0.24, 0.2, y0 - g - 0.65, k.lod ? 6 : 12, false);
    if (!k.lod) { m.box(x, y0 - 0.15, z, 0.6, 0.15, 0.6, e.tx, e.tz, 2); m.cyl(x, g + 0.65, z, 0.3, 0.27, 0.15, 12); }
  }
}

export default {
  id: 'osm:way/623506584',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 1) return;
    eaves(k);
    canopy(k);
    if (k.lod > 1) return;
    k.m.paint(STONE);
    for (const w of k.detail.walls) for (const a of openings(k, w)) {
      if (a.floor > k.mass.y0 + 8 || a.y1 - a.y0 < 1.2) continue;
      if (k.lod === 1 && w.e.nx < -0.5) continue;
      surround(k, w.e, a, 0.24, 0.07);
    }
  },
  collide(k) {
    const d = k.doors.find((o) => o.main);
    if (!d) return;
    for (const [s, o] of POSTS) { const [x, z] = pt2(d.wall.e, d.s + s, o), g = k.groundY(x, z); k.m.box(x, g - 0.3, z, 0.6, 4, 0.6); }
  },
} satisfies Site;
