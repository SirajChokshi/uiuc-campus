import type { Lane } from './api.ts';
import { doorviewLane } from './doorview.ts';

export const lane: Lane = { start: doorviewLane.start, lateUpdate: doorviewLane.tick };
