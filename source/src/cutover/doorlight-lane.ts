import type { Lane } from './api.ts';
import { doorlightLane } from './doorlight.ts';

export const lane: Lane = { start: doorlightLane.start, lateUpdate: doorlightLane.tick };
