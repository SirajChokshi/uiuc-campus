import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';

export type P3 = [number, number, number];

export interface PeekWindow {
  at: P3;
  press?: number;
  yaw: number;
  tilt?: number;
  width: number; height: number;
  depth?: number;
  through?: [number, number];
  throughDay?: [number, number];
}
export interface PeekBox { min: P3; max: P3 }
export interface PeekCut extends PeekBox { open?: boolean }
export interface PeekLook {
  day?: number; night?: number;
  tint?: P3;
  contrast?: number;
  dayTint?: P3;
}

export type PeekRevisions = (number | string)[] | { from?: number | string; to?: number | string };
export type PeekVariant = { [K in Exclude<keyof PeekSite, 'interior' | 'variants'>]?: PeekSite[K] | null };

export interface PeekNeeds {
  room?: string;
  window?: P3;
  lodLight?: true;
  build?: string | string[];
  notBuild?: string | string[];
}

export interface PeekSite {
  interior: string;
  hero: string;
  origin: P3;
  shift?: P3;
  level: number;
  windows: PeekWindow[];
  clear: PeekBox | PeekBox[];
  pane?: P3;
  keepOut?: PeekCut[];
  keep?: PeekBox[];
  look?: PeekLook;
  heroRevisions?: PeekRevisions;
  interiorRevisions?: PeekRevisions;
  requires?: PeekNeeds;
  variants?: PeekVariant[];
  glass?: string[];
  standIn?: string[];
  large?: PeekLarge;
}

export interface PeekLarge {
  lean?: boolean;
  levels?: number[];
  below?: number;
  above?: { y: number; outline: [number, number][] };
  deck?: true;
  farDay?: number;
  far?: number;
  glow?: number;
}

export interface PeekBudget { triangles: number; draws: number; mb: number }

export interface PeekRequest {
  entry: AssetEntry;
  spec: HeroSpec;
  level: number;
  windows: PeekWindow[];
  keepOut?: PeekCut[];
  look?: PeekLook;
  large?: PeekLarge;
  shift: P3;
  budget: PeekBudget;
  signal: AbortSignal;
}

export interface PeekShell {
  object: THREE.Object3D;
  triangles: number; draws: number; mb: number;
  update?(dt: number): void;
  dispose(): void;
}

export type PeekBuilder = (ctx: Ctx, req: PeekRequest) => Promise<PeekShell | null>;
