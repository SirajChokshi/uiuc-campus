
import { Vector3 } from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import type { CamInput } from '../camera.ts';
import { clamp, damp } from '../camrig/math.ts';

type Lead = (dt: number, s: CamInput) => void;
interface Rig { yaw: number; lead?: Lead | null }

const TURN = 2.4, ROUND = 3.6, PICKUP = 7;
const SETTLE = 1.5, JUMP = 0.25;

export function steadyTheft(cam: Rig, own: Lead, round = false) {
  const staged = cam.lead;
  if (!staged || staged === own) return;
  const last = new Vector3(), drift = new Vector3();
  const most = round ? ROUND : TURN;
  let rate = 0, speed = -1;
  cam.lead = (dt, s) => {
    const was = cam.yaw;
    staged(dt, s);
    if (s.mode !== 'foot' || dt <= 0) return;
    if (Math.abs(s.lookX) + Math.abs(s.lookY) <= 1e-3) {
      rate += (clamp(wrapAngle(cam.yaw - was) / dt, -most, most) - rate) * damp(PICKUP, dt);
      cam.yaw = wrapAngle(was + rate * dt);
    } else rate = 0;
    if (speed < 0) speed = s.speed;
    else {
      const gap = last.distanceTo(s.target);
      if (gap > Math.max(JUMP, 12 * dt) && gap < 4) drift.add(last).sub(s.target);
    }
    last.copy(s.target);
    drift.multiplyScalar(1 - damp(SETTLE, dt));
    s.target.add(drift);
    s.speed = speed += (s.speed - speed) * damp(5, dt);
  };
}
