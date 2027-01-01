import { defineFeature } from '../../features.ts';
import { beams } from './shade.ts';

export default defineFeature({
  name: 'roomslamps',
  order: 27,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    beams.on = true;
    h.shared.roomslamps = beams;
    return {};
  },
});
