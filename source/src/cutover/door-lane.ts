import type { Lane } from './api.ts';
import { doorLane } from './door.ts';

export const lane: Lane = { start: doorLane.start, lateUpdate: doorLane.tick };
