import { descending } from '../modules/hud/vista.ts';
import type { Any } from './api.ts';

const TAIL = 2;

export function passingView() {
  let until = -Infinity;
  return (player: Any, t: number) => {
    if (player?.boarding) until = t + TAIL;
    return descending() || (t < until && until - t <= TAIL);
  };
}
