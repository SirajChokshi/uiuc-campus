import type * as THREE from 'three/webgpu';
import type { Stacked } from './gen/fit-stack-mark.ts';
import type { HeroExitSite, HeroSiteFields } from './hero-site.ts';
import type { InnerDoorSpec } from './int-interiors/inner-doors.ts';
import type { Building, Entrance, Floor, Interior, Opening, Polygon, Room, XZ } from '../../core/data.ts';
import type { BuildingLooks, Space } from './looks/spec.ts';
import type { ElevatorStopSpec } from './int-interiors/elevator-ride.ts';
import type { InteriorsUnitHook, InteriorsWalkInHook } from '../homes/api.ts';

export interface InsideState { building: Building; interior: Interior; level: number; room: Room | null }

export interface InteriorsEntrance extends Entrance {
  doorY?: number;
  level?: number;
  doorReach?: number;
}

export type FurnitureItem = NonNullable<Room['furniture']>[number];

export interface InteriorRoom extends Room {
  unit?: string;
  tenant?: string;
  home?: string;
  number?: string;
  use?: string;
  capacity?: number;
  ceilingMaterial?: string;
  finish?: string;
  furnishingSet?: string;
  furnishings?: { item: string; count?: number }[];
  space?: Space; spaceOf?: string;
}
export interface InteriorOpening extends Opening { between?: string[] }
export interface InteriorFloor extends Floor {
  rooms: InteriorRoom[];
  openings: InteriorOpening[];
  basement?: boolean;
  under?: string[];
  stack?: Stacked;
}
export interface InteriorLayout extends Interior {
  floors: InteriorFloor[];
  finishes?: Record<string, { floor?: string; wall?: string; wallColor?: string; ceiling?: string }>;
  looks?: BuildingLooks;
}

export interface RoomBox { center: XZ; yaw: number; width: number; depth: number }
export interface RoomDoor { at: XZ;   yaw: number; width: number; height: number; kind: Opening['kind']; to: string | null }
export interface RoomWall { a: XZ; b: XZ;   yaw: number; exterior: boolean }
export interface Spot { at: XZ; y: number; yaw: number }

export interface RoomInfo {
  room: InteriorRoom;
  kind: string;
  area: number;
  floorY: number;
  height: number;
  box: RoomBox;
  readonly openness?: RoomOpenness;
  spot: Spot;
  doors: RoomDoor[];
  windows: RoomDoor[];
  walls: RoomWall[];
  furniture: FurnitureItem[];
  group: THREE.Group;
}

export interface SurveyItem { kind: string; src?: string; at: XZ;   y: number; yaw: number; size: [number, number, number]; room: number; seat: boolean; solid: boolean;
  seats?: [number, number, number, number][];
  parts?: [number, number, number, number, number][]; }
export interface SurveyGrid { origin: XZ; yaw: number; cell: number; w: number; h: number;   room: ArrayLike<number>;   block: ArrayLike<number>;   reach: ArrayLike<number> }
export interface FloorSurvey {
  readonly grid: SurveyGrid;
  level?: { readonly grid: SurveyGrid; out(p: XZ): XZ };
  items(): SurveyItem[];
  walls?(): [XZ, XZ][];
  people: { at: XZ; yaw: number; role: 'staff' | 'guest' | 'sit'; room: number }[];
  ways: { kind: 'exit' | 'stairs' | 'elevator' | 'ramp' | 'door'; at: XZ; radius: number; land: XZ; up?: boolean; down?: boolean;   stops?: number[] }[];
  reached(room: number): boolean;
  kindOf(room: InteriorRoom): string;
  floorName(level: number): string;
  dismissCrowd(): void;
}

