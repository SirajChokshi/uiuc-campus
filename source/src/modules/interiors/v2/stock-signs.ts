import { shared } from './adopt-on.ts';

const VAGUE = /sales (floor|room|area)|shop floor|showroom|retail (space|area|shop)|storefront|display area|parts counter|rental counter|service counter|^shop$/i;

export function wallName(room: string | undefined, business: string | undefined): string | undefined {
  return shared('stock') && business && room && VAGUE.test(room) ? business : room || business;
}
