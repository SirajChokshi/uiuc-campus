import type { Rig } from '../rig.ts';
import { ARM, type Arm, type Figure, LEG, type Leg, Path, type V, pose } from './figure.ts';
import { ANKLE, STAND, drive, drawn, hang, out, stand, stride } from './stances.ts';

const TAU = Math.PI * 2;
const wave = (t: number, k = 1, ph = 0) => Math.sin(TAU * (t * k + ph));

const trail = (x = -0.46, z = 0.56, y = 0.06): Arm => ({ at: [x, y, z], ground: 1, elbow: [-0.7, 0.3, 0.6], palm: [0.1, -1, 0], point: [-0.55, -0.15, 0.8], grip: -0.05, shrug: [-0.12, -0.05] });
const balance = (at: V = [0.28, -0.2, -0.28]): Arm => ({ at, elbow: [0.7, -0.7, 0.3], palm: [-0.5, -0.9, 0], point: [0.2, -0.15, -1], grip: 0.25 });
const lead = (x = 0.12, y = 0.1, z = -0.71, pitch = 1.0): Leg => ({ at: [x, y, z], knee: [0.15, 1, -0.2], sole: [pitch, -0.12, 0] });
const folded: Leg = { at: [-0.03, 0.085, -0.02], knee: [-1, -0.3, -0.75], follow: 1, flex: -0.45 };

export const SLIDE: Figure = {
  hip: [-0.02, 0.25, 0.1],
  pelvis: [-0.86, 0.12, -0.2],
  spine: [0.16, -0.05, -0.3],
  look: [0.08, 0.02, 0.05],
  legs: [folded, lead()],
  arms: [trail(), balance()],
};

const gather = (y: number, z: number, lean: number): Figure => ({
  hip: [0, y, z], pelvis: [lean * 0.55, 0.08, -0.05], spine: [lean * 0.6, -0.08, -0.05], look: [0.12, 0, 0],
  legs: [{ at: [-0.13, ANKLE, -0.2], knee: [-0.2, 0.6, -1], sole: [0, 0.1, 0] }, { at: [0.13, 0.16, 0.12], knee: [0.2, 0.2, -1], sole: [-0.6, -0.1, 0], toes: 0.6 }],
  arms: [out(0, [0.2, -0.36, 0.12]), drive(1, 0.8)],
});

const ENTER = new Path([
  [0, { ...stride(0), legs: [stride(0).legs[0], { at: [0.08, 0.26, 0.12], knee: [0.05, 0, -1], sole: [-0.3, 0, 0] }] }],
  [0.08, {
    hip: [0, 0.66, 0.06], pelvis: [-0.2, 0.05, -0.06], spine: [0.22, -0.05, -0.08], look: [0.1, 0, 0],
    legs: [{ at: [-0.1, 0.14, 0.16], knee: [-0.35, 0.1, -1], sole: [-0.45, 0.1, 0], toes: 0.4 }, { at: [0.1, 0.18, -0.42], knee: [0.1, 0.6, -1], sole: [0.45, -0.1, 0] }],
    arms: [out(0, [0.22, -0.38, 0.14], { palm: [-0.3, -1, 0], point: [0.4, -1, 0.3] }), out(1, [0.2, -0.24, -0.28])],
  }],
  [0.15, {
    hip: [-0.01, 0.42, 0.1], pelvis: [-0.58, 0.1, -0.14], spine: [0.2, -0.05, -0.2], look: [0.14, 0, 0],
    legs: [{ at: [-0.02, 0.12, 0.04], knee: [-0.85, 0, -0.7], follow: 0.7, flex: -0.3, sole: [-0.2, -0.6, 0] }, lead(0.11, 0.11, -0.62, 0.85)],
    arms: [out(0, [0.2, -0.4, 0.16], { palm: [0, -1, 0], point: [0.5, -0.6, 0.6] }), balance([0.3, -0.16, -0.28])],
  }],
  [0.25, SLIDE],
]);