export interface AuthoredPlace extends Spot { level: number;   part?: string; room?: string }
export interface AuthoredWay extends AuthoredPlace { kind: 'exit' | 'stairs' | 'elevator' | 'ramp' | 'door'; label: string; radius: number; walk?: boolean;   faint?: boolean; to?: AuthoredPlace; beyond?: boolean;   covers?(x: number, z: number, pad?: number): boolean }
export interface AuthoredOnward { at: XZ; level: number; to: XZ; floor: number; label: string; rooms: string[]; one: boolean }
export interface AuthoredSurvey {
  id: string;
  name: string;
  readonly inside: boolean;
  partial: boolean;
  tenant: boolean;
  layout: InteriorLayout;
  readonly source: InteriorLayout | null;
  ready(): Promise<void>;
  entry: AuthoredPlace;
  levels: { level: number; y: number; height: number; name: string;   low: number }[];
  rooms: { room: InteriorRoom; kind: string; level: number; y: number; height: number; area: number; spot: Spot; source: string }[];
  roomAt?(level: number, at: XZ, y?: number): string | null;
  marks: (AuthoredPlace & {   id?: string; kind: string; label: string; roomId: string; target: string; radius?: number; look?: XZ; faced: boolean })[];
  ways: AuthoredWay[];
  seats: AuthoredPlace[];
  people: (AuthoredPlace & { anim: string; outfit: string })[];
  items(): (AuthoredPlace & { asset: string; kinds: string; size: [number, number, number]; use?: XZ; businesses?: string[] })[];
  loaded?(p: { level: number; at: XZ; part?: string; room?: string; roomId?: string }): boolean;
  back(): { at: XZ; radius: number; label: string; to: AuthoredPlace }[];
  solid(): { meshes: { v: Float32Array; i: Uint32Array }[]; boxes: { c: [number, number, number]; s: [number, number, number]; yaw: number }[] } | null;
  onward?(layout: InteriorLayout): AuthoredOnward[];
  kindOf(room: InteriorRoom): string;
  floorName(level: number): string;
}

export interface FloorInfo {
  survey?: FloorSurvey;
  level: number;
  floorY: number;
  sunk?: number;
  height: number;
  rooms: RoomInfo[];
  group: THREE.Group;
}

export type LayoutEditor = (interior: Interior, building: Building) => Interior | void;

export interface HeroPlace { at: XZ | [number, number, number]; y?: number; yaw?: number; level?: number }
export interface HeroLightmap {
  map?: string; vertex?: boolean; nodes: string[]; texcoord?: number; colorSpace?: 'srgb' | 'linear'; scale?: number;
  content?: 'lamps';
  daylight?: { map?: string; attribute?: string; scale?: number };
}

export interface HeroInteriorSpec extends HeroSiteFields {
  buildingId: string;
  interiorId?: string;
  origin: [number, number, number];
  scope?: 'full' | 'partial';
  lift?: number;
  spawn?: HeroPlace;
  levels: { level: number; y: number; height?: number; name?: string; node?: string; outline?: Polygon;   sees?: number[]; sunken?: boolean; sealed?: boolean }[];
  rooms?: { id: string; sourceId?: string; name?: string;   tenant?: string; kind: string; level: number; polygon: Polygon; spot?: HeroPlace; y?: number; height?: number; floorMaterial?: string;   sealed?: false }[];
  exits?: (HeroPlace & HeroExitSite & { id?: string; name?: string; main?: boolean; width?: number; height?: number; inside?: HeroPlace; outside?: HeroPlace })[];
  links?: (HeroPlace & {   buildingId?: string; id?: string; kind?: 'stairs' | 'elevator' | 'ramp' | 'door'; mode?: 'walk' | 'teleport' | 'leave' | 'connect'; from?: number; to?: number; arrive?: HeroPlace; label?: string })[];
  elevators?: ElevatorStopSpec[];
  lights?: (HeroPlace & { roomId?: string; type?: string; color?: string;   intensity?: number; range?: number; realtime?: boolean; part?: string })[];
  interactions?: (HeroPlace & { id?: string; kind: string; label?: string; roomId?: string;   target?: string; businessId?: string; radius?: number;   look?: XZ; part?: string })[];
  people?: (HeroPlace & { anim?: string; outfit?: string; occupation?: string; shirt?: string; part?: string })[];
  materials?: Record<string, string | { asset: string; tile?: number | [number, number]; color?: string }>;
  furniture?: (HeroPlace & { asset: string; scale?: number; solid?: boolean; shadow?: boolean; part?: string })[];
  furnitureShadows?: boolean | { minSize: number };
  lightmaps?: HeroLightmap[];
  lightmapsLod?: Record<string, HeroLightmap[]>;
  parts?: { id?: string; map: string; levels: number[]; release_bytes?: number; lightmaps?: (Omit<HeroLightmap, 'nodes'> & { nodes?: string[] })[]; mapLod?: Record<string, string>; lightmapsLod?: Record<string, HeroLightmap[]>;
    wing?: string; rooms?: string[]; sees?: string[]; cost?: { draws: number; triangles: number; textureMB?: number }; together?: string; core?: boolean; outline?: XZ[] | Polygon }[];
  mainCost?: { draws: number; triangles: number; textureMB?: number };
   
