import type * as THREE from 'three/webgpu';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Anim } from '../api.ts';

interface V3 { x: number; y: number; z: number }

export interface RagdollStart {
  velocity: V3;
  spin?: V3;
  style?: 'dive' | 'flung' | 'trip' | 'drop' | 'slump';
  blow?: { at: V3; dv: V3 };
  from?: { aboard?: THREE.Object3D | null; body?: THREE.Object3D | null; anim?: Anim; at?: V3; yaw?: number };
  most?: number; least?: number;
  brake?: number;
  ignore?: Vehicle | null; ignoreFor?: number; cars?: boolean;
  gate?: RagdollGate;
  avoid?: { car: Vehicle; ax: number; az: number; ox: number; oz: number; half: number; push: number; seconds: number };
  cross?: { x: number; z: number; dx: number; dz: number; near: number; far: number; top: number; g: number };
  level?: { dx: number; dz: number; tilt: number; over: number; twist?: number };
  underground?: boolean; floor?: number;
}

export interface RagdollGate { car: Vehicle; fore: number; top: number; side: number; y: number; deck: number; roof: number; clear: number; pace: number; vel: V3; spin: V3; slow?: number }

export interface RagdollHit { speed: number; against: 'ground' | 'wall' | 'car'; first: boolean; x: number; y: number; z: number }

export interface RagdollRise { x: number; y: number; z: number; yaw: number; clip: Anim; seconds: number; lying: 'back' | 'front' | 'left' | 'right';   speed?: number }

export interface Ragdoll {
  readonly active: boolean;
  readonly settled: boolean;
  readonly landed: boolean;
  readonly time: number;
  readonly centre: Readonly<V3>;
  readonly ground: number;
  readonly velocity: Readonly<V3>;
  readonly slide: number;
  readonly hit: Readonly<RagdollHit> | null;
  watch(carrier: THREE.Object3D | null): void;
  start(o: RagdollStart): boolean;
  step(dt: number): void;
  lead(x: number, z: number, vx: number, vz: number, k: number): void;
  shift(dx: number, dz: number): void;
  push(x: number, y: number, z: number): void;
  rise(at?: V3, hurry?: boolean): RagdollRise | null;
  getUp(r: RagdollRise, seconds?: number): number;
  release(seconds?: number): void;
}
