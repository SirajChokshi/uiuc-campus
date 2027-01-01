import type { XZ } from '../../../../core/data.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { START } from '../../nmission/tagrules.ts';
import type { Sites } from '../../sites.ts';

export const canPlay = (car: Vehicle | null) => !car || car.kind === 'bike' || car.kind === 'scooter';

export function waitingSpot(sites: Sites, way: Path, kitchen: XZ, k: number) {
  const fits = (p: XZ) => !sites.onRoadway(p) && !sites.blocked(p, 0.6);
  if (dist(way.sample(k).at, kitchen) >= START - 6) return k;
  let spare: number | undefined;
  for (let s = k; s < Math.min(way.length - 60, k + 120); s += 3) {
    const p = way.sample(s).at;
    if (dist(p, kitchen) < START - 4) continue;
    if (fits(p)) return s;
    spare ??= s;
  }
  return spare ?? k;
}

export const catchUp = (gap: number) => Math.max(8, Math.min(25, gap / 5 + 4));

export class Comeback {
  private wait = 0;
  private a: Actor;
  constructor(a: Actor) { this.a = a; }
  tick(dt: number, p: XZ, car: Vehicle | null) {
    const q = this.a.position, gap = dist([q.x, q.z], p);
    if (!canPlay(car) || gap < 9) return false;
    if ((this.wait -= dt) <= 0) { this.wait = 1; void this.a.walkTo([p[0], p[1]], { speed: gap > 40 ? 6 : 4.5, run: true, within: 3 }); }
    return true;
  }
}
