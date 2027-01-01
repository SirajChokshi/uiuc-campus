import * as TSL from 'three/tsl';


type N = any;
const { abs, float, max, min, mix, saturate, sin, smoothstep, step, vec3 } = TSL as N;

export const CAVE_FROM = 0.55, CAVE_FULL = 0.85;
export const CAVE_DEPTH = 0.38;

interface Ops<T> {
  add(a: T | number, b: T | number): T; sub(a: T | number, b: T | number): T; mul(a: T | number, b: T | number): T; div(a: T | number, b: T | number): T;
  max(a: T | number, b: T | number): T; min(a: T | number, b: T | number): T; abs(a: T): T;
  smooth(a: number, b: number, x: T): T; sat(x: T): T; mix(a: T | number, b: T | number, t: T): T;
}
const f = (x: N): N => (typeof x === 'number' ? float(x) : x);
const shader: Ops<N> = {
  add: (a, b) => f(a).add(b), sub: (a, b) => f(a).sub(b), mul: (a, b) => f(a).mul(b), div: (a, b) => f(a).div(b),
  max: (a, b) => max(f(a), b), min: (a, b) => min(f(a), b), abs, smooth: smoothstep, sat: saturate, mix: (a, b, t) => mix(f(a), f(b), t),
};
const sat = (x: number) => Math.min(1, Math.max(0, x));
const plain: Ops<number> = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, max: Math.max, min: Math.min, abs: Math.abs, sat,
  smooth: (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix: (a, b, t) => a + (b - a) * t,
};

function shape<T>(o: Ops<T>) {
  const { add, sub, mul, div, smooth, mix: lerp } = o;
  type C = { k: T; at: T; half: T };
  const of = (fore: T, rear: T, hl: T, seed: T): C => {
    const top = o.max(fore, rear);
    const lean = div(sub(rear, fore), o.max(top, 0.05));
    return { k: smooth(CAVE_FROM, CAVE_FULL, top), at: add(mul(lean, o.min(mul(hl, 0.28), 0.75)), mul(sub(seed, 0.5), 0.16)), half: o.min(mul(hl, 0.6), 1.5) };
  };
  const profile = (c: C, y: T, z: T): T => {
    const u = o.sat(sub(1.25, mul(div(o.abs(sub(z, c.at)), c.half), 1.25)));
    const along = add(mul(mul(mul(u, u), sub(3, mul(u, 2))), 0.75), mul(u, 0.25));
    const up = mul(mul(smooth(0, 0.3, y), lerp(1, 0.5, smooth(0.8, 1.4, y))), sub(1, smooth(1.6, 2.6, y)));
    return mul(along, up);
  };
  const move = (c: C, x: T, y: T, z: T, hw: T): [T, T] => {
    const carry = o.sat(sub(1, div(sub(sub(hw, o.abs(x)), mul(hw, 0.22)), mul(hw, 0.75))));
    const w = mul(mul(profile(c, y, z), c.k), carry);
    return [mul(w, o.min(CAVE_DEPTH, mul(hw, 0.42))), mul(w, lerp(0.16, -0.4, smooth(0.5, 1.3, y)))];
  };
  return { of, profile, move };
}

const S = shape(shader);
export const broadside = shape(plain);

export type Cave = ReturnType<typeof S.of>;
export const caveOf = S.of;

export function caveMove(c: Cave, q: N, hw: N, seed: N): N {
  const [dx, dy] = S.move(c, q.x, q.y, q.z, hw);
  const ripple = sin(q.z.mul(7.3).add(q.y.mul(5.1)).add(seed.mul(6))).mul(0.08).add(1);
  return vec3(dx.mul(ripple).mul(q.x.sign()).negate(), dy, 0);
}

export const carryFlank = (flank: N, c: Cave, q: N): N => mix(flank, S.profile(c, q.y, q.z).mul(c.k).add(0.02).negate(), step(0.02, c.k));
export const flankOf = (v: N): N => mix(v, float(0.6), step(v, -0.001));
export const caveAt = (v: N): N => saturate(v.negate().sub(0.02));
