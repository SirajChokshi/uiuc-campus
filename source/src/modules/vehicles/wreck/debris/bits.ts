


export type Field = readonly [number, number, number];
export const MOUNT_X: Field = [0, 0.01, 8], MOUNT_LEAN: Field = [-0.7, 0.1, 3], MOUNT_Y: Field = [0, 0.01, 8];
export const MOUNT_Z: Field = [-3, 0.01, 9], MOUNT_LEN: Field = [0, 0.01, 7], MOUNT_TALL: Field = [0, 0.01, 7];
export const DOORS_AT = 4, BAND_AT = 64;

const fits = (f: Field, v: number) => { const q = Math.round((v - f[0]) / f[1]); return q >= 0 && q < 2 ** f[2]; };
export const packFields = (fs: readonly Field[], vs: readonly number[]) => {
  let out = 0, k = 1;
  fs.forEach((f, i) => { out += Math.round((vs[i] - f[0]) / f[1]) * k; k *= 2 ** f[2]; });
  return out;
};

interface Box { x: number; lean: number; y0: number; y1: number; z0: number; z1: number }
const A = [MOUNT_X, MOUNT_LEAN, MOUNT_Y], B = [MOUNT_Z, MOUNT_LEN, MOUNT_TALL];
const a = (m: Box) => [m.x, m.lean, m.y0], b = (m: Box) => [m.z0, m.z1 - m.z0, m.y1 - m.y0];
export const mountFits = (m: Box) => A.every((f, i) => fits(f, a(m)[i])) && B.every((f, i) => fits(f, b(m)[i]));
export const packMount = (m: Box): [number, number] => [packFields(A, a(m)), packFields(B, b(m))];

export const BAY_MARK = -50;
export const BAY: Field[] = [[-4, 0.02, 8], [0, 0.02, 7], [0, 0.02, 6]];
export const packBay = (L: { z0: number; z1: number; w0: number; w1: number }) => {
  const v = [L.z0, L.z1 - L.z0, (L.w0 + L.w1) / 2];
  return BAY.every((f, i) => fits(f, v[i])) ? packFields(BAY, v) : 0;
};
export const BEAM_MARK = -60;
export const BEAM_AT = 2 ** 21;
export const RECESS = 0.22;
