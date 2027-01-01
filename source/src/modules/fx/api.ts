import type { V3 } from '../../core/physics.ts';
import type { FireService, FireSpec } from './fire/api.ts';

export type FxKind = 'dust' | 'smoke' | 'sparks' | 'splash' | 'debris' | 'leaves' | 'confetti' | 'steam' | 'fire';
export type DecalKind = 'skid' | 'rut' | 'scorch' | 'wet' | 'oil';

export interface FxOpts {
  count?: number;
  dir?: V3;
  scale?: number;
  color?: string | number;
  velocity?: V3;
  radius?: number;
  fire?: Partial<FireSpec>;
}

export interface FxEmitterOpts extends FxOpts {
  rate?: number;
  duration?: number;
  rooted?: boolean;
}

export interface FxEmitter {
  strength: number;
  stop(): void;
}

export interface FxStats {
  particles: number;
  chips: number;
  decals: number;
  emitters: number;
  drawCalls: number;
  spawned: Record<FxKind, number>;
  counts?: Readonly<{ scrape: number }>;
}

export type FxAccent = 'glint' | 'pulse' | 'rise' | 'crown' | 'scuff';

export interface FxAccentOpts {
  strength?: number;
  color?: string | number;
  radius?: number;
  velocity?: V3;
  dir?: V3;
  height?: number;
}

export interface FxService {
  burst(kind: FxKind, at: V3, opts?: FxOpts): void;
  emit(kind: FxKind, at: V3 | (() => V3 | null), opts?: FxEmitterOpts): FxEmitter;
  decal(kind: DecalKind, at: V3, opts?: { size?: number; length?: number; yaw?: number; opacity?: number }): void;
  clear(): void;
  stats(): FxStats;
   
  fire?: FireService;
  accent?(kind: FxAccent, at: V3, opts?: FxAccentOpts): void;
}

declare module '../../core/types.ts' {
  interface Services { fx: FxService; }
}
