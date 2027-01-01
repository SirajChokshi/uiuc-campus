import type { PackIndex } from '../core/packs.ts';

export interface ShipPin { rev: string; id: string; abi?: number }
export interface Shipped {
  table: { root: string; files: Record<string, unknown> };
  stats: { requests: number; bytes: number; peak: number };
  fetch: typeof fetch;
  has(path: string): boolean;
  place(url: string, off: number, len: number): [string, number] | null;
  origin(address: string, off: number): [string, number] | null;
  lib(key: string, inner?: number, len?: number): [string, number, number];
  apart(address: string): boolean;
}
export function fault(why: string): Error;
export function pinOf(doc?: Document): ShipPin | null;
export function report(message: string): void;
export function openShipped(o: { base: string; lib: string; packs: PackIndex | undefined; pin: ShipPin; onFault?: (m: string) => void; get?: (url: string, init?: RequestInit) => Promise<Response> }): Promise<Shipped>;
export function openLean(o: Parameters<typeof openShipped>[0]): Promise<Shipped>;
export const WORKERS: string[];
export function handOver(takes: (href: string) => boolean, G?: unknown, S?: Shipped): void;
export function holdFor(base: string, opening: Promise<Shipped | null>): Promise<Shipped>;
