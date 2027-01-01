import { smooth } from '../../weather.ts';
import { luminance, type V3 } from './catalog.ts';

const unit = (c: V3): V3 => { const l = luminance(...c); return [c[0] / l, c[1] / l, c[2] / l]; };
const mixc = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const KEYS: [number, V3, V3][] = [
  [-4, unit([1, 0.36, 0.36]), unit([0.6, 0.58, 1])],
  [0, unit([1, 0.36, 0.14]), unit([0.68, 0.6, 0.95])],
  [3, unit([1, 0.42, 0.14]), unit([0.75, 0.68, 0.95])],
  [7, unit([1, 0.56, 0.24]), unit([0.8, 0.78, 1])],
  [12, unit([1, 0.72, 0.45]), unit([0.85, 0.88, 1])],
  [20, unit([1, 0.9, 0.78]), unit([0.9, 0.94, 1])],
];

export interface Evening {
  amount: number;
  late: number;
  lit: V3;
  shade: V3;
}

export function eveningAt(sunY: number, vivid = 1, engine: V3 | null = null): Evening {
  const e = (Math.asin(Math.max(-1, Math.min(1, sunY))) * 180) / Math.PI;
  let i = 1;
  while (i < KEYS.length - 1 && e > KEYS[i][0]) i++;
  const [a, la, sa] = KEYS[i - 1], [b, lb, sb] = KEYS[i], t = Math.min(1, Math.max(0, (e - a) / (b - a)));
  let lit = unit(mixc([1, 1, 1], unit(mixc(la, lb, t)), vivid));
  if (engine && luminance(...engine) > 1e-3) {
    const c = unit(engine), rich = (x: V3) => x[0] - x[2];
    lit = unit(mixc(lit, c, smooth(0, 0.8, rich(c) - rich(lit))));
  }
  return { amount: smooth(20, 10, e), late: smooth(3, -2, e), lit, shade: unit(mixc(sa, sb, t)) };
}
