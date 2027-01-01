import { defineFeature } from '../../features.ts';
import { filterModels } from './filter.ts';

export default defineFeature({
  name: 'aniso',
  order: 0,
  on: ['ultra'],
  create: (h) => (filterModels(h.ctx.renderer) ? {} : null),
});
