import type { XZ } from '../../../core/data.ts';
import { gableOf, gablesOf, type GableEnd } from '../gable.ts';
import { at, pt2, SURF, type MeshBuf } from '../mesh.ts';
import { inMass, layout, type City, type Model, type Wall } from '../model.ts';
import type { Gable } from '../place.ts';
import { clip } from '../poly.ts';
import { MODE, type Win } from '../style.ts';

const PAD = 0.3;
const glazed = new WeakSet<Gable>();

export function glazeGables(city: City, m: Model) {
  m.detail!.forEach((d, mi) => {
    const R = d.roof;
    if (d.style.arch !== 'greenhouse' || R.skirt || !R.walls.length) return;
    const ends = R.variant === 'sawtooth'
      ? R.walls.map((w) => gableOf(w.e, R.eave, [w.pts.map((p): XZ => [(p[0] - w.e.a[0]) * w.e.tx + (p[2] - w.e.a[1]) * w.e.tz, p[1]])], [w])).filter((g) => g.segs.length && g.top - g.base > 0.4)
      : gablesOf(R);
    for (const g of ends) {
      if (d.gables?.some((o) => o.end.e === g.e && Math.abs(o.end.apex - g.apex) < 0.1)) continue;
      const mid = (g.s0 + g.s1) / 2, H = g.top - g.base, [ox, oz] = pt2(g.e, mid, 0.4), y = g.base + H * 0.4;
      if (m.masses.some((o, i) => i !== mi && inMass(o, ox, oz) && o.y0 < y && Math.max(o.y1, m.detail![i].roof.heightAt(ox, oz)) > y)) continue;
      const [x, z] = pt2(g.e, mid);
      const on = (w: Wall) => (x - w.e.a[0]) * w.e.tx + (z - w.e.a[1]) * w.e.tz;
      const host = d.walls.find((w) => w.e.nx * g.e.nx + w.e.nz * g.e.nz > 0.95 && Math.abs((x - w.e.a[0]) * w.e.nx + (z - w.e.a[1]) * w.e.nz) < 0.5 && on(w) > -0.1 && on(w) < w.e.len + 0.1);
      const st = host?.style ?? d.style, src = st.top?.win.mode ? st.top.win : st.floors > 0 && st.win.mode ? st.win : st.ground?.win ?? st.win;
      if (src.mode !== MODE.curtain) continue;
      const run = host?.runs.find((r) => on(host) >= r.s0 && on(host) <= r.s1);
      const [n0, bw0, a0] = run ? layout(run.s0, run.s1, st.bay, st.margin, src) : [0, st.bay, 0];
      const bw = n0 ? bw0 : Math.max(0.8, st.bay || 1.2), shift = host ? mid - on(host) : 0;
      const a = a0 + shift + Math.floor((g.s0 - a0 - shift) / bw) * bw, n = Math.ceil((g.s1 - a) / bw);
      const h = Math.ceil((H + 0.5) * 2) / 2, pane = src.h / Math.max(1, src.rows);
      const win: Win = { ...src, w: bw, h, sill: PAD, floorH: h + 2 * PAD, rows: Math.max(1, Math.round(h / Math.max(0.6, pane))), trimBits: 0, band: 0, base: undefined };
      const id = city.addStyle(win);
      if (!id) continue;
      const G: Gable = { end: g, lights: { id, win, pat: 'curtain', a, n, bw, y: g.base - PAD, fill: true }, under: st.wall };
      glazed.add(G);
      (d.gables ??= []).push(G);
    }
  });
}

export function frameGable(b: MeshBuf, G: Gable, o: number) {
  if (!glazed.has(G)) return;
  const g: GableEnd = G.end, e = g.e, t = 0.1;
  b.paint({ c: G.lights!.win.frame, s: SURF.metal });
  const lay = (p: XZ[]) => { if (p.length >= 3) b.faceTo(p.map(([s, y]) => at(e, s, y, o + 0.01)), e.nx, 0, e.nz); };
  for (const k of g.segs) {
    const slope = (k.y1 - k.y0) / (k.s1 - k.s0), v = t * Math.hypot(1, slope), T = (s: number) => k.y0 + slope * (s - k.s0);
    lay(clip<XZ>([[k.s0, k.y0 - v], [k.s1, k.y1 - v], [k.s1, k.y1], [k.s0, k.y0]], (p) => p[1] - g.base - t));
    lay(clip<XZ>([[k.s0, g.base], [k.s1, g.base], [k.s1, g.base + t], [k.s0, g.base + t]], (p) => T(p[0]) - p[1]));
  }
}
