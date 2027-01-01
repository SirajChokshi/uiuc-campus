
import type { Bounds, XZ } from '../../../../core/data.ts';
import { zoneBox, type Zone } from '../../areas.ts';
import { B_HARD, type Out } from '../../build-roads.ts';
import type { Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { planOf } from '../../realism/trails-plan.ts';
import { L } from '../../surfaces.ts';
import { area, clipHalf, inPoly } from '../../util.ts';

const REACH = 0.5;
const STEP = 1;
const SHORTEST = 1.5;
const TUCK = 0.05;

export interface Sliver { near: XZ[]; far: XZ[] }
interface Hit { d: number; to: Zone | Street }

const cache = new WeakMap<Zone, Sliver[]>(), NONE: Sliver[] = [];
const PAVED = new Set<number>([L.asphalt, L.concrete, L.sidewalk, L.pavers_grey, L.pavers]);
const isPavedWalk = (st: Street) => st.e.cls === 'walk' && !st.prof && !st.e.bridge && !st.e.hidden && st.e.kind !== 'steps' && PAVED.has(st.s.layer);
const holds = (z: Zone, x: number, y: number) => x >= z.b.minX && x <= z.b.maxX && y >= z.b.minZ && y <= z.b.maxZ && (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y));
const plain = (z: Zone) => z.hard && !z.water && !z.front && !z.laid && !z.bare && (z.a.kind === 'plaza' || z.a.kind === 'parking') && z.s.layer !== L.wood;

function ray(x: number, z: number, nx: number, nz: number, a: XZ, b: XZ) {
  const ex = b[0] - a[0], ez = b[1] - a[1], den = nx * ez - nz * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const ax = a[0] - x, az = a[1] - z, t = (ax * ez - az * ex) / den, u = (ax * nz - az * nx) / den;
  return t >= -1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? Math.max(0, t) : Infinity;
}

