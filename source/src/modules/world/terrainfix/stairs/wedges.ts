
import type { Layout, Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { L, SLAB } from '../../surfaces.ts';

const COLS = 4, STEP = 0.2;
const PAVED = new Set<number>([L.sidewalk, L.concrete, L.asphalt, L.pavers, L.pavers_grey, L.cast]);

const curbed = (lay: Layout, x: number, z: number) => [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([a, b]) => !!lay.band(x + a, z + b));

export function wedge(g: Mesh, lay: Layout, st: Street, s0: number, s1: number, k: number, lift: number, bias: number) {
  const e = st.e, Ln = e.line, s = k ? s1 : s0, d = k ? 1 : -1, hw = e.hw;
  if (s < 0.05 || s > Ln.len - 0.05 || e.layer < 0 || !PAVED.has(st.s.layer)) return;
  const span = st.vis?.find(([a, b]) => Math.abs((k ? b : a) - s) < 0.01);
  if (!span) return;
  const [cx, cz] = Ln.pt(s + d * 0.15);
  if (!lay.onRoad(cx, cz, -0.1)) return;
  let most = Math.min(d > 0 ? Ln.len - s : s, 1 + hw * 3.5);
  for (const [a, b] of st.vis!) { const gap = d > 0 ? a - s : s - b; if (gap > 0.01) most = Math.min(most, gap / 2); }
  if (most < 0.3) return;

  const w = hw * 2, fit = st.s.layer === L.sidewalk && w > SLAB * 0.5 ? Math.max(1, Math.round(w / SLAB)) * SLAB : 0;
  const grow = fit ? Math.sqrt(Math.min(1.4, Math.max(0.7, fit / w))) : 1;
  const V = (t: number, o: number) => { const q = s + d * t, [x, z] = Ln.pt(q, o); return [x, z, fit ? ((o + hw) / w) * fit : o, q * grow, lift]; };
  const reach = (o: number) => {
    const at = (t: number) => { const [x, z] = Ln.pt(s + d * t, o); return lay.onRoad(x, z, -0.1); };
    if (at(0)) return 0;
    for (let t = STEP; ; t += STEP) {
      const hi0 = Math.min(t, most);
      if (at(hi0)) {
        let lo = t - STEP, hi = hi0;
        for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; }
        return hi;
      }
      if (hi0 >= most) return -1;
    }
  };
  for (const side of [-1, 1]) {
    const far = reach(side * hw);
    if (far < 0.25) continue;
    const [mx, mz] = Ln.pt(s + d * far * 0.4, side * hw * 0.7);
    if (lay.zones.at(mx, mz)?.water || curbed(lay, mx, mz) || curbed(lay, ...Ln.pt(s + d * far, side * hw))) continue;
    const ts = [0];
    let ok = true;
    for (let i = 1; i < COLS && ok; i++) { const t = reach((side * hw * i) / COLS); ok = t >= 0; ts.push(Math.max(0, t)); }
    if (!ok) continue;
    ts.push(far);
    g.use(st.s.layer, st.s.tint, 1, bias);
    for (let i = 0; i < COLS; i++) {
      const oa = (side * hw * i) / COLS, ob = (side * hw * (i + 1)) / COLS;
      const ta = Math.min(most, ts[i] + 0.15), tb = Math.min(most, ts[i + 1] + 0.15);
      const n = Math.max(1, Math.ceil(Math.max(ta, tb) / 1.5));
      for (let j = 0; j < n; j++) g.drape([V((ta * j) / n, oa), V((tb * j) / n, ob), V((tb * (j + 1)) / n, ob), V((ta * (j + 1)) / n, oa)]);
    }
  }
}
