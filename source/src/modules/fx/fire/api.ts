import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';

export type RGB = readonly [number, number, number];

export type Fuel = 'vehicle' | 'fuel' | 'battery' | 'trash' | 'building' | 'wood' | 'grease' | 'gas' | 'electric' | 'hearth' | 'candle' | 'flare';

export type PatchShape = 'area' | 'seam' | 'opening' | 'jet' | 'point';

export interface FirePatch {
  at: V3;
  width: number;
  length: number;
  shape?: PatchShape;
  yaw?: number;
  slope?: number;
  out?: V3;
  catches?: number;
  height?: number;
  smoke?: number;
}

export interface FirePose { x: number; y: number; z: number; yaw: number; axes?: ArrayLike<number> }

export interface FireSpec {
  fuel: Fuel;
  pose: FirePose | ((pose: FirePose) => boolean);
  patches?: readonly FirePatch[];
  heat?: number;
  spread?: number;
  smoke?: number;
  steam?: number;
  douse?: number;
  soot?: number;
  height?: number;
  floor?: number;
  ceiling?: number;
  velocity?: V3;
  tint?: RGB;
  embers?: number;
  light?: number;
  shimmer?: number;
  clear?: number;
  lean?: V3;
  duration?: number;
  lease?: number;
  age?: number;
  seed?: number;
  owner?: object;
  linger?: number;
  priority?: number;
}

export interface Fire {
  readonly id: number;
  readonly spec: FireSpec;
  heat: number;
  spread: number;
  smoke: number | undefined;
  steam: number;
  douse: number;
  soot: number | undefined;
  clear: number;
  readonly burning: boolean;
  readonly alive: boolean;
  snap?(): void;
  keep(): void;
  reshape(patches: readonly FirePatch[]): void;
  flare(power?: number): void;
  stop(now?: boolean): void;
}

export interface FireBurst {
  fuel?: Fuel;
  radius?: number;
  dir?: V3;
  velocity?: V3;
  tint?: RGB;
  smoke?: number;
  embers?: number;
  density?: number;
  floor?: number;
}

export interface SmokeBurst {
  radius?: number;
  dir?: V3;
  velocity?: V3;
  soot?: number;
  tint?: RGB;
  steam?: number;
  density?: number;
  linger?: number;
  floor?: number;
}

export interface FireStats {
  fires: number;
  flames: number;
  smoke: number;
  embers: number;
  lights: number;
  drawCalls: number;
  spawnedFire: number;
  spawnedSmoke: number;
  warm: boolean;
}

export interface FireService {
  burn(spec: FireSpec): Fire;
  of(owner: object): Fire | null;
  burst(at: V3, o?: FireBurst): void;
  smoke(at: V3, o?: SmokeBurst): void;
  clear(): void;
  stats(): FireStats;
}

export interface VehicleBurn {
  damage: number;
  heat: number;
  smoke: number;
  steam: number;
  soot: number;
  age: number;
  clear: number;
  share: number;
  bias: number;
  vx: number; vz: number;
  floor: number;
}

const services = new WeakMap<object, FireService>();

export const fireOf = (ctx: Ctx): FireService | null => services.get(ctx) ?? null;
export function provideFire(ctx: Ctx, s: FireService | null) { if (s) services.set(ctx, s); else services.delete(ctx); }
