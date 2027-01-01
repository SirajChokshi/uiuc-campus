import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { type Rig, foot, thigh, toe } from '../rig.ts';

const e = new Euler(0, 0, 0, 'YXZ'), hip = new Vector3();
const HEEL = 0.09, SINK = 0.1;

export function propFoot(R: Rig, side: number, lift: number, roll: number, at: Vector3, turn: Quaternion) {
  const dir = side ? 1 : -1, f = foot(side), t = thigh(side), sn = Math.sin(roll), cs = Math.cos(roll);
  const reach = (R.len(t, t + 1) + R.len(t + 1, f)) * 0.985;
  hip.copy(R.at[t]).add(R.root).sub(R.at[0]).add(R.rest[0]);
  const floor = (x: number) => (R.rest[f].y - lift - x * sn) / cs;
  at.set(dir * 0.32, 0, hip.z - 0.12); at.y = floor(at.x);
  let short = at.distanceTo(hip) - reach, heel = 0, sink = 0;
  if (short > 0) {
    const k = Math.min(1, short / 0.06);
    at.x -= dir * 0.06 * k; at.z += 0.08 * k; at.y = floor(at.x);
    short = Math.max(0, at.distanceTo(hip) - reach);
    heel = Math.min(HEEL, short); sink = Math.min(SINK, short - heel);
    at.y += heel;
  }
  const span = R.rest[f].z - R.rest[toe(side)].z;
  turn.setFromEuler(e.set(-Math.asin(Math.min(0.8, heel / span)), 0, -roll));
  return sink;
}
