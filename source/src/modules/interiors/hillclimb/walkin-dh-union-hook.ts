import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import type { Doorway } from './walkin-api.ts';
import type { Found } from './walkin-leaf-find.ts';

export const reworked = {
  has: (_d: Doorway, _load: Load): boolean => false,
  leaves: null as ((d: Doorway, load: Load) => Steps<Found | null>) | null,
  lay: null as ((d: Doorway, load: Load, way: Way) => void) | null,
};
