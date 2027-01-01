export function litStrength(strength: number, mean: number, area: number) {
  if (area < 0.25 || mean <= 0.15) return strength;
  const target = Math.min(strength, Math.max(0.4, 0.3 / mean)), k = Math.min(1, (mean - 0.15) / 0.2);
  return strength + (target - strength) * k;
}

export function areaOf(p: ArrayLike<number>, ix: ArrayLike<number>) {
  let a = 0;
  for (let i = 0; i + 2 < ix.length; i += 3) {
    const A = ix[i] * 3, B = ix[i + 1] * 3, C = ix[i + 2] * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}
