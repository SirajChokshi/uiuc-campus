import { smooth } from './weather.ts';

export function glint(sun: number, flash = 0) {
  const open = smooth(0.2, 0.6, sun);
  return open + (1 - open) * Math.min(1, flash * 4);
}
