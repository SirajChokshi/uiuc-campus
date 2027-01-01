import type { Edge, Lane } from '../graph.ts';
import type { Sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

export interface Ops {
  cruise(a: Agent, e: Edge): number;
  laneFree(a: Agent, to: Lane, slack?: number): boolean;
  moveTo(a: Agent, to: Lane, slack?: number): boolean;
  askLane(a: Agent, to: Lane, slack?: number): boolean;
  sideClear(a: Agent, shift: number, span: number, skip: Body | null): boolean;
  extend(a: Agent): void;
  glide(a: Agent, from: number, len: number): void;
  ahead(a: Agent, d: number, out: Sample): Sample;
  bodies(x: number, z: number, r: number, out: Body[]): Body[];
  sinceJunction(a: Agent): number;
  enlist(a: Agent, on: boolean): void;
  despawn(a: Agent): void;
  inView(x: number, z: number): boolean;
}
