import type {} from '../../../homes/api.ts';
import { defineFeature } from '../../features.ts';
import { evening } from './evening.ts';

export default defineFeature({
  name: 'roomshome',
  order: 98,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    let now = 0;
    h.shared.roomshome = { evening: () => now, lamps: true };
    return {
      solve(s) {
        if (!s.indoors) return;
        now = h.ctx.services.homes?.lampsOn == null ? 0 : evening(h.env.sunDirection.y);
      },
    };
  },
});
