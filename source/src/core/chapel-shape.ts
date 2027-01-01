
import type { Building } from './data.ts';

export const CHAPEL = 'osm:way/138484201';

export const chapelShaped = (b: Building) => b.parts?.[3]?.height === 15.3 && b.parts[5]?.height === 5.5 && b.parts[1]?.kind === 'turret';

export const chapelGround = (b: Building) =>
  b.parts ? chapelShaped(b) : !!b.entrances?.some((e) => e?.main && e.ramp && e.treatment === 'archway');

const FITS: Record<string, (b: Building) => boolean> = { [CHAPEL]: chapelGround };
export const groundFits = (b: Building) => FITS[b.id]?.(b) ?? true;
