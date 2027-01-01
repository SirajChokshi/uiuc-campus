import type { Building, WorldData } from '../../../core/data.ts';
import { fuelStations, keepOf } from '../../world/fuel/host.ts';
import { shellOf, storeOf } from '../../world/storefronts/fuel-store.ts';
import type { Plant } from '../layout.ts';

export function yardShrubs(data: WorldData, x0: number, z0: number, size: number): Plant[] {
  const out: Plant[] = [];
  for (const s of fuelStations(data) ?? []) {
    const st = shellOf(s), bush = st?.yard.shrubs;
    if (!st || !bush) continue;
    bush.at.forEach(([cx, cz], i) => {
      for (let j = 0; j < 3; j++) {
        const seed = ((i * 3 + j) * 0.618) % 1, a = i + j * 2.1, x = cx + Math.cos(a) * bush.r * 0.35, z = cz + Math.sin(a) * bush.r * 0.35, w = bush.r * 1.5;
        if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
        out.push({ kind: 'shrub', x, y: st.base + st.shrubGround[i] + (bush.y ?? 0), z, yaw: seed * 6.28, sx: w, sy: bush.h * (0.85 + seed * 0.2), sz: w, seed, tone: 3 });
      }
    });
  }
  return out;
}

export const bareStore = (b: Building) => !!storeOf(b);

export function withYards<H extends { treeless?: (x: number, z: number) => boolean; covered?: (x: number, z: number, r: number) => boolean }>(data: WorldData, hooks: H): H {
  const discs = (fuelStations(data) ?? []).flatMap((s) => keepOf(s));
  if (!discs.length) return hooks;
  const hit = (x: number, z: number, r: number) => discs.some((d) => Math.abs(d.x - x) < d.r + r && Math.abs(d.z - z) < d.r + r && Math.hypot(d.x - x, d.z - z) < d.r + r);
  return { ...hooks, treeless: (x: number, z: number) => !!hooks.treeless?.(x, z) || hit(x, z, 0.5), covered: (x: number, z: number, r: number) => !!hooks.covered?.(x, z, r) || hit(x, z, r) };
}
