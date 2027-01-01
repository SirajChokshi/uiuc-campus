
import type { XZ } from '../../../../core/data.ts';
import { B_PATH, type Out } from '../../build-roads.ts';
import { PATH_Y, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { L, SLAB } from '../../surfaces.ts';
import { wayOf } from '../../tags.ts';
import { clamp, lerp, segDist } from '../../util.ts';

const WIDEST = 0.7, HOLD = 0.9;
const TUCK = 0.2;
const STEP = 2, LEAST = 3;

const PAVED = new Set<number>([L.sidewalk, L.concrete, L.asphalt, L.pavers, L.pavers_grey]);
const paved = (st: Street) => {
  const e = st.e;
  return e.cls === 'walk' && !st.prof && !e.hidden && !e.bridge && e.kind !== 'steps' && PAVED.has(st.s.layer) && !!st.vis?.length && e.tags.indoor !== 'yes' && !e.tags.covered && !e.tags.tunnel && wayOf(e.tags) !== 'crossing';
};
const shown = (st: Street, s: number) => st.vis!.some(([a, b]) => s >= a - 0.01 && s <= b + 0.01);
const owns = (a: Street, b: Street) => (a.e.hw !== b.e.hw ? a.e.hw > b.e.hw : a.e.i < b.e.i);
const liftOf = (st: Street) => PATH_Y + (st.e.hw > 1.5 ? 0.004 : 0) + (st.s.layer === L.pavers ? 0.003 : 0);

interface Station { s: number; gap: number; to: XZ; by: Street }
interface Run { side: number; at: Station[] }

const runs = new WeakMap<Street, Run[]>();
const walls = new WeakMap<Model, Map<number, XZ[]>>();
const cell = (x: number, z: number) => (Math.floor(x / 16) + 4096) * 8192 + Math.floor(z / 16) + 4096;

function fenced(M: Model, x: number, z: number, r: number) {
  let map = walls.get(M);
  if (!map) {
    walls.set(M, (map = new Map()));
    for (const b of M.F.barriers) for (let i = 1; i < b.pts.length; i++) {
      const p = b.pts[i - 1], q = b.pts[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8));
      let last = -1;
      for (let k = 0; k <= n; k++) {
        const c = cell(lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n));
        if (c === last) continue;
        last = c;
        const l = map.get(c);
        if (l) l.push(p, q); else map.set(c, [p, q]);
      }
    }
  }
  const l = map.get(cell(x, z));
  if (l) for (let i = 0; i < l.length; i += 2) if (segDist(x, z, l[i], l[i + 1]) < r) return true;
  return false;
}

function open(M: Model, x: number, z: number, gap: number) {
  const q = M.zones.at(x, z);
  if (q && (q.s.layer !== L.grass || q.hard || q.water || q.patch)) return false;
  return !M.L.onRoad(x, z) && !M.F.inBuilding(x, z) && !M.cuts?.clears(x, z, 1) && !fenced(M, x, z, gap / 2 + 0.2);
}

function find(M: Model, st: Street): Run[] {
  const e = st.e, Ln = e.line, lay = M.L, out: Run[] = [];
  const near: { u: Street; k: number }[][] = [];
  let any = false;
  for (let k = 0; k < Ln.p.length - 1; k++) {
    const A = Ln.p[k], B = Ln.p[k + 1], l = Ln.s[k + 1] - Ln.s[k], list: { u: Street; k: number }[] = (near[k] = []);
    if (l < 1e-3) continue;
    const r = e.hw + HOLD, x0 = Math.min(A[0], B[0]) - r, x1 = Math.max(A[0], B[0]) + r, z0 = Math.min(A[1], B[1]) - r, z1 = Math.max(A[1], B[1]) + r;
    const G = lay.cover.size;
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) for (const c of lay.cover.at((i + 0.5) * G, (j + 0.5) * G)) {
      const u = c.st, V = u.e.line;
      if (u === st || u.e.cls !== 'walk' || u.s.layer !== st.s.layer || !owns(st, u)) continue;
      const p = V.p[c.k], q = V.p[c.k + 1], m = u.e.hw, vl = V.s[c.k + 1] - V.s[c.k];
      if (vl < 1e-3 || Math.max(p[0], q[0]) < x0 - m || Math.min(p[0], q[0]) > x1 + m || Math.max(p[1], q[1]) < z0 - m || Math.min(p[1], q[1]) > z1 + m) continue;
      if (Math.abs((B[0] - A[0]) * (q[0] - p[0]) + (B[1] - A[1]) * (q[1] - p[1])) < 0.94 * l * vl || !paved(u)) continue;
      if (!list.some((o) => o.u === u && o.k === c.k)) { list.push({ u, k: c.k }); any = true; }
    }
  }
  if (!any) return out;

  const probe = (s: number, side: number): Station | null => {
    const list = near[Ln.seg(s)];
    if (!list.length) return null;
    const [x, z, dx, dz] = Ln.at(s), nx = -dz * side, nz = dx * side;
    let best: Station | null = null;
    for (const { u, k } of list) {
      const V = u.e.line, a = V.p[k], c = V.p[k + 1], l = V.s[k + 1] - V.s[k];
      const vx = (c[0] - a[0]) / l, vz = (c[1] - a[1]) / l, par = Math.abs(vx * dx + vz * dz);
      const ax = a[0] - x, az = a[1] - z, den = nx * vz - nz * vx;
      const t = (ax * vz - az * vx) / den, f = (ax * nz - az * nx) / den;
      if (t <= 0.3 || f < -0.05 || f > l + 0.05) continue;
      const gap = t - e.hw - u.e.hw / par;
      if (gap > HOLD || (best && gap >= best.gap) || !shown(u, V.s[k] + clamp(f, 0, l))) continue;
      const far = e.hw + Math.max(gap, 0) + TUCK;
      best = { s, gap, to: [x + nx * far, z + nz * far], by: u };
    }
    if (!best) return null;
    const m = e.hw + Math.max(best.gap, 0) / 2;
    return open(M, x + nx * m, z + nz * m, Math.max(best.gap, 0)) ? best : null;
  };

  for (const [a, b] of st.vis!) for (const side of [-1, 1]) {
    const n = Math.max(1, Math.ceil((b - a) / STEP)), ss: number[] = [];
    for (let i = 0; i <= n; i++) ss.push(lerp(a, b, i / n));
    for (let k = Ln.seg(a) + 1; k < Ln.s.length && Ln.s[k] < b - 0.2; k++) if (Ln.s[k] > a + 0.2) ss.push(Ln.s[k]);
    ss.sort((p, q) => p - q);
    let run: Station[] = [];
    const flush = () => {
      while (run.length && run[0].gap > WIDEST) run.shift();
      while (run.length && run[run.length - 1].gap > WIDEST) run.pop();
      if (run.length > 1 && run[run.length - 1].s - run[0].s >= LEAST && run.some((q) => q.gap > 0.03)) out.push({ side, at: run });
      run = [];
    };
    let prev = -1;
    for (const s of ss) {
      if (s - prev < 0.1 && s < b) continue;
      const q = probe(s, side);
      if (!q) {
        if (run.length) { const end = edge(run[run.length - 1].s, s, side); if (end) run.push(end); }
        flush();
      } else {
        if (!run.length && prev >= 0) { const start = edge(s, prev, side); if (start) run.push(start); }
        if (run.length && Math.abs(run[run.length - 1].gap - q.gap) > 0.5) flush();
        run.push(q);
      }
      prev = s;
    }
    flush();
  }
  return out;

  function edge(good: number, bad: number, side: number) {
    let hit: Station | null = null;
    for (let i = 0; i < 3; i++) { const m = (good + bad) / 2, q = probe(m, side); if (q) { hit = q; good = m; } else bad = m; }
    return hit;
  }
}

