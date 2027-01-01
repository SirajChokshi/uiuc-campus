import type { V3 } from '../../../../core/physics.ts';
import type { FireSpec } from '../api.ts';
import type { SharedFire } from '../index.ts';

export type DriveKind = 'exhaust' | 'tyres' | 'boost';
export interface DriveOwner { drive: DriveKind }

export const driveOwner = (drive: DriveKind): DriveOwner => ({ drive });

export const driveKind = (spec: FireSpec): DriveKind | null => (spec.owner as DriveOwner | undefined)?.drive ?? null;

export const nearFire = (shared: SharedFire, at: V3) =>
  shared.core.world.fires.some((f) => f.lod > 0 && f.fuel !== 'candle' && f.fuel !== 'hearth' && !driveKind(f.spec) && Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z) < f.radius + 3);