const EXIT_RUN = new Path([
  [0, SLIDE],
  [0.1, {
    hip: [-0.01, 0.33, 0.06], pelvis: [-0.4, 0.12, -0.14], spine: [0.4, -0.1, -0.15], look: [0.12, 0, 0],
    legs: [{ at: [-0.06, 0.1, -0.16], knee: [-0.7, 0.5, -0.8], follow: 0.4, flex: -0.1, sole: [0.1, -0.3, 0] }, lead(0.12, 0.1, -0.4, 0.5)],
    arms: [trail(-0.36, 0.3, 0.08), drive(1, 0.9)],
  }],
  [0.2, gather(0.5, 0.0, 0.75)],
  [0.3, {
    hip: [0, 0.7, 0.02], pelvis: [0.3, 0, 0], spine: [0.25, 0, 0], look: [0.06, 0, 0],
    legs: [{ at: [-0.1, 0.13, 0.18], knee: [-0.1, 0, -1], sole: [-0.4, 0, 0], toes: 0.4 }, { at: [0.1, 0.24, -0.08], knee: [0.1, 0.3, -1], sole: [0, 0, 0] }],
    arms: [drive(0, 0.7), drawn(1, 0.6)],
  }],
  [0.4, stride(1, 0.03)],
]);

const EXIT_IDLE = new Path([
  [0, SLIDE],
  [0.15, {
    hip: [-0.01, 0.3, 0.08], pelvis: [-0.25, 0.1, -0.12], spine: [0.5, -0.08, -0.12], look: [0.18, 0, 0],
    legs: [{ at: [-0.11, 0.1, -0.08], knee: [-0.5, 0.7, -0.8], follow: 0.3, sole: [0, 0.1, 0] }, { at: [0.13, 0.12, -0.22], knee: [0.2, 1, -0.4], sole: [0.25, -0.12, 0] }],
    arms: [trail(-0.34, 0.24, 0.07), out(1, [0.08, -0.3, -0.3])],
  }],
  [0.3, {
    hip: [0, 0.48, 0.1], pelvis: [0.4, 0.05, -0.03], spine: [0.4, -0.05, 0], look: [0.15, 0, 0],
    legs: [stand(0, 0.11, 0.02, { knee: [0.3, 0.3, -1] }), stand(1, 0.11, 0.06, { knee: [0.3, 0.3, -1] })],
    arms: [out(0, [0.14, -0.42, 0.0], { point: [0.2, -1, -0.2] }), out(1, [0.06, -0.4, -0.2], { point: [0, -1, -0.5] })],
  }],
  [0.46, { ...STAND, hip: [0, 0.8, 0.07], pelvis: [0.14, 0, 0], spine: [0.12, 0, 0], look: [0.05, 0, 0], arms: [hang(0, { at: [0.1, -0.46, -0.04] }), hang(1, { at: [0.09, -0.46, -0.08] })] }],
  [0.6, STAND],
]);

const JUMP = new Path([
  [0, SLIDE],
  [0.11, {
    hip: [0, 0.46, 0.06], pelvis: [-0.15, 0.1, -0.08], spine: [0.42, -0.1, -0.08], look: [0.05, 0, 0],
    legs: [{ at: [-0.1, 0.1, -0.05], knee: [-0.4, 0.5, -1], sole: [0, 0, 0] }, { at: [0.12, 0.12, -0.3], knee: [0.15, 0.8, -1], sole: [0.3, -0.1, 0] }],
    arms: [out(0, [0.18, -0.38, 0.0], { elbow: [0.4, -0.6, 0.7], palm: [-0.8, -0.5, 0], point: [0.2, -0.6, -0.6] }), out(1, [0.12, -0.3, -0.3])],
  }],
  [0.25, {
    hip: [0, 0.84, 0.04], pelvis: [0.12, 0.12, 0], spine: [0.12, -0.22, 0], look: [-0.05, 0, 0],
    legs: [{ at: [-0.1, 0.14, 0.36], knee: [-0.1, 0, -1], sole: [-0.8, 0, 0] }, { at: [0.1, 0.42, -0.3], knee: [0.1, 0.5, -1], follow: 1, flex: -0.3 }],
    arms: [out(0, [0.14, -0.06, -0.32], { elbow: [0.4, -1, 0.2], palm: [-1, 0, 0], point: [0, 0.4, -1], grip: 0.4 }), out(1, [0.25, -0.25, 0.25], { point: [0.4, -1, 0.4] })],
  }],
  [0.38, {
    hip: [0, 0.92, 0.04], pelvis: [0.1, 0.14, 0], spine: [0.14, -0.26, 0], look: [0.05, 0, 0],
    legs: [{ at: [-0.1, 0.3, 0.5], knee: [-0.1, -0.3, -1], follow: 1, flex: -0.4 }, { at: [0.1, 0.4, -0.48], knee: [0.1, 0.6, -1], sole: [-0.15, 0, 0] }],
    arms: [out(0, [0.2, -0.08, -0.3], { palm: [-1, -0.2, 0], point: [0.2, 0.3, -1], grip: 0.35 }), out(1, [0.3, -0.2, 0.25], { point: [0.5, -1, 0.4] })],
  }],
  [0.6, stride(1)],
]);

