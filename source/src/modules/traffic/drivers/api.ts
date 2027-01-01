import type { XZ } from '../../../core/data.ts';

export interface PursueOptions {
  speed?: number;
  gap?: number;
  mode?: 'follow' | 'ram';
  urgent?: boolean;
  offset?: number;
  aggression?: number;
  offroad?: boolean;
}

export interface FleeOptions {
  speed?: number;
  to?: XZ;
  tether?: number;
  evasion?: number;
}

export interface RaceOptions {
  speed?: number;
  skill?: number;
  rival?: () => XZ;
}

export interface LeadOptions {
  speed?: number;
  leash?: number;
  urgent?: boolean;
}

export type DriverMode = 'follow' | 'ram' | 'flee' | 'race' | 'lead';

export interface DriverStatus {
  mode: DriverMode;
  state: 'drive' | 'hold' | 'attack' | 'recover' | 'arrived';
  distance: number;
  remaining: number;
  checkpoint: number;
  progress: number;
}

export interface Course {
  ahead(d: number, out: { x: number; z: number; dx: number; dz: number }): void;
  limit: number;
  line?: number;
  queue?: number;
}

export interface Room<V> {
  gap: number;
  speed: number;
  wall: number;
  cap: number;
  by: V | 'person' | null;
  yielding: boolean;
  stand?: number;
  hasten?: boolean;
}
