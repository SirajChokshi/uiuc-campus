import { defineFeature } from '../../features.ts';

const SHARE = 0.6;
const MOST = 3.5;

export const peopleGain = (g: number) => (g <= 1 ? Math.max(0, g) : Math.min(MOST, 1 + (g - 1) * SHARE));

interface Told { gain: number; carry(k: number): void }

export default defineFeature({
  name: 'homesun-beam',
  order: 29,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    if (!h.sun.cascades) return null;
    let held: Told | null = null, was = 1;
    return {
      preRender() {
        const t: Told | null | undefined = h.shared.homeSun, leak = h.room.sunLeak;
        if (!t || !h.state.indoors || !h.state.shell || !(leak.value > 0)) return;
        held = t; was = leak.value;
        leak.value = peopleGain(t.gain);
        t.carry(leak.value);
      },
      postRender() {
        if (!held) return;
        h.room.sunLeak.value = was; held.carry(1); held = null;
      },
    };
  },
});
