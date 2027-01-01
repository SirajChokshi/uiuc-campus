import type { XZ } from '../core/data.ts';
import type { Cell } from '../core/intrusion.ts';
import type { Ctx } from '../core/types.ts';
import type { FreeVolume } from '../core/vacancy.ts';
import type { Any } from './api.ts';

export interface Pit { ring: readonly XZ[]; lo: number; hi: number; alone?: boolean }

export interface Space {
  id: string;
  authored: boolean;
  cells: readonly Cell[];
  held: readonly FreeVolume[];
  ground: readonly Pit[];
  patios?: { room: string; area: number; open: boolean }[];
}

export const bridge: {
  space: ((ctx: Ctx, S: Any) => Space | null) | null;
  all?: (ctx: Ctx) => { building: string; name: string; space: Space }[];
} = { space: null };
