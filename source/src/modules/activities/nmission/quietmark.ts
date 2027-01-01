
export const hosted: { at?: (x: number, z: number) => { x: number; y: number; z: number } | undefined } = {};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function quietMark(d: number, done: boolean, k: number) {
  const close = clamp((d - 5) / 7, 0, 1);
  return {
    ring: 0.9,
    alpha: 0.5 * (done ? 0.5 : 1) * k,
    size: clamp(0.24 + (d - 20) * 0.014, 0.24, 0.95) * k * close,
    lift: 2.3 + clamp((d - 15) / 45, 0, 1) * 1.2,
  };
}
