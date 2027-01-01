import type * as THREE from 'three';
import { FINISH_STEP } from '../finish.ts';
import type { Part } from '../model.ts';

const S = 19;
export const LIT = 4;

export function litNear(parts: Part[], head: number, tail: number): [number[], number[]] {
  const front: number[] = [], rear: number[] = [];
  for (const part of parts) {
    const a = part.geo?.attributes.position as THREE.InterleavedBufferAttribute | undefined;
    if (part.glass || !a?.data || a.data.stride !== S) continue;
    const b = a.data.array as ArrayLike<number>;
    for (let o = 0; o < b.length; o += S) {
      const w = b[o + 12];
      if (w < 0.5) continue;
      const x = b[o];
      if (x < 0.2) continue;
      const z = b[o + 2], ahead = z * -1;
      const f = !(ahead <= 0 || Math.abs(ahead - head * -1) > 0.6), r = !(z <= 0 || Math.abs(z - tail) > 0.6);
      if (!f && !r) continue;
      const ch = Math.round(w - Math.floor((w + 0.5) / FINISH_STEP) * FINISH_STEP);
      if (!ch) continue;
      if (f) front.push(x, b[o + 1], ahead, ch);
      if (r) rear.push(x, b[o + 1], z, ch);
    }
  }
  return [front, rear];
}
