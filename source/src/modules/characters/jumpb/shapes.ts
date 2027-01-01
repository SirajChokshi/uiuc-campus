import { clamp, ease, key, mix } from './curves.ts';

export interface LegKey { swing: number; reach: number; wide: number; pitch: number }
export interface ArmKey { fwd: number; out: number; elbow: number; twist: number }

export interface Shape {
  lean: number; turn: number; tilt: number;
  twist: number;
  gaze: number;
  lift: number;
  legs: [LegKey, LegKey];
  arms: [ArmKey, ArmKey];
}

const leg = (): LegKey => ({ swing: 0, reach: 1, wide: 0, pitch: 0 });
const arm = (): ArmKey => ({ fwd: 0, out: 0, elbow: 0, twist: 0 });
export const shape = (): Shape => ({ lean: 0, turn: 0, tilt: 0, twist: 0, gaze: 0, lift: 0, legs: [leg(), leg()], arms: [arm(), arm()] });

const setLeg = (l: LegKey, swing: number, reach: number, wide: number, pitch: number) => { l.swing = swing; l.reach = reach; l.wide = wide; l.pitch = pitch; };
const setArm = (a: ArmKey, fwd: number, out: number, elbow: number, twist: number) => { a.fwd = fwd; a.out = out; a.elbow = elbow; a.twist = twist; };


const SWING = [-0.17, -0.25, -0.1, -0.5, -0.04, -0.3, 0.05, 0.4, 0.15, 1.0];

export function coil(o: Shape, x: number, ahead: number, t: number) {
  o.lean = key(x, [0, 0.3, 0.5, 0.5 + ahead * 0.06, 1, 0.24 + ahead * 0.12]);
  o.turn = o.tilt = o.twist = 0;
  o.gaze = key(x, [0, 0, 0.6, 0.05, 1, -0.1]);
  o.lift = 0;
  for (let s = 0; s < 2; s++) {
    const d = s ? 0.06 : 0;
    setArm(o.arms[s], key(t - d * 0.3, SWING), 0.22, key(x, [0, 0.35, 0.5, 0.4, 1, 0.6]), 0.2);
    setLeg(o.legs[s], 0, 0.98, 0.02, 0);
  }
}

export function hop(o: Shape, u: number, ahead: number, lead: number, high: number, t = 1) {
  o.lean = key(u, [0, 0.24, 0.3, 0.08, 0.58, 0.24, 1, 0.16]) + ahead * mix(0.12, 0.2, ease(0, 0.4, u));
  o.turn = o.tilt = 0; o.twist = 0.04 * (lead ? 1 : -1) * Math.sin(Math.PI * clamp(u));
  o.gaze = key(u, [0, -0.1, 0.5, 0.05, 1, 0.2]);
  o.lift = key(u, [0, 0, 0.3, 0.03, 1, 0.01]);
  const depth = (0.3 + 0.12 * high) * (1 - 0.3 * ahead);
  for (let s = 0; s < 2; s++) {
    const f = s === lead, lag = f ? 0 : 0.07, v = u - lag * Math.sin(Math.PI * clamp(u));
    const tuck = key(v, [0, 0, 0.14, 0.12, 0.5, 1, 0.78, 0.45, 0.97, 0]);
    const sw = key(v, f ? HOP_F : HOP_B) + ahead * (f ? 0.38 : -0.38) * Math.sin(Math.PI * clamp(u * 1.05));
    setLeg(o.legs[s], sw, 0.995 - tuck * depth * (f ? 1 : 0.78), 0.02 + 0.04 * tuck, mix(-0.75, -0.45, tuck) * (1 - ease(0.6, 0.98, u)));
    const w = u + (f ? 0 : -0.05);
    setArm(o.arms[s], mix(key(t - (s ? 0.018 : 0), SWING), key(w, HOP_ARM), ease(0.1, 0.22, t)) + (ahead * (f ? 0.1 : 0.4) + (f ? 0.08 : -0.06)) * ease(0, 0.35, u), key(w, HOP_OUT) + (f ? 0 : 0.06) * ease(0, 0.35, u), key(w, HOP_ELB), key(w, [0, 0.2, 0.5, 0.1, 1, 0.2]));
  }
}
const HOP_F = [0, -0.02, 0.5, 0.3, 1, 0.06], HOP_B = [0, -0.06, 0.5, -0.02, 1, -0.02];
const HOP_ARM = [0, 0.6, 0.3, 1.0, 0.5, 0.85, 0.78, 0.35, 1, 0.3];
const HOP_OUT = [0, 0.24, 0.3, 0.38, 0.65, 0.7, 1, 0.55];
const HOP_ELB = [0, 0.6, 0.25, 0.75, 0.6, 0.6, 1, 0.7];

