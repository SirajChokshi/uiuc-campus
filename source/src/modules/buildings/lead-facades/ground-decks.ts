
import type { Door, Model } from '../model.ts';
import type { Balcony } from '../place.ts';

const ACROSS = 1.2;

const laid = new WeakSet<Balcony>();

export function noteDeck(b: Balcony) { laid.add(b); }

const bars = (o: Door, b: Balcony) => {
  const y = o.ground + o.rise;
  return o.s + o.w / 2 > b.s0 + 0.05 && o.s - o.w / 2 < b.s1 - 0.05 && b.y < y + ACROSS && b.y + 1.1 > y;
};

export function clearDoorways(m: Model) {
  for (const o of m.doors ?? []) {
    const F = o.wall.fit;
    if (F?.balconies.some((b) => laid.has(b) && bars(o, b))) F.balconies = F.balconies.filter((b) => !(laid.has(b) && bars(o, b)));
  }
}
