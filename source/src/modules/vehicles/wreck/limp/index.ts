import type { Slice } from '../state.ts';
import { limping } from './hook.ts';
import { Limps } from './limps.ts';

let now: Limps | null = null;

export const slice: Slice = {
  open(stage) { now?.close(); limping.now = now = new Limps(stage); },
  blow(w, b) { now?.blow(w, b); },
  worn(w, k) { now?.worn(w, k); },
  mend(w) { now?.mend(w); },
  frame(dt) { now?.frame(dt); },
  pack(f) { now?.pack(f); },
};