function find(M: Model, z: Zone): Sliver[] {
  const out: Sliver[] = [], b = z.b, plan = planOf(M);
  if (plan?.byZone.has(z)) return out;
  const zones = M.zones.grid.box(b.minX - 1, b.minZ - 1, b.maxX + 1, b.maxZ + 1).filter((u) => u !== z);
  const others = zones.filter((u) => u.hard || u.water || u.front || u.a.kind === 'pitch' || u.a.kind === 'garden');
  z.poly.forEach((r, ri) => {
    const sg = (area(r) > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l < SHORTEST) continue;
      const dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, nx = dz * sg, nz = -dx * sg;
      const x0 = Math.min(a[0], c[0]) - REACH, x1 = Math.max(a[0], c[0]) + REACH, z0 = Math.min(a[1], c[1]) - REACH, z1 = Math.max(a[1], c[1]) + REACH;
      const walks: { st: Street; k: number }[] = [], blocks: { st: Street; k: number }[] = [];
      for (const s of M.L.cover.box(x0, z0, x1, z1)) {
        const p = s.st.e.line.p[s.k], q = s.st.e.line.p[s.k + 1], h = s.st.e.hw + (s.st.e.cls === 'drive' ? 3 : 0);
        if (Math.max(p[0], q[0]) + h < x0 || Math.min(p[0], q[0]) - h > x1 || Math.max(p[1], q[1]) + h < z0 || Math.min(p[1], q[1]) - h > z1) continue;
        (isPavedWalk(s.st) && s.st.vis?.length ? walks : blocks).push(s);
      }
      const edges: { u: Zone; p: XZ; q: XZ; ok: boolean }[] = [];
      for (const u of others) {
        if (u.b.maxX < x0 || u.b.minX > x1 || u.b.maxZ < z0 || u.b.minZ > z1) continue;
        const ok = plain(u) && u.pri > z.pri && !plan?.byZone.has(u);
        for (const o of u.poly) for (let k = 0, j = o.length - 1; k < o.length; j = k++) {
          const p = o[j], q = o[k];
          if (Math.max(p[0], q[0]) < x0 || Math.min(p[0], q[0]) > x1 || Math.max(p[1], q[1]) < z0 || Math.min(p[1], q[1]) > z1) continue;
          edges.push({ u, p, q, ok });
        }
      }
      if (!walks.length && !edges.some((e) => e.ok)) continue;
      const probe = (t: number): Hit | null => {
        const x = a[0] + dx * t, y = a[1] + dz * t;
        let best = REACH, to: Zone | Street | null = null;
        for (const { st, k } of walks) {
          const e = st.e, h = e.line.probe(k, x, y), d = h.d, s = h.s, off = h.off;
          if (d - e.hw >= best) continue;
          if (!st.vis!.some(([m, n]) => s >= m && s <= n)) continue;
          if (d <= e.hw) return null;
          const p = e.line.p[k], q = e.line.p[k + 1], sl = e.line.s[k + 1] - e.line.s[k] || 1;
          const wx = (-(q[1] - p[1]) / sl) * Math.sign(off), wz = ((q[0] - p[0]) / sl) * Math.sign(off), facing = -(wx * nx + wz * nz);
          if (facing < 0.9 || Math.abs(Math.abs(off) - d) > 0.02) continue;
          const g = (d - e.hw) / facing;
          if (g < best) { best = g; to = st; }
        }
        for (const { u, p, q, ok } of edges) {
          const g = ray(x, y, nx, nz, p, q);
          if (g >= best) continue;
          const el = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          best = g; to = ok && Math.abs(((q[0] - p[0]) * dx + (q[1] - p[1]) * dz) / el) > 0.9 ? u : null;
        }
        if (!to) return null;
        const mx = x + (nx * best) / 2, mz = y + (nz * best) / 2;
        if (others.some((u) => holds(u, mx, mz)) || M.F.inBuilding(mx, mz, 0) || M.cuts?.probe(mx, mz)) return null;
        for (const { st, k } of blocks) if (st.e.line.probe(k, mx, mz).d < st.e.hw + best) return null;
        if (M.L.onRoad(mx, mz) || M.L.band(mx, mz)) return null;
        return { d: best, to };
      };
      const n = Math.max(2, Math.ceil(l / STEP)), at = (k: number) => Math.min(l - 0.02, Math.max(0.02, (k / n) * l));
      let run: { t: number; h: Hit }[] = [];
      const flush = () => {
        if (run.length > 1 && run[run.length - 1].t - run[0].t >= SHORTEST - 0.1 && run.some((s) => s.h.d > 0.01)) {
          const keep = [run[0]];
          let from = 0;
          for (let k = 1; k < run.length - 1; k++) {
            const p = run[from], q = run[k + 1];
            let bent = q.t - p.t > 12;
            for (let m = from + 1; m <= k && !bent; m++) bent = Math.abs(run[m].h.d - (p.h.d + ((q.h.d - p.h.d) * (run[m].t - p.t)) / (q.t - p.t))) > 0.01;
            if (bent) { keep.push(run[k]); from = k; }
          }
          keep.push(run[run.length - 1]);
          const s: Sliver = { near: [], far: [] };
          for (const { t, h } of keep) {
            const e = t < 0.05 ? 0 : t > l - 0.05 ? l : t, x = a[0] + dx * e, y = a[1] + dz * e;
            s.near.push([x, y]); s.far.push([x + nx * (h.d + TUCK), y + nz * (h.d + TUCK)]);
          }
          out.push(s);
        }
        run = [];
      };
      for (let k = 0; k <= n; k++) {
        const t = at(k), h = probe(t), last = run[run.length - 1];
        if (last && (!h || h.to !== last.h.to || Math.abs(h.d - last.h.d) > 0.3)) flush();
        if (h) run.push({ t, h });
      }
      flush();
    }
  });
  return out;
}

export function sliversOf(M: Model, z: Zone): Sliver[] {
  if (!plain(z)) return NONE;
  let s = cache.get(z);
  if (!s) cache.set(z, (s = find(M, z)));
  return s;
}

export function closeSlivers(o: Out, M: Model, z: Zone, b: Bounds) {
  if (o.lod > 1) return;
  const list = sliversOf(M, z);
  if (!list.length) return;
  const g = o.g, rimmed = z.a.kind === 'plaza' && (!z.patch || z.patch.border > 0), box = zoneBox(z), aligned = z.a.kind === 'plaza' && !rimmed;
  if (rimmed) g.use(L.cast, 0xffffff, 1, B_HARD); else g.use(z.s.layer, z.s.tint, 1, B_HARD);
  const V = ([x, y]: XZ) => (aligned ? [x, y, x * box.ux + y * box.uz, -x * box.uz + y * box.ux, z.lift] : [x, y, x, y, z.lift]);
  const tol = g.tol;
  g.tol = o.lod > 0 ? 0.03 : 0;
  for (const { near, far } of list) for (let i = 1; i < near.length; i++) {
    let q = [V(near[i - 1]), V(near[i]), V(far[i]), V(far[i - 1])];
    if (q.every((p) => p[0] < b.minX) || q.every((p) => p[0] > b.maxX) || q.every((p) => p[1] < b.minZ) || q.every((p) => p[1] > b.maxZ)) continue;
    q = clipHalf(clipHalf(clipHalf(clipHalf(q, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
    if (q.length >= 3) g.drape(q);
  }
  g.tol = tol;
}
