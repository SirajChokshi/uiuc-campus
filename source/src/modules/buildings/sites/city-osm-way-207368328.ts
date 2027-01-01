import { layout } from '../model.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const FIN: Surf = { s: SURF.plain, c: 0xcfc9b6 };
const UNIT: Surf = { s: SURF.plain, c: 0xc9cbc6 };
const GRILLE: Surf = { s: SURF.louver, c: 0x8f9290 };
const FRAME: Surf = { s: SURF.plain, c: 0xe6e8e4 };
const SLOT: Surf = { s: SURF.plain, c: 0x262b2a };
const DUCT: Surf = { s: SURF.metal, c: 0xa9aeb0 };

function bar(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, ends = true) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  m.faceTo([at(e, s0, y0, 0), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, 0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s1, y1, 0)], e.tx, 0, e.tz);
  if (!ends) return;
  m.faceTo([at(e, s0, y1, 0), at(e, s1, y1, 0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
}

function fronts(k: MassSite) {
  const { m, mass: q, lod } = k;
  for (const w of k.detail.walls) {
    const st = w.style, win = st.win, e = w.e;
    if (win.mode !== MODE.ribbon) continue;
    const joint: Surf = { s: SURF.plain, c: shade(st.wall.c, 0.8) };
    const doors = k.doors.filter((o) => o.wall === w);
    for (const r of w.runs) {
      if (r.hide >= k.top - 0.1) continue;
      const [n, bw, a] = layout(r.s0, r.s1, st.bay, st.margin, win);
      if (!n) continue;
      const foot = Math.max(q.y0 + 0.6, r.hide), head = k.top, hw = 0.15;
      const crown = q.y0 + st.floors * st.floorH - st.floorH + win.sill + win.h;
      m.paint(FIN);
      for (let i = 0; i <= n; i++) {
        const c = Math.min(Math.max(a + i * bw, r.s0 + hw), r.s1 - hw);
        if (lod === 2) m.wall(e, c - hw * 1.4, c + hw * 1.4, foot, head, 0, 0, 0.12);
        else bar(m, e, c - hw, c + hw, foot, head, 0.36, lod === 0);
      }
      if (lod === 2) continue;
      bar(m, e, r.s0, r.s1, head - 0.16, head + 0.04, 0.08);
      const doorIn = (i: number) => doors.find((o) => o.s > a + i * bw && o.s < a + (i + 1) * bw);
      const s0y = crown + 1.05, s1y = Math.min(head - 0.75, s0y + 1.9);
      m.paint(SLOT);
      for (let i = 0; i < n; i++) for (const f of [0.27, 0.73]) {
        const c = a + (i + f) * bw;
        m.wall(e, c - 0.09, c + 0.09, s0y, s1y, 0, 0, 0.03);
      }
      const first = r.hide > q.y0 ? Math.ceil((r.hide - q.y0) / st.floorH - 0.01) : 0;
      m.paint(FRAME);
      for (let f = first; f < st.floors; f++) {
        const y = q.y0 + f * st.floorH + win.sill;
        const spans: [number, number][] = [];
        let s = a;
        if (f === 0) for (let i = 0; i < n; i++) if (doorIn(i)) { spans.push([s, a + i * bw]); s = a + (i + 1) * bw; }
        spans.push([s, a + n * bw]);
        for (const [p, t] of spans) if (t - p > 0.5) {
          m.wall(e, p, t, y - 0.1, y + 0.03, 0, 0, 0.06);
          m.wall(e, p, t, y + win.h - 0.03, y + win.h + 0.08, 0, 0, 0.06);
          if (!lod) m.faceTo([at(e, p, y + 0.03, 0), at(e, t, y + 0.03, 0), at(e, t, y + 0.03, 0.06), at(e, p, y + 0.03, 0.06)], 0, 1, 0);
        }
      }
      if (lod > 0) continue;
      m.paint(joint);
      for (let i = 0; i < n; i++) {
        const c = a + (i + 0.5) * bw;
        for (let f = first; f < st.floors; f++) {
          if (f === 0 && doorIn(i)) continue;
          const y = q.y0 + f * st.floorH, lo = f === 0 ? foot : y - st.floorH + win.sill + win.h;
          m.wall(e, c - 0.025, c + 0.025, lo, y + win.sill - 0.1, 0, 0, 0.015);
        }
        m.wall(e, c - 0.025, c + 0.025, crown, head - 0.16, 0, 0, 0.015);
      }
      for (let f = first; f < st.floors; f++) for (let i = 0; i < n; i++) {
        if (f === 0 && doorIn(i)) continue;
        const h = ((i * 7919 + f * 104729 + w.i * 31 + k.model.seed) >>> 0) % 97;
        if (h > 22) continue;
        const c = a + (i + (h & 1 ? 0.125 : 0.875)) * bw, y = q.y0 + f * st.floorH + win.sill + 0.04;
        m.paint(UNIT); bar(m, e, c - 0.3, c + 0.3, y, y + 0.4, 0.3);
        m.paint(GRILLE); m.wall(e, c - 0.24, c + 0.24, y + 0.06, y + 0.34, 0, 0, 0.31);
      }
      for (let i = 0; i < n; i++) {
        const o = doorIn(i);
        if (!o) continue;
        const y = o.ground + o.rise, top = y + o.h, p = a + i * bw + hw, t = a + (i + 1) * bw - hw;
        const l = o.s - o.w / 2 - 0.1, rr = o.s + o.w / 2 + 0.1;
        m.paint(FRAME);
        for (const [u, v] of [[p, l], [rr, t]]) if (v - u > 0.2) m.wall(e, u, v, y, top, 0, 0, 0.1);
        for (const [u, v] of [[p + 0.1, l - 0.08], [rr + 0.08, t - 0.1]]) if (v - u > 0.2) k.pane(e, u, v, y + 0.2, top - 0.1, 0.12, { ...win, frame: FRAME.c }, MODE.punched);
        m.paint(FRAME);
        bar(m, e, p, t, top, top + 0.25, 0.22);
      }
    }
  }
}

function plant(k: MassSite) {
  const { m, mass: q, lod } = k;
  if (lod === 2) return;
  const xs = q.poly[0].map((p) => p[0]), zs = q.poly[0].map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  m.paint(FIN);
  for (const w of k.detail.walls) for (const r of w.runs) if (r.hide < k.top - 0.2) bar(m, w.e, r.s0, r.s1, k.top - 0.2, k.top + 0.03, 0.06);
  if (x1 - x0 < 12) {
    if (lod === 0) {
      m.paint(DUCT);
      m.cyl(x0 + 1, k.top, z0 + 1, 0.06, 0.04, 4.5, 5, false);
      m.cyl(x1 - 1.2, k.top, z1 - 1, 0.06, 0.04, 3.2, 5, false);
    }
    return;
  }
  m.paint(DUCT);
  const cx = (x0 + x1) / 2;
  m.box(cx + 2, q.y0, z1 + 1.1, 6, 1.5, 2.2);
  m.box(cx + 6.5, q.y0, z1 + 1.4, 3, 1.1, 1.4);
  if (lod === 0) {
    m.paint({ s: SURF.louver, c: 0x8d9192 });
    for (const w of k.detail.walls) if (w.e.len > 12) for (const f of [0.2, 0.75]) bar(m, w.e, w.e.len * f, w.e.len * f + 2.4, q.y0 + 0.9, q.y0 + 2.1, 0.05);
  }
}

export default {
  id: 'osm:way/207368328',
  keepCorrections: true,
  style(st) {
    if (st.win.mode === MODE.ribbon) { st.margin = 0; st.win = { ...st.win, recess: 0.08, frameW: 0.08 }; }
  },
  draw(k) { if (k.mass.grounded) fronts(k); else plant(k); },
} satisfies Site;
