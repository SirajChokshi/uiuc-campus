import type { Lane } from './api.ts';
import { mapcarLamps, type MapcarLamps } from './r-mapcar-lamps.ts';

let lamps: MapcarLamps | null = null;
export const lane: Lane = {
  async start(ctx) { lamps = await mapcarLamps(ctx); },
  lateUpdate() { lamps?.tick(); },
};
