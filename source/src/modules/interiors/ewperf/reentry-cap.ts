import { MiB } from '../../../core/memcap/index.ts';
import type { Quality } from '../../../core/types.ts';

export interface KeepLimits {
  bytes: number;
  outside: number;
  inside: number;
  far: number;
}

export const KEEP: Record<Quality, KeepLimits> = {
  low: { bytes: 24 * MiB, outside: 30, inside: 120, far: 25 },
  medium: { bytes: 48 * MiB, outside: 45, inside: 180, far: 30 },
  high: { bytes: 112 * MiB, outside: 90, inside: 300, far: 40 },
  ultra: { bytes: 192 * MiB, outside: 120, inside: 300, far: 40 },
};