  windows?: (HeroPlace & { roomId?: string; width?: number; height?: number })[];
  look?: { environment?: number; exposure?: number; normalize?: boolean; daylightGain?: number; lampsGain?: number };
  innerDoors?: InnerDoorSpec[];
  views?: { name: string; cam: [number, number, number]; look: [number, number, number]; fov?: number }[];
}

export interface HeroGrade {
  id: string;
  kind: string; room: string;
  level: number;
  sealed: boolean;
  bias: number;
  authored: boolean;
  adapt?: number;
  scale: number;
  light?: HeroLight;
}

export interface HeroLight {
  sky: number;
  fill: number;
}

export interface HeroInteriorInfo {
  id: string;
  buildingId: string;
  partial: boolean;
  origin: [number, number, number];
  active: boolean;
  object: THREE.Object3D | null;
}

export interface AuthoredSite {
  id: string;
  buildingId: string;
  name?: string;
  tenant: boolean;
  joined: string[];
  owners?: string[];
  doors: (InteriorsEntrance & { step?: XZ })[];
}

type Point3 = { x: number; y: number; z: number };

export interface LocalSpace {
  roomId: string;
  kind: string;
  width: number;
  run: number;
  yaw: number;
  floorY: number;
  ceiling: number;
  wall: number;
}

export interface RoomOpenness {
  width: number;
  run: number;
  widest: number;
  ceiling: number;
}

export interface ClearanceFilter {
  radius?: number;
  furniture?: boolean;
  above?: number;
  leaves?: boolean;
}

export interface OpenSpace {
  left: number; right: number; ahead: number; behind: number;
  box: RoomBox;
  floorY: number;
  top: number;
}

export interface InteriorClearance {
  at(x: number, z: number): LocalSpace | null;
  onStair?(x: number, y: number, z: number): LocalSpace | null;
  room(roomId: string): RoomOpenness | null;
  cast(from: Point3, dir: Point3, max: number, filter?: ClearanceFilter): number;
  around(x: number, z: number, opts?: { yaw?: number; max?: number; height?: number; filter?: ClearanceFilter }): OpenSpace | null;
  crossesWall(from: Point3, to: Point3): boolean;
}

export interface InteriorsService extends Required<InteriorsUnitHook>, Required<InteriorsWalkInHook> {
  readonly authoredSurvey?: AuthoredSurvey | null;
  readonly stairCrossings?: Readonly<{ count: number; on: boolean }>;
  readonly heroGrade?: HeroGrade | null;
  readonly roomGrade?: { readonly bias: number; readonly adapt: number } | null;
  readonly heroInteriors?: readonly HeroInteriorInfo[];
  readonly inside: InsideState | null;
  canEnter(buildingId: string): boolean;
  layout(buildingId: string): Promise<Interior>;
  enter(buildingId: string, opts?: { level?: number; at?: [number, number]; yaw?: number }): Promise<void>;
  exit(): Promise<void>;

  readonly floor: FloorInfo | null;
  customize(buildingId: string, edit: LayoutEditor): () => void;
  replaceUnit(buildingId: string, level: number, unitOrRoom: string, rooms: InteriorRoom[], openings?: Opening[]): () => void;
  findUnit(buildingId: string, id: string): Promise<{ level: number; unit: string; rooms: InteriorRoom[] } | null>;
  room(roomId: string): RoomInfo | null;
  unitRooms(unit: string): RoomInfo[];
  setFurniture(roomId: string, items: FurnitureItem[] | null): void;
  createFurniture(kind: string, size?: [number, number, number]): THREE.Object3D;
  readonly furnitureKinds: readonly string[];
  goTo(level: number, at?: XZ, yaw?: number): Promise<void>;
  freeSpot(at?: XZ, roomId?: string): Spot | null;
  readonly clearance?: InteriorClearance | null;
  waysIn?(buildingId: string, any?: boolean): Entrance[] | undefined;
  authoredSites?(): AuthoredSite[];
  offeredDoors?(buildingId: string): Entrance[] | undefined;
}

declare module '../../core/types.ts' {
  interface Services { interiors: InteriorsService; }
  interface GameEvents {
    'interior:enter': InsideState;
    'interior:exit': { building: Building };
    'interior:room': InsideState;
    'interior:floor': InsideState & { floor: FloorInfo };
    'interior:unload': InsideState & { floor: FloorInfo };
  }
}
