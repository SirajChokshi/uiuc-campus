import { CAR, type Edge, type Hit, type LaneGraph, type Move } from '../graph.ts';
import { sample } from '../path.ts';

const P = sample();

function onward(m: Move) {
  return m.turn !== 'uturn' && (m.to.roam & CAR) !== 0 && m.to.lanes.length > 0 && m.to.portal <= 0;
}

const open = new WeakMap<Edge, boolean>();
function leadsOn(e: Edge): boolean {
  let ok = open.get(e);
  if (ok !== undefined) return ok;
  ok = false;
  if ((e.roam & CAR) && e.lanes.length && e.portal <= 0) {
    let cur = e;
    for (let len = 0, k = 0; k < 40; k++) {
      const next = cur.moves.filter((m) => onward(m) && m.to !== cur);
      if (!next.length) break;
      if (next.length > 1 || len > 200) { ok = true; break; }
      cur = next[0].to; len += cur.center.len;
    }
  }
  open.set(e, ok);
  return ok;
}

export function cruiseLane(g: LaneGraph, x: number, z: number, yaw: number, free: (h: Hit) => boolean, reach = 4): Hit | null {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let best: Hit | null = null, low = Infinity;
  for (const h of g.near(x, z, reach, CAR, leadsOn)) {
    h.lane.path.at(h.s, P);
    const dot = P.dx * fx + P.dz * fz;
    if (dot < (reach > 4 ? 0.6 : 0.8) || h.lane.len - h.s < 3 || (h.s < 0.1 && h.dist > 2)) continue;
    const score = h.dist + (1 - dot) * 8;
    if (score < low && free(h)) { low = score; best = h; }
  }
  return best;
}

export function cruiseMoves(moves: Move[]): Move[] {
  const keep = moves.filter((m) => onward(m) && leadsOn(m.to));
  return keep.length ? keep : moves;
}
