import { shotOf } from '../entry-roomcam/link.ts';
import type { FrameView } from '../melee/frame.ts';
import type { Shot } from './api.ts';

export function roomView(s: Shot, m: FrameView) {
  if (m.fromEyes) return;
  const R = shotOf(s.who);
  if (!R) return;
  const dodge = m.action === 'dodge';
  R.note(s.at, s.free, !!m.target, s.far - Math.hypot(s.at.x - s.me.x, s.at.z - s.me.z), dodge, m.hostile, s.dt, m.target);
  const turn = R.steer(s.yaw, s.free, dodge);
  if (turn !== null) s.goal = turn;
}
