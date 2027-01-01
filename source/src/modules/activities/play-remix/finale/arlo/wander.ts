import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { doublesBack } from '../../../play-fix/finale/chase.ts';
import { toPath } from '../../../packs/story/rules.ts';
import type { Sites } from '../../../sites.ts';

const unit = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

export function wander(S: Sites, from: XZ, len: number, leash: number, away: XZ, rng: () => number, open: (a: XZ, b: XZ) => boolean = () => true): Path | null {
  const g = S.graph('walk');
  if (g.empty) return null;
  let join: { a: number; b: number; at: XZ; d: number } | null = null;
  const first = g.nearest(from);
  if (first < 0) return null;
  for (const i of g.tree(first, 150).len.keys()) {
    const p = g.nodes[i].at;
    for (const e of g.nodes[i].edges) {
      const q = g.nodes[e.to].at, dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((from[0] - p[0]) * dx + (from[1] - p[1]) * dz) / l2)), at: XZ = [p[0] + dx * t, p[1] + dz * t], d = dist(at, from);
      if (d < 30 && (!join || d < join.d) && S.clearLine(from, at) && open(from, at) && open(at, p)) join = { a: i, b: e.to, at, d };
    }
  }
  if (!join) return null;
  let best: XZ[] | null = null, top = -Infinity;
  for (let k = 0; k < 10; k++) {
    let at = k % 2 ? join.b : join.a, here = join.at, gone = join.d, dir = unit(away, from), score = 0;
    const pts: XZ[] = [from, here], seen = new Set<number>();
    for (let n = 0; n < 200 && gone < len; n++) {
      const to = g.nodes[at].at, l = dist(here, to);
      if (!open(here, to)) break;
      if (l > 0.5) {
        const step = Math.min(l, len - gone), u = unit(here, to);
        const end: XZ = [here[0] + u[0] * step, here[1] + u[1] * step];
        if (gone > 10 && dist(end, from) > leash + 4) break;
        if (doublesBack(pts, end)) break;
        if (S.onRoadway([(here[0] + end[0]) / 2, (here[1] + end[1]) / 2])) score -= step * 1.5;
        pts.push(end); gone += step; dir = u; here = end;
      }
      seen.add(at);
      let next = -1, high = -Infinity;
      for (const e of g.nodes[at].edges) {
        if (seen.has(e.to) || !open(to, g.nodes[e.to].at)) continue;
        const far2 = dist(to, g.nodes[e.to].at) || 1, peek: XZ = [to[0] + ((g.nodes[e.to].at[0] - to[0]) * Math.min(far2, 15)) / far2, to[1] + ((g.nodes[e.to].at[1] - to[1]) * Math.min(far2, 15)) / far2];
        if (doublesBack(pts, peek)) continue;
        const q = g.nodes[e.to].at, u = unit(to, q), turn = u[0] * dir[0] + u[1] * dir[1];
        if (turn < -0.6) continue;
        const far = dist(q, from), out = dist(q, away) - dist(to, away);
        const v = turn + (gone < 25 ? out / (e.len || 1) : 0) - Math.max(0, far - leash) / 8 + (S.onRoadway(q) ? -1 : 0) + rng() * 2;
        if (v > high) { high = v; next = e.to; }
      }
      if (next < 0) break;
      at = next;
    }
    const end = pts[pts.length - 1];
    score += gone + Math.min(dist(end, from), leash) * 0.8 + Math.min(20, dist(end, away) - dist(from, away)) * 0.5;
    if (pts.length > 2 && score > top) { top = score; best = pts; }
  }
  return best && toPath(best, 2);
}
