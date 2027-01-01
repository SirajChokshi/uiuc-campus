import type { XZ } from '../../../../core/data.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import type { Rng } from './roads.ts';
import { clamp } from './rules.ts';

type Edge = RoadGraph['nodes'][number]['edges'][number];

function stroll(sites: Sites, g: RoadGraph, start: number, dx: number, dz: number, length: number, turning: number, rng: Rng) {
  const ids = [start], seen = new Set(ids), marks: XZ[] = [g.nodes[start].at];
  let cur = start, len = 0, since = 0;
  const weight = (e: Edge) => e.cost / (e.len || 1);
  while (len < length) {
    const here = g.nodes[cur].at;
    let best = -1, top = -Infinity, bestTurn = 0;
    for (const e of g.nodes[cur].edges) {
      const q = g.nodes[e.to].at;
      if (seen.has(e.to) || e.len < 0.01 || !sites.inBounds(q, 50)) continue;
      const ux = (q[0] - here[0]) / e.len, uz = (q[1] - here[1]) / e.len, dot = ux * dx + uz * dz;
      if (dot < -0.25 || weight(e) > 1.5) continue;
      const turn = dot < 0.6;
      if (turn && (len < 70 || marks.some((m, i) => i < marks.length - 12 && dist(m, [here[0] + ux * 60, here[1] + uz * 60]) < 50))) continue;
      const score = rng() * 0.8 - (weight(e) - 1) * 4 + Math.min(14, g.nodes[e.to].width) * 0.08 + (turn ? (since < 120 ? -3 : turning - 1 + since / 400) : 1.5);
      if (score > top) { top = score; best = e.to; bestTurn = turn ? 1 : 0; }
    }
    if (best < 0) break;
    const q = g.nodes[best].at, l = dist(here, q);
    if (len > 200 && dist(q, g.nodes[start].at) < 60) break;
    let k = ids.length - 1, back = l;
    while (k > 0 && back < 15) { back += dist(g.nodes[ids[k]].at, g.nodes[ids[k - 1]].at); k--; }
    const o = bestTurn ? here : g.nodes[ids[k]].at, ol = dist(o, q) || 1;
    dx = (q[0] - o[0]) / ol; dz = (q[1] - o[1]) / ol;
    len += l; since = bestTurn ? 0 : since + l;
    ids.push(best); seen.add(best); cur = best;
    if (len >= marks.length * 20) marks.push(q);
  }
  return ids.length > 1 ? g.toPath(ids) : null;
}

function smooth(p: Path): Path {
  const n = Math.max(2, Math.round(p.length / 4)), step = p.length / n, raw = Array.from({ length: n + 1 }, (_, i) => p.sample(i * step));
  let pts = raw.map((q) => q.at);
  for (let pass = 0; pass < 3; pass++) pts = pts.map((q, i): XZ => (i === 0 || i === n ? q : [(pts[i - 1][0] + 2 * q[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * q[1] + pts[i + 1][1]) / 4]));
  return new Path(pts.map((at, i) => {
    let w = 0, c = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) { w += raw[j].width; c++; }
    return { at, width: w / c };
  }));
}

const unsafe = new WeakMap<Sites, XZ[]>();
function awkward(sites: Sites) {
  let list = unsafe.get(sites);
  if (!list) unsafe.set(sites, (list = (sites.data.roads ?? []).filter((r) => (r.bridge || r.tunnel) && r.points?.length).map((r) => r.points[r.points.length >> 1])));
  return list;
}

export function procession(sites: Sites, from: XZ, yaw: number, length: number, turning: number, rng: Rng, rough: boolean): Path | null {
  const shortest = 330;
  let best: Path | null = null, low = Infinity;
  for (const mode of ['legal', 'car'] as const) {
    const g = sites.graph(mode);
    if (g.empty) continue;
    const home = g.nearest(from);
    const seeds = [home, ...[...g.tree(home, 220).len].filter(([n, l]) => l > 60 && g.nodes[n].edges.length > 1).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 5)) === 0).slice(0, 5).map(([n]) => n)];
    for (let k = 0; k < (rough ? 8 : 18); k++) {
      const seed = seeds[k < 6 ? 0 : k % seeds.length], a = k < 2 ? yaw + k * Math.PI : rng() * Math.PI * 2;
      let p = stroll(sites, g, seed, -Math.sin(a), -Math.cos(a), length + 20, turning, rng);
      p = p && kit.cutBacktracks(p);
      if (!p || p.length < shortest) continue;
      if (p.length > length + 30) p = kit.trim(p, 0, length);
      let bends = 0, narrow = 0, width = 0, count = 0;
      for (let s = 12; s < p.length - 12; s += 12) {
        const b = kit.bendAt(p, s, 12), w = p.sample(s).width;
        bends += b; if (b > 1.3) narrow++; width += w; count++;
      }
      bends /= p.length / 250;
      let score = (Math.abs(length - p.length) / length) * 8 + narrow + Math.abs(bends - (0.6 + turning)) - Math.min(12, width / count) * 0.15 + dist(from, p.points[0].at) / 150;
      if (score >= low) continue;
      if (awkward(sites).some((q) => p!.project(q).d < 6)) score += 3;
      if (score < low) { low = score; best = p; }
    }
    if (best) break;
  }
  return best && smooth(best);
}

export function straight(p: Path, s: number, span: number, until: number) {
  for (let q = s; q <= until; q += 6) {
    let ok = true;
    for (let u = 0; u <= span && ok; u += 8) ok = kit.bendAt(p, q + u, 10) < 0.12;
    if (ok) return q;
  }
  return -1;
}

export function tempo(p: Path, ask: (s: number) => number): number[] {
  const n = Math.ceil(p.length / 5) + 1, v = Array.from({ length: n }, (_, i) => ask(i * 5) * (1 - 0.45 * clamp(kit.bendAt(p, i * 5, 12))));
  v[n - 1] = 1.5;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 1.8 * 5));
  v[0] = Math.min(v[0], 3);
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * 1.6 * 5));
  return v;
}
