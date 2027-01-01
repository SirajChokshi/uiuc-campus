import type { HandlingState } from '../api.ts';

export const neutralState = (): HandlingState => ({
  airborne: false, airTime: 0, landing: 0, sinceLanding: 99, drift: 0, driftAngle: 0, driftTime: 0,
  accel: 0, lateral: 0, load: 0, wheelspin: 0, scrape: 0, boosting: false, handbrake: false,
});
