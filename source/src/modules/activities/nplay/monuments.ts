import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { LANDMARKS } from '../landmarks.ts';
import type { Site, Sites } from '../sites.ts';

const REACH = 26;

export const isMonument = (s: Site) => !s.buildingId && !s.grounds;

function facing(s: Site): XZ {
  const [x, z] = LANDMARKS[s.rank ?? -1]?.view ?? [s.at[0] - s.center[0], s.at[1] - s.center[1]], l = Math.hypot(x, z);
  return l > 0.1 ? [x / l, z / l] : [0, 1];
}

const clearHalf = (ahead: number) => 5 + Math.max(0, ahead) * 0.25;

export function veils(s: Site, p: XZ) {
  const [fx, fz] = facing(s), dx = p[0] - s.center[0], dz = p[1] - s.center[1];
  const ahead = dx * fx + dz * fz, side = dz * fx - dx * fz;
  return Math.hypot(dx, dz) < 5 || (ahead > -2 && ahead < REACH && Math.abs(side) < clearHalf(ahead));
}

export function besideMonument(sites: Sites, p: XZ, free: (q: XZ) => boolean, tidy: (q: XZ) => boolean): XZ {
  const near = sites.landmarks.filter((s) => isMonument(s) && dist(s.center, p) < REACH + 20);
  const m = near.find((s) => veils(s, p));
  if (!m) return p;
  const [fx, fz] = facing(m), spots: { q: XZ; cost: number }[] = [];
  for (let ahead = -2; ahead <= 12; ahead += 1) for (let out = 0; out <= 8; out += 1) for (const k of [1, -1]) {
    const side = (clearHalf(ahead) + 1 + out) * k;
    const q: XZ = [m.center[0] + fx * ahead - fz * side, m.center[1] + fz * ahead + fx * side];
    spots.push({ q, cost: dist(q, p) + Math.abs(ahead - 4) * 0.5 });
  }
  spots.sort((a, b) => a.cost - b.cost);
  let spare: XZ | undefined;
  for (const { q } of spots) {
    if (!free(q) || near.some((s) => veils(s, q)) || sites.inVista(q) || sites.blocked(q, 2) || sites.onRoadway(q)) continue;
    if (!sites.clearLine(p, q) || sites.fenced(p, q)) continue;
    if (tidy(q)) return q;
    spare ??= q;
  }
  return spare ?? p;
}
