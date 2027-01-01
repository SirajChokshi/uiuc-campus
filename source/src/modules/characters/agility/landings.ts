import type { Rig } from '../rig.ts';
import { ARM, type Arm, type Figure, LEG, type Leg, Path, type V, armOn, legOn, mirrorPose, pose } from './figure.ts';
import { type Made, along } from './slides.ts';
import { ANKLE, STAND, drive, drawn, hang, out, stand, stride } from './stances.ts';

const pair = <T,>(right: T, left: T): [T, T] => [left, right];
const leg = (s: number, at: V, o: Partial<Leg> = {}): Leg => legOn(s, { at, knee: [0.1, 0.2, -1], ...o });
const fly = (s: number, at: V, flex = -0.35): Leg => leg(s, at, { follow: 1, flex });
const push = (s: number, at: V, pitch: number): Leg => leg(s, at, { sole: [pitch, 0, 0], toes: Math.max(0, -pitch) });
const spread = (s: number, at: V, o: Partial<Arm> = {}): Arm => out(s, at, { palm: [-0.7, -0.7, 0], ...o });
const brace = (s: number, x: number, z: number): Arm => ({ at: [x, 0.07, z], ground: 1, elbow: [s ? 0.8 : -0.8, 0.2, 0.6], palm: [0, -1, 0], point: [s ? 0.2 : -0.2, -0.5, -1], grip: 0.3 });

const wide = (lift = 0): [Leg, Leg] => pair(leg(1, [0.17, 0.15 + lift, 0.2], { sole: [-0.7, -0.1, 0], toes: 0.7, knee: [0.2, -0.2, -1] }), leg(0, [0.17, ANKLE + lift, -0.16], { knee: [0.25, 0.4, -1], sole: [0, -0.15, 0] }));
const HARD = new Path([
  [0, { hip: [0, 0.84, 0.04], pelvis: [0.15, 0, 0], spine: [0.2, 0, 0], look: [0.2, 0, 0], legs: pair(leg(1, [0.17, 0.12, 0.2], { sole: [-0.3, -0.1, 0], toes: 0.3 }), leg(0, [0.17, ANKLE + 0.01, -0.16], { sole: [0, -0.15, 0] })), arms: pair(spread(1, [0.32, -0.22, -0.12]), spread(0, [0.3, -0.18, -0.2])) }],
  [0.17, { hip: [0.02, 0.4, 0.08], pelvis: [0.55, 0.15, 0.08], spine: [0.6, -0.2, 0.12], look: [0.35, 0, 0], legs: wide(), arms: pair(brace(1, 0.2, -0.36), spread(0, [0.34, -0.12, 0.12], { point: [1, -0.4, 0.3] })) }],
  [0.32, { hip: [0.02, 0.44, 0.08], pelvis: [0.5, 0.12, 0.06], spine: [0.52, -0.16, 0.1], look: [0.15, 0, 0], legs: wide(), arms: pair(brace(1, 0.2, -0.36), spread(0, [0.3, -0.2, 0.1], { point: [0.8, -0.7, 0.2] })) }],
  [0.52, { hip: [0, 0.72, 0.06], pelvis: [0.2, 0.04, 0], spine: [0.22, -0.05, 0], look: [0.08, 0, 0], legs: pair(leg(1, [0.14, 0.13, 0.13], { sole: [-0.25, -0.1, 0] }), leg(0, [0.14, 0.13, -0.07], { sole: [0, -0.12, 0] })), arms: pair(hang(1, { at: [0.1, -0.45, -0.14] }), hang(0, { at: [0.14, -0.44, -0.04] })) }],
  [0.75, STAND],
]);

