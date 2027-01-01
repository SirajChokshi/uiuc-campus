import type { WalkNet, WEdge } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';

interface Pt { x: number; z: number }
const carried = (e: WEdge) => e.through || !!e.deck || !!e.bridge;

export function wades(obs: Obstacles, net: WalkNet, ax: number, az: number, bx: number, bz: number) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1.5) return false;
  const n = Math.ceil(len / 1);
  let wet = 0;
  for (let i = 1; i < n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
    if (obs.inWater(x, z) && !net.nearest(x, z, 1.5, carried) && ++wet >= 2) return true;
  }
  return false;
}

export function nearBank(obs: Obstacles, net: WalkNet, free: (x: number, z: number) => boolean, p: Pt, from: Pt): Pt | null {
  if (!obs.inWater(p.x, p.z) || obs.inWater(from.x, from.z) || net.nearest(p.x, p.z, 2.5, carried)) return null;
  const len = Math.hypot(p.x - from.x, p.z - from.z);
  if (len < 1 || len > 80) return null;
  const dx = (p.x - from.x) / len, dz = (p.z - from.z) / len;
  let s = 0.5;
  while (s < len && !obs.inWater(from.x + dx * s, from.z + dz * s)) s += 0.5;
  for (let back = 0.8; back < 3; back += 0.6) {
    const u = Math.max(0, s - back), x = from.x + dx * u, z = from.z + dz * u;
    if (free(x, z)) return { x, z };
  }
  return null;
}

export const waitsAshore = (obs: Obstacles, net: WalkNet, me: Pt, who: Pt) =>
  !obs.inWater(me.x, me.z) && obs.inWater(who.x, who.z) && Math.hypot(me.x - who.x, me.z - who.z) < 60 && !net.nearest(who.x, who.z, 2.5, carried);
