import type { Track } from '../packs/racing/track.ts';

export const reachPast = (t: Track, s: number) => (s > t.length - 40 ? 1e4 : 40);

export const haltBrake = (v: number, bike: boolean) => (v > (bike ? 4 : 10) ? 1 : 0.6);
