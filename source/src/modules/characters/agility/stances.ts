import { type Arm, type Figure, type Leg, type V, armOn, legOn } from './figure.ts';

export const ANKLE = 0.083;

export const hang = (s: number, o: Partial<Arm> = {}): Arm => armOn(s, { at: [0.06, -0.48, -0.03], elbow: [0.25, 0, 1], palm: [-1, 0, 0.25], point: [0, -1, -0.15], grip: 0.15, ...o });
export const stand = (s: number, x = 0.11, z = 0.04, o: Partial<Leg> = {}): Leg => legOn(s, { at: [x, ANKLE, z], knee: [0.12, 0, -1], sole: [0, -0.1, 0], ...o });

export const STAND: Figure = { hip: [0, 0.905, 0.044], pelvis: [0.01, 0, 0], spine: [0.01, 0, 0], look: [0, 0, 0], legs: [stand(0, 0.11, 0.02), stand(1, 0.11, 0.06)], arms: [hang(0), hang(1)] };

export const drive = (s: number, k = 1): Arm => armOn(s, { at: [-0.06 * k, -0.2 - 0.2 * (1 - k), -0.27 * k - 0.02], elbow: [0.3, -1, 0.5], palm: [-1, 0.1, 0], point: [-0.3, 0.5, -1], grip: 0.5 });
export const drawn = (s: number, k = 1): Arm => armOn(s, { at: [0.07, -0.36 - 0.1 * (1 - k), 0.2 * k], elbow: [0.2, 0.3, 1], palm: [-1, 0, 0], point: [-0.1, -1, -0.6], grip: 0.5 });

export function stride(s: number, low = 0): Figure {
  const k = s ? 1 : -1, lead = legOn(s, { at: [0.07, ANKLE + 0.01, -0.24], knee: [0.05, 0, -1], sole: [0.1, 0, 0] });
  const back = legOn(1 - s, { at: [0.07, 0.42 - low * 0.6, 0.42], knee: [0.05, -0.3, -1], follow: 1, flex: -0.35 });
  const arms: [Arm, Arm] = s ? [drive(0), drawn(1)] : [drawn(0), drive(1)];
  return { hip: [0, 0.84 - low, 0.04], pelvis: [0.14 + low, k * 0.1, 0], spine: [0.14 + low, -k * 0.2, 0], look: [0.03, 0, 0], legs: s ? [back, lead] : [lead, back], arms };
}

export const out = (s: number, at: V, o: Partial<Arm> = {}): Arm => armOn(s, { at, elbow: [0.4, -0.6, 0.7], palm: [-0.4, -1, 0], point: [at[0] * 1.5, at[1], at[2] - 0.25], grip: 0.2, ...o });
