export const DAYWALLS_FILL = 1;

export const wallsFill = (fx: string | null) => ((fx ?? '').split(',').includes('-daywalls') ? 0 : Math.min(1, Math.max(0, DAYWALLS_FILL)));

export const WALLS = {
  under: 0.05, over: 0.2,
  bounce: 0.8, cap: 0.5,
  pale: 0.4, paleFrom: 0.18, paleTo: 0.36,
  dark: 0.12, level: 1.1,
  cast: 0.3, castBounce: 0.6,
  from: 0.35, to: 0.65,
  sky: 1.05,
  soffit: 0.1,
};

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function held(alb: number, facing: number, down = 0, flat = 1): [number, number] {
  const c = smooth(WALLS.from, WALLS.to, facing);
  const p = smooth(WALLS.paleFrom, WALLS.paleTo, alb), level = 1 + (WALLS.level - 1) * (1 - p) * flat;
  const sky = (1 + (WALLS.sky - 1) * flat) * level * (1 - WALLS.cast * c) * (1 - WALLS.soffit * down);
  return [sky, WALLS.bounce * level * (1 + (WALLS.pale - 1) * p) * (1 - WALLS.castBounce * c)];
}
