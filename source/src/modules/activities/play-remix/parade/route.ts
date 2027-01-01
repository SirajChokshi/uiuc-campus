import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, Path, type CoursePoint, type RoadGraph } from '../../graph.ts';
import { procession } from '../../packs/jobs/procession.ts';
import { local, type Rng } from '../../packs/jobs/roads.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import type { OnRoute } from './api.ts';

type Tree = ReturnType<RoadGraph['tree']>;

export function onRoute(p: Path, s: number, side = 0): OnRoute {
  const q = p.sample(s), yaw = yawFromDir(q.dx, q.dz);
  return { s, at: side ? local(q.at, yaw, 0, side) : q.at, yaw, width: q.width };
}

export function smooth(p: Path, passes = 3): Path {
  const n = Math.max(2, Math.round(p.length / 4)), step = p.length / n, raw = Array.from({ length: n + 1 }, (_, i) => p.sample(i * step));
  let pts = raw.map((q) => q.at);
  for (let pass = 0; pass < passes; pass++) pts = pts.map((q, i): XZ => (i === 0 || i === n ? q : [(pts[i - 1][0] + 2 * q[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * q[1] + pts[i + 1][1]) / 4]));
  return new Path(pts.map((at, i) => {
    let w = 0, c = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) { w += raw[j].width; c++; }
    return { at, width: w / c };
  }));
}

const dedupe = (pts: CoursePoint[]) => pts.filter((q, i) => !i || dist(q.at, pts[i - 1].at) > 0.5);

export function wayBetween(sites: Sites, a: XZ, b: XZ): Path | null {
  const r = sites.graph('car').route(a, b);
  if (!r) return dist(a, b) > 2 ? new Path([{ at: a, width: 8 }, { at: b, width: 8 }]) : null;
  const mid = r.points.filter((q, i) => (i > 0 || dist(q.at, a) > 12) && (i < r.points.length - 1 || dist(q.at, b) > 12));
  let pts = dedupe([{ at: a, width: r.points[0].width }, ...mid, { at: b, width: r.points[r.points.length - 1].width }]);
  if (pts.length > 3 && dist(a, pts[2].at) < dist(pts[1].at, pts[2].at)) pts = [pts[0], ...pts.slice(2)];
  return pts.length > 1 ? smooth(new Path(pts), 2) : null;
}

function kink(p: Path, from = 12, to = p.length - 12) {
  let m = 0;
  for (let s = from; s < to; s += 8) m = Math.max(m, kit.bendAt(p, s, 12));
  return m;
}

export interface Split { paths: [Path, Path]; s: number; ends: [number, number] }
export interface Layout { path: Path; split: Split | null }

const awkwardCache = new WeakMap<Sites, XZ[]>();
function awkward(sites: Sites, p: Path) {
  let list = awkwardCache.get(sites);
  if (!list) awkwardCache.set(sites, (list = (sites.data.roads ?? []).filter((r) => (r.bridge || r.tunnel) && r.points?.length).map((r) => r.points[r.points.length >> 1])));
  return list.some((q) => p.project(q).d < 6);
}

const heading = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const lengthOf = (g: RoadGraph, ids: number[]) => ids.reduce((t, n, i) => (i ? t + dist(g.nodes[ids[i - 1]].at, g.nodes[n].at) : 0), 0);
function along(g: RoadGraph, ids: number[], d: number): XZ {
  let t = 0;
  for (let i = 1; i < ids.length; i++) { t += dist(g.nodes[ids[i - 1]].at, g.nodes[ids[i]].at); if (t >= d) return g.nodes[ids[i]].at; }
  return g.nodes[ids[ids.length - 1]].at;
}

