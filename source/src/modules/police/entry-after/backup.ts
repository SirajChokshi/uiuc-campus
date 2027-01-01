import { yawFromDir } from '../../../core/geo.ts';
import { dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { squadAt } from './rules.ts';

interface Force {
  spawnCop?(r0: number, r1: number, state: 'chase'): Officer | null;
  tac?: { screen?: { arrive(x: number, z: number, r0: number, r1: number, most: number): [number, number] | null } };
}

export function short(h: Host, x: number, z: number) {
  const w = h.wanted;
  if (h.indoors || w.searching || w.spent || w.fatigue > 0.7 || h.cops.length >= h.q.cops) return false;
  let near = 0;
  for (const c of h.cops) if (c.state === 'chase' && dist(c.position.x, c.position.z, x, z) < 45) near++;
  return near <= squadAt(w.level);
}

export function send(h: Host, x: number, z: number): Officer | null {
  const F = h as Host & Force;
  let c = F.spawnCop?.(30, 45, 'chase') ?? null;
  if (!c && !F.spawnCop) {
    const at = F.tac?.screen?.arrive(x, z, 30, 60, 80);
    if (at) c = h.makeCop(at[0], at[1], yawFromDir(x - at[0], z - at[1]), 'chase', null);
  }
  if (c) c.speed = 6;
  else h.spawnT = Math.min(h.spawnT, 0.5);
  return c;
}
