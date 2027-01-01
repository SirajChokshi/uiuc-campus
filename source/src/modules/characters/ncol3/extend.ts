import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { addBend, arm, clamp, damp, ease, TAU } from '../motionfx/pose.ts';
import type { MotionExtension, PoseHook } from '../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, clav, foot, fore, sx, thigh, upper, type Rig } from '../rig.ts';

export interface Bearing {
  limp: number;
  ribs: number;
  wind: number;
  side: 0 | 1;
  breath: number;
  arms: boolean;
  on: boolean;
}

let shown: Bearing | null = null, owner: Animator | null = null;

export function carry(ch: object | null, b: Bearing | null) {
  owner = ch && b ? (ch as { member?: { anim?: Animator } }).member?.anim ?? null : null;
  shown = owner ? b : null;
}
export function carryOn(a: Animator | null, b: Bearing | null) { owner = b ? a : null; shown = a ? b : null; }

export function load(phase: number, start: number, len: number) {
  const d = (((phase - start - len / 2) % 1) + 1.5) % 1 - 0.5;
  return 0.5 + 0.5 * Math.cos(TAU * clamp(d / 0.36, -1, 1) * 0.5);
}

const ankle = [new Vector3(), new Vector3()], sole = [new Quaternion(), new Quaternion()];
const at = new Vector3(), elbow = new Vector3(), palm = new Vector3(), point = new Vector3(), q = new Quaternion();
const Z = new Vector3(0, 0, 1), Y = new Vector3(0, 1, 0), X1 = new Vector3(1, 0, 0);
const inChest = (r: Rig, out: Vector3, x: number, y: number, z: number) => out.set(x, y, z).applyQuaternion(r.world[CHEST]);

export function bearingHook(): PoseHook {
  let w = 0, free = 0, go = 0, limp = 0, ribs = 0, wind = 0;
  return (r, f) => {
    const a = f.animator, B = shown;
    if (!B || a !== owner) { w = free = limp = ribs = wind = 0; return; }
    const dt = clamp(f.dt, 0, 0.1), moving = a.moving && !!a.gaits;
    const plain = (moving || (a.anim === 'idle' && a.shown === 'idle' && !a.shotLength)) && !a.clock && !a.held && (a.ctl?.intent?.left ?? 0) > 0;
    const open = B.on && plain;
    if (B.limp + B.ribs + B.wind <= 0 && limp + ribs + wind < 0.002) { limp = ribs = wind = 0; w = open ? 1 : 0; free = B.arms && !a.layer ? 1 : 0; go = moving ? 1 : 0; return; }
    w += ((open ? 1 : 0) - w) * damp(open ? 5 : 14, dt);
    if (w < 0.005) { if (!open) w = 0; return; }
    const k = damp(4, dt);
    limp += (B.limp - limp) * k; ribs += (B.ribs - ribs) * k; wind += (B.wind - wind) * k;
    go += ((moving ? 1 : 0) - go) * damp(8, dt);
    const hands = B.arms && !a.layer;
    free += ((hands ? 1 : 0) - free) * damp(hands ? 4 : 14, dt);

    const s = B.side, o = 1 - s, X = sx(s);
    const L = limp * w, H = ribs * w, T = wind * w;
    const C = a.cur.feet, speed = moving ? a.vel : 0;
    const run = ease(2, 4, speed), still = 1 - go;
    const swell = C && moving ? load(a.phase, C.start[s], C.len[s]) : 0;
    const step = swell * L * go;
    const u = B.breath, heave = (u < 0.4 ? ease(0, 0.4, u) : 1 - ease(0.4, 1, u)) * T;

    const sink = 0.075 * step * (1 - 0.25 * run) + 0.03 * L * still + 0.02 * T * still;
    const shift = X * 0.04 * step - X * 0.06 * L * still;
    if (sink > 0.001 || Math.abs(shift) > 0.001) {
      for (let i = 0; i < 2; i++) { ankle[i].copy(r.at[foot(i)]); sole[i].copy(r.world[foot(i)]); }
      r.root.x += shift; r.root.y -= sink;
      r.fk();
      for (let i = 0; i < 2; i++) { r.reach(thigh(i), ankle[i], 0.03); r.turnTo(foot(i), sole[i]); }
    }

    const lean = 0.12 * L + 0.14 * step + 0.2 * H + (0.26 + 0.08 * still) * T - 0.1 * heave;
    const tilt = X * (0.2 * step + 0.12 * H + 0.07 * L * still);
    const turn = -X * 0.14 * H;
    addBend(r, SPINE, lean * 0.5, turn * 0.5, tilt * 0.5);
    addBend(r, CHEST, lean * 0.5, turn * 0.5, tilt * 0.5);
    const down = 0.12 * H + 0.1 * L + 0.18 * T - 0.12 * heave - lean * 0.4;
    addBend(r, NECK, down * 0.4, -turn * 0.3, -tilt * 0.3);
    addBend(r, HEAD, down * 0.6, -turn * 0.3, -tilt * 0.3);
    for (let i = 0; i < 2; i++) {
      const up = 0.24 * heave + (i === s ? -0.08 * H : 0), fwd = 0.12 * T + (i === s ? 0.14 * H : 0);
      r.local[clav(i)].multiply(q.setFromAxisAngle(Z, sx(i) * up));
      r.local[clav(i)].multiply(q.setFromAxisAngle(Y, sx(i) * fwd));
    }
    r.fk(SPINE);

    const F = free * w;
    if (F < 0.01) return;
    const slack = wind * F;
    if (slack > 0.01) {
      for (let i = 0; i < 2; i++) {
        r.local[upper(i)].premultiply(q.setFromAxisAngle(Z, sx(i) * 0.16 * slack));
        r.local[fore(i)].multiply(q.setFromAxisAngle(X1, -0.5 * slack * run));
      }
      r.fk(clav(0));
    }
    const hips = ease(0.25, 0.6, wind) * F * still * (1 - ease(0.1, 0.4, ribs));
    if (hips > 0.01) for (let i = 0; i < 2; i++) {
      const x = sx(i);
      r.carry(HIPS, x * 0.21, 1.06, 0.0, at);
      arm(r, i, hips, at, elbow.set(x, 0, 0.45), palm.set(-x, -0.3, 0), point.set(-x * 0.2, -1, -0.5), 0.1);
    }
    const guard = ease(0.1, 0.5, ribs) * F * (1 - 0.6 * ease(5, 7, speed));
    if (guard > 0.01) {
      r.carry(CHEST, X * 0.17, 1.13, -0.15, at);
      arm(r, s, guard, at, elbow.set(X, -0.4, 0.5), inChest(r, palm, -X * 0.5, 0, 1), inChest(r, point, -X, -0.1, -0.2), 0.2);
    }
  };
}

export default { hook: bearingHook } satisfies MotionExtension;
