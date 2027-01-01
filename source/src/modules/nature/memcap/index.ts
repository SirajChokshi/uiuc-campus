import { memcap, type Budget } from '../../../core/memcap/index.ts';
import { pixelHolder } from './pixels.ts';

export function holdNature(budget: Budget = memcap) {
  budget.hold(pixelHolder);
}
