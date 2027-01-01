
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import type { HidingEngine } from './hide.ts';

export type N = Any;
export const GL_API = 1;

export const PASS = { opaque: 0, cutout: 1, blend: 2, shadow: 3, shadowCut: 4 } as const;
export const FLAG = { twoSided: 1, noCast: 2, unlit: 4, clamp: 8, shadowCut: 16, fade: 32, wind: 64, displace: 128, allChannels: 256 } as const;
export const SLOT = { color: 0, normal: 1, orm: 2, emissive: 3 } as const;
export const SLOT_NAMES = ['color', 'normal', 'orm', 'emissive'] as const;
export const HIDE = { shown: 0, shadowOnly: 1, off: 2 } as const;


export interface GlConfig {
  tier: string;
  lod: number;
  minPx: number;
  far: number;
  geoMB: number; texMB: number;
  texEdge: number;
  aniso: number;
  texTop: number;
  slots: [boolean, boolean, boolean, boolean];
  shadows: boolean;
  drop: string[];
  loader: Record<string, string>;
  more: Record<string, Any>;
}


export interface GlMaterial {
  id: number;
  layer: string; local: number;
  src: Any;
  family: number; flags: number;
  param: number;
  color: [number, number, number, number];
  rough: number; metal: number; cutoff: number;
  emissive: [number, number, number];
  uv: [number, number];
  tex: [number, number, number, number];
  wants: [boolean, boolean, boolean, boolean];
  kind: GlKind;
}

export interface GlKind {
  variant: number;
  pass?: number;
  skip?: boolean;
  casts: boolean;
  pad: number;
  instanced?: boolean;
  texEdge?: number;
}

export interface GlTextures {
  arrays: { texture: THREE.Texture; edge: number; layers: number; srgb: boolean }[];
  edge(ref: number): number;
  sample(ref: N, uv: N, o?: { dx?: N; dy?: N; clamp?: N; level?: N }): N;
  add(edge: number, mips: Uint8Array[], srgb?: boolean): number;
  remove(ref: number): void;
}

export interface GlTable {
  width: number;
  texture: THREE.DataTexture;
  spare: number;
  data: Float32Array;
  load(id: N, k: number): N;
  touch(id?: number): void;
  flush?(): void;
  side?(who: 'shade' | 'light'): GlSide | null;
}

export interface GlSide {
  at: number; stride: number;
  data: Float32Array;
  load(i: N): N;
  touch(from?: number, n?: number): void;
}


export interface GlDraw { pass: number; variant: number; instanced: boolean; packed?: boolean }

export interface GlVertex {
  draw: GlDraw;
  shadow: boolean;
  id: N; extra: N;
  pos: N; n: N; uv: N; col: N;
  local: N; origin: N; height: N;
  tint: N;
  rawUv: N;
  row(k: number): N;
}

export interface GlFragment {
  draw: GlDraw;
  id: N; extra: N;
  pos: N; n: N; uv: N; rawUv: N; col: N;
  dx: N; dy: N;
  front: N;
  row(k: number): N;
  tex(k: number, uv?: N): N;
  has(k: number): N;
}

export interface GlSurface {
  albedo: N; alpha: N; rough: N; metal: N; ao: N; emissive: N;
  n: N;
  cutoff: N;
  glass: N; foliage: N; wet: N; sun: N;
  more: Record<string, N>;
  color: N;
}

export interface GlShade {
  layers?(layers: Any[]): void;
  classify?(m: GlMaterial, kind: GlKind): void;
  extraTexels?: number;
  side?: number;
  extraRows?: number;
  open?(): void;
  wants?(m: Any, k: number, layer: Any): boolean;
  pack?(m: GlMaterial, out: Float32Array, at: number): void;
  shadowMask?(f: GlFragment): N;
  convert?(m: GlMaterial, v: GlCpuVertex): void;
  vertex?(v: GlVertex): void;
  surface?(f: GlFragment, s: GlSurface): void;
  packed?: boolean;
  material?(draw: GlDraw, make: () => THREE.Material): THREE.Material | null;
}

export interface GlCpuVertex {
  x: number; y: number; z: number; nx: number; ny: number; nz: number; u: number; v: number;
  r: number; g: number; b: number; a: number;
  extra: number;
  id: number;
}

export interface GlLight {
  side?: number;
  material?(draw: GlDraw, f: GlFragment, s: GlSurface, base: () => THREE.MeshStandardNodeMaterial): THREE.Material;
  surface?(f: GlFragment, s: GlSurface): void;
  vertex?(v: GlVertex): void;
  shadowView?(view: GlView): boolean | void;
  gameShadows?: boolean;
  changed?(lo: number[], hi: number[]): void;
}


export const VERTEX_BYTES = 32;
export const CLUSTER = 12;
export const C = { x: 0, y: 1, z: 2, r: 3, first: 4, count: 5, pass: 6, near: 7, far: 8, gx: 9, gz: 10, variant: 11 } as const;

