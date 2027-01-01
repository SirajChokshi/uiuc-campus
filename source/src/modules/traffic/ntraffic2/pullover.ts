import { sample } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';

const P = sample();

export function roomAside(sim: Sim, a: Agent, shift: number) {
  if (shift === 0) return shift;
  a.lane.path.at(a.s, P);
  const dir = Math.sign(shift), stop = (a.v * a.v) / 9 + 1.5, gap = 0.3 + a.hl * 0.12;
  const here = (a.z - P.z) * P.dx - (a.x - P.x) * P.dz - a.shift;
  let room = Math.abs(shift);
  const heed = (x: number, z: number, dx: number, dz: number, hl: number, hw: number, v: number) => {
    const rx = x - P.x, rz = z - P.z;
    if (rx > 50 || rx < -50 || rz > 50 || rz < -50) return;
    const c = dx * P.dx + dz * P.dz, ac = Math.abs(c), sn = Math.abs(dx * P.dz - dz * P.dx);
    const el = ac * hl + sn * hw, ew = sn * hl + ac * hw;
    const lon = rx * P.dx + rz * P.dz, lat = (rz * P.dx - rx * P.dz) * dir;
    if (lat < a.hw + ew * 0.5) return;
    const along = v * c;
    if (lon + el < -a.hl - 0.5 - Math.max(0, along) * 2 || lon - el > a.hl + stop + Math.max(0, -along) * 2) return;
    room = Math.min(room, Math.max(0, lat - ew - a.hw - gap - here * dir));
  };
  for (const b of sim.bodies) {
    if (b.kind === 'ped' || Math.abs((b.y ?? a.y) - a.y) > 4) continue;
    heed(b.x, b.z, b.dx, b.dz, b.hl, b.hw, b.vx * b.dx + b.vz * b.dz);
  }
  const mine = (a.lane.shared ?? a.lane).agents;
  sim.around(a.x, a.z, 40, (o) => {
    if (o === a || (o.lane.shared ?? o.lane).agents === mine || Math.abs(o.y - a.y) > 4) return;
    heed(o.x, o.z, o.dx, o.dz, o.hl, o.hw, o.v);
  });
  return room < 0.15 ? 0 : dir * room;
}
