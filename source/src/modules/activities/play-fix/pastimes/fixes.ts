type P = readonly [number, number];

export function hoopsEnd(left: number, racksDone: boolean) { return left <= 0 ? 'Time!' : racksDone ? 'Out of balls' : 'Out of reach'; }

export function kickAdvice(v: 'left' | 'right' | 'short' | 'good' | null, over: boolean, calm: boolean) {
  if (!v || v === 'good') return '';
  if (v === 'short') return 'Hold longer for more power';
  return over ? 'Too hard · release in the green' : calm ? 'Aim between the posts' : 'Aim against the wind';
}

function gap(p: P, a: P, b: P) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

export function inShot(p: P, spots: readonly P[]) {
  return spots.some(([x, z]) => {
    const l = Math.hypot(x, z) || 1, ux = x / l, uz = z / l;
    return gap(p, [x, z], [x + ux * 3.6 - uz * 1.5, z + uz * 3.6 + ux * 1.5]) < 1.8;
  });
}

export function onlooker(side: number, half: number, i: number, spots: readonly P[], open: (p: P) => boolean): [number, number] {
  const was: [number, number] = i ? [side * (half + 1.6) * 1.04, 2.6] : [side * (half + 1.6), 1.2];
  const tries: [number, number][] = [was, [side * (half - 2.4 + i * 1.3), -1.6 - i * 0.5], [side * (half - 3 + i * 1.3), -2.6], [side * (half + 5.5), 1.2 + i * 1.4]];
  return tries.find((p) => !inShot(p, spots) && open(p)) ?? was;
}

export const handDrop = (height: number, hop: number) => Math.max(0, 2.35 - ((height || 1.75) * 1.12 + hop));
