import type { Any, Engine } from './api.ts';

export type Stage = 'begin' | 'shadow' | 'opaque' | 'hdr' | 'late';

export interface FrameHook {
  stage: Stage;
  enc: Any;
  device: Any;
  width: number; height: number;
  generation: number;
  frame: Any;
  view: Float32Array; proj: Float32Array; viewProj: Float32Array; invViewProj: Float32Array;
  steady: Float32Array; previous: Float32Array;
  jitter: [number, number];
  cut: boolean;
  color: Any; colorTexture: Any;
  depth: Any; depthTexture: Any;
  gbuf: (Any | null)[]; gbufTextures: (Any | null)[];
  motion: Any | null; motionTexture: Any | null;
  shadow: ShadowView | null;
  flush(): void;
}

export interface ShadowView {
  index: number;
  viewProj: Float32Array;
  view: Any;
  size: number;
  near: number; far: number;
  minCaster: number;
  texel: number;
}

export interface Lighting {
  sun: number[];
  light: number[];
  ambient: number[];
  exposure: Any;
  readExposure(): Promise<number[]>;
  cascades: Any; cascadesView: Any;
  views: ShadowView[];
  redrawShadows(): void;
  gbufWGSL: string; commonWGSL: string;
  uniforms: Any;
}

export interface HookedEngine extends Engine {
  hook(stage: Stage, fn: (h: FrameHook) => void): () => void;
  lighting: Lighting;
  screen(): Any;
  format: string;
}

export const hooked = (e: Engine) => e as HookedEngine;
