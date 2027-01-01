import type { Object3D } from 'three/webgpu';
import type { Polygon, XZ } from '../../core/data.ts';
import type { DrawnGenders, Gender } from '../characters/api.ts';
import type { SurveyGrid, SurveyItem } from '../interiors/api.ts';

export type Anchor =
  | { type: 'shop'; id: string; name: string; at: XZ; level?: number; trade?: string }
  | { type: 'rite'; id: string; name: string; act: string; text: string; at?: XZ };

export interface AnchorPlace {
  level: number;
  floor: string;
  roomId: string;
  room: string;
  near: XZ;
  y?: number;
  spot?: { at: XZ; y: number; yaw: number; look: XZ; radius: number; from?: string[]; fore?: boolean; host?: { at: XZ; yaw: number; room: string } };
  elsewhere?: boolean;
  absent?: boolean;
  authored?: boolean;
  fallback?: boolean;
}

export interface Guidance {
  at: XZ; y: number;
  here: boolean;
  arrived: boolean;
  floor: string;
  path: XZ[];
  pending?: boolean;
  through?: string;
  headroom?: number;
}

export interface FloorLeg {
  at: XZ;
  level: number | null;
  way?: { kind: 'exit' | 'stairs' | 'elevator' | 'ramp' | 'door'; up?: boolean };
  path: XZ[];
  pending?: boolean;
  reading?: boolean;
}

export interface Dweller {   id?: number; role: string; room: string; kind: string; x: number; z: number; moving: boolean; anim: string; outfit: string; gender?: Gender;   genderRole?: string }

export type HomeUse = 'living' | 'bedroom' | 'kitchen' | 'lounge' | 'study' | 'laundry' | 'corridor';
export interface HomePost { at: XZ; yaw: number; look: XZ; kind: string }
export type Resident = { who: string; room: number; gender?: Gender; role?: string } & (
  | { seat: number;   eats?: boolean }
  | { post: number; does: 'stay' | 'roam' | 'chat';   group?: number });
export interface HomeFloor {
  seats: { at: XZ; yaw: number; room: number; item: number }[];
  busy(use: HomeUse, hour: number): number;
}
export interface Residence {
  home: string; key: string; y: number; height: number;
  name?: string;
  grid: SurveyGrid;
  items: SurveyItem[];
  rooms: { id: string; name: string; use: HomeUse | null; polygon: Polygon; area: number; posts: HomePost[] }[];
  drawn?(): Object3D | null;
  kept?(i: number): XZ[];
  plan(hour: number, floor: HomeFloor, taken: ReadonlySet<number>): Resident[];
}

export interface Residences {
  here(): Residence | null;
  ahead: Generator<Residence | void, void>;
  quiet(): boolean;
}

export interface IndoorLifeService {
  house?(homes: Residences): void;
  readonly active: boolean;
  readonly preparing?: boolean;
  expect?(a: Anchor): { here: boolean; floor: string } | null;
  locate(a: Anchor): AnchorPlace | null;
  present(place: AnchorPlace): boolean;
  guide(place: AnchorPlace): Guidance | null;
  legTo?(to: XZ, level?: number | null, slot?: string): FloorLeg | null;
  ground?(x: number, z: number): number | null;
  readonly seated: boolean;
   
  drawnGenders?(ped: object): DrawnGenders | null;
  dwellers(): Dweller[];
  seats(near?: XZ, r?: number): { at: XZ; yaw: number; label: string; room: string }[];
}

declare module '../../core/types.ts' {
  interface Services { indoorlife: IndoorLifeService; }
}