const BONK = new Path([
  [0, SLIDE],
  [0.09, {
    hip: [-0.02, 0.27, -0.02], pelvis: [-0.45, 0.12, -0.18], spine: [0.55, -0.05, -0.2], look: [0.45, 0, 0.05],
    legs: [{ ...folded, at: [0.04, 0.085, -0.14] }, { at: [0.12, 0.16, -0.42], knee: [0.25, 1, -0.1], sole: [1.3, -0.12, 0] }],
    arms: [trail(-0.4, 0.42, 0.07), out(1, [0.1, -0.14, -0.4], { palm: [0, -0.4, -1], point: [0, 0.7, -0.7], grip: 0 })],
  }],
  [0.22, {
    hip: [-0.02, 0.25, 0.2], pelvis: [-0.85, 0.1, -0.15], spine: [0.0, -0.05, -0.25], look: [-0.2, 0, 0],
    legs: [{ at: [-0.08, 0.1, -0.12], knee: [-0.7, 0.6, -0.6], follow: 0.5, sole: [0.4, 0.2, 0] }, { at: [0.14, 0.12, -0.36], knee: [0.3, 1, -0.3], sole: [0.8, -0.15, 0] }],
    arms: [trail(-0.4, 0.62, 0.07), out(1, [0.32, -0.1, -0.2], { grip: 0 })],
  }],
  [0.38, {
    hip: [0, 0.46, 0.14], pelvis: [0.35, 0.05, -0.03], spine: [0.45, -0.05, 0], look: [0.2, 0, 0],
    legs: [stand(0, 0.11, 0.02, { knee: [0.3, 0.3, -1] }), stand(1, 0.11, 0.06, { knee: [0.3, 0.3, -1] })],
    arms: [out(0, [0.16, -0.4, 0.0], { point: [0.2, -1, -0.2] }), out(1, [0.1, -0.38, -0.2], { point: [0, -1, -0.5] })],
  }],
  [0.6, STAND],
]);

export interface Made { name: string; dur: number; loop?: boolean; fade: number; impact?: number; takeoff?: number; land?: number; speedIn?: number; speedOut?: number; meta?: Record<string, unknown>; pose: (r: Rig, t: number) => void }
export const along = (name: string, dur: number, path: Path, o: Partial<Made> = {}, floor = true): Made => ({ name, dur, fade: 0.1, ...o, pose: (r, t) => { pose(r, path.at(t * dur), floor); } });

const LOOP = new Path([[0, SLIDE], [1, SLIDE]]);
function glide(r: Rig, t: number) {
  const p = LOOP.at(0), a = wave(t, 1), b = wave(t, 2, 0.1), c = wave(t, 3, 0.3);
  const k = Math.sin(Math.PI * t);
  p[1] += 0.006 * k * wave(t, 4);
  p[6] += 0.03 * k * b; p[7] += 0.04 * k * a; p[8] += 0.025 * k * c;
  p[9] += 0.03 * k * c; p[10] += 0.06 * k * a;
  p[LEG(1)] += 0.025 * k * a; p[LEG(1) + 6] += 0.08 * k * b;
  p[ARM(1) + 1] += 0.05 * k * wave(t, 1, 0.2); p[ARM(1)] += 0.03 * k * b;
  p[ARM(0)] += 0.02 * k * a;
  pose(r, p);
}

export const SLIDES: Made[] = [
  along('slide_enter', 0.25, ENTER, { fade: 0.08, impact: 0.18, speedIn: 7, speedOut: 7 }),
  { name: 'slide_loop', dur: 1.6, loop: true, fade: 0.12, pose: glide },
  along('slide_exit_run', 0.4, EXIT_RUN, { fade: 0.08, speedIn: 4, speedOut: 4.5, meta: { foot_out: 'r', plants: { l: [[0.18, 0.28]] } } }),
  along('slide_exit_idle', 0.6, EXIT_IDLE, { fade: 0.1, speedIn: 1.5, speedOut: 0, meta: { plants: { l: [[0.3, 0.6]], r: [[0.3, 0.6]] } } }),
  along('slide_jump', 0.6, JUMP, { fade: 0.08, takeoff: 0.14, land: 0.6, speedIn: 6, speedOut: 6, meta: { foot_out: 'r' } }),
  along('slide_bonk', 0.6, BONK, { fade: 0.05, impact: 0.09, speedIn: 5, speedOut: 0, meta: { plants: { l: [[0.38, 0.6]], r: [[0.38, 0.6]] } } }),
];
