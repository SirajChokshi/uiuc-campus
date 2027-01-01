import { CELL, WIDE } from './grid.ts';

export const DIRS = 12;
const REACH = [1.2, 2.3, 3.6, 5.2, 7.2, 9.8, 13, 17, 22, 28, 35.5];
export const STEPS = REACH.length;
export const FAR = 7;
export const dirX = new Float32Array(DIRS), dirZ = new Float32Array(DIRS);
export const offs = new Int32Array(DIRS * STEPS);
export const invDist = new Float32Array(DIRS * STEPS);

for (let d = 0; d < DIRS; d++) {
  const a = ((d + 0.3) / DIRS) * Math.PI * 2;
  dirX[d] = Math.cos(a); dirZ[d] = Math.sin(a);
  REACH.forEach((r, s) => {
    const x = Math.round(dirX[d] * r), z = Math.round(dirZ[d] * r), o = d * STEPS + s;
    offs[o] = z * WIDE + x;
    invDist[o] = 1 / ((Math.hypot(x, z) + (s >= FAR ? 2.5 : -0.4)) * CELL);
  });
}

export const blockUp = (s: number) => (s * s) / (1 + s * s);
export const blockSide = (s: number) => 1 - 1 / (1 + s * (1.3 + s * (1.4 + 1.8 * s)));
