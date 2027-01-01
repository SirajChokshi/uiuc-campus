import type { V3 } from '../../core/physics.ts';
import type { Home, Interior, Polygon, Provenance, XZ } from '../../core/data.ts';
import type { Spot } from '../interiors/api.ts';
import type { Appearance } from '../characters/api.ts';

export type HomeStyle = 'healey' | 'weston' | 'john';

export interface HomeExtras {
  style?: HomeStyle;
  roomIds?: string[];
  unit?: Polygon;
  size?: [number, number];
  tagline?: string;
  palette?: Partial<Record<'wall' | 'accent' | 'floor' | 'wood' | 'fabric' | 'bedding', string>>;
}

export interface UnitRequest {
  buildingId: string;
  interiorId: string;
  level: number;
  roomIds: string[];
  at: XZ;
  size: [number, number];
  homeId: string;
}

export interface ReservedUnit {
  level: number;
  y: number;
  height: number;
  corners: [XZ, XZ, XZ, XZ];
  door?: XZ;
}

export interface InteriorsUnitHook {
  reserveUnit?(req: UnitRequest): void;
  reservedUnit?(homeId: string): ReservedUnit | null | undefined;
}

export interface LampShadowHook {
  use?: { shade(res: unknown, g: unknown): void; frame(dt: number, snap: boolean): void };
}

export interface HomeSpot { kind: string; label: string; x: number; y: number; z: number }

export interface HomesService {
  readonly homes: readonly Home[];
  readonly current: Home | null;
  goHome(id: string): Promise<void>;
  readonly last: Home | null;
  respawn(): Promise<void>;
  sleep(hours?: number): Promise<void>;
  readonly busy?: boolean;
  openTravel(): void;
  readonly appearance: Appearance | null;
  provenance(id: string): Provenance | undefined;
  spots(): HomeSpot[];
  freeSpot?(at?: V3, away?: number, fits?: (p: V3) => boolean): V3 | null;
  footing?(x: number, y: number, z: number, was: string | undefined): string | undefined;
  readonly lampsOn?: boolean | null;
  readonly usesLibrary?: boolean;
}

declare module '../../core/types.ts' {
  interface Services { homes: HomesService; }
  interface GameEvents {
    'home:enter': { home: Home };
    'home:sleep': { home: Home };
    'home:leave': { home: Home };
    'home:respawn': { home: Home };
    'home:outfit': { appearance: Appearance };
    'home:media': { home: Home; kind: 'tv' | 'music'; channel: string | null };
  }
}

export interface WalkInBuilding {
  buildingId: string;
  interior: Interior;
  inside: Spot;
  outside: Spot;
  open?: boolean;
  prepare(): Promise<void>;
}

export interface WalkInState {
  buildingId: string;
  level: number;
  roomId: string | null;
  floorY: number;
  height: number;
}

export interface InteriorsWalkInHook {
  registerWalkIn?(b: WalkInBuilding): void;
  setWalkIn?(s: WalkInState | null): void;
}
