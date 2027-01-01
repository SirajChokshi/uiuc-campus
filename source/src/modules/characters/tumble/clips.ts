import type { Clip } from '../anims.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, sx } from '../rig.ts';
import { HARD, HARD_FRAMES, HARD_LANDS, hardTumble, restAfter } from './hard.ts';
import type { TumbleAnim, TumbleWay } from './names.ts';
import { clamp, ease, mirror, mix, sequence, type Arm, type Key, type Leg, type P, type Track } from './poser.ts';
import { spare, ways, type Pose } from './track.ts';

const sole = (s: number, x: number, z: number, o: { knee?: P; yaw?: number; pitch?: number; lift?: number } = {}): Leg => {
  const pitch = o.pitch ?? 0;
  return { at: [x, 0.083 + (o.lift ?? 0) + Math.max(0, -pitch) * 0.11 + Math.max(0, pitch) * 0.02, z], knee: o.knee ?? [sx(s) * 0.15, 0.1, -1], flat: 1, yaw: o.yaw ?? -sx(s) * 0.12, pitch };
};
const leg = (at: P, knee: P, flex = -0.3): Leg => ({ at, knee, flex });
const reach = (s: number, at: P, elbow: P = [sx(s) * 0.5, -0.6, 0.7], grip = -0.1): Arm => ({ at, elbow, grip });
const palm = (s: number, x: number, z: number, dx = 0, dz = -1, elbow: P = [sx(s) * 0.6, 0.3, 1]): Arm => ({ at: [x, 0.05, z], elbow, palm: [0, -1, 0], point: [dx, -0.15, dz], grip: -0.1 });

const STAND: Key = {
  hip: [0, 0.94, 0.04], tip: [0.02, 0, 0], bend: [0.02, 0, 0], nod: [-0.02, 0, 0],
  legs: [sole(0, -0.11, -0.02), sole(1, 0.11, 0.02)],
  arms: [reach(0, [-0.24, 0.89, 0.0], [-0.2, 0, 1], 0.15), reach(1, [0.24, 0.89, 0.0], [0.2, 0, 1], 0.15)],
};


const PRONE: Key = {
  hip: [0, 0.43, -0.08], tip: [1.05, 0.04, -0.08], bend: [0.12, 0.1, 0], nod: [-0.75, 0.15, 0],
  legs: [leg([-0.13, 0.1, 0.34], [0, -1, -0.5], -0.9), sole(1, 0.2, -0.3, { knee: [0.5, 0.3, -1], yaw: -0.3 })],
  arms: [palm(0, -0.2, -0.62, 0.1, -1, [-0.5, 0.2, 1]), palm(1, 0.22, -0.66, -0.1, -1, [0.6, 0.3, 1])],
};
const FORWARD: Track = [
  [0, STAND],
  [0.14, {
    hip: [0, 0.9, -0.08], tip: [0.3, 0.03, -0.1], bend: [0.05, -0.1, 0.05], nod: [-0.2, 0.15, 0],
    legs: [sole(0, -0.12, 0.16, { pitch: -0.5 }), sole(1, 0.14, -0.24, { lift: 0.12 })],
    arms: [reach(0, [-0.5, 1.2, -0.42], [-1, -0.7, 0.3]), reach(1, [0.52, 1.08, -0.34], [1, -0.7, 0.3])],
  }],
  [0.36, {
    hip: [0, 0.68, -0.14], tip: [0.85, 0.05, -0.08], bend: [0.05, 0.05, 0], nod: [-0.55, 0.1, 0],
    legs: [leg([-0.13, 0.3, 0.55], [0, -0.6, -1]), sole(1, 0.17, -0.28, { knee: [0.3, 0.1, -1], pitch: -0.2 })],
    arms: [reach(0, [-0.24, 0.42, -0.78], [-0.6, 0.2, 1]), reach(1, [0.26, 0.48, -0.8], [0.6, 0.2, 1])],
  }],
  [0.56, { ...PRONE, hip: [0, 0.47, -0.1], tip: [1.25, 0.04, -0.08], bend: [0.1, 0.1, 0], nod: [-0.7, 0.1, 0],
    legs: [leg([-0.13, 0.2, 0.42], [0, -1, -0.5], -0.7), PRONE.legs[1]] }],
  [0.72, { ...PRONE, hip: [0, 0.39, -0.16], tip: [1.18, 0.06, -0.08], bend: [0.12, 0.12, 0], nod: [-0.6, 0.1, 0] }],
  [1, PRONE],
];
const FORWARD_UP: Track = [
  [0, PRONE],
  [0.28, {
    hip: [0.02, 0.46, -0.06], tip: [0.5, 0.03, -0.05], bend: [0.2, 0.08, 0], nod: [-0.5, 0.05, 0],
    legs: [leg([-0.13, 0.13, 0.36], [0, -1, -0.5], -0.5), sole(1, 0.18, -0.28, { knee: [0.4, 0.3, -1], yaw: -0.25 })],
    arms: [reach(0, [-0.26, 0.42, -0.4], [-0.6, 0, 1], 0.1), reach(1, [0.22, 0.6, -0.4], [0.8, 0, 0.6], 0.2)],
  }],
  [0.55, {
    hip: [0.05, 0.62, -0.1], tip: [0.4, 0, -0.05], bend: [0.18, 0.05, 0], nod: [-0.45, 0, 0],
    legs: [sole(0, -0.13, 0.3, { pitch: -0.8 }), sole(1, 0.14, -0.14, { knee: [0.25, 0.2, -1], yaw: -0.15 })],
    arms: [reach(0, [-0.27, 0.72, -0.42], [-0.5, -0.3, 1], 0.15), reach(1, [0.3, 0.72, -0.22], [0.5, -0.3, 1], 0.15)],
  }],
  [0.8, {
    hip: [0.01, 0.87, -0.01], tip: [0.12, 0, 0], bend: [0.05, 0, 0], nod: [-0.12, 0, 0],
    legs: [sole(0, -0.12, 0.04, { lift: 0.06, pitch: -0.2 }), sole(1, 0.12, 0.0)],
    arms: [reach(0, [-0.27, 0.86, -0.12], [-0.3, -0.2, 1], 0.15), reach(1, [0.27, 0.86, -0.05], [0.3, -0.2, 1], 0.15)],
  }],
  [1, STAND],
];


