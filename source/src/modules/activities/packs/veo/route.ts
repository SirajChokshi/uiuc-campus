import type { XZ } from '../../../../core/data.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import type { Ctx } from '../../../../core/types.ts';
import { roadway } from '../../fire-scout/quick.ts';
import { questWorld, type QuestSet } from '../../play-world/index.ts';
import { offered } from '../../play-world/hooks.ts';
import type { Sites } from '../../sites.ts';
import { segDist } from './rules.ts';

function simplify(p: XZ[], i: number, j: number, tol: number, out: XZ[]) {
  let far = 0, k = -1;
  for (let m = i + 1; m < j; m++) { const d = segDist(p[m], p[i], p[j]); if (d > far) { far = d; k = m; } }
  if (far <= tol) { out.push(p[j]); return; }
  simplify(p, i, k, tol, out); simplify(p, k, j, tol, out);
}

export interface Steer { path: Path; s: number; goal?: XZ; title: string; side: string; note: string }

export function ease(sites: Pick<Sites, 'clearLine' | 'fenced'>, pts: XZ[], tol = 3.5): XZ[] {
  const p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 0.5);
  if (p.length < 3) return p;
  const out: XZ[] = [p[0]];
  simplify(p, 0, p.length - 1, tol, out);
  for (let i = 1; i < out.length; i++) if (!sites.clearLine(out[i - 1], out[i]) || sites.fenced(out[i - 1], out[i])) return p;
  return out;
}

export const toPath = (pts: XZ[], width = 3) => new Path(pts.map((at) => ({ at, width })));

export function over(sites: Sites, a: XZ, b: XZ): XZ[] {
  const find = (mode: 'bike' | 'car') => {
    const g = sites.graph(mode);
    if (g.empty) return [];
    const ids = g.tree(g.nearest(a), dist(a, b) * 2.2 + 100, undefined, 30).pathTo(g.nearest(b));
    return ids.length > 1 ? ids.map((i) => g.nodes[i].at) : [];
  };
  const r = find('bike');
  if (passable(sites, [a, ...r, b])) return r;
  const g = sites.graph('bike'), round = g.empty ? [] : around(sites, g, a, b, dist(a, b) * 3 + 200);
  return round.length ? round : passable(sites, r) ? r : find('car');
}

interface Join { i: number; j: number; at: XZ; cost: number }

function joinAt(sites: Sites, g: RoadGraph, p: XZ, comp: number): Join | null {
  for (const reach of [40, 250]) {
    const near: Join[] = [];
    g.nodes.forEach((n, i) => {
      if (n.comp !== comp) return;
      for (const e of n.edges) {
        if (e.to < i || Math.abs(n.at[0] - p[0]) > e.len + reach || Math.abs(n.at[1] - p[1]) > e.len + reach) continue;
        const q = g.nodes[e.to].at, dx = q[0] - n.at[0], dz = q[1] - n.at[1];
        const t = Math.max(0, Math.min(1, ((p[0] - n.at[0]) * dx + (p[1] - n.at[1]) * dz) / (e.len * e.len || 1)));
        const at: XZ = [n.at[0] + dx * t, n.at[1] + dz * t];
        if (dist(p, at) < reach) near.push({ i, j: e.to, at, cost: e.cost / (e.len || 1) });
      }
    });
    const best = near.sort((u, v) => dist(p, u.at) - dist(p, v.at)).slice(0, 12).find((v) => sites.clearLine(p, v.at) && sites.clearLine(g.nodes[v.i].at, g.nodes[v.j].at));
    if (best) return best;
  }
  return null;
}

export function around(sites: Sites, g: RoadGraph, a: XZ, b: XZ, limit: number): XZ[] {
  const comp = g.nodes[g.nearest(a)].comp, A = joinAt(sites, g, a, comp), B = A && joinAt(sites, g, b, comp);
  if (!A || !B) return [];
  if (A.i === B.i && A.j === B.j) return [A.at, B.at];
  const at = (n: number) => g.nodes[n].at;
  const cost = new Map<number, number>(), prev = new Map<number, number>(), open: number[] = [];
  const offer = (n: number, c: number, from: number) => { if (c < (cost.get(n) ?? Infinity) && c < limit * 2) { cost.set(n, c); prev.set(n, from); open.push(n); } };
  for (const n of [A.i, A.j]) offer(n, dist(A.at, at(n)) * A.cost, -1);
  const tail = (n: number) => (n === B.i || n === B.j ? dist(at(n), B.at) * B.cost : Infinity);
  let end = -1, total = Infinity;
  while (open.length) {
    let k = 0;
    for (let m = 1; m < open.length; m++) if (cost.get(open[m])! < cost.get(open[k])!) k = m;
    const n = open[k], c = cost.get(n)!;
    open[k] = open[open.length - 1]; open.pop();
    if (c >= total) break;
    if (c + tail(n) < total) { total = c + tail(n); end = n; }
    for (const e of g.nodes[n].edges) if (c + e.cost < (cost.get(e.to) ?? Infinity) && sites.clearLine(at(n), at(e.to))) offer(e.to, c + e.cost, n);
  }
  if (end < 0) return [];
  const out: XZ[] = [B.at];
  for (let n = end; n >= 0; n = prev.get(n)!) out.unshift(at(n));
  out.unshift(A.at);
  return out;
}

export function nextTurn(path: Path, s: number, reach = 60) {
  for (let i = 1; i < path.points.length - 1; i++) {
    const d = path.s[i] - s;
    if (d < 4) continue;
    if (d > reach || path.length - path.s[i] < 15) break;
    const a = path.sample(path.s[i] - 6), b = path.sample(path.s[i] + 6);
    if (a.dx * b.dx + a.dz * b.dz > 0.55) continue;
    return { d, left: a.dx * b.dz - a.dz * b.dx < 0, at: path.points[i].at };
  }
  return null;
}

export function passable(sites: Sites, pts: XZ[]) {
  for (let i = 1; i < pts.length; i++) if (!sites.clearLine(pts[i - 1], pts[i])) return false;
  return true;
}

export function calm(ctx: Ctx, set: QuestSet, path: Path, sites: Pick<Sites, 'onRoadway'>, share = 0.15, people?: number) {
  const has = offered(ctx), pts: XZ[] = [];
  for (let k = 0; k < path.length; k += 15) pts.push(path.sample(k).at);
  pts.push(path.sample(path.length).at);
  if (has.traffic) set.clear({ traffic: share, buses: false }, { path: pts, r: 16 });
  else {
    let run: XZ[] = [];
    const close = () => { if (run.length > 2) set.clear({ traffic: 0, buses: false }, { path: run, r: 8 }); run = []; };
    for (const p of pts) { if (sites.onRoadway(p)) close(); else run.push(p); }
    close();
  }
  if (people !== undefined && has.peds) set.clear({ people }, { path: pts, r: 20 });
}

const calmed = new WeakSet<Path>(), paved = new WeakMap<object, (x: number, z: number) => boolean>();
export function sweep(ctx: Ctx, path: Path, s: number) {
  if (calmed.has(path) || !ctx.services.traffic || !ctx.geo) return;
  calmed.add(path);
  let road = paved.get(ctx);
  if (!road) paved.set(ctx, (road = roadway(ctx.geo)));
  const on = road;
  calm(ctx, questWorld(ctx).take({ key: 'veo:sweep', area: { at: path.sample(s).at, r: 5 } }), path, { onRoadway: (p) => on(p[0], p[1]) });
}
