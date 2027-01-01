

export interface Ops<T> {
  add(a: T | number, b: T | number): T; sub(a: T | number, b: T | number): T; mul(a: T | number, b: T | number): T; div(a: T | number, b: T | number): T;
  max(a: T | number, b: T | number): T; min(a: T | number, b: T | number): T; abs(a: T): T; sin(a: T): T; cos(a: T): T;
  smooth(a: T | number, b: T | number, x: T): T; sat(x: T): T; mix(a: T | number, b: T | number, t: T | number): T;
  keep(x: T): T;
}

export interface Frame<T> {
  hw: T; hl: T;
  belt: T;
  fore: T; aft: T; r: T;
  seed: T;
}

export interface Mark<T> { x: T; z: T; heading: T; spread: T; depth: T; reach: T }

export const DEEPEST = 0.6, FURTHEST = 2.5, WIDEST = 2.5;
export const HOLD = 0.22;
export const STEEP = 0.55;

export function field<T>(o: Ops<T>) {
  const { add, sub, mul, div, max, min, abs, sat, mix, keep: K } = o;
  const S = (a: T | number, b: T | number, x: T) => o.smooth(a, b, x);
  const fall = (a: T | number, b: T | number, x: T) => sub(1, o.smooth(a, b, x));
  const tent = (x: T) => sat(sub(1, abs(x)));
  const wave = (x: T) => o.sin(mul(x, 6.2832));

  function prepare(F: Frame<T>, m: Mark<T>) {
    const nx = K(o.sin(m.heading)), nz = K(o.cos(m.heading));
    const tx = nz, tz = K(mul(nx, -1));
    const end = K(S(0.45, 0.85, abs(nz))), side = K(sub(1, end));
    const broad = K(S(0.2, mix(0.75, 0.6, end), m.spread)), heavy = K(S(0.06, 0.3, m.depth));
    const flat = K(mul(m.spread, mix(0.2, 0.85, broad)));
    const shoulder = K(add(add(max(0.32, mul(m.depth, mix(1.5, 1.6, end))), mul(m.spread, 0.3)), mul(heavy, add(0.12, mul(mul(end, broad), 0.3)))));
    const at = K(add(mul(m.x, tx), mul(m.z, tz))), lim = K(add(mul(abs(tx), F.hw), mul(abs(tz), F.hl)));
    const edge = add(m.spread, 0.05);
    const openP = K(S(-0.45, -0.1, sub(add(at, edge), lim))), openN = K(S(-0.45, -0.1, sub(sub(edge, at), lim)));
    const fold = K(sub(openP, openN));
    const hold = K(min(mul(m.reach, HOLD), 0.3)), run = K(max(sub(m.reach, hold), 0.2));
    const phase = K(add(add(mul(F.seed, 3.1), mul(m.x, 1.7)), mul(m.z, 2.3)));
    const skew = K(mul(wave(phase), 0.25));
    const crest = K(mul(m.reach, 0.45));
    const over = sub(F.hl, abs(mix(F.fore, F.aft, S(-0.1, 0.1, nz))));
    const spare = K(min(1, div(max(0.24, mul(sub(over, F.r), 0.7)), max(m.depth, 0.01))));
    return { spare, x: m.x, z: m.z, nx, nz, tx, tz, end, side, broad, heavy, flat, shoulder, openP, openN, fold, hold, run, phase, skew, crest, depth: m.depth, reach: m.reach, spread: m.spread };
  }
  type Dent = ReturnType<typeof prepare>;

  function wheelAt(F: Frame<T>, x: T, y: T, z: T) {
    const dz = K(min(abs(sub(z, F.fore)), abs(sub(z, F.aft)))), dy = K(max(sub(y, F.r), 0));
    const d = add(max(dz, dy), mul(min(dz, dy), 0.4));
    return mul(fall(mul(F.r, 0.9), add(F.r, 0.55), d), S(mul(F.hw, 0.35), mul(F.hw, 0.75), abs(x)));
  }

  function move(F: Frame<T>, D: Dent, x: T, y: T, z: T, wheel: T): [T, T, T] {
    const rx = K(sub(x, D.x)), rz = K(sub(z, D.z));
    const d = K(mul(add(mul(rx, D.nx), mul(rz, D.nz)), -1)), u = K(add(mul(rx, D.tx), mul(rz, D.tz)));

    const open = K(mix(D.openN, D.openP, S(-0.02, 0.02, u)));
    const over = K(max(sub(abs(u), D.flat), 0));
    const s = K(sat(sub(1, div(over, D.shoulder))));
    const eased = mul(mul(s, s), sub(3, mul(s, 2)));
    const across = K(mix(mix(mix(s, eased, 0.4), eased, D.broad), 1, open));

    const k = K(sat(div(sub(D.reach, d), D.run)));
    const along = K(mul(k, add(0.75, mul(k, 0.25))));

    const yb = K(sub(y, F.belt));
    const endUp = K(mul(mix(1, 0.15, S(mix(0.1, 0.25, S(0.35, 0.55, D.depth)), 0.75, yb)), mix(mix(0.75, 1, D.broad), 1, S(0.15, 0.45, y))));
    const lowUp = mix(mix(0.35, 0.85, D.heavy), 1, S(0.15, 0.5, y));
    const sideUp = mul(mul(lowUp, mix(1, mix(0.08, 0.5, D.heavy), S(-0.2, 0.45, yb))), fall(0.7, 1.6, yb));
    const up = K(mix(sideUp, endUp, D.end));

    const crease = K(mul(wave(add(add(mul(u, 1.3), mul(y, 0.9)), D.phase)), wave(add(sub(mul(y, 1.5), mul(u, 0.7)), mul(d, 0.8)))));
    const lane = mul(S(mul(F.hw, 0.3), mul(F.hw, 0.7), abs(x)), fall(mul(F.r, 1.5), add(mul(F.r, 2), 0.2), y));
    const guard = mul(sub(1, mul(mul(wheel, D.side), 0.45)), mix(1, D.spare, mul(lane, D.end)));
    const w = K(mul(mul(mul(across, along), up), guard));
    const push = K(mul(mul(w, D.depth), add(1, mul(crease, 0.1))));

    const inward = K(mul(mul(push, D.fold), mix(-0.12, -0.3, D.end)));
    const mid = K(tent(div(sub(d, D.crest), D.crest)));
    const wing = K(mul(mul(S(mul(F.hw, 0.5), mul(F.hw, 0.95), abs(x)), mid), mul(D.end, S(0.3, 0.6, y))));
    const bow = mul(mul(mul(wing, fall(0, 0.4, yb)), across), mul(D.depth, 0.32));
    const slide = K(add(inward, mul(bow, mix(-1, 1, S(-0.1, 0.1, add(mul(x, D.tx), mul(z, D.tz)))))));

    const c = K(sub(sub(d, D.crest), mul(max(min(u, 1), -1), D.skew)));
    const t = K(sat(sub(1, div(abs(c), mul(D.crest, mix(0.8, 1.0, S(-0.01, 0.01, c)))))));

    const flank = K(S(mul(F.hw, 0.5), mul(F.hw, 0.85), abs(x)));
    const ridge = K(mix(t, mul(mul(t, t), sub(3, mul(t, 2))), flank));
    const wide = mix(sat(sub(1, div(over, add(D.shoulder, 0.6)))), 1, open);
    const lid = mul(S(mix(-0.45, -0.7, flank), mix(-0.18, -0.1, flank), yb), fall(0.15, 0.6, yb));
    const lift = mul(mul(mul(ridge, wide), mul(mul(lid, D.end), sub(1, mul(flank, 0.65)))), mul(min(mul(D.depth, 0.65), 0.3), add(1, mul(crease, 0.15))));
    const sag = mul(mul(mul(w, D.depth), mul(D.side, D.heavy)), mix(0.15, -0.4, S(-0.4, 0.35, yb)));

    return [add(mul(push, mul(D.nx, -1)), mul(slide, D.tx)), add(lift, sag), add(mul(push, mul(D.nz, -1)), mul(slide, D.tz))];
  }

  function near(D: Dent, x: T, z: T): T {
    const rx = K(sub(x, D.x)), rz = K(sub(z, D.z));
    const d = mul(add(mul(rx, D.nx), mul(rz, D.nz)), -1), u = K(add(mul(rx, D.tx), mul(rz, D.tz)));
    const open = mix(D.openN, D.openP, S(-0.02, 0.02, u));
    const room = add(sub(add(add(D.flat, D.shoulder), 0.7), abs(u)), mul(open, 100));
    return min(sub(add(mul(D.reach, 1.2), 0.45), d), room);
  }

  function cap(v: T, most: number): T {
    const a = K(abs(v)), knee = most * 0.7, over = K(max(sub(a, knee), 0));
    const held = add(min(a, knee), div(over, add(1, div(over, most - knee))));
    return mul(held, mix(-1, 1, S(-0.0001, 0.0001, v)));
  }

  return { prepare, wheelAt, move, near, cap };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const plain: Ops<number> = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b,
  max: Math.max, min: Math.min, abs: Math.abs, sin: Math.sin, cos: Math.cos, sat: clamp01,
  smooth: (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); },
  mix: (a, b, t) => a + (b - a) * t, keep: (x) => x,
};
export const shape = field(plain);
