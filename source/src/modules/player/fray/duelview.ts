import { DuelView } from '../entry-gangcam/duel.ts';
import { groupSteers } from './gangview.ts';
import type { FrameView } from '../melee/frame.ts';
import type { Shot } from './api.ts';

const views = new WeakMap<object, DuelView>();

export function duelView(s: Shot, m: FrameView) {
  if (groupSteers(s.who)) return;
  let v = views.get(s.who);
  if (!v) views.set(s.who, (v = new DuelView()));
  v.aim(s, m);
}
