import type { XZ } from '../../../../../core/data.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import { local, type Rng } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import type { Sites } from '../../../sites.ts';
import { kerbSpots, onRoute, sideStreet, smooth } from '../route.ts';

export interface Layout {
    start: number;
    stand: number; side: number; at: XZ;
    halt: number; rival: number;
    lane: number;
    entry: { path: Path; join: number; lead: number } | null;
}

export const across = (q: { at: XZ; yaw: number }, p: XZ) => (p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw);
export const free = (S: Sites, from: XZ, p: XZ, m = 0.5) => !S.blocked(p, m) && !S.onRoadway(p) && !S.fenced(from, p);

function standAt(S: Sites, path: Path, s: number, side: number): XZ | null {
  const q = onRoute(path, s);
  for (const out of [3.6, 4.6, 2.8]) {
    const p = local(q.at, q.yaw, 0, side * (q.width / 2 + out));
    if ([-3, 0, 3].every((f) => [-1.2, 1.2].every((r) => free(S, q.at, local(p, q.yaw, f, r), 0.6)))) return p;
  }
  return null;
}

const tidy = (pts: CoursePoint[]) => pts.filter((q, i) => !i || dist(q.at, pts[i - 1].at) > 1.5);

function beyond(S: Sites, route: Path, want: number): Path | null {
  const g = S.graph('car');
  if (g.empty) return null;
  const end = route.sample(route.length), back = route.sample(route.length - 25).at;
  const n = g.nearest(end.at);
  if (n < 0 || dist(g.nodes[n].at, end.at) > 40) return null;
  const seen = new Set<number>();
  for (let u = Math.max(0, route.length - 300); u < route.length - 15; u += 5) seen.add(g.nearest(route.sample(u).at));
  seen.delete(n);
  const t = g.tree(n, want + 150, seen, 60);
  let best = -1, low = Infinity;
  for (const [m, l] of t.len) {
    if (l < 60 || !S.inBounds(g.nodes[m].at, 30)) continue;
    const P = g.nodes[m].at, d = dist(P, end.at) || 1;
    const v = Math.abs(l - want) / 30 - (2 * ((P[0] - end.at[0]) * end.dx + (P[1] - end.at[1]) * end.dz)) / d;
    if (v < low) { low = v; best = m; }
  }
  if (best < 0) return null;
  let pts = g.toPath(t.pathTo(best)).points;
  while (pts.length && dist(pts[0].at, back) < 27) pts = pts.slice(1);
  if (!pts.length) return null;
  const raw = new Path(tidy([{ at: end.at, width: end.width }, ...pts]));
  if (raw.length < 55 || kit.cutBacktracks(raw).length < raw.length - 5) return null;
  for (let u = 40; u < Math.min(raw.length, want); u += 15) if (route.project(raw.sample(u).at).d < 20) return null;
  return raw.length > want ? kit.trim(raw, 0, want) : raw;
}

function entryFor(S: Sites, path: Path, from: number, halt: number, rng: Rng, flank: boolean): Layout['entry'] {
  const make = (way: Path, join: number) => {
    const back = [...kit.trim(path, Math.max(0, from), join).points].reverse();
    const pts = tidy([...[...way.points].reverse(), ...back]);
    const full = smooth(new Path(pts), 1);
    return { path: full, join, lead: full.project(path.sample(join).at).s };
  };
  const ahead = () => { const w = beyond(S, path, 110); return w && make(w, path.length); };
  const side = () => {
    for (const d of [20, 50, 80]) {
      const w = sideStreet(S, path, path.length - d, 110, rng);
      if (!w || w.length < 70) continue;
      const pts = w.points.filter((q) => path.project(q.at).d > 6);
      if (pts.length < 2) continue;
      const j = path.project(pts[0].at).s;
      if (j < halt - 15) continue;
      const q = path.sample(j);
      return make(new Path(tidy([{ at: q.at, width: q.width }, ...pts])), j);
    }
    return null;
  };
  return flank ? side() ?? ahead() : ahead() ?? side();
}

export function layout(S: Sites, path: Path, from: number, rng: Rng, o: { span: number; flank: boolean }): Layout {
  const E = path.length;
  let best: { s: number; side: number; at: XZ } | null = null, low = Infinity;
  for (let s = E - 20; s >= E - 80; s -= 6) {
    const a = path.sample(s - 50), b = path.sample(s + 18), turn = 1 - (a.dx * b.dx + a.dz * b.dz);
    let kink = 0;
    for (let u = s - 45; u <= s + 12; u += 8) kink = Math.max(kink, kit.bendAt(path, u, 8));
    const q = onRoute(path, s), bend = turn + kink * 1.5;
    for (const side of [1, -1]) {
      const at = standAt(S, path, s, side);
      if (!at) continue;
      const v = bend * 8 + (E - s) / 50 - Math.min(q.width, 14) / 10 + rng() * 0.2;
      if (v < low) { low = v; best = { s, side, at }; }
    }
  }
  if (!best) {
    const s = E - 30, q = onRoute(path, s), k = kerbSpots(S, path, s, 2)[0];
    const at = k ?? local(q.at, q.yaw, 0, q.width / 2 + 2);
    best = { s: k ? path.project(k).s : s, side: across(q, at) < 0 ? -1 : 1, at };
  }
  const rival = Math.min(E - 5, best.s + 14), halt = rival - 34;
  const start = clamp(halt - o.span, Math.min(from, halt - 60), halt - 60);
  const w = onRoute(path, best.s).width;
  return { start, stand: best.s, side: best.side, at: best.at, halt, rival, lane: clamp(w / 2 - 2, 2.2, 3.2), entry: entryFor(S, path, Math.max(0, start - 160), halt, rng, o.flank) };
}
