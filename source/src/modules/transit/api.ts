import type { TransitRoute, TransitStop, XZ } from '../../core/data.ts';
import type { Release, Vehicle, WorldArea } from '../vehicles/api.ts';

export type { Release, WorldArea };

export interface Bus {
  readonly vehicle: Vehicle;
  readonly route: TransitRoute;
  readonly headsign: string;
  readonly nextStop: TransitStop | null;
  readonly atStop?: TransitStop | null;
  readonly upcoming?: readonly TransitStop[];
}

export interface StopInfo {
  readonly stop: TransitStop;
  readonly at: XZ;
  readonly yaw: number;
  readonly shelter: boolean;
  readonly routes: readonly TransitRoute[];
}

export interface TransitLine { readonly route: TransitRoute; readonly headsign: string; readonly points: readonly XZ[]; readonly stops: readonly TransitStop[]; readonly headway: number }

export interface TransitService {
  readonly buses: readonly Bus[];
  readonly riding: Bus | null;
  arrivals(stopId: string): { route: TransitRoute; headsign: string; eta: number }[];
  stops?(): readonly StopInfo[];
  lines?(): readonly TransitLine[];
  blocks?(v: Vehicle): boolean;
  readonly requested?: TransitStop | null;
  board?(bus: Bus): boolean;
  requestStop?(stopId?: string): boolean;
  skipTo?(stopId: string): Promise<boolean>;
  alight?(): Promise<boolean>;
  avoid?(area: WorldArea): Release;
}

declare module '../../core/types.ts' {
  interface Services { transit: TransitService; }
  interface GameEvents {
    'transit:board': { bus: Bus };
    'transit:alight': { bus: Bus; stop: TransitStop | null };
    'transit:arrive': { bus: Bus; stop: TransitStop };
    'transit:depart': { bus: Bus; stop: TransitStop };
    'transit:request': { bus: Bus; stop: TransitStop | null };
  }
}
