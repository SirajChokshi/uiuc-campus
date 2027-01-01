import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { FireBurst, FirePatch, FireSpec, FireStats, Fuel, PatchShape, RGB, SmokeBurst } from './api.ts';
import type { Lamps } from '../driving/lamps.ts';
import type { PlumeLight } from '../rendering/lightpop/plume-light.ts';
import type { FuelLook } from './fuels.ts';

export interface LivePatch {
  spec: FirePatch;
  shape: PatchShape;
  x: number; y: number; z: number;
  rx: number; ry: number; rz: number;
  bx: number; by: number; bz: number;
  ox: number; oy: number; oz: number;
  width: number; length: number;
  caught: number;
  heat: number;
  height: number;
  smoke: number;
  seed: number;
}

export interface LiveFire {
  id: number;
  spec: FireSpec;
  fuel: Fuel;
  look: FuelLook;
  patches: LivePatch[];
  x: number; y: number; z: number;
  radius: number;
  height: number;
  heat: number;
  spread: number;
  smoke: number;
  steam: number;
  douse: number;
  soot: number;
  surge: number;
  flicker: number;
  puff: number;
  vx: number; vy: number; vz: number;
  floor: number;
  ceiling: number;
  age: number;
  dist: number;
  lod: number;
  seen: boolean;
  shown: boolean;
  ending: boolean;
  out: number;
  prewarm: boolean;
  seed: number;
  tint: RGB | null;
  clear: number;
}

export interface FireWorld {
  ctx: Ctx;
  quality: Quality;
  density: number;
  range: number;
  time: number;
  cam: V3;
  sun: V3;
  night: number;
  rain: number;
  indoors: boolean;
  wind: { x: number; z: number };
  fires: readonly LiveFire[];
  root: THREE.Object3D;
  softDepth: boolean;
  uniforms: FireUniforms;
  noise: THREE.Texture;
  lamp: THREE.PointLight | null;
  lamps: Lamps | null;
  plumes: PlumeLight | null;
  rand: () => number;
  floorAt(x: number, y: number, z: number): number;
  stats: FireStats;
}

type N = any;

export interface FireUniforms {
  time: N;
  glow: N;
  shade: N;
  night: N;
  sun: N;
  lights: { at: N; color: N }[];
}

export interface FireLayer {
  meshes?: THREE.Mesh[];
  join?(layers: readonly FireLayer[]): void;
  textures?: THREE.Texture[];
  prepare?(w: FireWorld): void | Promise<void>;
  blank?(mesh: THREE.Mesh): void;
  step(dt: number, w: FireWorld): void;
  sync(w: FireWorld): void;
  burst?(at: V3, o: FireBurst, w: FireWorld): void;
  puff?(at: V3, o: SmokeBurst, w: FireWorld): void;
  drivesLamp?: boolean;
  holds?(id: number): boolean;
  sweep?(): void;
  clear(): void;
}

export interface FireLayerModule { createLayer(w: FireWorld): FireLayer; order?: number }
