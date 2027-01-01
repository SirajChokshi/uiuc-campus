import type { Edge, Lane } from '../graph.ts';
import type { Agent, Signal } from '../sim.ts';

export interface Helm {
  step(dt: number): boolean;
  cruise(e: Edge): number;
  link(lane: Lane, usual: Lane): Lane;
  left(): number;
  pace(v0: number, raw: number, room: number): number;
  aim(): number;
  sideAt(d: number): number;
  slide(ds: number, dt: number): void;
  decide(raw: number): void;
  ended(): void;
  gone(): void;
}

export interface Helms {
  waved(a: Agent): boolean;
  light(a: Agent, sig: Signal): Signal;
  rank(a: Agent): number;
  hurry(a: Agent, v: number): number;
}

export interface HelmOps {
  park(a: Agent): void;
  free(a: Agent): void;
  tripLane(a: Agent, lane: Lane, edges: Edge[], i: number): Lane;
  validQueue(a: Agent): boolean;
}
