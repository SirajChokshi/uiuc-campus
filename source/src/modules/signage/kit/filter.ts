
import * as TSL from 'three/tsl';
import { GUTTER } from './pages.ts';

export const COARSEST = 4;

interface Ops<V, F> {
  add(a: V, b: V | number): V; sub(a: V, b: V | number): V; mul(a: V, b: V | F | number): V;
  min(a: V, b: V | F | number): V; max(a: V, b: V | F | number): V; abs(a: V): V; splat(a: F): V;
  dot(a: V, b: V): F; x(a: V): F; y(a: V): F;
  fmin(a: F, b: F | number): F; fmax(a: F, b: F | number): F; fmul(a: F, b: F | number): F; fadd(a: F, b: F | number): F; fdiv(a: F | number, b: F): F; sqrt(a: F): F;
  keep<T extends V | F>(a: T): T;
}

type N = any;
const T = TSL as N;
const shader: Ops<N, N> = {
  add: (a, b) => T.add(a, b), sub: (a, b) => T.sub(a, b), mul: (a, b) => T.mul(a, b), min: (a, b) => T.min(a, b), max: (a, b) => T.max(a, b),
  abs: (a) => T.abs(a), splat: (a) => T.vec2(a), dot: (a, b) => T.dot(a, b), x: (a) => a.x, y: (a) => a.y,
  fmin: (a, b) => T.min(a, b), fmax: (a, b) => T.max(a, b), fmul: (a, b) => T.mul(a, b), fadd: (a, b) => T.add(a, b), fdiv: (a, b) => T.div(a, b), sqrt: (a) => T.sqrt(a),
  keep: (a) => a.toVar(),
};

type V2 = [number, number];
const each = (a: V2, b: V2 | number, f: (p: number, q: number) => number): V2 => (typeof b === 'number' ? [f(a[0], b), f(a[1], b)] : [f(a[0], b[0]), f(a[1], b[1])]);
const plain: Ops<V2, number> = {
  add: (a, b) => each(a, b, (p, q) => p + q), sub: (a, b) => each(a, b, (p, q) => p - q), mul: (a, b) => each(a, b, (p, q) => p * q),
  min: (a, b) => each(a, b, Math.min), max: (a, b) => each(a, b, Math.max), abs: (a) => [Math.abs(a[0]), Math.abs(a[1])], splat: (a) => [a, a],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1], x: (a) => a[0], y: (a) => a[1],
  fmin: Math.min, fmax: Math.max, fmul: (a, b) => a * b, fadd: (a, b) => a + b, fdiv: (a, b) => a / b, sqrt: Math.sqrt, keep: (a) => a,
};

function filter<V, F>(o: Ops<V, F>, page: number, anisotropy: number, f: V, dx: V, dy: V) {
  const gutter = GUTTER / page, floor = 1e-7;
  const span = o.keep(o.add(o.abs(dx), o.abs(dy)));
  return (at: V, size: V) => {
    const gx = o.keep(o.mul(dx, size)), gy = o.keep(o.mul(dy, size));
    const a = o.sqrt(o.dot(gx, gx)), b = o.sqrt(o.dot(gy, gy));
    const long = o.keep(o.fmax(o.fmax(a, b), floor)), short = o.fmin(a, b);
    const limit = o.fmul(o.fadd(o.fmin(o.x(size), o.y(size)), 2 * gutter), 1 / COARSEST);
    const fit = o.keep(o.fmin(o.fdiv(limit, long), 1));
    const tap = o.keep(o.fmax(short, o.fmul(long, 1 / anisotropy)));
    const reach = o.max(o.add(o.mul(o.mul(span, size), 0.5), o.splat(o.fmul(tap, 0.5))), tap);
    const inset = o.keep(o.min(o.max(o.sub(reach, gutter), 0), o.mul(size, 0.5)));
    return { at: o.add(at, o.max(inset, o.min(o.mul(f, size), o.sub(size, inset)))), gx: o.mul(gx, fit), gy: o.mul(gy, fit) };
  };
}

export const cellFilter = (page: number, anisotropy: number, f: N, dx: N, dy: N): ((at: N, size: N) => { at: N; gx: N; gy: N }) => filter<N, N>(shader, page, anisotropy, f, dx, dy);
export const cellFilterJS = (page: number, anisotropy: number, f: V2, dx: V2, dy: V2) => filter<V2, number>(plain, page, anisotropy, f, dx, dy);
