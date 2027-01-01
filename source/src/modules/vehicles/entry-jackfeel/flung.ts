import type { Car } from '../vehicle.ts';

export const flungOpen = (v: Car) => v.doors?.flung > 0;
