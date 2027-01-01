

export const DIM = 0.4, WIDEN = 2.6;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function sideOn(eye: { x: number; y: number; z: number }, x: number, y: number, z: number, fx: number, fz: number, length: number) {
  const m = length * 0.2, ex = eye.x - (x + fx * m), ez = eye.z - (z + fz * m), ey = Math.max(0, eye.y - y);
  const h = Math.hypot(ex, ez);
  if (h < 1e-3) return 0;
  const across = Math.abs(ex * fz - ez * fx) / h, steep = ey / Math.hypot(h, ey);
  return smooth(0.45, 0.9, across) * (1 - smooth(0.4, 0.75, steep)) * smooth(3, 10, h);
}

export const sideGain = (k: number) => 1 + (DIM - 1) * k;
export const sideWiden = (k: number, length: number) => WIDEN * k * Math.min(1, length / 24);
