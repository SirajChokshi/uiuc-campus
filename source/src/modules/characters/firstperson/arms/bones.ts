
import { FINGER, HAND } from './asset.ts';

export const B_UPPER = 0, B_ELBOW = 1, B_TWIST = 2, TWISTS = 5, B_WRIST = B_TWIST + TWISTS, B_HAND = B_WRIST + 1, B_FINGER = B_HAND + 1;
export const PER = B_FINGER + 15;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp01((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

export const turned = (t: number) => 1 - smooth(0.04, 0.92, t);
export const share = (i: number) => i / (TWISTS - 1);

export function armWeights(z: number, fore: number, acc: Float32Array, k = 1, wide = 0.055) {
  const bend = smooth(fore - wide, fore + wide, z);
  if (bend > 0) {
    if (bend < 0.5) { acc[B_TWIST] += k * (1 - bend * 2); acc[B_ELBOW] += k * bend * 2; } else { acc[B_ELBOW] += k * (2 - bend * 2); acc[B_UPPER] += k * (bend * 2 - 1); }
    return;
  }
  const s = turned(z / fore) * (TWISTS - 1), i = Math.min(TWISTS - 2, Math.floor(s)), f = s - i;
  acc[B_TWIST + i] += k * (1 - f); acc[B_TWIST + i + 1] += k * f;
}

export function strongest(acc: Float32Array, bones: Uint8Array, weights: Float32Array, o: number) {
  let sum = 0;
  for (let c = 0; c < 4; c++) {
    let best = 0;
    for (let i = 1; i < acc.length; i++) if (acc[i] > acc[best]) best = i;
    const w = acc[best];
    bones[o + c] = w > 0.004 ? best : 0; weights[o + c] = w > 0.004 ? w : 0; sum += weights[o + c]; acc[best] = 0;
  }
  acc.fill(0);
  if (sum <= 0) { bones[o] = B_HAND; weights[o] = 1; return; }
  for (let c = 0; c < 4; c++) weights[o + c] /= sum;
}

export function rebind(z: number, fore: number, src: Uint8Array, w: Float32Array, o: number, acc: Float32Array, bones: Uint8Array, weights: Float32Array) {
  let hand = 0, arm = 0;
  for (let c = 0; c < 4; c++) {
    const j = src[o + c], x = w[o + c];
    if (x <= 0) continue;
    if (j >= FINGER) acc[B_FINGER + j - FINGER] += x; else if (j === HAND) hand += x; else arm += x;
  }
  const both = hand + arm;
  if (both > 0) {
    const h = hand / both;
    if (h > 0.02 && h < 0.98) {
      if (h < 0.5) { arm = both * (1 - h * 2); acc[B_WRIST] += both * h * 2; hand = 0; } else { acc[B_WRIST] += both * (2 - h * 2); hand = both * (h * 2 - 1); arm = 0; }
    }
    acc[B_HAND] += hand;
    if (arm > 0) armWeights(z, fore, acc, arm);
  }
  strongest(acc, bones, weights, o);
}
