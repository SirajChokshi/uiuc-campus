import type { WorldData } from '../../../../core/data.ts';
import type { Geo } from '../../../../core/geo.ts';
import type { NatureService } from '../../../nature/api.ts';
import type { Palette } from './albedo.ts';
import { Atlas } from './atlas.ts';
import { Bounce } from './bounce.ts';
import { Canopy, Trees } from './canopy.ts';
import { City } from './city.ts';
import { Floors } from './floors.ts';
import { CELL, PAD, SPAN, WIDE } from './grid.ts';
import { Surfaces } from './surfaces.ts';
import { Visibility } from './visibility.ts';

const STRAY = 18, LOST = 100;
const GRID = CELL * 4;
const BUDGET = 1.5, HURRY = 4;
const TURNED = Math.cos((1.2 * Math.PI) / 180);

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Gatherer {
  low: Float32Array; high: Float32Array; up: Float32Array;
  gather(L: readonly number[], later?: boolean): Generator<Step, void, boolean>;
}
export interface Filler { fill(L: readonly number[], atlas: Atlas, vis: Visibility, axes: Float64Array, now: boolean): Generator<void, void, unknown> }
type Step = void | 'wait';
export type MakeGatherer = (city: City, surf: Surfaces, canopy: Canopy) => Gatherer | Filler;

export class Field {
  readonly atlas = new Atlas(5);
  readonly axes = new Float64Array(6);
  x = NaN; z = NaN;
  readonly sun = [0, 0, 0];
  private city: City;
  private vis: Visibility;
  private surf: Surfaces;
  private bounce: Bounce | Gatherer | Filler;
  private floors = new Floors();
  private job: Generator<Step, void, boolean> | null = null;
  private rushing = false;
  private intact = false;
  private growth = '';
  private canopy = new Canopy();
  private trees: Trees;
  private nature: () => NatureService | undefined;

  constructor(geo: Geo, data: Pick<WorldData, 'areas' | 'roads' | 'props'>, pal: Palette, nature: () => NatureService | undefined) {
    this.city = new City(geo); this.vis = new Visibility(this.city, this.canopy);
    this.surf = new Surfaces(data, pal); this.bounce = new Bounce(this.city, this.surf, this.canopy);
    this.trees = new Trees(data.props ?? []); this.nature = nature;
  }

  gatherWith(make: MakeGatherer) { this.bounce = make(this.city, this.surf, this.canopy); }

  private growthNow() { const n = this.nature(); return n?.treesNear ? `nature:${n.season}` : 'props'; }

  private *bake(x: number, z: number, L: number[] | null) {
    const x0 = x - SPAN / 2, z0 = z - SPAN / 2, nature = this.nature();
    this.intact = false;
    if (this.growthNow() !== this.growth) { this.growth = this.growthNow(); this.vis.forget(); }
    yield* this.city.build(x0 - PAD * CELL, z0 - PAD * CELL);
    yield* this.canopy.plant(this.city, this.trees.near(nature, x, z, WIDE * CELL * 0.72));
    yield* this.vis.solve();
    yield* this.atlas.pack(0, this.vis.shade);
    yield* this.atlas.pack(1, this.vis.rise);
    yield* this.surf.paint(this.city);
    if (L) yield* this.gather(L); else yield* this.lay(null);
    this.show(x0, z0);
    this.x = x; this.z = z; this.intact = true;
    for (let c = 0; c < 3; c++) this.sun[c] = L ? L[c] : 0;
  }

  private *gather(L: number[]) {
    const B = this.bounce;
    if ('fill' in B) { yield* B.fill(L, this.atlas, this.vis, this.floors.axes, this.rushing); return; }
    yield* B.gather(L, !this.rushing);
    yield* this.atlas.pack(2, B.low);
    yield* this.atlas.pack(3, B.high);
    yield* this.lay('up' in B ? B.up : B.high);
  }

  private *lay(high: Float32Array | null) {
    yield* this.floors.bake(this.vis.shade, this.vis.rise, high);
    yield* this.atlas.pack(4, this.floors.map);
  }

  private show(x0: number, z0: number) {
    this.atlas.show(x0, z0);
    this.axes.set(this.floors.axes);
  }

  private *turn(L: number[]) {
    yield* this.gather(L);
    this.show(this.x - SPAN / 2, this.z - SPAN / 2);
    for (let c = 0; c < 3; c++) this.sun[c] = L[c];
  }

  follow(cx: number, cz: number, L: number[] | null, now: boolean, hurry = false) {
    const off = Number.isNaN(this.x) ? Infinity : Math.max(Math.abs(cx - this.x), Math.abs(cz - this.z));
    const x = Math.round(cx / GRID) * GRID, z = Math.round(cz / GRID) * GRID;
    const stale = !!L && dot(L, this.sun) < TURNED;
    const changed = () => off > STRAY || this.growth !== this.growthNow();
    if (now || off > LOST) {
      if (changed() || (stale && !this.intact)) this.finish(this.bake(x, z, L && [...L]));
      else if (stale && L) this.finish(this.turn([...L]));
      return;
    }
    if (!this.job) {
      if (changed() || (stale && !this.intact)) this.job = this.bake(x, z, L && [...L]);
      else if (stale && L) this.job = this.turn([...L]);
      else return;
    }
    const end = performance.now() + (hurry || off > STRAY * 2.5 ? HURRY : BUDGET);
    while (performance.now() < end) {
      const r = this.job.next();
      if (r.done) { this.job = null; break; }
      if (r.value === 'wait') break;
    }
  }

  private finish(job: Generator<Step, void, boolean>) {
    this.rushing = true;
    while (!job.next(true).done) {   }
    this.rushing = false;
    this.job = null;
  }
}
