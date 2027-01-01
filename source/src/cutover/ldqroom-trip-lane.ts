import { groundStands } from '../core/ldqroom-trip.ts';
import type { Lane } from './api.ts';
import { collide } from './collide.ts';

export const lane: Lane = {
  async settle(x, z) {
    await collide.settle(x, z);
    groundStands(x, z);
  },
};
