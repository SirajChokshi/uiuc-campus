import type { Object3D } from 'three/webgpu';
import type { RAPIER, V3 } from '../../core/physics.ts';
import type { Vehicle } from '../vehicles/api.ts';

export type PropMaterial = 'metal' | 'wood' | 'plastic' | 'rubber' | 'stone' | 'glass';
export type PropFixing = 'loose' | 'fixed' | 'solid';
export type PropOutcome = 'hold' | 'shove' | 'tip' | 'bend' | 'snap' | 'fling';
export type PropTendency = 'auto' | 'shove' | 'tip' | 'bend' | 'snap';

export interface PropQuery {
  source: string;
  id: string;
  kind: string;
  model?: string;
  material?: string;
  mass?: number;
  post?: boolean;
  panel?: boolean;
  size?: V3;
  tags?: Readonly<Record<string, string>>;
  low?: boolean; fixed?: boolean; beacon?: boolean;
  lit?: boolean; drawn?: boolean;
  mapped?: string;
}

export interface PropBand { outcome: PropOutcome | 'topple' | 'shatter'; speed: number; energy: number }

export interface PropProfile {
  family: string;
  fixing: PropFixing;
  mass: number;
  material: PropMaterial;
  outcome: PropTendency;
  threshold: number;
  snapAt?: number;
  minSpeed?: number;
  fractureAt?: number;
  gush?: boolean;
  friction?: number;
  restitution?: number;
  bikes?: boolean;
  bands?: readonly PropBand[];
  fx?: Readonly<Record<string, unknown>>;
}

export type ProfileFor = (q: PropQuery) => PropProfile | null | undefined;

export interface Pose extends V3 {
  qx: number; qy: number; qz: number; qw: number;
}

export interface Prop {
  readonly key: string;
  readonly id: string;
  readonly kind: string;
  readonly source: string;
  readonly model?: string;
  readonly profile: PropProfile;
  readonly size: Readonly<V3>;
  readonly home: Readonly<Pose>;
  readonly pose: Readonly<Pose>;
  readonly velocity: Readonly<V3>;
  readonly down: boolean;
  readonly outcome: PropOutcome;
  readonly held: boolean;
  readonly asleep: boolean;
  readonly body: RAPIER.RigidBody | null;
  readonly view: Object3D | null;
}

export interface PropEvent {
  prop: Prop;
  material: PropMaterial;
  family: string;
  mass: number;
  energy: number;
  intensity: number;
  pose: Pose;
  velocity: V3;
  size: V3;
  at: V3;
  dir: V3;
  vehicle?: Vehicle;
  player: boolean;
}

export interface PropHit extends PropEvent {
  outcome: PropOutcome;
  speed: number;
  striker: number;
  again: boolean;
  bike: boolean;
  band?: PropBand['outcome'];
  absorbed: number;
  jolt: number;
  damage: number;
}

export interface PlacedProp {
  id: string;
  kind: string;
  model?: string;
  x: number; y: number; z: number; yaw: number;
  size: V3;
  collider: RAPIER.Collider;
  take(): { view: Object3D; restore(): void } | null;
}

export interface PropStats {
  active: boolean; tracked: number; down: number; awake: number; knocks: number; restored: number;
  ms: number;
  profiles: 'builtin' | 'custom';
}

export interface PropPhysService {
  readonly active: boolean;
  readonly loose: readonly Prop[];
  profile(q: PropQuery): PropProfile;
  setProfiles(fn: ProfileFor | null): void;
  near(x: number, z: number, r: number): Prop[];
  strike(p: Prop, hit: { vx: number; vz: number; mass?: number; vehicle?: Vehicle }): PropOutcome;
  restore(p: Prop): void;
  shatter(p: Prop): void;
  protect(x: number, z: number, r: number): () => void;
  keep?(x: number, z: number, r: number): () => void;
  add(source: string, p: PlacedProp): (() => void) | null;
  stats(): PropStats;
}

declare module '../../core/types.ts' {
  interface Services { propphys: PropPhysService; }
  interface GameEvents {
    'propphys:hit': PropHit;
    'propphys:topple': PropEvent & { outcome: PropOutcome;   lean: number };
    'propphys:break': PropEvent & { outcome: PropOutcome;   severed: boolean;   fractured: boolean; gush: boolean; shatter: boolean };
    'propphys:impact': PropEvent & { speed: number; normal: V3; surface: 'ground' | 'wall'; slide: boolean };
    'propphys:restore': PropEvent & { from: Pose; reason: 'away' | 'crowded' | 'lost' | 'asked' | 'withdrawn' };
  }
}