function carry(dur: number, deep: number, speed: number) {
  const T = (x: number) => x * dur, d = (a: number, b: number) => a + (b - a) * deep, travel = speed * dur;
  const z0 = -0.28, off = Math.min(0.36, 0.62 / travel);
  const kick = (y: number, z: number): V => [0.06, y + d(0.14, 0), z + d(0.16, 0)];
  const end = stride(0);
  end.legs[1] = fly(1, kick(0.42, 0.42));
  const keys: [number, Figure][] = [
    [0, { hip: [0, 0.86, 0.03], pelvis: [0.14, 0.1, 0], spine: [0.16, -0.2, 0], look: [0.1, 0, 0], legs: pair(push(1, [0.07, ANKLE + 0.01, z0], 0.05), fly(0, kick(0.42, 0.46))), arms: pair(spread(1, [0.28, -0.25, 0.05]), spread(0, [0.26, -0.22, -0.18])) }],
    [T(off * 0.75), { hip: [0, d(0.74, 0.62), 0.05], pelvis: [d(0.22, 0.35), 0.05, 0], spine: [d(0.24, 0.4), -0.1, 0], look: [0.15, 0, 0], legs: pair(push(1, [0.07, 0.11, z0 + travel * off * 0.75], -0.25), fly(0, [0.07, d(0.42, 0.3), d(0.24, 0.12)])), arms: pair(spread(1, [0.14, -0.4, -0.12], { point: [0.1, -1, -0.6] }), spread(0, [0.14, -0.4, -0.08], { point: [0.1, -1, -0.6] })) }],
    [T(0.55), { hip: [0, d(0.84, 0.76), 0.04], pelvis: [d(0.18, 0.26), -0.08, 0], spine: [d(0.18, 0.26), 0.16, 0], look: [0.08, 0, 0], legs: pair(fly(1, kick(0.34, 0.52)), fly(0, [0.07, 0.2, -0.3], -0.1)), arms: pair(drive(1, 0.8), drawn(0, 0.8)) }],
    [T(1), end],
  ];
  return { path: new Path(keys), off: T(off), deepAt: T(off * 0.75) };
}
const HARD_RUN = carry(0.5, 1, 4.2), SPRINT = carry(0.35, 0.2, 7);

const LEAP = new Path([
  [0, { hip: [0, 0.88, 0.02], pelvis: [0.18, 0.12, 0], spine: [0.14, -0.24, 0], look: [0, 0, 0], legs: pair(fly(1, [0.08, 0.4, -0.22], -0.3), push(0, [0.08, 0.2, 0.48], -0.9)), arms: pair(drawn(1), drive(0, 1.1)) }],
  [0.22, { hip: [0, 0.92, 0.02], pelvis: [0.16, 0.16, 0], spine: [0.16, -0.3, 0], look: [0.05, 0, 0], legs: pair(leg(1, [0.09, 0.42, -0.55], { sole: [-0.15, 0, 0], knee: [0.1, 0.6, -1] }), fly(0, [0.08, 0.4, 0.62], -0.45)), arms: pair(spread(1, [0.16, -0.28, 0.34], { elbow: [0.3, 0.2, 1], palm: [-1, 0, 0], point: [0.2, -1, 0.4], grip: 0.4 }), spread(0, [0.04, -0.06, -0.34], { elbow: [0.3, -1, 0.3], palm: [-1, 0, 0], point: [0, 0.6, -1], grip: 0.4 })) }],
  [0.42, { hip: [0, 0.92, 0.02], pelvis: [0.14, 0.14, 0], spine: [0.16, -0.26, 0], look: [0.1, 0, 0], legs: pair(leg(1, [0.09, 0.28, -0.58], { sole: [0, 0, 0], knee: [0.1, 0.5, -1] }), fly(0, [0.08, 0.62, 0.66], -0.45)), arms: pair(spread(1, [0.18, -0.3, 0.28], { elbow: [0.3, 0.2, 1], palm: [-1, 0, 0], point: [0.2, -1, 0.2], grip: 0.4 }), spread(0, [0.06, -0.1, -0.33], { elbow: [0.3, -1, 0.3], palm: [-1, 0, 0], point: [0, 0.4, -1], grip: 0.4 })) }],
  [0.7, stride(1)],
]);

