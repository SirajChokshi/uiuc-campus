import type * as THREE from 'three/webgpu';
import type { DetailRig, Part, Place } from '../../detail/bind.ts';
import type { Poser } from '../../detail/pose.ts';
import type { ExpressionState } from '../../express/driver.ts';
import type { Animator } from '../../motion.ts';
import type { Rig } from '../../rig.ts';
import type { LaneName } from './slots.ts';

export type N = any;

export interface Binding {
  D: DetailRig;
  rig: Rig;
  parts: Part[];
  skins: THREE.SkinnedMesh[];
  set: Place;
}

export interface Frame {
  D: DetailRig;
  P: Poser;
  rig: Rig;
  anim: Animator;
  state: ExpressionState;
  table: Float32Array;
  src: number;
  out: number;
  w: number;
  dt: number;
  jumped: boolean;
  hero: boolean;
}

export interface Vertex {
  p: N; n: N;
  spare: N;
  face?: N;
  baked?: boolean;
  swing?: boolean;
  slot(k: number | N): [N, N];
  bone(b: number | N): [N, N];
}

export interface Lane<B = unknown, S = unknown> {
  name: LaneName;
  attrs?: readonly string[];
  own?: boolean;
  varyings?: readonly N[];
  shared?: readonly N[];
  bodyOnly?: boolean;
  bind(b: Binding): B | null;
  state?(): S;
  pose(f: Frame, bound: B, state: S): void;
  vertex?(v: Vertex): void;
  shade?(mat: THREE.MeshStandardNodeMaterial, shared?: boolean, variant?: boolean, own?: boolean, draped?: boolean, baked?: boolean): void;
  variant?(geo: THREE.BufferGeometry): boolean;
  draped?(geo: THREE.BufferGeometry): boolean;
}
