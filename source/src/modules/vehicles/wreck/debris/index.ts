import type { Slice } from '../state.ts';
import { linkDebris } from './link.ts';
import { Debris } from './system.ts';

export { bodyWithout, splitLost } from './real.ts';

let live: Debris | null = null;
export const running = () => live;

export const slice: Slice = {
  open(stage) {
    live = stage.ctx.camera ? new Debris(stage) : null;
    linkDebris(live);
  },
  blow: (w, b) => live?.blow(w, b),
  worn: (w, k) => live?.worn(w, k),
  mend: (w) => live?.mend(w),
  frame: (dt, cars) => live?.frame(dt, cars),
  pack: (f) => live?.pack(f),
  draw: (f) => live?.draw(f) ?? false,
  release: (parts) => live?.release(parts),
};
