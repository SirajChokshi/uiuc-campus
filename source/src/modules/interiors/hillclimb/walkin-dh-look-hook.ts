
import type * as THREE from 'three/webgpu';
import type { Load } from '../hero.ts';
import type { Doorway } from './walkin-api.ts';
import type { Flight } from './walkin-dh-view-hook.ts';

export interface Dress {
  side?: 'in' | 'out';
  sunk?: boolean;
  split?: number;
  landing?: number;
  sill?: boolean;
  family?: 'stone' | 'concrete' | 'brick' | 'wood' | 'tile' | 'carpet';
  rail?: boolean;
}

export interface Guard { c: { x: number; y: number; z: number }; s: { x: number; y: number; z: number }; yaw: number }

export interface Dressed {
  readonly ready: Promise<boolean>;
  readonly meshes: readonly THREE.Mesh[];
  readonly guards: readonly Guard[];
  show(on: boolean): void;
  dispose(): void;
}

export type Marked = Flight & { look?: false };

export interface Dresser {
  dress(f: Flight, door: Doorway, load: Load, o?: Dress): Dressed | null;
  auto: boolean;
}

export const look: { by: Dresser | null } = { by: null };

export function dressFlight(f: Flight, door: Doorway, load: Load, o?: Dress): Dressed | null {
  try { return look.by?.dress(f, door, load, o) ?? null; } catch (e) { console.warn('[walkin] look', e); return null; }
}