const SEATED: Key = {
  hip: [0, 0.14, 0.2], tip: [-0.6, 0, 0.06], bend: [0.28, -0.05, 0], nod: [0.3, -0.12, 0],
  legs: [sole(0, -0.17, -0.22, { knee: [-0.35, 1, -0.4], yaw: 0.2 }), leg([0.2, 0.1, -0.52], [0.4, 1, -0.2], 0.1)],
  arms: [palm(0, -0.28, 0.58, -0.5, 0.8, [-0.4, 0, 1]), palm(1, 0.28, 0.56, 0.5, 0.8, [0.4, 0, 1])],
};
const BACK: Track = [
  [0, STAND],
  [0.14, {
    hip: [0, 0.88, 0.12], tip: [-0.28, 0, 0.08], bend: [0.08, 0.08, 0], nod: [0.15, -0.1, 0],
    legs: [sole(0, -0.13, -0.06), sole(1, 0.14, 0.24, { lift: 0.1 })],
    arms: [reach(0, [-0.46, 1.24, -0.24], [-1, -0.8, 0.2]), reach(1, [0.48, 1.16, -0.2], [1, -0.8, 0.2])],
  }],
  [0.36, {
    hip: [0, 0.52, 0.22], tip: [-0.65, 0, 0.06], bend: [0.3, 0.05, 0], nod: [0.3, -0.05, 0],
    legs: [leg([-0.16, 0.3, -0.32], [-0.3, 1, -0.4], 0), sole(1, 0.16, -0.1, { knee: [0.3, 1, -0.5] })],
    arms: [reach(0, [-0.4, 0.75, 0.05], [-1, -0.4, 0.5]), reach(1, [0.4, 0.8, 0.0], [1, -0.4, 0.5])],
  }],
  [0.56, {
    hip: [0, 0.13, 0.22], tip: [-0.85, 0, 0.06], bend: [0.4, 0, 0], nod: [0.4, -0.05, 0],
    legs: [leg([-0.18, 0.38, -0.3], [-0.3, 1, -0.4], 0.1), leg([0.2, 0.3, -0.45], [0.4, 1, -0.3], 0.1)],
    arms: [palm(0, -0.3, 0.68, -0.5, 0.8, [-0.6, 0, 1]), palm(1, 0.3, 0.66, 0.5, 0.8, [0.6, 0, 1])],
  }],
  [0.74, { ...SEATED, hip: [0, 0.17, 0.22], tip: [-0.7, 0, 0.06], bend: [0.38, 0, 0], nod: [0.25, -0.08, 0],
    legs: [leg([-0.18, 0.16, -0.25], [-0.35, 1, -0.4], 0.2), leg([0.2, 0.18, -0.5], [0.4, 1, -0.3], 0.1)],
    arms: [palm(0, -0.29, 0.63, -0.5, 0.8, [-0.5, 0, 1]), palm(1, 0.29, 0.61, 0.5, 0.8, [0.5, 0, 1])] }],
  [1, SEATED],
];
const BACK_UP: Track = [
  [0, SEATED],
  [0.25, {
    hip: [0.03, 0.19, 0.14], tip: [0.2, 0.2, -0.05], bend: [0.55, -0.15, 0.05], nod: [-0.5, 0.1, 0],
    legs: [sole(0, -0.17, -0.2, { knee: [-0.35, 1, -0.6], yaw: 0.2 }), sole(1, 0.2, -0.08, { knee: [0.6, 1, -0.6], yaw: -0.35, pitch: -0.3 })],
    arms: [reach(0, [-0.18, 0.5, -0.4], [-1, 0, 0.4], 0.2), palm(1, 0.36, 0.22, 0.6, -1, [0.8, 0, 0.6])],
  }],
  [0.4, {
    hip: [0.02, 0.3, 0.06], tip: [0.6, 0.12, -0.05], bend: [0.35, -0.1, 0], nod: [-0.6, 0.05, 0],
    legs: [sole(0, -0.17, -0.2, { knee: [-0.35, 0.5, -1], yaw: 0.2 }), sole(1, 0.18, 0.04, { knee: [0.4, 0, -1], yaw: -0.25, pitch: -0.6 })],
    arms: [reach(0, [-0.22, 0.45, -0.48], [-0.8, 0, 0.6], 0.2), reach(1, [0.34, 0.2, -0.05], [0.8, 0, 0.6], 0.05)],
  }],
  [0.58, {
    hip: [-0.02, 0.56, 0.02], tip: [0.45, 0, 0], bend: [0.2, 0, 0], nod: [-0.5, 0, 0],
    legs: [sole(0, -0.16, -0.17, { knee: [-0.3, 0.3, -1], yaw: 0.2 }), sole(1, 0.16, 0.16, { pitch: -0.7 })],
    arms: [reach(0, [-0.24, 0.62, -0.4], [-0.7, -0.2, 1], 0.2), reach(1, [0.3, 0.58, -0.2], [0.6, -0.2, 1], 0.15)],
  }],
  [0.78, {
    hip: [0, 0.82, 0.02], tip: [0.16, 0, 0], bend: [0.08, 0, 0], nod: [-0.18, 0, 0],
    legs: [sole(0, -0.14, -0.08, { knee: [-0.2, 0.1, -1] }), sole(1, 0.13, 0.08, { lift: 0.06, pitch: -0.25 })],
    arms: [reach(0, [-0.28, 0.8, -0.15], [-0.3, -0.2, 1], 0.15), reach(1, [0.28, 0.8, -0.12], [0.3, -0.2, 1], 0.15)],
  }],
  [1, STAND],
];


