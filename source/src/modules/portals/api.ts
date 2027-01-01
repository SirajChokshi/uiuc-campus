import type { Crossing, CrossingState } from '../../core/portals.ts';

export interface PortalsService {
  readonly state: CrossingState;
  readonly active: boolean;
  cross(c: Crossing, go: () => Promise<unknown>): Promise<void>;
  cancel(): void;
  readonly log: readonly { way: string; space: string; kind: string; finish: string; buildingId: string; shown: boolean; staged: boolean; glide?: boolean; waited: number; loadMs: number; failed: boolean }[];
}

declare module '../../core/types.ts' {
  interface Services { portals?: PortalsService; }
}
