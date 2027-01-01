
import type { XZ } from '../../../../core/data.ts';
import { zoneBox, type Zone } from '../../areas.ts';
import type { Seg } from '../../graph.ts';
import type { Model } from '../../model.ts';
import { Grid, PolyIndex, area, bbox, lerp, segDist } from '../../util.ts';

const WIDEST = 2.2, SHORTEST = 3;
const TUCK = 0.4;

const filled = new WeakMap<Model, XZ[]>();
export const stripsOf = (M: Model): readonly XZ[] => filled.get(M) ?? [];

export function closeLotStrips(M: Model) {
  const lots = M.zones.list.filter((z) => z.a.kind === 'parking' && z.hard && !z.patch && z.s.key === 'asphalt');
  if (!lots.length) return;
  const L = M.L, out: XZ[] = [];
  let things: Grid<XZ> | undefined, fences: Grid<[XZ, XZ]> | undefined;
  const index = () => {
    things = new Grid<XZ>(8); fences = new Grid<[XZ, XZ]>(8);
    for (const p of M.input.props) if (p?.at && !/manhole|drain|inlet|crossing/.test(p.kind) && !p.points) things.add(p.at, p.at[0], p.at[1]);
    for (const it of M.F.items) if (it.kind !== 'manhole') things.add([it.x, it.z], it.x, it.z);
    for (const b of M.F.barriers) for (let i = 1; i < b.pts.length; i++) fences.addB([b.pts[i - 1], b.pts[i]], bbox([b.pts[i - 1], b.pts[i]]));
  };
  const open = (z: Zone, x: number, zz: number) => {
    const q = M.zones.at(x, zz);
    if (q && q !== z && (q.hard || q.water || q.patch || q.a.kind === 'garden' || q.a.kind === 'wood' || q.s.key !== 'grass')) return false;
    return !M.F.inBuilding(x, zz) && !M.cuts?.clears(x, zz, 0.5);
  };
  const taken = (x: number, zz: number, r: number) => {
    if (!things) index();
    return things!.some(x, zz, r, (p) => Math.hypot(p[0] - x, p[1] - zz) < r) || fences!.some(x, zz, r, (f) => segDist(x, zz, f[0], f[1]) < r);
  };

  for (const z of lots) {
    const r = z.poly[0], n = r.length, sg = area(r) > 0 ? 1 : -1, ring: XZ[] = [];
    let grown = false;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      ring.push(a);
      if (len < SHORTEST) continue;
      const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, nx = uz * sg, nz = -ux * sg;
      const segs: Seg[] = M.g.segs.box(Math.min(a[0], b[0]) - 8, Math.min(a[1], b[1]) - 8, Math.max(a[0], b[0]) + 8, Math.max(a[1], b[1]) + 8).filter(({ e, k }) => {
        if (e.cls !== 'drive' || e.hidden || e.bridge || e.rank > 1) return false;
        const st = L.streets[e.i], p = e.line.p[k], q = e.line.p[k + 1], l = e.line.s[k + 1] - e.line.s[k];
        return !st.prof && !st.side[0].curb && !st.side[1].curb && st.s.key === 'asphalt' && l > 0.5 && Math.abs(((q[0] - p[0]) * ux + (q[1] - p[1]) * uz) / l) > 0.97;
      });
      if (!segs.length) continue;
      const P = (t: number, o: number): XZ => [a[0] + ux * t + nx * o, a[1] + uz * t + nz * o];
      const gapAt = (t: number) => {
        const [x, zz] = P(t, 0);
        let best = Infinity;
        for (const { e, k } of segs) {
          const p = e.line.p[k], q = e.line.p[k + 1], dx = q[0] - p[0], dz = q[1] - p[1], den = nx * dz - nz * dx;
          const d = ((p[0] - x) * dz - (p[1] - zz) * dx) / den, u = ((p[0] - x) * nz - (p[1] - zz) * nx) / den;
          if (u < 0 || u > 1 || d <= 0) continue;
          const g = d - e.hw;
          if (g > WIDEST || g < -1.5) continue;
          if (g < best) best = Math.max(0, g);
        }
        if (best === Infinity) return -1;
        if (best <= 0.05) return best;
        for (const f of [0.25, 0.5, 0.75]) { const [px, pz] = P(t, best * f); if (!L.onRoad(px, pz) && !open(z, px, pz)) return -1; }
        return best;
      };
      const m = Math.ceil(len), step = len / m, gaps: number[] = [];
      for (let k = 0; k <= m; k++) gaps.push(gapAt(Math.min(len - 0.1, Math.max(0.1, k * step))));
      for (let k = 0; k <= m;) {
        if (gaps[k] < 0) { k++; continue; }
        let j = k, wide = 0;
        while (j < m && gaps[j + 1] >= 0) wide = Math.max(wide, gaps[++j]);
        wide = Math.max(wide, gaps[k]);
        let free = (j - k) * step >= SHORTEST && wide > 0.3;
        for (let c = k; c <= j && free; c++) {
          if (gaps[c] <= 0.05) continue;
          const [mx, mz] = P(c * step, gaps[c] / 2);
          free = !taken(mx, mz, Math.max(0.6, gaps[c] / 2)) && !L.g.near(mx, mz, 4, (e) => e.cls !== 'drive').some((h) => h.d < h.e.hw + gaps[c] / 2);
        }
        if (free) {
          const keep = [k];
          for (let c = k + 1; c < j; c++) {
            const s = keep[keep.length - 1];
            let flat = true;
            for (let d = s + 1; d <= c && flat; d++) flat = Math.abs(gaps[d] - lerp(gaps[s], gaps[c + 1], (d - s) / (c + 1 - s))) < 0.08;
            if (!flat) keep.push(c);
          }
          keep.push(j);
          if (k > 0) ring.push(P(k * step, 0));
          for (const c of keep) ring.push(P(c * step, gaps[c] + TUCK));
          if (j < m) ring.push(P(j * step, 0));
          out.push(P(((k + j) / 2) * step, 0.5));
          grown = true;
        }
        k = j + 1;
      }
    }
    if (!grown) continue;
    zoneBox(z);
    z.poly = [ring, ...z.poly.slice(1)];
    z.b = bbox(ring); z.tri = undefined;
    z.index = new PolyIndex(z.poly, z.b.minZ, z.b.maxZ);
    extend(M.zones.grid, z);
  }
  if (out.length) filled.set(M, out);
}

