import { GroupView } from '../entry-gangcam/group.ts';
import type { FightFrame, FrameView } from '../melee/frame.ts';
import type { Shot } from './api.ts';

const views = new WeakMap<object, GroupView>();

export function gangView(s: Shot, m: FrameView) {
  let v = views.get(s.who);
  if (!v) { if (m.hostile.length < 2) return; views.set(s.who, (v = new GroupView())); }
  v.aim(s, m);
}

export function settleGangView(f: FightFrame) { views.get(f)?.settle(f); }

export const groupSteers = (who: object) => !!views.get(who)?.steering;
