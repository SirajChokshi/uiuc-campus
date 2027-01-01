import type * as THREE from 'three/webgpu';
import type { Polygon } from '../../core/data.ts';
import type { V3 } from '../../core/physics.ts';

export type Weather = 'clear' | 'cloudy' | 'overcast' | 'rain' | 'storm' | 'fog' | 'snow';

type Float = THREE.UniformNode<'float', number>;
type Vec3 = THREE.UniformNode<'vec3', THREE.Vector3>;

export interface EnvUniforms {
  night: Float;
  wetness: Float;
  snow: Float;
  rain: Float;
  indoors: Float;
  sunDirection: Vec3;
  lightColor: Vec3;
  ambientColor: Vec3;
  fogColor: Vec3;
  wind: Vec3;
}

export interface RoomLight {
  readonly grid: { readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number };
  readonly origin: readonly [number, number, number];
  readonly yaw: number;
  readonly floorY: number;
  space(k: number): number;
  read(k: number, out: Float32Array): void;
  readonly fixtures: readonly { x: number; y: number; z: number; power: number; lit(): number }[];
  readonly home?: boolean;
  stamp?(): number;
}

export interface EnvDaylight {
  readonly level: number;
  readonly color: THREE.Color;
  readonly uniform: Vec3;
}

export interface WindowView {
  rooms: Polygon[];
  bottom: number; top: number;
  near?: Omit<WindowView, 'near'>[];
}

type ShadeNode = any;

export interface CharacterShade {
  mat: THREE.MeshStandardNodeMaterial;
  key: string;
  base: ShadeNode;
  carry?(turn: (d: ShadeNode) => ShadeNode): void;
  finish(base: ShadeNode): void;
}

export interface CharacterShading {
  dress(geo: THREE.BufferGeometry, src: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, head: THREE.Vector3, micro: () => THREE.Texture): void;
  close(): Promise<void>;
  shade(geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial): CharacterShade | null;
}

export interface EnvService {
  characterShading?: CharacterShading;
  readonly homeLamps?: HomeLamps;
  openHomeLamps?(): HomeLamps;
  time: number;
  timeScale: number;
  readonly weather: Weather;
  readonly night: number;
  readonly wetness: number;
  readonly sunDirection: THREE.Vector3;
  readonly sunThrough?: number;
  readonly lightDirection?: THREE.Vector3;
  setTime(hours: number): void;
  setWeather(w: Weather, instant?: boolean): void;
  setIndoors(indoors: boolean): void;
  showWindowView?(view: WindowView | null, strength?: number): number;
  addLamp(at: V3, color?: THREE.ColorRepresentation, intensity?: number, range?: number, down?: boolean): () => void;
  dimLamp?(lamp: () => void, share: number): void;
  fixedLamps?(): FixedLamps;

  settleLighting?(ms?: number): Promise<void>;

  readonly uniforms?: EnvUniforms;
  readonly snow?: number;
  readonly rain?: number;
  readonly indoors?: boolean;
  shareRoomLight?(owner: object, light: RoomLight | null): void;
  readonly daylight?: EnvDaylight;
  readonly wind?: THREE.Vector3;
  sheltered?(x: number, y: number, z: number): boolean;
  autoWeather?: boolean;
  keepLampsOn?(meshes: readonly THREE.Object3D[], lamps: (() => void)[]): () => void;
}

declare module '../../core/types.ts' {
  interface Services { env: EnvService; }
  interface GameEvents {
    'env:weather': { weather: Weather };
    'env:hour': { hour: number };
    'env:lightning': { x: number; y: number; z: number; distance: number };
  }
}

export interface FixedLamp { x: number; y: number; z: number; range: number; r: number; g: number; b: number; knee: number }

export interface FixedLampUse {
  weight: ShadeNode;
  each(shine: (at: ShadeNode, color: ShadeNode) => void): void;
}

export interface FixedLamps {
  level(): number;
  revision(): number;
  around(toward: V3, r: number, each: (l: FixedLamp) => void): void;
  falloff(d2: number, range: number, knee: number): number;
  replace(use: (model: object) => FixedLampUse | null): void;
}

export interface HomeLamp {
  home: string;
  x: number; y: number; z: number; range: number;
  kind: 'down' | 'wall' | 'post';
  dir: [number, number, number];
  out: [number, number];
  cone: number;
  height: number;
  soft: number; peak: number; spill: number;
  ease: number; haze: number;
  gain(dx: number, dy: number, dz: number): number;
}

export interface HomeLamps {
  rev: number;
  list: HomeLamp[];
  at(x: number, y: number, z: number): HomeLamp | undefined;
  put(l: Omit<HomeLamp, 'gain'>): HomeLamp;
}
