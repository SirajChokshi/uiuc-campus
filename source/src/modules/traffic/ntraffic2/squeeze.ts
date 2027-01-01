import { BIKE } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent } from '../sim.ts';

const P = sample();
const OVER = 0.2;

export function squeezeSide(a: Agent, by: number): number {
  const l = a.lane, half = l.edge.width / 2, old = l.lat - by > -half + a.hw * 0.5 ? -by : by;
  if (a.cls === BIKE || a.trip?.urgent) return old;
  const b = a.blocker ?? a.leader;
  if (!b) return old;
  l.path.at(a.s, P);
  const lat = (b.z - P.z) * P.dx - (b.x - P.x) * P.dz;
  const c = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx), hw = sn * b.hl + c * b.hw;
  const need = hw + a.hw + 0.3, fits = (s: number) => Math.abs(l.lat + s) + a.hw <= half + OVER;
  for (const dir of [-1, 1]) {
    const least = lat + dir * need, usual = dir * by;
    const s = lat * dir < -0.5 || (usual - least) * dir < 0 ? least : usual;
    if (s * dir > 0.3 && fits(s)) return s;
  }
  return 0;
}
