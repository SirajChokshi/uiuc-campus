import type { Agent } from '../agent.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { angleDiff } from '../util.ts';

export interface Arena { x: number; z: number; r: number }
type Spot = { x: number; z: number };

export function arenaAt(c: Crowd, x: number, z: number): Arena | null {
  return c.keepOut.areas.find((o) => o.r <= 25 && far(o, x, z) < o.r) ?? null;
}

export const stands = (c: Crowd, o: Arena) => c.keepOut.areas.includes(o);

export const onEdge = (o: Arena, x: number, z: number) => { const d = far(o, x, z); return d > o.r + 1 && d < o.r + 5; };

export function edgeSpot(c: Crowd, o: Arena, a: Agent, back: number): { to: Spot; leg: boolean } | null {
  const p = a.position, d = far(p, o.x, o.z), base = Math.atan2(p.z - o.z, p.x - o.x), view = Math.atan2(c.f.fz, c.f.fx);
  const rim = o.r + 1.6 + back, at = (ang: number, r: number): Spot => ({ x: o.x + Math.cos(ang) * r, z: o.z + Math.sin(ang) * r });
  const tries: { ang: number; to: Spot; cost: number }[] = [];
  for (let k = 0; k < 36; k++) {
    const ang = view + (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 0.5) * 0.17, off = Math.abs(angleDiff(view, ang));
    for (const r of [rim, rim + 1.8]) tries.push({ ang, to: at(ang, r), cost: Math.abs(angleDiff(base, ang)) * rim * 0.7 + Math.max(0, off - 0.3) * 12 + (r - rim) });
  }
  tries.sort((u, v) => u.cost - v.cost);
  let checked = 0;
  for (const q of tries) {
    if (!c.spaced(a, q.to.x, q.to.z, 1.5)) continue;
    if (++checked > 14) break;
    if (!c.sim.obs.free(q.to.x, q.to.z, 0.35) || c.sim.net.roadAt(q.to.x, q.to.z, 0.6, false)) continue;
    if (c.clear(a, q.to.x, q.to.z)) return { to: q.to, leg: false };
    const turn = angleDiff(base, q.ang);
    if (Math.abs(turn) < 0.4) continue;
    for (const step of [0.7, 0.45]) {
      const to = at(base + Math.sign(turn) * step, Math.max(o.r + 2.5, Math.min(d, o.r + 5)));
      if (c.clear(a, to.x, to.z)) return { to, leg: true };
    }
  }
  return null;
}
