import { distance } from '../../controls/units.ts';

export const toGo = (left: number, place: string, ahead = false) => (ahead ? `In the lead · ${distance(left)} to go` : `${distance(left)} to ${place}`);

export const backIn = (away: number, grace = 10) => `Get back in a car · ${Math.max(0, Math.ceil(grace - away))}s`;
