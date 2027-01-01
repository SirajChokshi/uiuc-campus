
import type { Footprint, GroundCuts, ParkingStall, PropAnchor, RailClearance, RoadMark, StreetProp, Walkways, WorldService } from '../modules/world/api.ts';
import { decode } from './ground-codec.ts';
import { TILE } from './ground-fix.ts';
import { join, type Joined } from './ground-join.ts';
import { BakedLanes } from './ground-lanes.ts';
import { BakedSurface } from './ground-surface.ts';
import { BakedTables } from './ground-tables.ts';

export const GROUND_VERSION = 2;
export const COMMON = 'all', MARKS = 'all/marks', REGION = 1024;
export interface GroundMeta { v: number; quality: string; regions: number }

export const NAMES = ['groundY', 'surfaceAt', 'concreteRoadAt', 'channelAt', 'walkways', 'roadMarksNear', 'carriageways',
  'parkingStalls', 'gridStalls', 'cuts', 'railClearance', 'polesNear', 'propsNear', 'footprintsNear', 'anchorsNear'] as const;
export type GroundQueries = Pick<WorldService, (typeof NAMES)[number]>;

export class Ground implements GroundQueries {
  readonly surface: BakedSurface;
  readonly tables: BakedTables;
  readonly meta: GroundMeta;
  readonly walkways?: Walkways;
  readonly cuts?: GroundCuts;
  readonly railClearance: RailClearance;
  readonly channelAt?: WorldService['channelAt'];

  constructor(j: Joined, meta: GroundMeta) {
    const S = (this.surface = new BakedSurface(j)), T = (this.tables = new BakedTables(j.all, S.t));
    this.meta = meta;
    this.railClearance = T.rails;
    if (j.all.cols.lanes.length) this.walkways = new BakedLanes(j.all.cols.lanes);
    if (S.cuts) this.cuts = S.cuts;
    if (S.water) this.channelAt = (x, z, y) => S.channelAt(x, z, y);
    for (const k of NAMES) { const f = this[k]; if (typeof f === 'function') (this as Record<string, unknown>)[k] = f.bind(this); }
  }
  get bytes() { return this.surface.bytes + this.tables.bytes + ((this.walkways as BakedLanes | undefined)?.bytes ?? 0); }

  readonly floorAt = (x: number, z: number) => this.surface.floorAt(x, z);

  groundY(x: number, z: number, y?: number) { return this.surface.groundY(x, z, y); }
  surfaceAt(x: number, z: number, y?: number) { return this.surface.surfaceAt(x, z, y); }
  concreteRoadAt(x: number, z: number, y?: number) { return this.surface.concreteRoadAt(x, z, y); }
  roadMarksNear(x: number, z: number, r: number): RoadMark[] { return this.tables.roadMarksNear(x, z, r); }
  carriageways() { return this.tables.carriageways(); }
  streetName(x: number, z: number) { return this.tables.streetName(x, z); }
  parkingStalls(x: number, z: number, r: number): ParkingStall[] { return this.tables.stalls('stalls', x, z, r); }
  gridStalls(x: number, z: number, r: number): ParkingStall[] { return this.tables.stalls('grid', x, z, r); }
  polesNear(x: number, z: number, r: number) { return this.tables.polesNear(x, z, r); }
  propsNear(x: number, z: number, r: number): StreetProp[] { return this.tables.propsNear(x, z, r); }
  footprintsNear(x: number, z: number, r: number): Footprint[] { return this.tables.footprintsNear(x, z, r); }
  anchorsNear(x: number, z: number, r: number, kind?: PropAnchor['kind']): PropAnchor[] { return this.tables.anchorsNear(x, z, r, kind); }
}

export function groundKeys(meta: GroundMeta | undefined, keys: string[]): string[] | null {
  const rest = keys.filter((k) => k !== COMMON).sort();
  return meta && keys.includes(COMMON) && rest.length === meta.regions ? [COMMON, ...rest] : null;
}

export function groundOf(meta: GroundMeta, cells: (ArrayBuffer | Uint8Array)[]): Ground {
  const [all, ...parts] = cells.map((c) => decode(c instanceof Uint8Array ? c : new Uint8Array(c)));
  return new Ground(join(all, parts), meta);
}

export function unpackGround(buf: ArrayBuffer): Ground {
  const n = new DataView(buf).getUint32(0, true), b = new Uint8Array(buf);
  const { meta, sizes } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as { meta: GroundMeta; sizes: number[] };
  if (meta.v !== GROUND_VERSION) throw new Error(`ground pack version ${meta.v}`);
  let at = 4 + n;
  return groundOf(meta, sizes.map((k) => b.subarray(at, (at += k))));
}
