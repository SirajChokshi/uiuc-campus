import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import type { Eye, Opening } from './door-geom.ts';
import type { Side, View } from './door-view.ts';


export interface DoorFrame {
  view: View;
  eye: Eye;
  inlight: Any;
  env: Any;
  split: boolean;
  mask: boolean;
  onto: GPUTextureView | null;
  movers: ((root: THREE.Object3D) => boolean) | null;
  shared: ((root: THREE.Object3D) => boolean) | null;
  cover: { view: GPUTextureView; texture: GPUTexture; width: number; height: number } | null;
  canvas: GPUTextureView | null;
}

export interface DoorHooks {
  begin?(f: DoorFrame): void;
  around?(f: DoorFrame, draw: () => void): void;
  end?(f: DoorFrame): boolean | void;
  opaque?(f: DoorFrame, h: Any): void;
  hdr?(f: DoorFrame, h: Any): void;
  over?(f: DoorFrame, p: OverPass): void;
}

export interface OverPass {
  encoder: GPUCommandEncoder;
  color: GPUTextureView[];
  formats: GPUTextureFormat[];
  kept: GPUTextureView;
  uniforms: GPUBuffer;
  atlas: GPUTextureView;
  rect: [number, number, number, number];
  width: number; height: number;
}

export interface TargetHold { ready: Promise<boolean>; hurry?(): void; release(): void }

export const doorExt: {
  targets: ((o: { hurry?: boolean; [k: string]: Any }) => TargetHold) | null;
  side: ((root: THREE.Object3D, view: View) => Side | undefined) | null;
  hooks: DoorHooks[];
  wgsl: ((common: string) => string) | null;
  binds: (() => { binding: number; resource: Any }[]) | null;
  opening: ((o: Opening, index: number, eye: Eye, view: View) => Opening | null) | null;
  core: { keeper: Any; views: Any } | null;
} = { targets: null, side: null, hooks: [], wgsl: null, binds: null, opening: null, core: null };
