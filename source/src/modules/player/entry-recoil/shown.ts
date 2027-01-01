import type { BrawlMove } from '../../characters/melee/api.ts';

export interface About {
  counter?: boolean;
  broke?: boolean;
  parry?: boolean;
  ko?: boolean;
  swung?: boolean;
  push?: readonly [number, number];
  carried?: boolean;
  shelled?: number;
}

export interface Shown extends BrawlMove {
  about?: About & { force: number; across: number; lift: number; heavy: boolean; low: boolean; mine: boolean; n: number;   went?: 'whiff' | 'blocked' };
}

export const aboutOf = (m: BrawlMove | null | undefined) => (m as Shown | null | undefined)?.about;

export function pushIn(yaw: number, dx: number, dz: number): [number, number] {
  const c = Math.cos(yaw), s = Math.sin(yaw), n = Math.hypot(dx, dz) || 1;
  return [(dx * c - dz * s) / n, (dx * s + dz * c) / n];
}

export const flying: { mine: Shown | null; theirs: Shown | null } = { mine: null, theirs: null };
