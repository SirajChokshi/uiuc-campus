import type { XZ } from '../../../../core/data.ts';
import { SpatialHash } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { toPath } from '../../packs/veo/route.ts';
import type { Sites } from '../../sites.ts';

const SIZE: [RegExp, number][] = [[/^tree$/, 1.7], [/lamp|hydrant|stop_sign|signal|utility_pole|bollard|mailbox|emergency_phone|parking_meter|trash|recycling/, 1.3], [/bench|planter|bike_repair/, 1.7], [/rack|picnic|statue|installation/, 2.4]];
interface Thing { at: XZ; r: number }
const made = new WeakMap<Sites, SpatialHash<Thing>>();

function things(sites: Sites) {
  let h = made.get(sites);
  if (h) return h;
  h = new SpatialHash<Thing>(16);
  for (const p of sites.data.props ?? []) {
    if (!p?.at || p.points) continue;
    const r = SIZE.find(([re]) => re.test(p.kind))?.[1];
    if (r) h.insert({ at: p.at, r }, { minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] });
  }
  made.set(sites, h);
  return h;
}

function hit(h: SpatialHash<Thing>, p: XZ) {
  let worst: Thing | null = null, depth = 0;
  for (const t of h.query(p[0], p[1], 2.5)) { const d = t.r - dist(t.at, p); if (d > depth) { depth = d; worst = t; } }
  return worst;
}

export function dodge(sites: Sites, path: Path, from = 0, to = path.length): Path {
  const h = things(sites), L = path.length, step = 2, n = Math.ceil(L / step);
  const off = new Float32Array(n + 1);
  let any = false, last = 0, lastAt = -99;
  for (let i = 1; i < n; i++) {
    const s = i * step;
    if (s < Math.max(8, from) || s > Math.min(L - 8, to)) continue;
    const q = path.sample(s), t = hit(h, q.at);
    if (!t) continue;
    const side = (t.at[0] - q.at[0]) * -q.dz + (t.at[1] - q.at[1]) * q.dx;
    const at = (o: number): XZ => [q.at[0] - q.dz * o, q.at[1] + q.dx * o];
    const first = i - lastAt < 6 ? last : side > 0 ? -1 : 1;
    for (const k of [first, -first]) {
      const o = side + k * (t.r + 0.3), p = at(o);
      if (Math.abs(o) > 3.5 || hit(h, p) || sites.blocked(p, 1) || sites.fenced(q.at, p)) continue;
      if (sites.onRoadway(p) && !sites.onRoadway(q.at)) continue;
      for (let j = -4; j <= 4; j++) { const m = i + j, v = o * (1 - (Math.abs(j) / 5) ** 2); if (m > 0 && m < n && Math.abs(v) > Math.abs(off[m])) off[m] = v; }
      any = true; last = k; lastAt = i;
      break;
    }
  }
  if (!any) return path;
  const pts: XZ[] = [];
  const moved = (s: number, o: number): XZ => {
    const q = path.sample(s).at, a = path.sample(Math.max(0, s - 5)).at, b = path.sample(Math.min(L, s + 5)).at, l = dist(a, b) || 1;
    return [q[0] - ((b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o];
  };
  const put = (p: XZ, still = false) => {
    const b = pts[pts.length - 1], a = pts[pts.length - 2];
    if (still) { pts.push(p); return; }
    if (b && dist(b, p) < 1) return;
    if (a && (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]) < -0.3 * dist(a, b) * dist(b, p)) return;
    pts.push(p);
  };
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(L, i * step), prev = off[Math.max(0, i - 1)], next = off[Math.min(n, i + 1)];
    while (k < path.points.length && path.s[k] < s) {
      const at = path.s[k], f = Math.max(0, (at - (s - step)) / step);
      if (off[i] || prev) put(moved(at, prev + (off[i] - prev) * f)); else pts.push(path.points[k].at);
      k++;
    }
    if (off[i] || prev || next) put(moved(s, off[i]), !off[i]);
  }
  while (k < path.points.length) pts.push(path.points[k++].at);
  return toPath(pts);
}
