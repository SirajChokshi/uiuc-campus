import { defineFeature } from '../../features.ts';
import type { Field } from '../gi/field.ts';
import type { Lookup } from '../gi/lookup.ts';
import { Cheap } from './cheap.ts';
import { DAYBOLD_STRENGTH } from './coarse.ts';

export default defineFeature({
  name: 'daybold',
  order: 21.5,
  on: ['high', 'ultra'],
  create(h) {
    const maps: { field: Field; look: Lookup } | undefined = h.shared.giMaps;
    if (DAYBOLD_STRENGTH <= 0 || !maps?.look.shape) return null;
    maps.field.gatherWith((city, surf, canopy) => new Cheap(city, surf, canopy));
    return {};
  },
});
