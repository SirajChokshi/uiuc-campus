import { runway } from '../behavior/lane.ts';
import { clamp } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

const OPEN = 4;
const DROP = 3;

const pace = new WeakMap<Body, { v: number; at: number; slowing: number }>();

function slowing(b: Body, v: number, now: number) {
  const p = pace.get(b);
  if (!p || now - p.at > 0.5 || now < p.at) { pace.set(b, { v, at: now, slowing: 0 }); return 0; }
  const dt = now - p.at;
  if (dt > 0.15) {
    const r = clamp((p.v - v) / dt, -5, 12);
    p.slowing += (r - p.slowing) * Math.min(1, dt * (r > p.slowing ? 6 : 3));
    p.v = v; p.at = now;
  }
  return Math.max(0, p.slowing - 0.7);
}

export function dropBack(a: Agent, ac: number, now: number) {
  const b = a.blocker;
  if (!b?.player || b.kind !== 'vehicle' || a.scanGap === Infinity) return ac;
  const lead = b.vx * a.dx + b.vz * a.dz, brake = slowing(b, lead, now);
  if (ac > -OPEN + 1 || lead < 5 || a.v < 4 || b.dx * a.dx + b.dz * a.dz < 0.9 || a.passing) return ac;
  const gap = Math.max(0, a.scanGap), o = a.leader;
  if (o && Math.hypot(o.x - a.x, o.z - a.z) - o.hl - a.hl < gap + 15 + a.v) return ac;
  if ((a.lane.src && a.lane.group && !a.lane.src.edge.to.minor) || runway(a, 60) < (a.v * a.v) / 6 + 10) return ac;
  const close = a.v - lead;
  const need = brake * 1.3 + (close > 0 ? ((close * close) / (2 * Math.max(0.3, gap - 1.5))) * 1.5 : 0);
  if (need > 3.5) return ac;
  const open = clamp((close + DROP) * 1.3, 0, OPEN);
  return Math.max(ac, -Math.max(open, need > 0.2 ? need + 1.5 : 0));
}
