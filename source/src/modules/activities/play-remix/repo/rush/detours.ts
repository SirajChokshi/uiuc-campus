import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { driveFrom } from '../../../njobs/oneway.ts';
import type { Brief, Place, Setting } from '../contract.ts';

export interface Detour { place: Place;   extra: number }
type Ask = { like: readonly Setting[]; avoid?: XZ[]; along?: [number, number] };

const homes = new WeakMap<object, (p: XZ) => number>();

export function detours(b: Brief, a: XZ) {
  const z = b.lot.at, g = b.sites.graph('legal'), k = b.atlas.scale;
  const out = driveFrom(g, a, dist(a, z) * 2 + 1500);
  let home = homes.get(b.lot);
  if (!home) homes.set(b.lot, (home = driveFrom(g, z, 5000)));
  const back = home, D = out(z);
  const cost = (p: XZ) => {
    const m = out(p) + back(p) - D;
    return Number.isFinite(m) ? Math.max(0, m) : (dist(a, p) + dist(p, z) - dist(a, z)) * 1.3;
  };
  return (want: number, lo: number, hi: number, o: Ask): Detour | null => {
    const tried = [...(o.avoid ?? [])];
    let best: Detour | null = null, low = Infinity;
    for (let i = 0; i < 8; i++) {
      const p = b.atlas.detour(a, z, b.rng, { lo: i < 5 ? Math.max(0, lo * 0.5) : 0, hi: hi * 0.8, like: o.like, avoid: tried, along: o.along ?? [0.15, 0.85] });
      if (!p) continue;
      tried.push(p.lane);
      const extra = cost(p.lane), miss = Math.abs(extra - want * k) + (extra < lo * k || extra > hi * k ? 1000 : 0);
      if (miss < low) { low = miss; best = { place: p, extra }; }
      if (miss < 60 * k) break;
    }
    return best;
  };
}
