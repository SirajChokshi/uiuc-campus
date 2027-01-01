import { delayFor, watched } from '../footcops/rules.ts';

export const followsIn = (level: number, sinceSeen: number, everSeen: boolean) => watched(level, sinceSeen, everSeen);

export const entryDelay = (gap: number, level: number) => delayFor(gap, level);

export const indoorFill = (n: number, speed: number) => (n ? (speed < 2 ? 1 : 0.45) * (1 + 0.3 * Math.min(2, n - 1)) : 0);
