
import { SURF, at, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const RISE = 4.2;
const WHITE = { s: SURF.plain, c: 0xf1efe8 };

function dormer(k: MassSite, e: Edge) {
  const { m } = k, st = k.detail.style, roof = k.detail.roof;
  const c = e.len / 2, hw = 1.3, o = -1.1;
  const H = (s: number, d: number) => { const p = at(e, s, 0, d); return roof.heightAt(p[0], p[2]); };
  const foot = H(c, o), top = foot + 1.1, peak = top + 1.0;
  const slope = RISE / 4.8;
  const run = Math.min(4.6, (peak - foot) / slope + 0.3), far = o - run;
  const P = (s: number, y: number, d: number): P3 => at(e, s, y, d);
  m.paint(st.wall);
  m.faceTo([P(c - hw, foot - 0.2, o), P(c + hw, foot - 0.2, o), P(c + hw, top, o), P(c, peak, o), P(c - hw, top, o)], e.nx, 0, e.nz);
  for (const g of [-1, 1]) {
    const s = c + g * hw;
    m.paint(st.wall).faceTo([P(s, foot - 0.2, o), P(s, top, o), P(s, top, o - (top - foot) / slope - 0.3)], e.tx * g, 0, e.tz * g);
    const out = o + 0.25, edge = s + g * 0.2;
    const q = [P(edge, top - 0.15, out), P(c, peak + 0.05, out), P(c, peak + 0.05, far), P(edge, top - 0.15, far)];
    m.paint(st.roof).faceTo(q, 0, 1, 0);
    if (k.lod < 2) {
      m.paint(WHITE).faceTo(q.map((p): P3 => [p[0], p[1] - 0.1, p[2]]), 0, -1, 0);
      m.faceTo([q[0], q[1], [q[1][0], q[1][1] - 0.14, q[1][2]], [q[0][0], q[0][1] - 0.14, q[0][2]]], e.nx, 0, e.nz);
    }
  }
  if (k.lod < 2) k.pane(e, c - 0.5, c + 0.5, foot + 0.3, top + 0.3, o + 0.03, st.win);
}

function draw(k: MassSite) {
  if (k.index !== 0 || k.detail.roof.shape !== 'gabled') return;
  const st = k.detail.style;
  for (const w of k.detail.walls.filter((q) => !q.ring && q.e.len > 5)) {
    const e = w.e;
    if (Math.abs(e.nz) > 0.7) {
      const c = e.len / 2, y = k.top + 0.7;
      for (const s of [c - 0.75, c + 0.75]) {
        k.pane(e, s - 0.45, s + 0.45, y, y + 1.4, 0.03, st.win);
        if (k.lod === 0) k.m.paint(WHITE).relief(e, s - 0.55, s + 0.55, y - 0.1, y, 0.1);
      }
    } else dormer(k, e);
  }
}

export default {
  id: 'osm:way/546424218',
  keepCorrections: true,
  style(st, { mass }) {
    mass.roofIn = { ...mass.roofIn, shape: 'gabled', height: RISE, yaw: 0, overhang: 0.45 };
    st.overhang = 0.45;
  },
  draw,
} satisfies Site;
