import type { HeroSpec } from '../hero-spec.ts';
import type { Collision } from './seat-walk.js';
export interface SeatCell { i: number; j: number; y: number; base?: number }
export interface SeatCollider { id: number; kind: 'outline' | 'capped'; top: number; floor: number; height: number; cells: Map<number, SeatCell>; furniture?: string; flush?: boolean; room: string; box?: number[]; gone?: boolean; desk?: boolean; table?: boolean }
export interface SeatFound { pieces: SeatCollider[]; tiers: unknown[] }
export const CELL: number, STEP: number;
export const key: (i: number, j: number) => number, gx: (i: number) => number, gz: (j: number) => number, gi: (x: number) => number, gj: (z: number) => number;
export class Soup {
  constructor(v?: ArrayLike<number>, idx?: ArrayLike<number>);
  add(v: ArrayLike<number>, idx: ArrayLike<number>, o: readonly number[]): Generator<void, number[]>;
  walks(): Collision;
  walksApart(): Collision;
  rows?: (x: number, y: number, z: number) => boolean;
}
export class Space { constructor(C: Soup | Collision, W?: unknown); C: Soup | Collision; W: { across(ax: number, az: number, bx: number, bz: number, y0: number, y1: number): { t: number; lo: number; hi: number }[] }; release(): void; clear(): void; needed?: (p: SeatCollider, f: number) => boolean; column(x: number, z: number): [number, boolean][]; walled(ax: number, az: number, bx: number, bz: number, y: number): boolean; }
export function under(S: Space, x: number, z: number, y: number, depth?: number): number | null;
export function declaredSeats(spec: HeroSpec): unknown[];
export function hasSeats(spec: HeroSpec): boolean;
export class SeatFinder implements SeatFound {
  constructor(S: Space, spec: HeroSpec, lib: { entries: Map<string, unknown> } | null, seats: unknown[], found?: (p: SeatCollider) => void, gone?: (p: SeatCollider) => void);
  pieces: SeatCollider[]; tiers: unknown[]; alive: number; at: number[] | null; job: unknown; busy: boolean; reach: number; far: boolean; owner: (i: number, j: number, y: number) => { id: number; y: number; base: number } | undefined;
  look(x: number, y: number, z: number): void;
  away(j: unknown): number;
  run(): Generator<void, void>;
  arrived(box: number[]): Generator<void, void>;
  pending(x: number, y: number, z: number, reach: number): boolean;
}
