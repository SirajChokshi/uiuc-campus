import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Carve } from '../carve.ts';
import type { Fitting } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';

export type Wide = Carve & { wide?: RegExp; authored?: boolean };
type Attrs = [string, THREE.BufferAttribute][];
type Draw = (ctx: Ctx, C: Carve) => () => void;

export const lower: {
  of?: (spec: HeroSpec, F: Fitting, own: (spec: HeroSpec, F: Fitting) => Carve | null) => Carve | null;
  join?: (ctx: Ctx, C: Carve, draw: Draw) => () => void;
  bare?: (spec: HeroSpec) => Fitting | undefined;
  occupy?: (ctx: Ctx, C: Carve) => (() => void) | null;
  eye?: (c: object, inside: boolean) => void;
  visit?: (spec: HeroSpec, C: Carve | null) => () => void;
  unweave?: (g: THREE.BufferGeometry) => { buf: THREE.InterleavedBuffer; attrs: Attrs } | null;
  refill?: (g: THREE.BufferGeometry, attrs: Attrs) => void;
  reweave?: (g: THREE.BufferGeometry, attrs: Attrs, data: number[][], n: number) => void;
} = {};
