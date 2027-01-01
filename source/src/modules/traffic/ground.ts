import type { Edge, Lane } from './graph.ts';
import { sample, type Path } from './path.ts';

type GroundY = (x: number, z: number, nearY?: number) => number;
interface Span { path: Path; from: number; to: number }

const P = sample();

export function startHeight(ground: GroundY, lane: Lane, s: number, x: number, z: number): number {
  const top = ground(x, z, 1e9), low = ground(x, z, -1e9);
  if (!(top - low > 0.5)) return ground(x, z);
  for (const dir of [1, -1]) {
    const spans: Span[] = [{ path: lane.path, from: s, to: dir > 0 ? lane.len : 0 }];
    let e: Edge = dir > 0 ? lane.edge : lane.src?.edge ?? lane.edge, left = 250;
    while (left > 0) {
      const sp = spans[spans.length - 1], len = Math.abs(sp.to - sp.from), n = Math.max(1, Math.ceil(len / 2));
      for (let i = 1; i <= n; i++) {
        const at = sp.from + ((sp.to - sp.from) * i) / n;
        sp.path.at(at, P);
        const hi = ground(P.x, P.z, 1e9);
        if (hi - ground(P.x, P.z, -1e9) > 0.5) continue;
        sp.to = at;
        return ground(x, z, trace(ground, spans, hi));
      }
      left -= len;
      if (dir > 0 && lane.dst && spans.length === 1) { spans.push({ path: e.center, from: e.center.project(P.x, P.z).s, to: e.center.len }); continue; }
      const next = (dir > 0 ? e.moves.map((m) => m.to) : e.revMoves).find((o) => o !== e.rev && o.cls & e.cls);
      if (!next) break;
      e = next;
      spans.push({ path: e.center, from: dir > 0 ? 0 : e.center.len, to: dir > 0 ? e.center.len : 0 });
    }
  }
  return lane.edge.road.bridge || lane.src?.edge.road.bridge ? top : low;
}

function trace(ground: GroundY, spans: Span[], y: number) {
  for (let k = spans.length - 1; k >= 0; k--) {
    const { path, from, to } = spans[k];
    for (let d = 0; d <= Math.abs(to - from); d++) {
      path.at(to + Math.sign(from - to) * d, P);
      y = ground(P.x, P.z, y);
    }
  }
  return y;
}
