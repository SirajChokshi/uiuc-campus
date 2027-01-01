
import { EVERY, type Cell, type Intrusion } from '../../core/intrusion.ts';
import { RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { HeroSpec } from './hero-spec.ts';
import { exteriorFor } from './hillclimb/walkin-shells-door.ts';
import { openGround, OutdoorSolids, SolidRooms, stairsIn, waysOf, wellsIn } from './intrusion-solids.ts';

interface Standing { spec: HeroSpec; colliders: readonly RAPIER.Collider[] }

export class KeptClear<H extends Standing> {
  private ctx: Ctx;
  private G: Intrusion;
  private hero: () => H | null | undefined;
  private others: () => Iterable<H> | undefined;
  private cells: (h: H) => Cell[];
  private of: H | null = null;
  private solids: OutdoorSolids | null = null;
  private off: (() => void) | null = null;
  private wait = 0;

  constructor(ctx: Ctx, G: Intrusion, hero: () => H | null | undefined, others: () => Iterable<H> | undefined, cells: (h: H) => Cell[]) {
    this.ctx = ctx; this.G = G; this.hero = hero; this.others = others; this.cells = cells;
  }

  private now(): H | null {
    const h = this.hero();
    if (h) return h;
    const parked = (q: H | null) => !!q && (q as { parked?: boolean }).parked === true;
    if (parked(this.of)) return this.of;
    const l = this.others();
    if (l) for (const q of l) if (parked(q)) return q;
    return null;
  }

  sync() {
    const h = this.now();
    if (h === this.of) return;
    this.off?.(); this.off = null; this.solids?.give(); this.solids = null; this.of = h;
    if (!h) return;
    try {
      const cells = this.cells(h);
      if (!cells.length) return;
      const wells = wellsIn(h.spec, cells), { ways, hosts } = waysOf(h.spec, wells), ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
      for (const id of exteriorFor(this.ctx, h.spec.b)?.tags ?? []) hosts.add(id);
      const below = (x: number, top: number, z: number, depth: number) => {
        ray.origin.x = x; ray.origin.y = top; ray.origin.z = z;
        let best = Infinity;
        for (const c of h.colliders) {
          if (!c.isValid() || !c.isEnabled()) continue;
          const k = c.castRayAndGetNormal(ray, depth, true);
          if (k && Math.abs(k.normal.y) > 0.5 && k.timeOfImpact < best) best = k.timeOfImpact;
        }
        return best < Infinity ? top - best : undefined;
      };
      const floor = (x: number, y: number, z: number, up: number) => {
        const low = below(x, y + 0.3, z, 2.3);
        if (low !== undefined) return low;
        for (let t = 0.6; t <= Math.max(1, up) + 0.3; t += 0.4) {
          const f = below(x, y + t, z, 0.6);
          if (f !== undefined) return f;
        }
        return undefined;
      };
      const R = new SolidRooms(cells, ways, floor, wells, stairsIn(h.spec)), S = (this.solids = new OutdoorSolids(this.ctx.physics, R, hosts, () => h.colliders));
      S.sweep(true);
      const off = this.G.join('solids', () => S.sweep()), ground = openGround(this.ctx.physics, R);
      this.off = () => { off(); ground(); };
    } catch (e) { console.warn('[interiors] could not clear the rooms', e); }
  }

  tick(dt: number) {
    this.sync();
    if (!this.solids || this.G.now || (this.wait -= dt) > 0) return;
    this.wait = EVERY;
    this.solids.sweep();
  }
}