const FALL = new Path([[0, { hip: [0, 0.94, 0.04], pelvis: [0.18, 0, 0], spine: [0.22, 0, 0], look: [0.4, 0, 0], legs: pair(fly(1, [0.15, 0.25, 0]), fly(0, [0.15, 0.25, 0])), arms: pair(armOn(1, { at: [0.3, 0.1, -0.1], elbow: [1, -0.3, 0.3], palm: [-0.6, -0.3, -0.7], point: [0.6, 0.6, -0.5], grip: 0 }), armOn(0, { at: [0.3, 0.1, -0.1], elbow: [1, -0.3, 0.3], palm: [-0.6, -0.3, -0.7], point: [0.6, 0.6, -0.5], grip: 0 })) }], [1, STAND]]);
function fall(r: Rig, t: number) {
  const p = FALL.at(0), a = t * Math.PI * 2;
  p[5] = 0.05 * Math.sin(a); p[7] = 0.12 * Math.sin(a); p[6] = 0.22 + 0.04 * Math.sin(2 * a);
  for (let s = 0; s < 2; s++) {
    const k = s ? 1 : -1, b = a + s * Math.PI, c = Math.cos(b), n = Math.sin(b), L = LEG(s), A = ARM(s);
    p[L + 1] = 0.3 + 0.1 * n; p[L + 2] = 0.02 - 0.18 * c;
    p[A] = k * (0.3 + 0.05 * c); p[A + 1] = 0.08 + 0.26 * n; p[A + 2] = -0.08 - 0.24 * c;
    p[A + 10] = k * 0.6; p[A + 11] = n; p[A + 12] = -c - 0.2;
  }
  pose(r, p, false);
}

const palms = (s: number, y = 0.0, z = -0.36): Arm => armOn(s, { at: [0.0, y - 0.08, z], elbow: [0.6, -1, 0.2], palm: [0, 0, -1], point: [0.1, 1, -0.2], grip: -0.05 });
const BUMP = new Path([
  [0, { ...stride(0), arms: pair(palms(1, -0.12, -0.3), palms(0, -0.14, -0.28)) }],
  [0.11, { hip: [0, 0.83, 0.0], pelvis: [0.14, 0, 0], spine: [0.2, 0, 0], look: [0.1, 0.2, 0], legs: pair(stand(1, 0.12, 0.1), stand(0, 0.1, -0.12)), arms: pair(palms(1), palms(0)) }],
  [0.26, { hip: [0, 0.82, 0.14], pelvis: [-0.1, 0, 0], spine: [-0.2, 0.08, 0], look: [0.12, 0.1, 0], legs: pair(leg(1, [0.12, 0.13, 0.08], { sole: [-0.15, -0.1, 0] }), stand(0, 0.1, -0.12)), arms: pair(spread(1, [0.2, -0.26, -0.26]), spread(0, [0.2, -0.26, -0.24])) }],
  [0.4, { ...STAND, hip: [0, 0.87, 0.07], spine: [0.04, 0, 0], look: [0.05, 0, 0], legs: pair(STAND.legs[1], leg(0, [0.11, 0.12, -0.04], { sole: [0, -0.1, 0] })), arms: pair(hang(1, { at: [0.1, -0.45, -0.1] }), hang(0, { at: [0.1, -0.45, -0.1] })) }],
  [0.55, STAND],
]);

const leap = (name: string, flip: boolean): Made => ({ name, dur: 0.7, fade: 0.1, takeoff: 0, land: 0.7, speedIn: 7, speedOut: 7, meta: { foot_out: flip ? 'l' : 'r' }, pose: (r, t) => { pose(r, LEAP.at(t * 0.7), false); if (flip) mirrorPose(r); } });

export const LANDINGS: Made[] = [
  along('land_hard', 0.75, HARD, { fade: 0.06, impact: 0.17, speedIn: 0, speedOut: 0, meta: { plants: { l: [[0, 0.36]], r: [[0, 0.36]] } } }),
  along('land_hard_run', 0.5, HARD_RUN.path, { fade: 0.06, impact: HARD_RUN.deepAt, speedIn: 4.2, speedOut: 4.2, meta: { foot_in: 'r', foot_out: 'l', plants: { r: [[0, HARD_RUN.off * 0.75]] } } }),
  along('land_sprint', 0.35, SPRINT.path, { fade: 0.06, impact: SPRINT.deepAt, speedIn: 7, speedOut: 7, meta: { foot_in: 'r', foot_out: 'l', plants: { r: [[0, SPRINT.off * 0.75]] } } }),
  { name: 'fall_long', dur: 0.9, loop: true, fade: 0.25, pose: fall },
  leap('leap_sprint_left', true),
  leap('leap_sprint_right', false),
  along('wall_bump', 0.55, BUMP, { fade: 0.06, impact: 0.11, speedIn: 4.2, speedOut: 0, meta: { plants: { l: [[0.11, 0.26]], r: [[0.4, 0.55]] } } }),
];
