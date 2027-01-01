import { Quaternion, Vector3 } from 'three/webgpu';
import type { Rig } from '../../characters/rig.ts';
import { smooth } from '../ride.ts';

const THIGH = 20, FOOT = 22, HEAD = 4, SPINE = 1;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const goal = new Vector3(), axis = new Vector3(), q = new Quaternion(), sole = new Quaternion();

export function nudge(rig: Rig, u: number, ahead: number, lag: number, size: number) {
  if (u <= 0 || u >= 1 || typeof rig.reach !== 'function') return;
  const w = smooth(0, 0.25, u) * (1 - smooth(0.65, 1, u)), pop = smooth(0.3, 0.55, u);
  for (const [i, lean] of [[SPINE, 0.22], [HEAD, 0.45]]) rig.local[i].multiply(q.setFromAxisAngle(X, -lean * w));
  rig.fk();
  const ankle = rig.rest[FOOT].y, reach = Math.min(0.45, Math.max(0.25, ahead - 0.15)) / size;
  goal.set(0.1 / size, ankle + (0.04 + 0.2 * pop) / size, -reach - (0.08 * pop) / size).applyAxisAngle(Y, -lag);
  goal.lerp(rig.at[FOOT], 1 - w);
  sole.copy(rig.world[FOOT]).premultiply(q.setFromAxisAngle(axis.set(1, 0, 0).applyAxisAngle(Y, -lag), (0.15 + 0.4 * pop) * w));
  rig.reach(THIGH, goal);
  rig.turnTo(FOOT, sole);
  rig.fk();
}
