import type { Ops } from '../behavior/bridge.ts';
import { queueOf, runway, stripTaken } from '../behavior/lane.ts';
import type { Mood } from '../behavior/mood.ts';
import type { Lane } from '../graph.ts';
import type { Agent, Body, Sim } from '../sim.ts';

const list: Body[] = [];
const held = new WeakMap<Agent, { since: number; seen: number; v: number }>();

const open = (l: Lane | undefined): l is Lane => !!l && (!l.turns || l.turns.includes('through')) && !l.converge && !l.funnel;

function heldUp(sim: Sim, b: Body, v: number) {
  let found = false;
  sim.around(b.x + b.dx * 20, b.z + b.dz * 20, 25, (o) => {
    const rx = o.x - b.x, rz = o.z - b.z, d = rx * b.dx + rz * b.dz;
    if (d > 0 && d < 40 && o.v < v + 1 && o.dx * b.dx + o.dz * b.dz > 0.7 && Math.abs(rz * b.dx - rx * b.dz) < 2) found = true;
  });
  return found;
}

export function passDawdler(sim: Sim, ops: Ops, a: Agent, m: Mood, raw: number) {
  const b = a.blocker, l = a.lane, e = l.edge, now = sim.time;
  if (!b?.player || b.kind !== 'vehicle' || e.lanes.length < 2 || l.src || a.held.length) return false;
  if (a.glide !== 0 || a.shift !== 0 || m.act !== 'none' || a.intend || now - a.changedAt < 6 || raw < a.scanGap) return false;
  const v0 = ops.cruise(a, e), v = b.vx * a.dx + b.vz * a.dz;
  if (v < 0.8 || v0 - v < Math.max(3.5, v0 * 0.3) - m.t.weave || a.scanGap > 20 + a.v * 2 || b.dx * a.dx + b.dz * a.dz < 0.9) { held.delete(a); return false; }
  const h = held.get(a);
  if (!h || now - h.seen > 2) { held.set(a, { since: now, seen: now, v }); return false; }
  const rate = (v - h.v) / Math.max(0.2, now - h.seen);
  h.seen = now; h.v = v;
  if (rate > 0.8 || rate < -2.5) { h.since = now; return false; }
  if (now - h.since < 2.5 - m.t.weave * 1.8) return false;
  if (runway(a, 120) < 70 + a.scanGap || heldUp(sim, b, v)) return false;
  const out = a.plan.find((q) => q.src && q.move!.turn !== 'straight');
  for (const dir of [-1, 1]) {
    const to = e.lanes[l.index + dir];
    if (!open(to) || (out && (out.move!.turn === 'right') !== (dir > 0))) continue;
    const s = (a.s / l.len) * to.len;
    if (queueOf(to).some((o) => o.s > s && o.s - s < 70 && o.v < v + 3)) continue;
    if (stripTaken(a, to.lat - l.lat, null, ops.bodies(a.x + a.dx * 20, a.z + a.dz * 20, 60, list), -10, 50, b)) continue;
    if (ops.askLane(a, to, 1.3)) { held.delete(a); return true; }
  }
  return false;
}
