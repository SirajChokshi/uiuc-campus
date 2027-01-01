import type { Object3D } from 'three/webgpu';

export interface DressingView { zone: string; name: string; eye: [number, number, number]; at: [number, number, number]; time?: number }

export interface DressingStats {
  items: number; cells: number; meshes: number; triangles: number; colliders: number;
  zones: Record<string, { items: Record<string, number>; refused: Record<string, number>; samples: string[]; planMs: number }>;
}

export interface DressingService {
  readonly views: readonly DressingView[];
  stats(): DressingStats;
  setVisible(on: boolean): void;
  settle(x: number, z: number): Promise<void>;
  near(x: number, z: number, r: number): { zone: string; kind: string; x: number; y: number; z: number; r: number; solid: boolean }[];
  unhang?(x: number, z: number, into: Object3D): (() => void) | null;
  covers?(x: number, z: number, r: number): readonly { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }[];
}

declare module '../../core/types.ts' {
  interface Services { dressing?: DressingService; }
}
