import type * as THREE from 'three/webgpu';
import type { WorldData } from './data.ts';
import type { Events } from './events.ts';
import type { Input } from './input.ts';
import type { Interactions } from './interactions.ts';
import type { Physics } from './physics.ts';
import type { Geo } from './geo.ts';
import type { GameState } from './state.ts';
import type { Chunks } from './chunks.ts';
import type { Assets } from './assets.ts';

export interface Services {}
export interface GameEvents {
  'game:ready': {};
  'game:pause': { paused: boolean };
}

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Config {
  quality: Quality;
  autoQuality?: boolean;
  params: URLSearchParams;
  capture: boolean;
  seed: number;
}

export interface Ctx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  canvas: HTMLCanvasElement;
  ui: HTMLElement;
  config: Config;
  data: WorldData;
  geo: Geo;
  chunks: Chunks;
  assets: Assets;
  physics: Physics;
  input: Input;
  events: Events;
  interactions: Interactions;
  state: GameState;
  services: Services;
  time: number;
  render: () => void;
  asset(path: string): string;
  rng(name: string): () => number;
}

export type WaitFor = (...modules: string[]) => Promise<void>;

export interface GameModule {
  name: string;
  order: number;
  optIn?: boolean;
  after?: string[];
  init(ctx: Ctx, waitFor: WaitFor): void | Promise<void>;
  start?(ctx: Ctx): void | Promise<void>;
  update?(dt: number, ctx: Ctx): void;
  lateUpdate?(dt: number, ctx: Ctx): void;
}

export const defineModule = (m: GameModule) => m;
