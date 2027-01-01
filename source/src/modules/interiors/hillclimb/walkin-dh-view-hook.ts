
import type { Step } from './walkin-dh.ts';

export interface Flight {
  id: string;
  kind: 'authored' | 'generated';
  x: number; z: number; nx: number; nz: number;
  width: number;
  outY: number; inY: number;
  risers: { t: number; y: number }[];
}

export const flights = new Map<string, Flight>();

export const stairs = {
  version: 0,
  plan: null as ((s: Step) => Flight | null) | null,
};

export function setFlight(f: Flight): () => void {
  flights.set(f.id, f); stairs.version++;
  return () => { if (flights.get(f.id) === f) { flights.delete(f.id); stairs.version++; } };
}
