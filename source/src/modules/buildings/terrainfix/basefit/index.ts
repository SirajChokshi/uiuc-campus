import type { City, Model } from '../../model.ts';
import { fitDecks } from './decks.ts';
import { fitFloors } from './floors.ts';

export { deckOf } from './decks.ts';

export function fitToGround(city: City, m: Model) {
  fitFloors(city, m);
  fitDecks(city, m);
}
