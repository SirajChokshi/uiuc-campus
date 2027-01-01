import { clamp, mix, ramp } from '../drive/tune.ts';
import { TUNES, tuneOf, type Tune } from '../handling/profiles.ts';
import { halfTrack, type Spec } from '../specs.ts';

export interface Springs {
  w: number; damp: number;
  aim: number;
  roll: number; dive: number; squat: number;
  maxRoll: number; maxPitch: number; maxSink: number;
  sink: number;
  firm: number;
  felt: number;
  fall: number;
  level: number;
}

type Row = [number, number, number, number, number, number, number, number];
const TABLE = new Map<Tune, Row>([
  [TUNES.sports, [15, 0.72, 1.9, 1.7, 1.1, 0.55, 1.2, 3.4]],
  [TUNES.police, [13, 0.62, 2.7, 2.3, 1.5, 0.7, 1.1, 3.4]],
  [TUNES.hatchback, [12.5, 0.55, 3.1, 2.6, 1.5, 0.75, 1.05, 2.9]],
  [TUNES.sedan, [11.5, 0.52, 3.1, 2.75, 1.5, 0.8, 1, 3.2]],
  [TUNES.taxi, [9.5, 0.4, 3.9, 2.9, 1.9, 0.9, 0.9, 3.2]],
  [TUNES.suv, [9.8, 0.44, 3.9, 2.8, 1.7, 0.9, 0.95, 3.8]],
  [TUNES.pickup, [9.2, 0.38, 4, 2.6, 1.7, 0.95, 0.92, 4]],
  [TUNES.van, [8.6, 0.38, 4.1, 2.5, 1.5, 0.9, 0.88, 4]],
  [TUNES.ambulance, [8.4, 0.42, 3.9, 2.3, 1.4, 0.9, 0.86, 4.3]],
  [TUNES.truck, [7.6, 0.4, 3.9, 2.1, 1.2, 0.95, 0.82, 4.7]],
  [TUNES.firetruck, [8, 0.45, 3.4, 1.9, 1.1, 0.85, 0.82, 5]],
  [TUNES.bus, [7, 0.4, 3.8, 1.6, 1, 0.95, 0.8, 5]],
  [TUNES.cart, [13, 0.6, 2.6, 2, 1.3, 0.6, 1, 3]],
]);
const RAD = Math.PI / 180;

const derived = (u: Tune): Row => {
  const give = ramp(u.lean, 0.6, 1.3);
  return [mix(15, 9.5, give), mix(0.72, 0.4, give), mix(1.9, 3.9, give), mix(1.7, 2.9, give), mix(1.1, 1.9, give), mix(0.55, 0.9, give), mix(1.2, 0.9, give), 3.2];
};

const cache = new WeakMap<Spec, Springs>();

export function springsOf(s: Spec): Springs {
  let k = cache.get(s);
  if (k) return k;
  const u = tuneOf(s), [w, damp, roll, dive, squat, sink, firm, fall] = TABLE.get(u) ?? derived(u);
  const heavy = ramp(s.mass, 2000, 10000), jointed = s.joint !== undefined;
  const arm = Math.max(1, ...s.axles.map(Math.abs), jointed ? s.l * 0.4 : 0), side = Math.max(0.5, halfTrack(s));
  const travel = clamp(s.r * 0.24, 0.06, 0.11);
  const maxPitch = Math.min(0.065, (travel * 1.15) / arm), maxRoll = Math.min(jointed ? 0.075 : 0.095, (travel * 1.1) / side);
  const lean = Math.min(roll * RAD, maxRoll * 0.75), dip = Math.min(dive * RAD, maxPitch * 0.8);
  k = {
    w: jointed ? w * 0.92 : w, damp, aim: 1 / (1 + 0.8 * Math.exp((-Math.PI * damp) / Math.sqrt(1 - damp * damp))), roll: lean, dive: dip, squat: dip * (squat / dive),
    maxRoll, maxPitch, maxSink: travel * 1.1, sink,
    firm, felt: mix(1.1, 0.8, ramp(s.mass, 1200, 10000)), fall,
    level: mix(1, 0.75, heavy),
  };
  cache.set(s, k);
  return k;
}

export const jolt = (k: Springs, speed: number) => mix(0.7, 1.05, ramp(speed, 6, 24)) * k.felt;