export interface GlPiece {
  id: number;
  layer: string;
  model: number;
  near: number; far: number;
  verts: ArrayBuffer; nVerts: number;
  index: Uint32Array;
  clusters: Float32Array; nClusters: number;
  hidden: Uint8Array; casts: Uint8Array; material: Uint32Array;
  inst: Float32Array; instU: Uint32Array; nInst: number;
  instModel: Uint32Array;
  instHidden: Uint8Array;
  lo: [number, number, number]; hi: [number, number, number];
  shared: GlPiece | null;
  user: Any;
}

export interface GlModel {
  id: number;
  levels: GlPiece[];
  center: [number, number, number]; radius: number;
  near: number; far: number;
  height: number;
  user: Any;
}

export interface GlStore {
  pieces: Map<number, GlPiece>;
  models: Map<number, GlModel>;
  version: number;
  watch(f: (p: GlPiece, added: boolean) => void): () => void;
  geometry(p: GlPiece): { verts: ArrayBuffer; index: Uint32Array } | null;
  carved: GlCarve | null;
}

export interface GlCarve {
  x0: number; z0: number; cell: number; w: number; h: number;
  data: Float32Array;
  near(x: number, z: number, r: number): boolean;
  clears(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): boolean;
}

export interface GlView {
  kind: 'main' | 'shadow' | 'other';
  index: number;
  camera: THREE.Camera;
  planes: Float32Array;
  eye: Float32Array;
  lod: number;
  minK: number; minRadius: number;
  far: number;
  carve: GlCarve | null;
}

export interface GlSubmit {
  add(p: GlPiece): void;
  drop(p: GlPiece): void;
  changed(p: GlPiece, what: 'clusters' | 'instances', from: number, n: number): void;
  prepare(view: GlView): void;
  stats(): { draws: number; tris: number; shadowTris?: number; geoMB?: number; [k: string]: Any };
  restore?(p: GlPiece): { verts: ArrayBuffer; index: Uint32Array };
  dispose(): void;
}

export interface GlKit {
  geometry(verts: ArrayBuffer, instances?: Float32Array, pack?: GlPiece): THREE.BufferGeometry;
  putInstance(out: Float32Array, slot: number, p: GlPiece, i: number, model: GlModel): void;
  mesh(g: THREE.BufferGeometry, draw: GlDraw): THREE.Mesh;
  free(mesh: THREE.Mesh, keep?: string[]): void;
}


export interface GlFrame {
  t: number; dt: number; n: number;
  eye: Float32Array; car: Float32Array;
  width: number; height: number;
  u: { eye: N; time: N };
}

export interface GlCore {
  ctx: Ctx;
  config: GlConfig;
  query: URLSearchParams;
  renderer: THREE.WebGPURenderer;
  gl: WebGL2RenderingContext;
  root: THREE.Group;
  meshes: THREE.Group;
  world: Any;
  layers: Any[];
  app: Any;
  get(path: string): Promise<Response>;
  module(path: string): Promise<Any>;
  frame: GlFrame;
  materials: GlMaterial[];
  bases: Record<string, number>;
  table: GlTable;
  textures: GlTextures;
  store: GlStore;
  kit: GlKit;
  submit: GlSubmit;
  inputs(draw: GlDraw): { pos: N; n: N; uv: N; tint: N; id: N; extra: N };
  material(draw: GlDraw): THREE.Material;
  casters(camera: THREE.Camera, draw: () => void, o?: { minRadius?: number; lod?: number }): void;
  carve(v: { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array } | null): void;
  rebuild(): void;
  shared: Record<string, Any>;
  fail(e: unknown): void;
}

export interface GlEngine extends HidingEngine {
  gl: GlCore;
  dispose(): void;
}

type Maybe<T> = T | Promise<T>;

export interface GlExtension {
  name: string;
  order?: number;
  choose?(ctx: Ctx, wanted: boolean): boolean;
  config?(cfg: GlConfig, ctx: Ctx): void;
  prepare?(gl: GlCore): Maybe<void>;
  shade?(gl: GlCore): Maybe<GlShade>;
  light?(gl: GlCore): Maybe<GlLight>;
  cull?(gl: GlCore, fallback: () => GlSubmit): GlSubmit;
  ready?(gl: GlCore, engine: GlEngine): Maybe<void>;
  start?(gl: GlCore): Maybe<void>;
  frame?(gl: GlCore): void;
  failed?(ctx: Ctx, e: unknown, where: 'boot' | 'frame'): boolean | void;
  dispose?(gl: GlCore): void;
}

export const extensions: GlExtension[] = [];
export function extend(e: GlExtension) { extensions.push(e); extensions.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); }
export const glState: { engine: GlEngine | null } = { engine: null };
