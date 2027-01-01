import type { Agent } from '../agent.ts';
import type { WalkNet, WEdge, WNode } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';
import type { Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export function twinned(a: WNode, b: WNode, len: number, crossing: boolean) {
  for (const e of a.edges) if ((e.a === b || e.b === b) && !e.passage && !!e.cross === crossing && Math.abs(e.len - len) < 1) return true;
  return false;
}

export function takeTurn(a: Agent, c: WEdge, n: WNode, tx: number, tz: number, obs: Obstacles, net: WalkNet, loose: boolean) {
  const e = a.edge!, p = a.position;
  e.line.sample(e.b === n ? Math.max(0, e.len - 2) : Math.min(e.len, 2), q);
  const hx = n.x - q.x, hz = n.z - q.z, l = Math.hypot(hx, hz) || 1;
  if (((tx - p.x) * hx + (tz - p.z) * hz) / l > 0.7) return 0;
  if (loose) return 1;
  if (e.deck || c.deck || !obs.clearLine(p.x, p.z, tx, tz, 0.25)) return -1;
  return e.kind === 'crossing' || !net.roadAt((p.x + tx) / 2, (p.z + tz) / 2) || net.roadAt(p.x, p.z) ? 1 : -1;
}
