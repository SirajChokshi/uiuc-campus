
import { Hooks } from '../core/hillclimb/walkin-hooks.ts';
import type { Enclosed } from '../core/enclosure-view.ts';
import type { Counts } from '../core/hillclimb/walkin-street-host.ts';
import { outlook } from '../core/outlook.ts';

interface Car { position: { x: number; y: number; z: number } }
export interface Frame {
  sight?: { traffic(): boolean; walls?: { occ?: { enclosed?: Enclosed } }; ctx?: { camera: { matrixWorld: { elements: number[] } }; services: { vehicles?: { all: readonly Car[] } } } };
}
const NEARBY = 400;

export function bridge(F: Frame, cars: Counts, keep: () => boolean): (() => void) | null {
  const sight = F.sight, ctx = sight?.ctx;
  if (!sight || typeof sight.traffic !== 'function' || !ctx) return null;
  const hooks = new Hooks();
  hooks.wrap(sight, 'traffic', (was) => () => {
    const all = ctx.services.vehicles?.all;
    if (!all) return was();
    const e = ctx.camera.matrixWorld.elements;
    for (let i = 0; i < all.length; i++) {
      const p = all[i].position, dx = p.x - e[12], dz = p.z - e[14];
      if (dx * dx + dz * dz > NEARBY * NEARBY || dx * e[8] + dz * e[10] > 8) continue;
      if (!cars(p.x, p.y, p.z, all[i])) continue;
      if (!outlook.thin || !keep()) return was();
      outlook.thin = false;
      try { return was(); } finally { outlook.thin = true; }
    }
    return false;
  });
  return () => hooks.off();
}