const SIDE: Key = {
  hip: [0.12, 0.19, 0], tip: [0.1, 0.9, 0], bend: [0.1, 0.1, -0.4], nod: [0.05, 0.2, -0.3],
  legs: [leg([-0.4, 0.12, -0.05], [-0.2, 0.4, -1], -0.4), leg([-0.36, 0.08, 0.05], [-0.6, 0, -1], -0.4)],
  arms: [reach(0, [0.3, 0.38, -0.28], [-0.3, -0.6, -0.7], 0.15), palm(1, 0.62, -0.06, 1, -0.2, [0.2, 0, 1])],
};
const RIGHT: Track = [
  [0, STAND],
  [0.14, {
    hip: [0.12, 0.9, 0.04], tip: [0.05, 0.22, 0], bend: [0.08, 0, -0.05], nod: [0, 0, -0.2],
    legs: [sole(0, -0.16, -0.02, { pitch: -0.4 }), sole(1, 0.3, 0.02, { lift: 0.1 })],
    arms: [reach(0, [-0.48, 1.3, -0.05], [0, -1, 0.5]), reach(1, [0.72, 1.15, -0.08], [0, -1, 0.5])],
  }],
  [0.36, {
    hip: [0.16, 0.58, 0.02], tip: [0.1, 0.6, 0], bend: [0.1, 0.05, -0.15], nod: [0, 0.1, -0.35],
    legs: [leg([-0.3, 0.3, -0.08], [0, 0.3, -1]), leg([0.02, 0.12, 0.04], [0.2, 0, -1], -0.3)],
    arms: [reach(0, [-0.3, 1.0, -0.12], [-0.3, -1, 0.5]), reach(1, [0.68, 0.42, -0.06], [0.2, 0, 1])],
  }],
  [0.56, { ...SIDE, hip: [0.14, 0.24, 0], tip: [0.1, 1.0, 0], bend: [0.1, 0.1, -0.25],
    legs: [leg([-0.45, 0.45, -0.12], [-0.2, 0.6, -1], -0.4), leg([-0.45, 0.14, 0.02], [-0.6, 0, -1], -0.4)],
    arms: [reach(0, [0.05, 0.72, -0.3], [-0.6, -0.6, 0.3]), SIDE.arms[1]] }],
  [0.74, { ...SIDE, hip: [0.13, 0.18, 0], tip: [0.12, 1.02, 0], bend: [0.1, 0.1, -0.32], nod: [0.05, 0.15, -0.4],
    legs: [leg([-0.42, 0.2, -0.06], [-0.2, 0.4, -1], -0.4), SIDE.legs[1]],
    arms: [reach(0, [0.32, 0.5, -0.3], [-0.3, -0.6, -0.7]), SIDE.arms[1]] }],
  [1, SIDE],
];
const RIGHT_UP: Track = [
  [0, SIDE],
  [0.26, {
    hip: [0.0, 0.3, 0.02], tip: [0.45, 0.45, 0], bend: [0.25, 0, -0.2], nod: [-0.35, 0.1, -0.2],
    legs: [sole(0, -0.28, -0.2, { knee: [-0.3, 0.6, -1], yaw: 0.3 }), leg([-0.25, 0.1, 0.3], [0.3, -0.6, -1], -0.7)],
    arms: [reach(0, [-0.15, 0.45, -0.4], [-1, 0, 0.4], 0.15), reach(1, [0.42, 0.25, -0.18], [0.6, 0, 1], 0)],
  }],
  [0.52, {
    hip: [-0.06, 0.55, 0.02], tip: [0.45, 0.1, 0], bend: [0.2, 0, -0.05], nod: [-0.5, 0, -0.05],
    legs: [sole(0, -0.2, -0.14, { knee: [-0.3, 0.3, -1], yaw: 0.25 }), sole(1, 0.12, 0.24, { pitch: -0.7 })],
    arms: [reach(0, [-0.3, 0.65, -0.35], [-0.6, -0.3, 1], 0.15), reach(1, [0.22, 0.62, -0.3], [0.6, -0.3, 1], 0.15)],
  }],
  [0.78, {
    hip: [-0.02, 0.85, 0.03], tip: [0.12, 0, 0], bend: [0.06, 0, 0], nod: [-0.12, 0, 0],
    legs: [sole(0, -0.13, -0.04), sole(1, 0.12, 0.06, { lift: 0.06, pitch: -0.2 })],
    arms: [reach(0, [-0.29, 0.84, -0.1], [-0.3, -0.2, 1], 0.15), reach(1, [0.28, 0.84, -0.1], [0.3, -0.2, 1], 0.15)],
  }],
  [1, STAND],
];


