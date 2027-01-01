import type { Bounds } from '../core/data.ts';
import { cut, type Any } from './api.ts';
import { fence } from './mission-fence.ts';

interface Held { playBounds<T extends Bounds | undefined>(world: T): T }
const held = Object.values(import.meta.glob<Held>('./build-bounds.ts', { eager: true }))[0];

export const lane = {
  open() {
    const b = (cut as Any).district && held?.playBounds<Bounds | undefined>(undefined);
    if (!b) return;
    fence.reach = { ...b };
    cut.notes.mission = fence;
  },
};
