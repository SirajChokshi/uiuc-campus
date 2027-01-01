import type { Object3D } from 'three/webgpu';
import type { RAPIER, V3 } from '../../core/physics.ts';
import type { Vehicle } from '../vehicles/api.ts';

export type Material = 'metal' | 'wood' | 'plastic' | 'rubber' | 'stone' | 'glass' | 'cardboard' | 'cloth' | 'foliage';
export type Outcome = 'hold' | 'shove' | 'tip' | 'bend' | 'snap' | 'fling';
export type Body = Pick<RAPIER.RigidBody, 'isValid' | 'worldCom' | 'linvel' | 'angvel' | 'rotation' | 'collider'> & { isSleeping?(): boolean };

export interface Stand {
  id?: string; kind?: string; material?: string; mass?: number; post?: boolean; yaw?: number;
  x: number; y?: number; z: number; down?: boolean; body?: Body | null;
}
export interface Broken { prop?: Stand; vehicle?: Vehicle; vx?: number; vz?: number; speed?: number }

export interface Profile {
  family?: string; fixing?: string; mass?: number; material?: string; outcome?: string; fractureAt?: number; gush?: boolean;
  fx?: Readonly<Record<string, unknown>>;
  id?: string; stuff?: string; anchor?: string; debris?: { style?: string; amount?: number; color?: number };
  water?: string; lightsOut?: boolean; glass?: boolean; sparks?: boolean; effective?: number;
}
export interface Pose extends V3 { qx: number; qy: number; qz: number; qw: number }
export interface Prop {
  readonly key: string; readonly id?: string; readonly kind?: string; readonly source?: string; readonly model?: string;
  readonly profile?: Profile; readonly size?: Readonly<V3>;
  readonly home?: Readonly<Pose>; readonly pose?: Readonly<Pose>; readonly velocity?: Readonly<V3>;
  readonly down?: boolean; readonly outcome?: Outcome; readonly held?: boolean; readonly asleep?: boolean;
  readonly body?: Body | null; readonly view?: Object3D | null;
}
export interface PropEvent {
  prop: Prop; material?: string; family?: string; mass?: number; energy?: number; intensity?: number;
  pose?: Pose; velocity?: V3; size?: V3; at?: V3; dir?: V3; vehicle?: Vehicle; player?: boolean;
}
export interface Hit extends PropEvent { outcome?: Outcome; band?: string; speed?: number; striker?: number; again?: boolean; bike?: boolean; absorbed?: number; jolt?: number; damage?: number }
export interface Break extends PropEvent { outcome?: Outcome; severed?: boolean; fractured?: boolean; gush?: boolean; shatter?: boolean }
export interface Topple extends PropEvent { outcome?: Outcome; lean?: number }
export interface Impact extends PropEvent { speed?: number; normal?: V3; surface?: 'ground' | 'wall'; slide?: boolean }
export interface Restore extends PropEvent { from?: Pose; reason?: string }

export interface Heard {
  'world:prop-broken': Broken;
  'propphys:hit': Hit;
  'propphys:break': Break;
  'propphys:topple': Topple;
  'propphys:impact': Impact;
  'propphys:restore': Restore;
}
export interface Ear { on<K extends keyof Heard>(name: K, fn: (e: Heard[K]) => void): () => void }