function wobble(dx: number, dz: number) {
  return (r: Rig, t: number) => {
    const k = t < 0.28 ? ease(0, 0.28, t) : t < 0.72 ? mix(1, -0.22, ease(0.28, 0.72, t)) : mix(-0.22, 0, ease(0.72, 1, t));
    const loose = ease(0, 0.2, t) * (1 - ease(0.6, 1, t)), w = Math.sin(t * Math.PI * 3);
    const lead = dz ? (dz < 0 ? 0 : 1) : dx > 0 ? 1 : 0;
    r.root.set(dx * 0.13 * k, -0.012 - 0.07 * loose + 0.012 * w * loose, dz * 0.12 * k);
    r.bend(HIPS, 0.02 - dz * 0.2 * k, 0.08 * w * loose, dx * 0.1 * k);
    for (const i of [SPINE, CHEST]) r.bend(i, 0.01 - dz * 0.12 * k, -0.1 * w * loose, dx * 0.11 * k);
    r.bend(NECK, dz * 0.08 * k - 0.01, dx * 0.12 * loose, -dx * 0.08 * k).bend(HEAD, dz * 0.12 * k - 0.01, dx * 0.2 * loose, -dx * 0.12 * k);
    r.fk();
    for (const s of [0, 1]) {
      const first = s === lead, a0 = first ? 0.02 : 0.24, a1 = a0 + 0.24;
      const out = ease(a0, a1, t), back = ease(a1, 1, t), d = (first ? 0.24 : 0.14) * out * (1 - back) - 0.1 * Math.sin(Math.PI * clamp(t / a1)) * (first ? 0.3 : 1);
      const lift = Math.sin(Math.PI * clamp((t - a0) / (a1 - a0))) * 0.11 + Math.sin(Math.PI * clamp((t - a1) / (0.95 - a1))) * 0.04;
      const side = dx * (first ? 1 : 0.4) * d;
      const x = sx(s) * 0.11 + side, z = (s ? 0.02 : -0.02) + dz * d + (dx && !first ? 0.06 * out * (1 - back) : 0);
      r.leg(s, x, r.rest[foot(0)].y + lift, z, -0.3 * (lift / 0.11), -sx(s) * (0.1 + 0.1 * loose), 0.1 + 0.15 * loose);
      const ph = Math.sin(t * Math.PI * 3 + s * 2.6) * loose;
      const inward = dx * sx(s);
      r.swing(s, 0.02 + loose * ((dz > 0 ? 0.8 : dz < 0 ? 0.6 : 0.35) + 0.4 * ph), 0.13 + loose * (0.7 + 0.25 * inward - 0.2 * ph), 0.2 + 0.45 * loose + 0.15 * ph, 0.15 + (dz < 0 ? -0.3 : 0.1) * loose, 0.2);
      r.grip(s, mix(0.15, -0.25, loose));
    }
    r.fk();
  };
}

