import type { Node, Object3D } from 'three/webgpu';
import type { RAPIER } from '../../core/physics.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { Polygon, Road, XZ } from '../../core/data.ts';

export type GroundDressing = (g: { color: Node; at: Node }) => Node;

export type RoadMarkKind = 'patch' | 'cover' | 'grate' | 'hole' | 'deck' | 'rail' | 'apron';
export interface RoadMark { kind: RoadMarkKind; x: number; y: number; z: number; dx: number; dz: number; hw: number; hl: number }

export interface ParkingStall { x: number; z: number; yaw: number; width: number; length: number; areaId: string }
export interface Breakable {
  readonly id: string; readonly kind: string;
  readonly material: 'metal' | 'wood' | 'plastic' | 'stone';
  readonly mass: number;
  readonly post: boolean;
  readonly x: number; readonly y: number; readonly z: number;
  readonly down: boolean;
  readonly withheld?: boolean;
  readonly body: RAPIER.RigidBody | null;
  readonly panel?: boolean;
  readonly key?: string;
}

export interface Strike {
  vx: number; vz: number;
  vehicle?: Vehicle;
  side?: number;
  managed?: boolean;
}

export interface Breakables {
  auto: boolean;
  debris: number;
  of(c: RAPIER.Collider): Breakable | undefined;
  near(x: number, z: number, r: number): Breakable[];
  knock(b: Breakable, s: Strike): boolean;
  restore(b: Breakable): void;
  withhold?(b: Breakable): (() => void) | null;
  find?(key: string): Breakable | undefined;
  viewOf?(b: Breakable): Object3D | null;
  meets?: ((found: readonly Breakable[], vehicle: Vehicle) => void) | null;
  lend?(o: Lent): { prop: Breakable; withdraw(): void };
}

export interface Lent extends Pick<Breakable, 'id' | 'kind' | 'material' | 'mass' | 'post' | 'x' | 'y' | 'z'> {
  yaw: number;
  collider: RAPIER.Collider;
  hull: { x: number; y: number; z: number; w: number; h: number; d: number };
  take(): { view: Object3D; restore(): void } | null;
}

export interface PropBroken { prop: Breakable; vehicle?: Vehicle;   vx: number; vz: number; speed: number }

export interface PropAnchor { readonly kind: 'seat' | 'use' | 'view' | 'water'; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly prop: string }
export interface StreetProp { id: string; kind: string; x: number; y: number; z: number; yaw: number; inferred: boolean; radius?: number; height?: number }

export interface Footprint { kind: string; id: string; x: number; z: number; yaw: number; w: number; d: number }

 
export interface AlleyFurniture {
  readonly fences: readonly (readonly XZ[])[];
  readonly taken: readonly { x: number; z: number; yaw: number; w: number; d: number }[];
  readonly bins?: readonly { x: number; z: number; yaw: number; w: number; d: number }[];
}

export interface GroundPatch {
  readonly id: string;
  readonly polygon: Polygon;
  readonly clear: boolean;
  readonly trees?: boolean;
  readonly felled?: boolean;
  readonly poured?: boolean;
}

export interface GroundCut {
  readonly id: string;
  readonly site: string;
  readonly kind: 'pit' | 'stairs' | 'ramp';
  readonly polygon: XZ[];
  readonly y: number;
  readonly top: number;
  readonly build: 'engine' | 'model' | 'floor';
  readonly owner?: string;
}
export interface GroundCuts {
  readonly list: readonly GroundCut[];
  at(x: number, z: number): { cut: GroundCut; y: number } | undefined;
  clears(x: number, z: number, margin?: number): boolean;
}

export interface Structure {
  readonly polygon: Polygon;
  readonly lo: number;
  readonly hi: number;
}

export interface TreeGrates {
  spot(x: number, z: number, trunk: number): { y: number; yaw: number } | null;
  claim(): void;
  has(x: number, z: number): boolean;
}

export interface Driveway {
  readonly points: readonly XZ[];
  readonly half: number;
  readonly left: number; readonly right: number;
  readonly minor: boolean;
  readonly deck?: readonly number[];
}
export interface Carriageways {
  readonly ways: readonly Driveway[];
  readonly junctions: readonly { readonly ring: readonly XZ[]; readonly minor: boolean; readonly deck?: number }[];
}

export interface Walkways {
  blocks(x: number, z: number, ux: number, uz: number, hu: number, hv: number): boolean;
}

export interface RailClearance {
  readonly margin: number;
  near(x: number, z: number, r: number): boolean;
  clear(x: number, z: number, r?: number, height?: number, y?: number): boolean;
  clearBox(x: number, z: number, yaw: number, width: number, length: number, height?: number, y?: number): boolean;
  aside(x: number, z: number, r?: number, o?: { height?: number; y?: number; reach?: number; fits?: (x: number, z: number) => boolean }): XZ | null;
}

export interface WorldService {
  treeless?(x: number, z: number): boolean;
  groundY(x: number, z: number, nearY?: number): number;
  surfaceAt(x: number, z: number, nearY?: number): string;
  walkways?: Walkways;
  concreteRoadAt?(x: number, z: number, nearY?: number): boolean;
  roadMarksNear?(x: number, z: number, r: number): RoadMark[];
  carriageways?(): Carriageways;
  channelAt?(x: number, z: number, nearY?: number): { readonly level: number; readonly depth: number; readonly still: boolean; readonly pool: boolean } | null;
  route(from: XZ, to: XZ, mode: 'drive' | 'walk'): XZ[];
  streetName(x: number, z: number): string | undefined;
  signal(node: string, road: Road): 'green' | 'yellow' | 'red' | 'none';
  walkSignal?(node: string, road: Road): 'walk' | 'flash' | 'stop' | 'none';
  scramble?(node: string, road: Road): number | null;
  control?(node: string, road: Road): { kind: 'none' | 'stop' | 'signal'; stopDistance: number };
  parkingStalls?(x: number, z: number, r: number): ParkingStall[];
  gridStalls?(x: number, z: number, r: number): ParkingStall[];
  dressGround?(dress: GroundDressing): void;
  readonly patches?: readonly GroundPatch[];
  alleys?(): AlleyFurniture;
  lendBins?(): void;
  readonly cuts?: GroundCuts;
  sunk?: (x: number, z: number) => number;
  readonly structures?: readonly Structure[];
  readonly grates?: TreeGrates;
  readonly railClearance?: RailClearance;
  polesNear?(x: number, z: number, r: number): { x: number; z: number }[];
  propsNear?(x: number, z: number, r: number): StreetProp[];
  footprintsNear?(x: number, z: number, r: number): Footprint[];
  anchorsNear?(x: number, z: number, r: number, kind?: PropAnchor['kind']): PropAnchor[];
  breakables?: Breakables;
}

declare module '../../core/types.ts' {
  interface Services { world: WorldService; }
  interface GameEvents {
    'world:prop-broken': PropBroken;
  }
}
