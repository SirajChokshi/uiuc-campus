export const TURN = 1;
const GAIN = 2.2;

export function turnFor(steer: number, most: number) {
  const a = Math.abs(steer), k = a / 0.5, x = (a * GAIN) / most + 2 * k * k * k;
  return Math.sign(steer) * most * (x / Math.cbrt(1 + x * x * x));
}

export function ratioFor(steer: number, most: number) {
  return Math.abs(steer) < 1e-3 ? GAIN : turnFor(steer, most) / steer;
}
