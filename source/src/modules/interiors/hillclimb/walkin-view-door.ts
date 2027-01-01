
import type * as THREE from 'three/webgpu';
import type { Polygon } from '../../../core/data.ts';
export type Any = any;

export type RGB = [number, number, number];
export type Eye = 'outside' | 'inside';
export type Side = 'inside' | 'outside' | 'both' | 'twice' | 'none';

export interface Opening {
  x: number; y: number; z: number;
  nx: number; nz: number;
  hw: number; hh: number;
  deep?: number; cut?: number; show?: number; gain?: number;
  mask?: Uint8Array;
  lining?: RGB | null;
  clip?: number;
   
  glass?: number;
  pane?: boolean | 'auto';
  dressed?: boolean;
}

export interface Backing { x: number; z: number; nx: number; nz: number; a0: number; a1: number; s0: number; s1: number; y0: number; y1: number; light: RGB; wall: RGB; fill: boolean }

export interface Carve {
  building: string;
  rooms?: { polygon: Polygon; y: number; height: number }[];
  floorY?: number; height?: number;
  shells?: string[];
}

export interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry }
export interface Slab { x: number; y: number; z: number; ux: number; uz: number; w: number; h: number; half: number }

export interface ViewSpec {
  interior: THREE.Object3D | THREE.Object3D[];
  openings: Opening[];
  eye?: 'auto' | Eye | ((x: number, y: number, z: number) => Eye);
  before?(x: number, y: number, z: number): void;
  split?: boolean | { outside?: boolean; inside?: boolean };
  side?(o: THREE.Object3D, root: THREE.Object3D, clear: boolean): Side | undefined;
  trim?(items: Item[], clear: boolean): void;
  waits?(o: THREE.Object3D): boolean;
  keep?: Slab[];
  holds?(x: number, y: number, z: number): boolean;
  backing?: RGB | Backing | null;
  gain?: number;
  streetGain?: number;
  fade?: number;
  street?: 'keep' | 'auto';
  shadows?: boolean;
  carve?: Carve | null | false;
  occupy?: true | object | null;
  insideFade?: number;
  metering?: number;
}

export type ViewState = 'waiting' | 'drawing' | 'failed' | 'replaced' | 'closed';
export interface DoorView {
  spec: ViewSpec;
  readonly eye: Eye;
  readonly cover: readonly [number, number, number, number] | null;
  readonly state?: ViewState;
  onEnd?(fn: (why: ViewState) => void): unknown;
  close(): void;
}

export interface Hold { ready: Promise<boolean>; hurry(): void; release(): void; readonly left?: number }

export interface DoorShell {
  readonly usable?: boolean;
  readonly state: { collision: boolean; scenery: boolean; asked: boolean };
  also?(keys: readonly string[]): void;
  scenery(off: boolean | null, o?: { keepShadows?: boolean }): void;
  release(playerInside?: boolean): void;
}

export interface Door {
  readonly usable: boolean;
  readonly why?: 'starting' | 'disabled' | 'unavailable' | null;
  whenUsable?(): Promise<boolean>;
  readonly state: 'off' | 'idle' | 'preparing' | 'ready' | 'drawing';
  readonly view?: DoorView | null;
  prepare(o?: { hurry?: boolean; targets?: boolean }): Hold;
  room?(): Any;
  show(spec: ViewSpec): DoorView;
  shell(id: string | string[], o?: { keys?: string[] }): DoorShell | null;
  carve?(c: Carve): Promise<void>;
  face?(o: Opening, reach?: number): Promise<number | null>;
}

export const drawing = (D: Door, v: DoorView) => (v.state ? v.state === 'drawing' : D.state === 'drawing');
