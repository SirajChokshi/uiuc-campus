
import type { Enclosed } from '../enclosure-view.ts';
import type { Phase } from './walkin-street-policy.ts';

export interface Way { x: number; y: number; z: number; nx: number; nz: number }

export type Counts = (x: number, y: number, z: number, car?: object | null) => boolean;

export interface StreetWorld {
  eye(): 'outside' | 'inside' | null;
  walls(): Enclosed | null;
  begin(cars: Counts): void;
  end(): void;
}

const always = () => true;

export const streetHost = {
  now: null as StreetWorld | null,
  phase: null as Phase | null,
  seen: 1,
  way: null as Way | null,
  shows: always as (x: number, y: number, z: number, r: number) => boolean,
  traffic: true,
  eyeOutside: null as (() => boolean) | null,
};

export function clearHost() {
  streetHost.phase = null; streetHost.seen = 1; streetHost.way = null; streetHost.shows = always; streetHost.traffic = true;
}
