import type { Agent, Body, Sim } from '../sim.ts';

const held = new WeakMap<Agent, number>();
let car: Body | null = null, now = 0, speed = 0;

function hold(a: Agent) {
  const b = car!, by = a.shiftGoal - a.shift;
  if (by === 0 || a.parked || a.push > 0 || a.trip?.urgent || a.mood?.curb || a.passing === b || Math.abs((b.y ?? a.y) - a.y) > 3) return;
  if (a.dx * b.dx + a.dz * b.dz < 0.7) return;
  const rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz, lat = rz * a.dx - rx * a.dz;
  const side = Math.sign(lat), reach = a.hl + b.hl;
  if (by * side <= 0 || Math.abs(lat) > a.hw + b.hw + 1.6) return;
  if (lon > reach + 1.5 + Math.max(0, a.v - speed) * 1.5 || lon < -(reach + 2 + Math.max(0, speed - a.v) * 2.5)) return;
  const since = a.flanked > now - 1 ? held.get(a) ?? now : now;
  held.set(a, since);
  if (now - since > (Math.abs(speed) < 1 ? 4 : 8)) { a.flanked = Math.max(a.flanked, now - 0.5); return; }
  a.flank = side; a.flanked = now + 0.3; a.shiftV = 0;
  if (a.mood) a.mood.sweepLen = 0;
}

export function mindFlank(sim: Sim, b: Body | null) {
  if (b?.kind !== 'vehicle') return;
  car = b; now = sim.time; speed = b.vx * b.dx + b.vz * b.dz;
  sim.around(b.x, b.z, 40, hold);
  car = null;
}
