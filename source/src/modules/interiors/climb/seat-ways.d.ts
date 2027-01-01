import type { HeroSpec } from '../hero-spec.ts';
import type { SeatFinder, Soup, Space } from './seat-colliders.js';
import type { Collision } from './seat-walk.js';
export interface SeatSpot { at: number[]; what: string }
export interface SeatStair { a: number[]; b: number[]; crossing: unknown }
interface Keep { holds(x: number, y: number, z: number): boolean; opened(x: number, y: number, z: number): boolean; carve(path: readonly number[][], what: string): void; around(a: readonly number[], b: readonly number[]): boolean }
export const WAY_CELLS: number;
export function stairsOf(spec: HeroSpec): SeatStair[];
export function spotsOf(spec: HeroSpec, links?: unknown[]): SeatSpot[];
export function openSpots(S: Space, K: SeatFinder, keep: Keep, spots: SeatSpot[]): Generator<void, void>;
export function openStairs(C: Collision | Soup, keep: Keep, stairs: SeatStair[], memo: Map<string, unknown>): Generator<void, void>;
export function openFloors(S: Space, K: SeatFinder, keep: Keep, spots: SeatSpot[]): Generator<void, void>;
