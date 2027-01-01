import { defineFeature } from '../../features.ts';
import { smooth } from '../../weather.ts';
import { placeOf, sunGain, type Place } from './place.ts';

export default defineFeature({
  name: 'herolight',
  order: 27,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    let seen: unknown = null, lit: unknown = null, boost = 1, gain = 1;
    const now: Place = { id: '', scale: 1, bias: 0, adapt: null, sky: 0, fill: null, layered: false, daylight: 1 };
    h.shared.herolight = { place: (): Place | null => (seen ? now : null), sunGain: (): number => gain };

    return {
      solve(s) {
        const g = (s.indoors && h.ctx.services.interiors?.heroGrade) || null;
        if (g !== seen || (g && g.light !== lit)) {
          seen = g; lit = g?.light;
          if (g) { Object.assign(now, placeOf(g)); boost = sunGain(now); }
        }
        now.daylight = h.env.daylight?.level ?? 1;

        gain = seen && h.sun.strength.value >= 1 ? 1 + (boost - 1) * smooth(0.6, 0.7, s.weather.sun) : 1;
      },

      preRender() {
        const leak = h.room.sunLeak;
        if (leak.value > 0) leak.value = gain;
      },
    };
  },
});