function findSplit(sites: Sites, g: RoadGraph, ids: number[], head: number, tail: number, rng: Rng, least = 180): Split | null {
  const total = lengthOf(g, ids);
  const marks: number[] = [0];
  for (let i = 1; i < ids.length; i++) marks.push(marks[i - 1] + dist(g.nodes[ids[i - 1]].at, g.nodes[ids[i]].at));
  const cands: number[] = [];
  for (let i = 1; i < ids.length - 2; i++) if (marks[i] > head && marks[i] < total - tail - least && g.nodes[ids[i]].edges.length > 2) cands.push(i);
  cands.sort((a, b) => Math.abs(marks[a] - (head + 60)) - Math.abs(marks[b] - (head + 60)));
  for (const i of cands.filter((_, n, a) => n % Math.max(1, Math.floor(a.length / 6)) === 0).slice(0, 6)) {
    const j = ids[i], J = g.nodes[j].at;
    let k = i - 1;
    while (k > 0 && marks[i] - marks[k] < 25) k--;
    const into = heading(g.nodes[ids[k]].at, J);
    const mainDir = heading(J, along(g, ids.slice(i), 30));
    const before = new Set(ids.slice(0, i));
    const exits = g.nodes[j].edges.filter((e) => e.to !== ids[i + 1] && !before.has(e.to) && e.len > 0.5 && e.cost / e.len < 1.5);
    for (const e of exits) {
      const out = heading(J, g.nodes[e.to].at);
      if (dot(out, into) < -0.3 || dot(out, mainDir) > 0.8) continue;
      const seen = new Set(ids.slice(0));
      const t = g.tree(e.to, 650, seen, 40);
      let best: { m: number; alt: number[] } | null = null, low = Infinity;
      for (let m = i + 1; m < ids.length; m++) {
        const span = marks[m] - marks[i];
        if (span < least) continue;
        if (span > (least < 180 ? 500 : 420) || total - marks[m] < tail) break;
        if (g.nodes[ids[m]].edges.length < 3 || !t.len.has(ids[m])) continue;
        const alt = [j, ...t.pathTo(ids[m])], L = lengthOf(g, alt);
        if (L > span * (least < 180 ? 2 : 1.55) + 40 || L < span * 0.6) continue;
        const shared = alt.slice(1, -1).filter((n) => seen.has(n)).length;
        if (shared > 1) continue;
        const score = Math.abs(L - 300) / 100 + Math.abs(L - span) / 150 + rng() * 0.5;
        if (score < low) { low = score; best = { m, alt }; }
      }
      if (!best) continue;
      const A = g.toPath(ids.slice(i, best.m + 1)), B = g.toPath(best.alt);
      if (kit.cutBacktracks(B).length < B.length - 5 || kink(B) > 1.6) continue;
      if (A.project(B.sample(B.length / 2).at).d < 50 || !B.points.every((q) => sites.inBounds(q.at, 40))) continue;
      if (awkward(sites, B)) continue;
      const full = smooth(g.toPath(ids));
      const other = smooth(g.toPath([...ids.slice(0, i), ...best.alt, ...ids.slice(best.m + 1)]));
      const s = full.project(J).s;
      let cut = 0;
      while (cut < full.points.length - 1 && full.s[cut] < s - 24) cut++;
      const from = full.points[cut].at, o = other.project(from, 0, s + 20).s;
      const joined = new Path([...full.points.slice(0, cut + 1), ...other.points.filter((_, n) => other.s[n] > o + 3)]);
      const M = g.nodes[ids[best.m]].at;
      return { paths: [full, joined], s, ends: [full.project(M).s, joined.project(M, s).s] };
    }
  }
  return null;
}

export function layout(sites: Sites, from: XZ, yaw: number, length: number, head: number, tail: number, goals: XZ[], rng: Rng, rough: boolean): Layout | null {
  let fallback: Path | null = null;
  const spare: [RoadGraph, number[]][] = [];
  for (const mode of ['legal', 'car'] as const) {
    const g = sites.graph(mode);
    if (g.empty) continue;
    const start = g.nearest(from);
    if (start < 0) continue;
    const tree: Tree = g.tree(start, length * 1.3, undefined, 50);
    const S = g.nodes[start].at;
    const scored: { n: number; v: number }[] = [];
    for (const q of goals) {
      const n = g.nearest(q), l = tree.len.get(n);
      if (l && l > length * 0.7 && dist(q, g.nodes[n].at) < 160) scored.push({ n, v: 2 + rng() * 1.5 - Math.abs(l - length) / length });
    }
    const all = [...tree.len].filter(([, l]) => l > length * 0.75);
    for (let i = 0; i < 40 && all.length; i++) {
      const [n, l] = all[Math.floor(rng() * all.length)], P = g.nodes[n].at;
      scored.push({ n, v: (dist(S, P) / l) * 1.2 - (tree.cost.get(n)! / l) * 0.5 - Math.abs(l - length) / length + Math.min(14, g.nodes[n].width) * 0.03 + rng() * 1.5 });
    }
    scored.sort((a, b) => b.v - a.v);
    const tried: XZ[] = [];
    for (const { n } of scored) {
      if (tried.length >= (rough ? 2 : 10)) break;
      const P = g.nodes[n].at;
      if (tried.some((q) => dist(q, P) < 150)) continue;
      tried.push(P);
      const ids = tree.pathTo(n);
      if (ids.length < 3) continue;
      const raw = g.toPath(ids);
      if (kit.cutBacktracks(raw).length < raw.length - 5 || kink(raw) > 1.6 || awkward(sites, raw)) continue;
      const split = findSplit(sites, g, ids, head, tail, rng);
      if (split) return { path: split.paths[0], split };
      fallback ??= smooth(raw); spare.push([g, ids]);
      if (rough) break;
    }
    if (fallback && rough) break;
  }
  if (!rough) for (const [g, ids] of spare.slice(0, 8)) {
    const split = findSplit(sites, g, ids, Math.min(head, 230), Math.min(tail, 120), rng, 130);
    if (split) return { path: split.paths[0], split };
  }
  if (fallback) return { path: fallback, split: null };
  const p = procession(sites, from, yaw, length, 0.8, rng, rough) ?? sites.graph('car').course(from, 3, 300, rng);
  return p && p.length > 250 ? { path: p, split: null } : null;
}

