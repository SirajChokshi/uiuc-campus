
const FROM = 0.62, TO = 0.8;

export function vividPaint([r, g, b]: readonly number[]) {
  const mx = Math.max(r, g, b);
  if (mx <= 0) return 0;
  const t = Math.min(1, Math.max(0, ((mx - Math.min(r, g, b)) / mx - FROM) / (TO - FROM)));
  return t * t * (3 - 2 * t);
}

export function easeForPaint(c: readonly number[], k: [number, number]): [number, number] {
  const w = vividPaint(c);
  return w <= 0 ? k : w >= 1 ? [1, 1] : [k[0] ** (1 - w), k[1] + (1 - k[1]) * w];
}
