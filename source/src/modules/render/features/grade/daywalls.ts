import { smooth } from '../../weather.ts';
import { toneCurve, type Conditions, type Grade, type V3 } from './model.ts';
import { CURVE } from './tuning.ts';

export const DAYWALLS = 1;

export const wallsStrength = (fx: string | null) => ((fx ?? '').split(',').includes('-daywalls') ? 0 : Math.min(1, Math.max(0, DAYWALLS)));

export const WALLS = {
  contrast: 0.35,
  pivot: 0.15,
  highAt: 2.5,
  high: 0.01,
  lift: 0.12,
  liftFrom: 0.5,
  deep: -0.07,
  chroma: -0.03,
};

export const wallsShare = (s: Conditions) => smooth(0.4, 0.9, s.weather.sun) * (1 - smooth(0.1, 0.6, s.deck));

function through(a: number, x1: number, y1: number, x2: number, y2: number): V3 {
  const d = CURVE.shoulder, r1 = x1 ** a / y1, q1 = x1 ** (a * d);
  const b = (x2 ** a / y2 - r1) / (x2 ** (a * d) - q1);
  return [a, b, r1 - b * q1];
}

export function withWalls(g: Grade, strength: number): Grade {
  const t = g.cine * strength;
  if (!(t > 0)) return g;
  const x1 = CURVE.grey * 2 ** WALLS.pivot, x2 = CURVE.grey * 2 ** WALLS.highAt;
  return {
    ...g,
    contrast: g.contrast + WALLS.contrast * t,
    curve: through(g.curve[0] + WALLS.contrast * t, x1, toneCurve(g.curve, x1), x2, toneCurve(g.curve, x2) + WALLS.high * t),
    lift: Math.min(1, g.lift + WALLS.lift * t),
    liftFrom: g.liftFrom + WALLS.liftFrom * t,
  };
}

export const wallsBrick = <B extends { deep: number; chroma: number }>(b: B, strength: number): B =>
  strength > 0 ? { ...b, deep: Math.max(0, b.deep + WALLS.deep * strength), chroma: b.chroma + WALLS.chroma * strength } : b;

const pending = new WeakMap<object, number>();
export const setWalls = (amount: object, strength: number) => { pending.set(amount, strength); };
export const wallsOf = (amount: object) => pending.get(amount) ?? 0;
