import * as THREE from 'three/webgpu';
import { bend, curlBend, setBend } from './idle-form.ts';
import { go, span, square, type Pair } from './idle-rig.ts';
import { TAU, bump, lerp } from './kit.ts';
import { noise } from './motion.ts';

const V = () => new THREE.Vector3();
const way = (o: THREE.Vector3, x: number, y: number, z: number) => o.set(x, y, -z).normalize();
const N = V(), p0 = V(), p1 = V(), p2 = V(), p3 = V();
const open = bend(), shut = bend(), want = new Float32Array(4);

export interface Act { name: string; secs: number;   left?: boolean; play(R: Pair, t: number, seed: number): void }

function wrap(R: Pair, i: number, spread = 0.02, give = 0.0015, lead = 0.35) {
  for (let d = 0; d < 4; d++) {
    const c = Math.max(0.1, want[d]);
    setBend(open, d, (1.3 - d) * spread, -0.2, 0.1 + d * 0.02, 0.06);
    setBend(shut, d, (1.3 - d) * spread * 0.8, 0.6 * c, 0.8 * c, 0.5 * c);
  }
  for (let d = 0; d < 4; d++) R.close(i, d, open, shut, 1, give, 22, lead);
  R.A[i].morph(R.bend[i]);
}

function tuck(R: Pair, k: number) {
  const F = R.F, A = R.A[0], s = F.size;
  A.out(F.mid - F.half - (0.012 - 0.004 * k) * s, F.under - (0.012 + 0.01 * k) * s, -F.knuckle * 1.3, p2);
  A.aim('flat', p2, 0.15 + 0.2 * k, 0.6);
}

function stance(R: Pair) {
  way(R.ask[0].back, -0.6, 0.4, -1); way(R.ask[1].back, 0.6, 0.35, -1);
  way(R.ask[0].off, -0.6, -1, 0); R.ask[0].grip = 1;
}


const BRUSH = 3.0;
const SWEEPS = [[0.7, 0.8, 0.12, 0.045], [1.5, 0.85, 0.11, 0.04]];
function brush(R: Pair, t: number, seed: number) {
  const F = R.F, [A, B] = R.A, [ka, kb] = R.ask, s = F.size, k = F.fore / 0.276;
  stance(R);
  ka.up = span(0, 0.75, BRUSH - 0.8, BRUSH, t); kb.up = span(0.1, 0.85, BRUSH - 0.95, BRUSH - 0.15, t);

  let along = SWEEPS[0][2], lift = 0, drag = 0, roll = 0, flick = 0;
  for (let n = 0; n < SWEEPS.length; n++) {
    const [t0, len, from, to] = SWEEPS[n], u = (t - t0) / len;
    if (u < 0) break;
    const next = SWEEPS[n + 1];
    along = lerp(from, to, go(0.08, 0.62, u));
    drag = bump((u - 0.05) / 0.7);
    flick = bump((u - 0.4) / 0.4);
    if (next) { along = lerp(along, next[2], go(0.6, 1, u)); lift = bump((u - 0.55) / 0.5); roll = n + go(0.5, 1.1, u); }
    else { lift = go(0.55, 1, u); roll = n; }
  }
  const on = span(0.6, 0.85, 1.95, 2.3, t);

  way(ka.fore, 0.78, 0.47 - drag * 0.04, 0.45);
  way(p3, 0.25, -1, 0.55).applyAxisAngle(ka.fore, -0.15 + roll * 0.3);
  R.along(0, p3, 0.22 + drag * 0.08, 0.12);
  R.at(0.015, -0.29 - drag * 0.006, 0.58, A.W);
  A.W.addScaledVector(ka.fore, drag * 0.008);
  R.lay(0);
  curlBend(R.bend[0], 1.3 - drag * 0.35 + 0.15 * noise(t * 0.8, seed), 0.18, drag * 0.02);
  for (let d = 0; d < 4; d++) { const w = bump((t - 2.05 - d * 0.06) / 0.55); R.bend[0][d * 4 + 1] += w * 0.25; R.bend[0][d * 4 + 2] += w * 0.3; }
  R.free(0);
  tuck(R, 0.5 + 0.3 * drag);

  p0.copy(A.W).addScaledVector(A.fore, -along * k);
  way(kb.fore, -0.62 + drag * 0.1, 0.62 + lift * 0.05, 0.48 + drag * 0.1);
  square(way(N, 0.4, 1, -0.15), A.fore);
  R.along(1, p3.copy(N).negate().addScaledVector(A.fore, 0.15 * drag), -0.25 + lift * 0.3 - flick * 0.1, -0.1 + drag * 0.3);
  p1.copy(p0).addScaledVector(N, F.girth(along * k, 1));
  B.seat(F.mid, F.under, -F.knuckle * 1.05, p1);
  R.settle(1, N, 0.002);
  B.W.addScaledVector(N, lift * 0.03 + (1 - on) * 0.03);
  kb.off.copy(N); kb.grip = on;
  R.lay(1);
  for (let d = 0; d < 4; d++) want[d] = 0.85 + d * 0.08 + lift * 0.3 - flick * 0.35 + noise(t * 2, seed + d) * 0.06;
  wrap(R, 1, 0.012 + flick * 0.02, 0.002, 0.55);
  B.out(F.mid - F.half - 0.01 * s, F.under - 0.01 * s, -F.knuckle * 1.3, p2);
  R.rest(1, 'flat', p2, N, 0.2 + lift * 0.2);
}


