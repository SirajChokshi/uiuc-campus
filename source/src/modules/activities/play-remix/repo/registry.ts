import { pickupBlocked } from '../../peaceful-gigs/pickups.ts';
import { chase } from './chase/index.ts';
import type { GigDef } from './contract.ts';
import { HUNT } from './hunt/index.ts';
import { RIDE } from './ride/index.ts';
import { rush } from './rush/index.ts';

export const GIGS: readonly GigDef[] = [chase, rush, ...HUNT, ...RIDE].filter((g) => !pickupBlocked(g.kind));
