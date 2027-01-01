import type { Vehicle } from '../../vehicles/api.ts';

export interface CurbPlace { x: number; z: number; yaw: number }

export interface Curbside {
  fits(at: CurbPlace, w: number, l: number, way: 'in' | 'out', self?: Vehicle): boolean;
  arrive(at: CurbPlace, w: number, l: number, fetch?: boolean): Vehicle | null;
  state(v: Vehicle): 'in' | 'rest' | null;
  leave(v: Vehicle): boolean;
  resume(v: Vehicle): void;
  depart(v: Vehicle): boolean;
}
