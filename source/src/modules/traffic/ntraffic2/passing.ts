import type { Mood } from '../behavior/mood.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

const P = sample();
const ease = (u: number) => u * u * (3 - 2 * u);

const R = { lon: 0, lat: 0, hl: 0, hw: 0 };
function relate(a: Agent, b: Body) {
  a.lane.path.at(a.s, P);
  const rx = b.x - P.x, rz = b.z - P.z, c = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx);
  R.lon = rx * P.dx + rz * P.dz; R.lat = rz * P.dx - rx * P.dz; R.hl = c * b.hl + sn * b.hw; R.hw = sn * b.hl + c * b.hw;
  return R;
}

export function alongside(a: Agent, bodies: Body[]) {
  const b = a.passing;
  if (!b || b.kind === 'ped' || b.kind === 'player' || a.lane.src) return false;
  const r = relate(a, b);
  return Math.abs(r.lon) < r.hl + a.hl + 0.5 && Math.abs(r.lat) < r.hw + a.hw + 0.3 && bodies.includes(b);
}

export function swingClear(a: Agent, m: Mood, b: Body, v0: number) {
  if (b.vx * b.vx + b.vz * b.vz > 1) return v0;
  const r = relate(a, b), left = r.lon - r.hl - a.hl;
  if (left < -1) return v0;
  const dir = Math.sign(a.shiftGoal - r.lat) || 1;
  const need = r.hw + a.hw + 0.35 - (a.shift - r.lat) * dir;
  if (need <= 0) return v0;
  if (m.sweepLen > 0) {
    const by = m.sweepTo - m.sweepFrom;
    let u = m.sweepAt;
    while (u < 1 && (m.sweepFrom + by * ease(u) - a.shift) * dir < need) u += 0.05;
    const run = (Math.min(1, u) - m.sweepAt) * m.sweepLen, room = Math.max(0, left - 0.8);
    if (run > room) {
      if (room < need * 1.6) m.sweepLen = 0;
      else m.sweepLen = Math.max(3, (m.sweepLen * room) / run);
    }
    if (m.sweepLen > 0) return v0;
  }
  return Math.min(v0, clamp((Math.max(0, left - 0.5) * 1.4) / (need + 0.3), 1.2, 12));
}
