
export const LID = 200;

export interface MirrorBox { root: number; y: number; z: number; hy: number; hz: number }

const q = (x: number, step: number, most: number) => Math.max(0, Math.min(most, Math.round(x / step)));
export const packMirror = (m: MirrorBox) => q(m.root, 0.01, 255) + 256 * (q(m.y, 0.01, 255) + 256 * (q(m.hy, 0.02, 15) + 16 * q(m.hz, 0.02, 15)));
export const packPair = (a: number, b: number) => q(a + 1.5, 0.001, 3000) + 4096 * q(b + 1.5, 0.001, 3000);
