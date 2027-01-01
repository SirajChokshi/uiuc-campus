
import { allows } from '../../../core/peaceful.ts';
import type { Vehicle } from '../api.ts';

export const CORNERS = ['fl', 'fr', 'rl', 'rr'] as const;
export type Corner = (typeof CORNERS)[number];
export const WINDOWS = ['front', 'rear', 'fl', 'fr', 'rl', 'rr'] as const;
export type Window = (typeof WINDOWS)[number];
export const PARTS = ['bumperF', 'bumperR', 'hood', 'trunk', 'mirrorL', 'mirrorR', 'doorFL', 'doorFR', 'doorRL', 'doorRR'] as const;
export type PartName = (typeof PARTS)[number];
export type PartState = 'whole' | 'loose' | 'gone';

export interface Blow {
  vehicle: Vehicle;
  by?: Vehicle;
  x: number; y: number; z: number; nx: number; nz: number;
  spread: number;
  amount: number;
  force: number;
  cost: number;
  at: { x: number; y: number; z: number };
  time: number;
}

export interface DamageReport {
  zones: ArrayLike<number>;
  lamps: ArrayLike<number>;
  wheels: ArrayLike<number>;
  tyres: ArrayLike<number>;
  glass: ArrayLike<number>;
  parts: Readonly<Record<PartName, PartState>>;
  engine: number;
  blows: readonly Blow[];
}

export interface StrikeOpts {
  x: number; y?: number; z: number;
  amount: number;
  cost?: number;
  spread?: number;
  by?: Vehicle;
}

export interface DamageHost {
  report(v: Vehicle): DamageReport | null;
  strike(v: Vehicle, o: StrikeOpts): Blow | null;
  puncture(v: Vehicle, corner: Corner, amount: number): boolean;
}

let host: DamageHost | null = null;
export const hostDamage = (h: DamageHost | null) => { host = h; };

export const damageReport = (v: Vehicle): DamageReport | null => host?.report(v) ?? null;
export const strikeVehicle = (v: Vehicle, o: StrikeOpts): Blow | null => (o.by || allows('theft') ? host?.strike(v, o) ?? null : null);
export const punctureTyre = (v: Vehicle, corner: Corner, amount = 1): boolean => (allows('theft') ? host?.puncture(v, corner, amount) ?? false : false);

declare module '../../../core/types.ts' {
  interface GameEvents {
    'vehicle:blow': Blow;
    'vehicle:part': { vehicle: Vehicle; part: PartName | `lamp:${Corner}` | `glass:${Window}` | `tyre:${Corner}`; state: PartState | 'broken' };
  }
}
