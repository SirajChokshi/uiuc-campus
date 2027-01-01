import type * as THREE from 'three/webgpu';
import type { InsetSpec, InsetVolume } from '../../core/insets.ts';

type V3 = [number, number, number];
type P2 = [number, number];

export interface HeroSpec {
  buildings?: string[];
  landmark?: string;
  standalone?: boolean;
  inset?: InsetSpec;
  origin: V3;
  radius?: number;
  collision?: 'keep' | 'own';
  ownsStorefronts?: string[] | true;
  lamps?: HeroLamp[];
  doors?: HeroDoor[];
  replaceDoors?: boolean;
  windows?: HeroWindows | false;
  shadow?: 'auto' | 'lod' | 'self' | 'none';
  hide?: string[];
  clear?: HeroClearing[];
  priority?: number;
}

export interface HeroLamp { at: V3; color?: string; intensity?: number; range?: number }

export interface HeroDoor {
  at: V3 | P2;
  yaw?: number;
  main?: boolean;
  name?: string;
  kind?: string;
  width?: number;
  height?: number;
  building?: string;
  level?: number;
  replaces?: P2;
}

export interface HeroWindows {
  lit?: number;
  color?: string;
  intensity?: number;
  cell?: P2;
  auto?: boolean;
}

export type HeroCleared = 'props' | 'allprops' | 'fences' | 'plants' | 'trees' | 'grass' | 'vehicles' | 'all';
export interface HeroClearing { polygon?: P2[]; at?: P2; radius?: number; what?: HeroCleared[] }

export interface HeroInfo {
  id: string; spec: HeroSpec; lod: number; object: THREE.Object3D | null;
  landmark?: string;
  readonly ownsCollision?: boolean;
  triangles?: number;
  drawCalls?: number;
  readonly upgraded?: boolean;
}

export interface HeroStats {
  heroes: number; shown: number; triangles: number; drawCalls: number;
  memory: number; loaded: number; loading: number;
  budget: { triangles: number; drawCalls: number; memory: number };
  upgrades?: HeroUpgradeStats;
}

export interface HeroUpgradeStats { known: number; shown: number; loaded: number; loading: number; triangles: number; drawCalls: number; memory: number; refused: Readonly<Record<string, string>>; lighter: Record<string, string>; waiting: Record<string, string> }

export interface HeroClearance {
  clears(what: Exclude<HeroCleared, 'all'>, x: number, z: number, id?: string): boolean;
  hides(id: string | undefined): boolean;
  readonly bare: readonly P2[][];
  readonly sites: readonly { buildingId: string | null; at: P2; radius: number; id: string }[];
}

export interface HeroInsetInfo {
  id: string; building: string; host: string | null; tenants: readonly string[]; volumes: readonly InsetVolume[];
  readonly shown: boolean;
}

export type HeroWhy = 'ok' | 'hidden' | 'out of range' | 'failed' | 'shadow proxy' | 'not shown' | 'loading' | 'settling' | 'starting' | 'queued' | 'not asked' | 'indoors' | 'handoff' | 'budget';

export interface HeroDiagnosis {
  id: string; d: number;
  ideal: number; want: number; shown: number;
  why: HeroWhy;
  loaded: number[];
  loads: { lod: number; state: 'queued' | 'loading'; age: number }[];
  failed: { lod: number; tries: number; stalls: number; wait: number | null }[];
  short: number; repairs: number;
}

export interface HeroesDiagnosis {
  busy: number; queued: number; holding: number; booted: boolean;
  abandoned: number; repairs: number;
  faults: { count: number; last: string };
  heroes: HeroDiagnosis[];
}

export interface HeroIncident {
  time: string;   age: number; hero: string; d: number;
  shown: number; want: number; ideal: number; why: HeroWhy;
    stuck: boolean;
    error: string | null;
    errors: number; lastErrors: string[];
  backend: string;
}

export interface HeroesService {
  readonly list: readonly HeroInfo[];
  get(buildingId: string): HeroInfo | undefined;
  stats?(): HeroStats;
  diagnose?(id?: string): HeroesDiagnosis;
  history?(): HeroIncident[];
  clearance?: HeroClearance;
  insets?: readonly HeroInsetInfo[];
  cuts?(x: number, y: number, z: number): boolean;
  readonly problems?: readonly string[];
}

declare module '../../core/types.ts' {
  interface Services { heroes?: HeroesService; }
}
