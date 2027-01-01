import type { XZ } from '../../../core/data.ts';
import { dist } from '../nav.ts';

interface Walker { state: string; position: { x: number; z: number }; path: unknown; goal: XZ; timer: number; fresh: boolean }
interface Leg { to: { x: number; z: number; skip: boolean } | null; here: boolean; legs: number }

export function unbunch(o: Walker, j: Leg, known: XZ) {
  if (o.state !== 'search') return;
  o.fresh = false;
  if (o.path && !j.legs && !j.to && dist(o.goal[0], o.goal[1], known[0], known[1]) < 0.5) { o.path = null; o.timer = 0; }
}

export function forsake(o: Walker, j: Leg) {
  if (j.to && !j.here && dist(o.position.x, o.position.z, j.to.x, j.to.z) > 6) j.to.skip = true;
}