const HOLD = 2.8;
function hold(R: Pair, t: number, seed: number) {
  const F = R.F, [A, B] = R.A, [ka, kb] = R.ask, s = F.size;
  stance(R);
  ka.up = span(0, 0.8, HOLD - 0.85, HOLD - 0.03, t); kb.up = span(0.08, 0.9, HOLD - 0.95, HOLD - 0.12, t);
  const meet = span(0.6, 0.95, HOLD - 1.05, HOLD - 0.75, t);
  const ph = (t - 0.8) * TAU * 1.2;
  const env = span(0.75, 1.05, HOLD - 1.2, HOLD - 0.9, t);
  const stroke = Math.sin(ph) * env, squeeze = bump((t - 0.85) / 0.6) + bump((t - 1.35) / 0.6) * 0.8;
  const turn = go(0.8, 2.0, t);

  way(ka.fore, 0.6 + stroke * 0.03, 0.58 + squeeze * 0.04, 0.55);
  way(p3, 0.7, -0.7, 0.35).applyAxisAngle(ka.fore, lerp(-0.25, 0.4, turn) + stroke * 0.15);
  R.along(0, p3, 0.15 + 0.2 * squeeze, 0.12);
  R.at(-0.035 + stroke * 0.008, -0.305 + 0.008 * squeeze, 0.54, A.W);
  R.lay(0);
  for (let d = 0; d < 4; d++) {
    const w = bump((t - 0.8 - (3 - d) * 0.06) / 0.6) + bump((t - 1.35 - d * 0.06) / 0.6) * 0.8;
    const c = 1.0 + d * 0.12 + w * 0.45 + 0.1 * noise(t, seed + d * 4);
    setBend(R.bend[0], d, (1.3 - d) * (0.02 - w * 0.02), 0.4 * c, 0.42 * c, 0.22 * c);
  }
  R.free(0);
  tuck(R, 0.5 + 0.4 * squeeze);

  way(kb.fore, -0.7, 0.56, 0.45);
  square(way(N, 0.35, 1, -0.2), A.fore);
  R.along(1, p3.copy(N).negate(), -0.05 + squeeze * 0.05, 0.1);
  p0.copy(A.W).addScaledVector(A.fore, -(0.035 + 0.018 * stroke) * s).addScaledVector(N, F.girth(0.03 * s, 1));
  B.seat(F.mid, F.under, -F.knuckle * 0.75, p0);
  R.settle(1, N, 0.002 + squeeze * 0.001);
  B.W.addScaledVector(N, (1 - meet) * 0.04);
  kb.off.copy(N); kb.grip = meet;
  R.lay(1);
  for (let d = 0; d < 4; d++) want[d] = 1.15 + d * 0.08 + 0.4 * squeeze - 0.4 * bump((t - 1.2 - d * 0.06) / 0.4) + 0.08 * noise(t, seed + 30 + d);
  wrap(R, 1, 0.0, 0.0015 + squeeze * 0.001, 0.75);
  B.out(F.mid - F.half - (0.008 + 0.004 * stroke) * s, F.under - 0.014 * s, -F.knuckle * (1.3 + 0.1 * stroke), p2);
  R.rest(1, 'flat', p2, N, 0.3 + 0.2 * stroke, 0.6);
}

export const ACTS: Act[] = [
  { name: 'brush', secs: BRUSH, play: brush },
  { name: 'hold', secs: HOLD, left: true, play: hold },
];
