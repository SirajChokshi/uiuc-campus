import type { Bounds, Building, XZ } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import type { Out } from '../build-roads.ts';
import type { Street } from '../layout.ts';
import type { MeshData } from '../mesh.ts';
import type { Barrier, Item, Span } from '../props.ts';
import type { Kit } from './kit.ts';
import type { LayerDef } from './layer.ts';
import type { InfraPlan } from './plan.ts';

export interface InfraInput {
  quality: Quality;
  only?: string[];
  buildings: SiteBuilding[];
  drawn: number[];
  roofs?: Float32Array;
  lost?: number[];
}

export interface SiteBuilding { id: string; name?: string; kind: string; polygon: XZ[][]; baseY: number; height: number; entrances: Building['entrances']; parts?: Building['parts']; roof?: Building['roof']; landmark?: string }

export interface Part {
  name: string;
  layers?: LayerDef[];
  plan(p: InfraPlan): void;
}

export interface Sink {
  lod: number;
  quality: Quality;
  big: Kit;
  mid: Kit;
  flat: Kit;
  world: Out;
  fine(x: number, z: number): Kit;
  readonly near: boolean;
  own(name: string): Kit;
  put(proto: string, x: number, y: number, z: number, yaw: number, scale?: number, k?: number): void;
}

export type Draw = (o: Sink) => void;

export interface Proto { reach: number; shadow?: boolean;   build(k: Kit): void }

export interface Takeover {
  deck: Set<Street>;
  fill: Set<Street>;
  track: Set<Street>;
  crossing: Set<Street>;
  span: Set<Span>;
  hidden: Set<Item | Barrier>;
  cleared: Set<Item | Barrier>;
}

export type Body =
  | { type: 'box'; x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; kind: string }
  | { type: 'post'; x: number; y: number; z: number; r: number; h: number; kind: string }
  | { type: 'mesh'; x: number; z: number; make: () => { pos: number[]; idx: number[] }; walk: boolean; kind: string };

export interface Light { x: number; y: number; z: number; color?: number; power?: number; range?: number; down?: boolean }
export interface Placed { x: number; y: number; z: number; yaw: number }

export interface Batch { data: MeshData; cast: [number, number] }
export interface InfraData {
  solid: Batch | null;
  apart?: Batch[];
  fine: MeshData[];
  own: Record<string, MeshData>;
  copies: Record<string, Float32Array>;
  protos: Record<string, MeshData>;
  protosInfo: Record<string, { reach: number; shadow: boolean }>;
}

export interface Job { part: string; x: number; z: number; b?: Bounds; apart?: string; draw: Draw }