function extend(grid: Grid<Zone>, z: Zone) {
  const s = grid.size, b = z.b;
  for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++) for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++) {
    const x = (i + 0.5) * s, y = (j + 0.5) * s;
    if (grid.at(x, y).includes(z)) continue;
    grid.add(z, x, y);
    const c = grid.at(x, y), k = c.findIndex((q) => q.pri > z.pri);
    if (k >= 0) { c.pop(); c.splice(k, 0, z); }
  }
}

const RUN = 10;
const scraps = new WeakMap<Zone, Set<string>>();
const keyOf = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

export function isCurbScrap(M: Model, z: Zone, x: number, zz: number) {
  let set = scraps.get(z);
  if (!set) {
    scraps.set(z, (set = new Set()));
    const curbed = (px: number, pz: number) => !M.apron?.(px, pz) && !M.L.onRoad(px, pz, 1.5) && !M.L.g.near(px, pz, 8, (e) => e.cls !== 'rail').some((e) => e.d < e.e.hw + 4);
    for (const r of z.poly) {
      const mids: XZ[] = [], lens: number[] = [];
      for (let i = 0; i < r.length; i++) {
        const a = r[i], c = r[(i + 1) % r.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.max(1, Math.ceil(l / 8));
        for (let t = 0; t < k; t++) { mids.push([lerp(a[0], c[0], (t + 0.5) / k), lerp(a[1], c[1], (t + 0.5) / k)]); lens.push(l / k); }
      }
      const on = mids.map(([px, pz]) => curbed(px, pz)), n = on.length, start = on.indexOf(false);
      if (start < 0) continue;
      for (let i = 1; i <= n; i++) {
        if (!on[(start + i) % n]) continue;
        let j = i, run = 0;
        while (j <= n && on[(start + j) % n]) run += lens[(start + j++) % n];
        if (run < RUN) for (let q = i; q < j; q++) set.add(keyOf(...mids[(start + q) % n]));
        i = j;
      }
    }
  }
  return set.size > 0 && set.has(keyOf(x, zz));
}