export function fillSlivers(o: Out, M: Model, st: Street, s0: number, s1: number) {
  if (o.lod > 1 || !paved(st)) return;
  let list = runs.get(st);
  if (!list) runs.set(st, (list = find(M, st)));
  if (!list.length) return;
  const g = o.g, e = st.e, hw = e.hw, w = 2 * hw;
  const fit = st.s.layer === L.sidewalk && w > SLAB * 0.5 ? Math.max(1, Math.round(w / SLAB)) * SLAB : 0, grow = fit ? Math.sqrt(clamp(fit / w, 0.7, 1.4)) : 1;
  const U = (off: number) => (fit ? ((off + hw) / w) * fit : off);
  g.use(st.s.layer, st.s.tint, 1, B_PATH);
  for (const { side, at } of list) {
    if (at[at.length - 1].s <= s0 || at[0].s >= s1) continue;
    const cut: Station[] = [];
    for (let i = 0; i < at.length; i++) {
      const p = at[i], q = at[i + 1];
      if (p.s >= s0 && p.s <= s1) cut.push(p);
      if (!q) break;
      for (const s of [s0, s1]) if (s > p.s && s < q.s) { const f = (s - p.s) / (q.s - p.s); cut.push({ s, gap: lerp(p.gap, q.gap, f), to: [lerp(p.to[0], q.to[0], f), lerp(p.to[1], q.to[1], f)], by: p.by }); }
    }
    const keep: Station[] = [];
    for (let i = 0; i < cut.length; i++) {
      const p = keep[keep.length - 1], q = cut[i], r = cut[i + 1];
      if (p && r && r.s - p.s < 8 && r.by === p.by && q.by === p.by && Math.abs(lerp(p.gap, r.gap, (q.s - p.s) / (r.s - p.s)) - q.gap) < 0.01 && e.line.seg(p.s + 0.01) === e.line.seg(r.s - 0.01)) continue;
      keep.push(q);
    }
    const row = (q: Station, h: number) => {
      const inner = hw - TUCK, outer = hw + Math.max(q.gap, 0) + TUCK, [x, z, dx, dz] = e.line.at(q.s);
      const A = [x - dz * side * inner, z + dx * side * inner], B = q.to;
      return [[A[0], A[1], U(side * inner), q.s * grow, h], [B[0], B[1], U(side * outer), q.s * grow, h]];
    };
    for (let i = 1; i < keep.length; i++) {
      const p = keep[i - 1], q = keep[i];
      if (p.gap <= 0 && q.gap <= 0) continue;
      const h = Math.min(liftOf(st), liftOf(p.by), liftOf(q.by)) - 0.002, [A, B] = row(p, h), [D, C] = row(q, h);
      lay(g, [A, B, C, D]);
    }
  }
}

function lay(g: Mesh, q: number[][]) {
  const snug = g.snug, v = g.n;
  g.snug = 0.004; g.bias = 4;
  g.drape(q);
  g.snug = snug; g.bias = B_PATH;
  for (let i = v; i < g.n; i++) g.col[i * 4 + 3] = g.layer * 8 + B_PATH;
}
