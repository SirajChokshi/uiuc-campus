
import { forced, layout, type Detail, type Mass, type Wall } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { isConvex, type Edge } from '../poly.ts';
import type { Pen } from '../realism/facades-mesh.ts';
import { MODE, type Win } from '../style.ts';

const SOLID = 0.06;
const SHARP = 0.8;

const isBand = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5;
type Depth = (w: Win) => number;

function depthNear(q: Mass, w: Wall, last: boolean, reach: number, y0: number, y1: number, depthOf: Depth) {
  const r = w.runs[last ? w.runs.length - 1 : 0], st = w.style, end = last ? w.e.len : 0;
  if (!r || r.hide >= y1 - 0.05) return 0;
  let deep = 0;
  const take = (win: Win, gap: number, side: number, k = Infinity) => { if (isBand(win) && gap < reach) deep = Math.max(deep, Math.min(k, depthOf(win)) - side); };
  const zone = (win: Win, bay: number, margin: number, lo: number, hi: number, force: number) => {
    if (!isBand(win) || hi < y0 + 0.05 || lo > y1 - 0.05) return;
    const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force);
    if (n) take(win, last ? end - a - n * bw : a, 0);
  };
  const u0 = q.y0 + (st.ground?.h ?? 0), uy = u0 + st.floors * st.floorH;
  if (st.ground) zone(st.ground.win, st.ground.bay, zoneMargin(st, st.ground), q.y0, u0, forced(w, r, st.ground));
  if (st.floors > 0) zone(st.win, st.bay, st.margin, u0, uy, forced(w, r));
  if (st.top) zone(st.top.win, st.top.bay, zoneMargin(st, st.top), uy, uy + st.top.h, forced(w, r, st.top));
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || p.y1 < y0 + 0.05 || p.y0 > y1 - 0.05) continue;
    take(p.win, last ? end - p.a - p.n * p.bw : p.a, Math.abs(p.depth) > 0.01 ? p.depth : 0, w.e.len > 3 ? (p.win.deep ? 0.45 : 0.25) : 0.15);
  }
  return deep;
}

export function cornerPiers(P: Pen, q: Mass, d: Detail, on: Edge | null, s0: number, s1: number, y0: number, y1: number, depth: number, posts: number[], depthOf: Depth): [number, number] {
  if (!on) return [s0, s1];
  const e = P.e, reach = 1;
  let a = s0, b = s1;
  const proud = (e.a[0] - on.a[0]) * on.nx + (e.a[1] - on.a[1]) * on.nz;
  if (Math.abs(proud) > 0.01 || e.nx * on.nx + e.nz * on.nz < 0.999) {
    if (proud > 0.01 && depth > proud - 0.01) for (const w of d.walls) if (w.e === on) for (const p of w.fit?.panels ?? []) {
      if (Math.abs(p.depth - proud) > 0.005 || p.s0 > s0 + 0.01 || p.s1 < s1 - 0.01 || p.y0 > y0 + 0.01 || p.y1 < y1 - 0.01) continue;
      a = Math.max(s0, p.s0 + SOLID); b = Math.min(s1, p.s1 - SOLID);
    }
  } else if (s0 < reach || s1 > e.len - reach) {
    const w = d.walls.find((o) => o.e === on);
    if (!w || w.arc) return [s0, s1];
    const ws = d.walls.filter((o) => o.ring === w.ring), n = ws.length;
    const clear = (o: Wall, last: boolean) => {
      const f = o.e;
      if (!(last ? isConvex(e, f) : isConvex(f, e)) || e.nx * f.nx + e.nz * f.nz > SHARP) return 0;
      const k = last ? 1 : -1, dx = f.tx * k, dz = f.tz * k, back = -(dx * e.tx + dz * e.tz) * k, into = -(dx * e.nx + dz * e.nz);
      const need = depthNear(q, o, !last, reach, y0, y1, depthOf) + SOLID;
      return Math.min(reach, (need + depth * back) / into);
    };
    if (s0 < reach) a = Math.max(s0, clear(ws[(w.i + n - 1) % n], false));
    if (s1 > e.len - reach) b = Math.min(s1, e.len - clear(ws[(w.i + 1) % n], true));
  }
  if ((a === s0 && b === s1) || b - a < 0.4) return [s0, s1];
  P.front(s0, a, y0, y1); P.front(b, s1, y0, y1);
  for (let i = posts.length - 1; i >= 0; i--) if (posts[i] < a + 0.1 || posts[i] > b - 0.1) posts.splice(i, 1);
  return [a, b];
}
