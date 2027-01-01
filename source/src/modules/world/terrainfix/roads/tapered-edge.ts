
import { CURB_W, hwAt, isShared, sideW, taper, type Layout, type Street } from '../../layout.ts';
import { Grid, bbox, inRing, lerp } from '../../util.ts';

const grids = new WeakMap<Layout, Grid<Street>>();

function tapers(lay: Layout) {
  let g = grids.get(lay);
  if (g) return g;
  grids.set(lay, (g = new Grid<Street>(32)));
  for (const st of lay.streets) {
    const e = st.e;
    if (e.cls !== 'drive' || e.hidden) continue;
    for (const k of [0, 1]) {
      const j = st.end[k].joinHw;
      if (j === undefined || Math.abs(j - e.hw) < 0.05) continue;
      const T = taper(st, k), r = Math.max(j, e.hw) + Math.max(sideW(st.side[0]), sideW(st.side[1])) + 0.5;
      const pts = k ? e.line.slice(e.line.len - T, e.line.len) : e.line.slice(0, T);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      g.add(st, x0 - r, z0 - r, x1 + r, z1 + r);
    }
  }
  return g;
}

const pr = { s: 0, d: 0, off: 0 };

function drawn(lay: Layout, x: number, z: number) {
  for (const j of lay.jGrid.at(x, z)) if ((j.y === undefined || j.y - lay.t.at(x, z) < 1) && inRing(j.ring, x, z)) return true;
  const cs = lay.cover.at(x, z);
  let band: boolean | undefined;
  for (let i = 0; i < cs.length; i++) {
    const st = cs[i].st, e = st.e;
    if (e.cls !== 'drive') continue;
    const { s, d, off } = e.line.probe(cs[i].k, x, z, pr);
    if (s < st.end[0].trim - 0.01 || s > e.line.len - st.end[1].trim + 0.01) continue;
    const hw = hwAt(st, s);
    if ((s <= 0 && st.end[0].next) || (s >= e.line.len && st.end[1].next)) continue;
    if (!e.bridge && d < hw) return true;
    if (band !== undefined || Math.abs(Math.abs(off) - d) > 0.05) continue;
    const si = off > 0 ? 1 : 0, sd = st.side[si], o = d - hw;
    if (!sd.curb || o < 0 || o > sideW(sd) || (st.shared && isShared(st, s, si))) continue;
    band = o < CURB_W || o >= CURB_W + sd.verge;
  }
  if (band !== undefined) return band;
  for (const j of lay.jGrid.at(x, z)) for (const c of j.corners) {
    if (!c.sa.curb && !c.sb.curb) continue;
    const { s, d, off } = c.line.probeAll(x, z, pr);
    if (off >= 0 || s <= 0 || s >= c.line.len) continue;
    const u = s / c.line.len;
    if (d > lerp(sideW(c.sa), sideW(c.sb), u)) continue;
    return d < CURB_W || d >= CURB_W + lerp(c.sa.verge, c.sb.verge, u);
  }
  return false;
}

function crosses(near: Street[], walk: Street, x: number, z: number) {
  let hit = false;
  for (const st of near) {
    const L = st.e.line, { s, d } = L.probeAll(x, z, pr), hw = hwAt(st, s);
    if (hw === st.e.hw || d > Math.max(hw, st.e.hw) + Math.max(sideW(st.side[0]), sideW(st.side[1])) + 0.5) continue;
    const W = walk.e.line, k = W.seg(W.probeAll(x, z, pr).s), m = L.seg(s);
    const wx = W.p[k + 1][0] - W.p[k][0], wz = W.p[k + 1][1] - W.p[k][1], lx = L.p[m + 1][0] - L.p[m][0], lz = L.p[m + 1][1] - L.p[m][1];
    if (Math.abs(wx * lx + wz * lz) > 0.7 * (Math.hypot(wx, wz) * Math.hypot(lx, lz) || 1)) return false;
    hit = true;
  }
  return hit;
}

export function taperedCover(lay: Layout, walk: Street): ((x: number, z: number) => boolean | undefined) | null {
  const g = tapers(lay), b = bbox(walk.e.line.p);
  if (!g.box(b.minX, b.minZ, b.maxX, b.maxZ).length) return null;
  return (x, z) => { const near = g.at(x, z); return near.length && crosses(near, walk, x, z) ? drawn(lay, x, z) : undefined; };
}