export const FALL = 0.85, LANDS = 0.476, RISE = 1, WOBBLE = 0.8;

const fwd = sequence(FORWARD), back = sequence(BACK), right = sequence(RIGHT), rightUp = sequence(RIGHT_UP);

interface Take { fall: Pose; rise: Pose; wobble: Pose }
const GENERATED: Record<TumbleWay, Take> = {
  forward: { fall: fwd, rise: sequence(FORWARD_UP), wobble: wobble(0, -1) },
  back: { fall: back, rise: sequence(BACK_UP), wobble: wobble(0, 1) },
  right: { fall: right, rise: rightUp, wobble: wobble(1, 0) },
  left: { fall: mirror(right), rise: mirror(rightUp), wobble: wobble(-1, 0) },
};

function later(make: (r: Rig) => Pose): Pose {
  let made: Pose | null = null, of = NaN;
  return (r, t) => {
    if (!made || of !== r.rest[HEAD].y) { made = make(spare(r)); of = r.rest[HEAD].y; }
    made(r, t);
  };
}

function tumbleClips(takes: Record<TumbleWay, Take>) {
  const once = (name: string, dur: number, fade: number, frames: number, pose: Pose, more?: Partial<Clip>): Clip => ({ name: name as TumbleAnim, dur, loop: false, fade, frames, pose, ...more });
  return ways.flatMap((w) => {
    const k = takes[w], end = takes[restAfter(w)], n = `tumble_${w}`;
    return [
      once(n, FALL, 0.08, 26, k.fall, { impact: LANDS }),
      once(`${n}_up`, RISE, 0.1, 30, k.rise),
      once(`${n}_hard`, HARD, 0.06, HARD_FRAMES, later((r) => hardTumble(r, w, end.fall)), { impact: HARD_LANDS }),
      once(`${n}_hard_up`, RISE, 0.1, 30, end.rise),
      once(`wobble_${w}`, WOBBLE, 0.07, 24, k.wobble, { planted: true }),
    ];
  });
}
export const TUMBLE_CLIPS: Clip[] = tumbleClips(GENERATED);
