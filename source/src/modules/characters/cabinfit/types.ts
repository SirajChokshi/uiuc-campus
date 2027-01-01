import type * as THREE from 'three/webgpu';

type P3 = readonly [number, number, number];

export interface DepthGrid { u0: number; v0: number; step: number; nu: number; nv: number; d: Float32Array;
  smooth?: boolean }

export interface SteeringWheel { at: P3; axis: P3; r: number }

export interface CabinSpace {
  driver: boolean;
  index: number;
  top: DepthGrid;
  bottom: DepthGrid;
  left: DepthGrid; right: DepthGrid;
  front: DepthGrid; back: DepthGrid;
  open: boolean;
  belt: number;
  floor: number;
  reach: number; knee: number;
  cushion?: number;
  spare?: CabinSpace;
  lining?: DepthGrid;
  rest?: number;
  backrest?: DepthGrid;
  heavy?: boolean;
  legroom?: { left: DepthGrid; right: DepthGrid; front: DepthGrid };
  eye?: P3;
  wheel?: SteeringWheel;
  side: number;
}

export interface CabinHelm {
  readonly turned: number;
  range: number;
}

export interface CabinCarrier {
  readonly object: THREE.Object3D;
  readonly handling?: { readonly accel: number; readonly lateral: number; readonly airborne: boolean };
}

export interface CabinHold {
  space: CabinSpace | null;
  toBody: THREE.Matrix4;
  steer: number;
  helm?: CabinHelm;
  carrier?: CabinCarrier;
  mirror?: boolean;
  wait: boolean;
}

export type SeatFinder = (body: THREE.Object3D, known: CabinHold | null) => CabinHold | null;

export interface SeatSoon {
  space: CabinSpace;
  holder: THREE.Object3D;
  hero: boolean;
  close: boolean;
  rough?: boolean;
  was?: CabinSpace;
}

export type SeatPrep = (soon: SeatSoon) => void;
