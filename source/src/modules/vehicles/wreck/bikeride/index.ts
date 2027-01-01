import type { Slice } from '../state.ts';
import { crooked } from './hook.ts';
import { Rides } from './rides.ts';

let now: Rides | null = null;

export const slice: Slice = {
  open(stage) { now?.drop(); crooked.now = now = new Rides(stage); },
  mend(w) { now?.mend(w); },
  frame(dt) { now?.frame(dt); },
};
