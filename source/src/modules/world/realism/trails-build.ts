import { emptyGathered } from '../hillclimb/mem-wsub.ts';
import type { Bounds } from '../../../core/data.ts';
import type { Zone } from '../areas.ts';
import type { Street } from '../layout.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { cellKey, CHUNK } from '../util.ts';
import { buildCage } from './trails-cages.ts';
import { buildRun, styleOf } from './trails-fences.ts';
import { Sink, buildBank, buildField, type Solid } from './trails-fields.ts';
import { buildGolf } from './trails-golf.ts';
import { moundAt, moundGrid, moundHeight } from './trails-infield.ts';
import { Buf, TILE_STRIDE as T, type Geo } from './trails-mesh.ts';
import { buildWalk, ownsPath } from './trails-paths.ts';
import { Plan, planOf } from './trails-plan.ts';

export interface TrailsData { ground: Geo | null; marks: Geo | null; solid: Geo | null; wire: Geo | null }

export function prepare(M: Model) {
  if (!M.input.trails) return;
  const list = Plan.make(M, M.input.trails).mounds;
  M.relief = list.length ? (x, z) => { for (let i = 0; i < list.length; i++) { const h = moundHeight(list[i], x, z); if (h) return h; } return 0; } : undefined;
}

export function trailsRelief(M: Model) {
  return (planOf(M)?.mounds ?? []).map((m) => {
    const v: number[] = [], i: number[] = [], grid = moundGrid(16, 2), n = grid[1].length;
    for (const [a, s] of grid.flat()) {
      const x = m.x + m.dx * a - m.dz * s, z = m.z + m.dz * a + m.dx * s;
      v.push(x, M.t.at(x, z) + moundAt(a, s), z);
    }
    for (let j = 0; j < n; j++) {
      const q = (j + 1) % n;
      i.push(0, 1 + j, 1 + q);
      for (let r = 1 + n; r < v.length / 3; r += n) i.push(r - n + j, r + q, r - n + q, r - n + j, r + j, r + q);
    }
    return { x: m.x, z: m.z, v, i };
  });
}

export const takesBarrier = (M: Model, b: Barrier) => !!planOf(M)?.fences.has(b);

export function trailsSolids(M: Model): Solid[] {
  const plan = planOf(M); if (!plan) return [];
  const o = new Sink(M, 1, null); o.solids = [];
  for (const f of plan.fields) buildField(o, plan, f);
  for (const c of plan.cages) buildCage(o, c);
  return o.solids;
}

const rank = (f: Plan['fields'][number]) => (f.game === 'flag' ? -1 : f.rank);

export class TrailsCell {
  private o: Sink; private plan: Plan; private far: boolean;
  private constructor(plan: Plan, M: Model, lod: number, b: Bounds) {
    this.plan = plan; this.far = lod > 0;
    this.o = new Sink(M, plan.level < 2 ? Math.max(lod, 1) : lod, b, this.far);
    if (!this.o.lod) this.o.withTwin();
  }
  static open(M: Model, i: number, j: number, lod: number) {
    const p = planOf(M); if (!p || lod > 1) return null;
    const b = { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK };
    return new TrailsCell(p, M, lod, b);
  }

  zone(z: Zone) { return this.plan.byZone.has(z); }
  path(st: Street, s0: number, s1: number) {
    if (this.plan.level < 2) return false;
    for (const [a, b] of this.o.M.terraces.free(st, s0, s1)) buildWalk(this.o, st, a, b);
    return ownsPath(st, this.o.lod);
  }
  barrier(b: Barrier) {
    const look = this.plan.fences.get(b);
    if (this.plan.level < 2 && !look) return false;
    const st = styleOf(b, look);
    if (!st) return false;
    const ground = (x: number, z: number) => this.o.M.t.at(x, z);
    this.o.twice((o) => buildRun(o.solid, o.mute ? o.scrap : o.wire, { ...st, pts: b.pts, ground, lod: o.lod }));
    return true;
  }
  *finish(i: number, j: number, skip: Set<unknown>): Generator<void, TrailsData | undefined> {
    const o = this.o, b = o.b!, hit = (q: Bounds, pad = 0) => q.minX - pad < b.maxX && q.maxX + pad > b.minX && q.minZ - pad < b.maxZ && q.maxZ + pad > b.minZ;
    for (const k of this.plan.banks) if (hit(k.fields[0].b)) o.twice((s) => buildBank(s, k));
    for (const f of this.plan.fields.filter((q) => hit(q.b, 15)).sort((p, q) => rank(p) - rank(q))) { o.twice((s) => buildField(s, this.plan, f)); o.worldUV(); yield; }
    for (const s of this.plan.golf) if (hit(s.b)) { o.twice((q) => buildGolf(q, s)); yield; }
    for (const c of this.plan.cages) if (hit(c.b)) o.twice((q) => buildCage(q, c));
    if (this.far && this.plan.level > 1) for (const br of o.M.F.barByChunk.get(cellKey(i, j)) ?? []) if (!br.off && !skip.has(br) && this.plan.fences.has(br)) this.barrier(br);
    const marks = new Buf();
    for (const l of o.layers) marks.append(l);
    let flat: Geo | null;
    if (o.close.idx.length) {
      const c = o.close.data(new Buf(), 64)!;
      o.close.append(marks);
      flat = o.close.data()!;
      const n = c.idx.length, tiles = new Float32Array(c.tiles!.length + T), all = flat.idx.length - n;
      flat.idx.set(c.idx);
      tiles.set(c.tiles!); tiles.set([n, all, n, all, 0, 0, 0, 1e7], c.tiles!.length);
      flat.tiles = tiles;
    } else flat = marks.data();
    const d = { ground: o.ground.data(), marks: flat, solid: o.solid.data(o.twin?.solid), wire: o.wire.data() };
    emptyGathered(o);
    return d.ground || d.marks || d.solid || d.wire ? d : undefined;
  }
}
