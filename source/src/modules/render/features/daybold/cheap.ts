import type { Atlas } from '../gi/atlas.ts';
import type { Canopy } from '../gi/canopy.ts';
import type { City } from '../gi/city.ts';
import type { Filler } from '../gi/field.ts';
import { SIZE } from '../gi/grid.ts';
import type { Surfaces } from '../gi/surfaces.ts';
import type { Visibility } from '../gi/visibility.ts';
import { Coarse, STEP } from './coarse.ts';
import { Ground, Tile } from './store.ts';

export class Cheap implements Filler {
  private field: Coarse;
  private low = new Tile();
  private high = new Tile();
  private ground = new Ground();
  private x = 0; private z = 0;
  private whole = false;

  constructor(city: City, surf: Surfaces, canopy: Canopy) { this.field = new Coarse(city, surf, canopy); }

  *fill(L: readonly number[], atlas: Pick<Atlas, 'hidden'>, vis: Pick<Visibility, 'shade' | 'rise'>, axes: Float64Array, now = false): Generator<void, void, unknown> {
    const F = this.field, dst = atlas.hidden, stride = dst.length / SIZE;
    const kept = this.whole;
    this.whole = false;
    yield* F.solve(L, now);
    const all = F.fresh || !kept, di = (F.x - this.x) * STEP, dj = (F.z - this.z) * STEP;
    yield;
    this.low.fill(F.A, di, dj, all, dst, 2, stride);
    yield;
    this.high.fill(F.B, di, dj, all, dst, 3, stride);
    yield;
    this.ground.fill(F.C, vis.shade, vis.rise, di, dj, all, dst, 4, stride);
    this.x = F.x; this.z = F.z; this.whole = true;
    axes.set([1, 1, 1, 0, 0, 0]);
  }
}