export function sideStreet(sites: Sites, path: Path, s: number, length: number, rng: Rng): Path | null {
  const g = sites.graph('car');
  if (g.empty) return null;
  const here = onRoute(path, s), dir: XZ = [-Math.sin(here.yaw), -Math.cos(here.yaw)];
  let best = -1, bd = Infinity;
  for (const [n, l] of g.tree(g.nearest(here.at), 120).len) {
    if (g.nodes[n].edges.length < 3) continue;
    const pr = path.project(g.nodes[n].at, Math.max(0, s - 100), s + 100);
    if (pr.d < 8 && Math.abs(pr.s - s) < bd && l < 120) { bd = Math.abs(pr.s - s); best = n; }
  }
  if (best < 0) return null;
  const J = g.nodes[best].at, js = path.project(J).s;
  const seen = new Set<number>();
  for (let u = 0; u < path.length; u += 15) seen.add(g.nearest(path.sample(u).at));
  let top = -Infinity, pick: Path | null = null;
  for (const e of g.nodes[best].edges) {
    if (seen.has(e.to) || e.len < 0.5 || path.project(g.nodes[e.to].at).d < 3 && e.len > 8) continue;
    if (dot(heading(J, g.nodes[e.to].at), dir) < -0.4) continue;
    const t = g.tree(e.to, length + 200, seen, 40);
    for (const [n, l] of t.len) {
      if (l + e.len < length * 0.8 || seen.has(n)) continue;
      const P = g.nodes[n].at, off = path.project(P).d;
      const v = Math.min(off, length * 0.7) / 50 - Math.abs(l - length) / 80 + rng();
      if (v <= top || off < 50 || !sites.inBounds(P, 40)) continue;
      const ids = [best, ...t.pathTo(n)];
      if (ids.slice(1).some((q) => seen.has(q))) continue;
      const raw = g.toPath(ids), lead = path.sample(Math.max(0, js - 12));
      const full = new Path(dedupe([{ at: lead.at, width: lead.width }, ...raw.points]));
      if (kink(full, 20) > 1.6) continue;
      top = v; pick = full;
    }
  }
  return pick && smooth(pick.length > length + 20 ? kit.trim(pick, 0, length) : pick, 2);
}

export function kerbSpots(sites: Sites, path: Path, s: number, n: number): XZ[] {
  const out: XZ[] = [];
  for (let j = 0; j < 40 && out.length < n; j++) {
    const row = j >> 1, side = j & 1 ? -1 : 1, u = s + (row % 2 ? 1 : -1) * Math.ceil(row / 2) * 1.8;
    const q = onRoute(path, u);
    for (const extra of [1.6 + (row & 2) * 0.4, 3.2, 4.8]) {
      const p = local(q.at, q.yaw, 0, side * (q.width / 2 + extra));
      if (!sites.blocked(p, 0.5) && !sites.onRoadway(p) && !sites.fenced(q.at, p)) { out.push(p); break; }
    }
  }
  return out;
}

export function turnOf(path: Path, s: number) {
  const a = path.sample(Math.max(0, s - 30)).at, b = path.sample(s).at, c = path.sample(s + 35).at;
  const u = heading(a, b), v = heading(b, c), cross = u[0] * v[1] - u[1] * v[0];
  return dot(u, v) > 0.8 ? 'straight on' : cross > 0 ? 'right' : 'left';
}
