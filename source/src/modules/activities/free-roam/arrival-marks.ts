import type { XZ } from '../../../core/data.ts';
import { over } from '../peaceful-missions/over.ts';
import { admitsAt, arriving } from './arrival.ts';

type Fn = (...a: any[]) => any;
const key = (k: string, x: number, z: number) => `${k}:${Math.round(x)},${Math.round(z)}`;

export function paceMarks(ctx: object, fx: object, kept: () => boolean) {
  const lets = (k: string, x: number, z: number) => !arriving(ctx) || kept() || admitsAt(ctx, 'marker', key(k, x, z), [x, z] as XZ);
  over<Fn>(fx, 'marker', (f) => (x: number, z: number, ...rest: unknown[]) => (lets('a', x, z) ? f()?.call(fx, x, z, ...rest) : undefined));
  over<Fn>(fx, 'shopIcon', (f) => (x: number, y: number, z: number, ...rest: unknown[]) => (lets('s', x, z) ? f()?.call(fx, x, y, z, ...rest) : undefined));
  over<Fn>(fx, 'gem', (f) => (x: number, y: number, z: number, ...rest: unknown[]) => (lets('g', x, z) ? f()?.call(fx, x, y, z, ...rest) : undefined));
}
