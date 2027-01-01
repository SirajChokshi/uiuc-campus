import type { Item } from '../furnish.ts';
import type { DeckItem } from './garages-deck.ts';

export const deckDrawn = (it: Item) => !!(it as DeckItem).deck;
export const isPool = (it: Item) => (it.kind === 'pool_basin' || it.kind === 'hot_tub') && it.w > 1.2 && it.d > 1.2 && it.y < 0.3;
