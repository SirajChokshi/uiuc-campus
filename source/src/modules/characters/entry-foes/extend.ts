import { Quaternion, Vector3 } from 'three/webgpu';
import { addBend, arm, clamp, damp, ease } from '../motionfx/pose.ts';
import type { MotionExtension, PoseFrame } from '../motionfx/registry.ts';
import { CHEST, HEAD, NECK, SPINE, clav, foot, sx, thigh, type Rig } from '../rig.ts';
import { bearingOf } from './bearing.ts';

const at = new Vector3(), elbow = new Vector3(), palm = new Vector3(), point = new Vector3(), q = new Quaternion();
const ankle = [new Vector3(), new Vector3()], sole = [new Quaternion(), new Quaternion()], Z = new Vector3(0, 0, 1);
const OPEN = new Set<string>(['idle', 'walk', 'run', 'calm_down']);

export function poseBearing(r: Rig, f: PoseFrame) {
  const a = f.animator, b = bearingOf(a);
  if (!b) return;
  const dt = clamp(f.dt, 0, 0.1), open = OPEN.has(a.shown) && !a.clock;
  b.y += ((open ? b.yield : 0) - b.y) * damp(open && b.yield > b.y ? 11 : 6, dt);
  b.s += ((open ? b.sore * (1 - b.yield) : 0) - b.s) * damp(open ? 4 : 8, dt);
  b.t += dt;
  const Y = ease(0, 1, b.y), S = ease(0, 1, b.s);
  if (Y < 0.01 && S < 0.01) return;
  const X = sx(b.side), t = b.t, still = 1 - ease(0.2, 1, a.moving ? a.vel : 0);
  const heave = Math.sin(t * 5), shake = Math.sin(t * 11) * (1 - ease(0.6, 1.8, t));

  const sink = (0.06 * Y + 0.03 * S) * still;
  if (sink > 0.002) {
    for (let i = 0; i < 2; i++) { ankle[i].copy(r.at[foot(i)]); sole[i].copy(r.world[foot(i)]); }
    r.root.y -= sink; r.fk();
    for (let i = 0; i < 2; i++) { r.reach(thigh(i), ankle[i], 0.03); r.turnTo(foot(i), sole[i]); }
  }
  const lean = -0.1 * Y + (0.24 + 0.03 * heave) * S, turn = X * 0.1 * Y - X * 0.16 * S, tilt = X * 0.14 * S;
  addBend(r, SPINE, lean * 0.5, turn * 0.5, tilt * 0.5);
  addBend(r, CHEST, lean * 0.5, turn * 0.5, tilt * 0.5);
  const down = 0.14 * Y + 0.04 * S, look = (X * 0.12 + 0.22 * shake) * Y - turn * 0.6;
  addBend(r, NECK, down * 0.4, look * 0.4, -tilt * 0.3);
  addBend(r, HEAD, down * 0.6, look * 0.6, -tilt * 0.3);
  for (let i = 0; i < 2; i++) r.local[clav(i)].multiply(q.setFromAxisAngle(Z, sx(i) * (0.16 * Y + 0.06 * heave * S)));
  r.fk(SPINE);

  const hands = a.layer || a.held ? 0 : 1;
  if (!hands) return;
  if (S > 0.01) {
    r.carry(CHEST, X * 0.15, 1.12, -0.17, at);
    arm(r, b.side, S, at, elbow.set(X, -0.4, 0.5), palm.set(-X * 0.5, 0, 1).applyQuaternion(r.world[CHEST]), point.set(-X, -0.1, -0.2).applyQuaternion(r.world[CHEST]), 0.2);
  }
  if (Y > 0.01) for (let i = 0; i < 2; i++) {
    const x = sx(i), push = Math.sin(t * 7 + i * 1.3);
    r.carry(CHEST, x * 0.4, 1.66 + 0.02 * push, -0.16 - 0.03 * push, at);
    arm(r, i, Y, at, elbow.set(x, -0.7, -0.1), palm.set(0, 0, -1), point.set(x * 0.2, 1, 0), -0.3);
  }
}

export default { hook: () => poseBearing } satisfies MotionExtension;
