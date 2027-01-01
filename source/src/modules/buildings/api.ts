import type { Mesh } from 'three/webgpu';
import type { Drawn } from '../../core/portal-doors.ts';
import type { Building, Entrance, XZ } from '../../core/data.ts';

export interface Frontage { center: XZ; yaw: number; width: number }

export interface Doorstep { at: XZ; yaw: number }

export interface GroundFloor {
  top: number;
  marked: boolean;
  sill?: number;
  ledge?: number;
  porch?: number;
  eave?: number;
}

export interface DoorSill { at: XZ; y: number; face: XZ; width: number }
export interface WallPatch { s0: number; s1: number; y0: number; y1: number }
export interface SignWall { s0: number; s1: number; top: number; panes: WallPatch[];   solid: WallPatch[] }

export type Cladding = 'brick' | 'stone' | 'concrete' | 'render' | 'boards' | 'panels' | 'trim' | 'none';

export interface ShellWindows {
  floorH: number;
  width: number; height: number; sill: number;
  side: number; below: number; above: number;
  continuous: boolean;
  glazed: boolean;
  garage: boolean;
  band: number;
}

export interface ShellGlazing {
  floorH: number; width: number; height: number; sill: number;
  whole: boolean;
  continuous: boolean;
  group: number;
  cols: number; rows: number;
  frame: number; bar: number;
}

export interface BuildingShell {
  vertices: Float32Array;
  stride: number;
  index: ArrayLike<number>;
  start: number;
  end: number;
  signs: { vertices: ArrayLike<number>; index: ArrayLike<number>; start: number; end: number }[];
  shown(): boolean;
  cladding(vertex: number): Cladding;
  windows(vertex: number): ShellWindows | null | undefined;
  glazing?(vertex: number): ShellGlazing | null;
}

export interface WallUse { s0: number; s1: number; y0: number; y1: number; out: number; kind: 'window' | 'door' | 'bay' | 'solid' | 'trim' }
export interface WallFace {
  at: XZ; dir: XZ; normal: XZ; length: number;
  top: number; clear: number; front: boolean; street: boolean;
  plinth: number;
  use: WallUse[];
}

export interface GarageStall {
  x: number; y: number; z: number;
  yaw: number;
  width: number; length: number;
}
export interface GarageBay { at: XZ; dir: XZ; width: number; depth: number }
export interface GarageFloor {
  id: string;
  building: string;
  at: XZ; dir: XZ; o0: number; o1: number; s0: number; s1: number;
  top: number; floor: number;
  bays: readonly GarageBay[];
  stalls: readonly GarageStall[];
}

export interface DrawnLeaves { at: XZ; yaw: number; width: number; y: number; leaf: string }

export interface BuildingsService {
  setHidden(id: string, hidden: boolean): void;
  setCovered?(id: string, covered: boolean): void;
  claim(id: string): void;
  entrances(b: Building): Building['entrances'];
  drawsDoor?(id: string, e: NonNullable<Building['entrances']>[number]): boolean | undefined;
  drawnLeaves?(id: string, at: XZ, from: XZ): DrawnLeaves | null | undefined;
  isHidden?(id: string): boolean;
  hiddenShape?(id: string): { pos: Float32Array; idx: Uint32Array } | undefined;
  hiddenParts?(id: string): { mesh: Mesh; idx: ArrayLike<number> }[];
  garageFloors?(x: number, z: number, r: number): readonly GarageFloor[];
  doorSill?(id: string, e: NonNullable<Building['entrances']>[number]): DoorSill | null | undefined;
  roofHeight?(x: number, z: number): number | undefined;
  groundWalls?(id: string): WallFace[] | undefined;
  warmGroundWalls?(id: string): boolean;
  groundFloor?(id: string, at: Frontage, fronts: Frontage[], reach?: number): GroundFloor | undefined;
  signWall?(id: string, at: Frontage, fronts: Frontage[], lo: number, hi: number): SignWall | undefined;
  settleTextures?(): Promise<void>;
  textureStats?(): WallTextureStats | undefined;
  shell?(id: string): BuildingShell | undefined;
  movedDoorstep?(id: string, e: Entrance, now?: boolean): Doorstep | null | undefined;
  drawnDoor?(id: string, at: XZ, from?: XZ): Drawn | null;
  detail?(): { id: string; dist: number; level: string; want: string; why: string }[];
}

export interface WallTextureStats { budget: number; used: number; pending: number; resident: { asset: string; resolution: number }[];   near?: { asset: string; resolution: number; want: number; distance: number; state: 'ready' | 'loading' | 'failed' }[] }

declare module '../../core/types.ts' {
  interface Services { buildings: BuildingsService; }
}
