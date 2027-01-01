import type { Mood } from '../behavior/mood.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

const P = sample();
const ease = (u: number) => u * u * (3 - 2 * u);

export function swingAhead(a: Agent, d: number) {
  const m = a.mood;
  if (!m || m.sweepLen <= 0 || m.sweepTo !== 0 || a.shiftGoal !== 0 || a.passing || m.sweepFrom <= 0) return a.shift;
  return m.sweepFrom * (1 - ease(Math.min(1, m.sweepAt + d / m.sweepLen)));
}

export function swingClearOf(a: Agent, off: number, len: number, bodies: readonly Body[]) {
  a.lane.path.at(a.s, P);
  let out = len;
  for (const b of bodies) {
    if (b.kind === 'ped' || b.kind === 'player' || b.vx * b.vx + b.vz * b.vz > 1) continue;
    const rx = b.x - P.x, rz = b.z - P.z, lon = rx * P.dx + rz * P.dz, lat = rz * P.dx - rx * P.dz;
    if (lon <= 0 || lon > len + 8 || lat < 0) continue;
    const c = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx);
    const need = lat - (sn * b.hl + c * b.hw) - a.hw - 0.3;
    if (need >= off || need < 0) continue;
    const room = lon - (c * b.hl + sn * b.hw) - a.hl;
    let u = 0.05;
    while (u < 1 && off * (1 - ease(u)) > need) u += 0.05;
    out = Math.min(out, room / u);
  }
  return clamp(out, Math.min(len, Math.max(4, off * 1.8)), len);
}

export function stranded(a: Agent, m: Mood) {
  const b = a.blocker;
  return a.still > 4 && m.sweepLen > 0 && !!b && (b.kind === 'vehicle' || b.kind === 'crash') && b.vx === 0 && b.vz === 0 && !b.player && !b.ai;
}
