





export const MIRROR_L = 0, MIRROR_R = 1, BUMPER_F = 2, BUMPER_R = 3, RACK = 4;
export const COUNT = 5;

export const TAG = 24, SPAN = 8;
export const tagOf = (part: number, y: number) => TAG + SPAN * part + Math.min(SPAN - 0.5, Math.max(0, y));
export const GONE = 10;

export interface DoorBox { x: number; y: number; z: number; y0: number; y1: number; z0: number; z1: number }

const q = (v: number, step: number, most: number) => Math.max(0, Math.min(most, Math.round(v / step)));
const up = (v: number, step: number, most: number) => Math.max(0, Math.min(most, Math.ceil(v / step)));
export const packBoxA = (b: DoorBox) => q(b.x, 0.01, 255) + 256 * (q(b.y0, 0.01, 511) + 512 * up((b.y1 - b.y0) / 2, 0.02, 63));
export const packBoxB = (b: DoorBox) => q(b.z0 + 10, 0.01, 2047) + 2048 * (up((b.z1 - b.z0) / 2, 0.02, 63) + 64 * q(b.y - b.y0, 0.02, 63));