const LEAD_SW = [0, 0.45, 0.25, 0.72, 0.5, 0.72, 0.75, 0.5, 1, 0.2];
const LEAD_RE = [0, 0.7, 0.25, 0.68, 0.5, 0.82, 0.75, 0.95, 1, 0.98];
const TRAIL_SW = [0, -0.42, 0.25, -0.62, 0.55, -0.6, 1, -0.35];
const TRAIL_RE = [0, 0.99, 0.2, 0.95, 0.5, 0.74, 1, 0.62];

export function leap(o: Shape, u: number, lead: number, size: number) {
  const push = 1 - lead, k = lead ? 1 : -1, amp = mix(0.62, 1.1, size);
  const open = key(u, [0, 0.5, 0.35, 1, 0.7, 0.6, 1, 0.1]);
  o.lean = key(u, [0, 0.32, 0.4, 0.2, 1, 0.18]) * mix(0.6, 1.25, size) + 0.04;
  o.turn = o.tilt = 0;
  o.twist = k * 0.13 * open * amp;
  o.gaze = key(u, [0, -0.05, 0.6, 0.05, 1, 0.15]);
  o.lift = key(u, [0, 0, 0.3, 0.03, 1, 0]);
  const fold = (r: number) => 0.99 - (0.99 - r) * mix(0.85, 1.08, size);
  setLeg(o.legs[lead], key(u, LEAD_SW) * amp, fold(key(u, LEAD_RE)), 0, key(u, [0, -0.3, 0.5, -0.1, 1, 0]));
  setLeg(o.legs[push], key(u, TRAIL_SW) * amp, fold(key(u, TRAIL_RE)), 0, key(u, [0, -0.8, 0.6, -0.9, 1, -0.7]));
  const drift = key(u, [0, 0.8, 0.3, 1, 0.7, 0.6, 1, 0.2]) * mix(0.65, 1.1, size);
  const spread = key(u, [0, 0.15, 0.5, 0.45, 0.8, 0.5, 1, 0.3]);
  const easy = (1 - ease(0, 0.6, size)) * Math.sin(Math.PI * clamp(u));
  setArm(o.arms[push], 0.15 + 0.95 * drift, spread * 0.7 + 0.25 * easy, mix(0.9, 1.35, size) - 0.3 * open, 0.35);
  setArm(o.arms[lead], 0.1 - 0.85 * drift, spread + 0.2 * easy, mix(0.7, 1.1, size) - 0.25 * open, 0.15);
}

export function drop(o: Shape, t: number, lead: number, size: number, long: number, ready: number) {
  const back = 1 - lead, k = lead ? 1 : -1;
  const cyc = Math.sin(t * 7), cyc2 = Math.cos(t * 6.1);
  const openNow = 1 - ready;
  o.lean = mix(0.2, 0.08, long) + 0.04 * cyc2 * long + ready * 0.08;
  o.turn = 0; o.tilt = 0.04 * cyc * long * openNow; o.twist = k * 0.08;
  o.gaze = mix(0.35, 0.45, long);
  o.lift = 0;
  setLeg(o.legs[lead], mix(mix(0.42, 0.55, long) * mix(0.6, 1, size) + 0.08 * cyc * long, 0.14, ready), mix(mix(0.84, 0.76, long), 0.99, ready), 0.03 + 0.03 * long, -0.3 * openNow - 0.1);
  setLeg(o.legs[back], mix(-mix(0.3, 0.05, long) * mix(0.5, 1, size) - 0.14 * cyc * long, -0.2, ready), mix(0.78 - 0.06 * long + 0.05 * cyc2, 0.9, ready), 0.03 + 0.04 * long, -0.6 * openNow - 0.15);
  for (let s = 0; s < 2; s++) {
    const f = s === lead ? 1 : -1;
    setArm(o.arms[s], mix(0.4, 0.6, long) - f * 0.3 * (1 - long * 0.6) + f * 0.22 * cyc * long - 0.1 * ready,
      mix(0.6, 1.25, long) + f * 0.14 * cyc2 - 0.35 * ready * long, mix(0.9, 0.5, long) + 0.12 * cyc * f, 0.1);
  }
}

export function mixInto(a: Shape, b: Shape, k: number) {
  if (k <= 0) return a;
  a.lean = mix(a.lean, b.lean, k); a.turn = mix(a.turn, b.turn, k); a.tilt = mix(a.tilt, b.tilt, k);
  a.twist = mix(a.twist, b.twist, k); a.gaze = mix(a.gaze, b.gaze, k); a.lift = mix(a.lift, b.lift, k);
  for (let s = 0; s < 2; s++) {
    const p = a.legs[s], q = b.legs[s], c = a.arms[s], d = b.arms[s];
    setLeg(p, mix(p.swing, q.swing, k), mix(p.reach, q.reach, k), mix(p.wide, q.wide, k), mix(p.pitch, q.pitch, k));
    setArm(c, mix(c.fwd, d.fwd, k), mix(c.out, d.out, k), mix(c.elbow, d.elbow, k), mix(c.twist, d.twist, k));
  }
  return a;
}
