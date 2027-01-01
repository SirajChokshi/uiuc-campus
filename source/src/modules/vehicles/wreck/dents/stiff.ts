
import { plain, type Ops } from './field.ts';

export interface Hull<T> {
  hw: T; hl: T; seed: T;
  fore: T; aft: T; r: T;
  top: T; rail: T;
  beam: T;
  nose: T; lid: T;
}

export interface Dish<T> { nx: T; nz: T; u: T; y: T; wide: T; tall: T; depth: T; reach: T }

export const SKIN = 0.4;
export const SUNK = [0.65, 1] as const;
export const MOST_IN = 0.4;

export function stiff<T>(o: Ops<T>) {
  const { add, sub, mul, div, max, min, abs, sat, mix, keep: K } = o;
  const S = (a: T | number, b: T | number, x: T) => o.smooth(a, b, x);
  const fall = (a: T | number, b: T | number, x: T) => sub(1, o.smooth(a, b, x));

  function prepare(H: Hull<T>, m: Dish<T>) {
    const end = K(abs(m.nz)), lim = K(mix(H.hw, H.hl, end)), edge = K(mix(H.hl, H.hw, end));
    const phase = K(add(add(mul(H.seed, 6.3), mul(m.u, 2.3)), mul(m.y, 3.1)));
    const lean = K(mul(o.sin(phase), 0.3));
    const hard = K(S(0.05, 0.2, m.depth));
    const bonnet = K(mul(sat(mul(m.nz, -1)), S(0.5, 0.9, H.nose)));
    const sunk = K(mul(m.depth, mix(SUNK[0], SUNK[1], end)));
    return { ...m, sunk, end, lim, edge, phase, lean, hard, bonnet };
  }
  type Dent = ReturnType<typeof prepare>;

  const across = (D: Dent, x: T, z: T) => mix(z, x, D.end);
  const inward = (D: Dent, x: T, z: T) => sub(D.lim, add(mul(x, D.nx), mul(z, D.nz)));

  function near(H: Hull<T>, D: Dent, x: T, y: T, z: T): T {
    const a = sub(mul(D.wide, 1.25), abs(sub(across(D, x, z), D.u)));
    const b = sub(add(mul(D.tall, 1.25), mul(D.bonnet, 1.5)), abs(sub(y, D.y)));
    const c = sub(max(D.reach, mul(D.bonnet, H.nose)), inward(D, x, z));
    return min(min(a, b), c);
  }

  function move(H: Hull<T>, D: Dent, x: T, y: T, z: T): [T, T, T] {
    const u = K(across(D, x, z)), d = K(inward(D, x, z));
    const du = K(div(sub(u, D.u), D.wide)), dv = K(div(sub(y, D.y), D.tall));

    const wob = mul(o.sin(add(add(mul(du, 3.1), mul(dv, 2.3)), D.phase)), 0.1);
    const q = K(sat(sub(sub(1, add(mul(du, du), mul(dv, dv))), wob)));
    const bowl = mul(q, mix(q, 1, 0.45));
    const off = K(abs(sub(dv, mul(du, D.lean))));
    const crease = mul(sat(sub(1, mul(off, 1.6))), sat(sub(1, mul(du, du))));
    const facet = add(1, mul(mul(o.sin(add(mul(du, 7), mul(D.phase, 1.7))), D.hard), 0.14));
    const face = K(mul(add(mul(bowl, 0.6), mul(crease, 0.4)), facet));

    const k = K(sat(div(sub(D.reach, d), 0.6)));
    const along = mul(k, add(0.6, mul(k, 0.4)));

    const low = K(mix(H.rail, H.beam, D.end));
    const frame = mix(0.3, 1, S(sub(low, 0.15), add(low, 0.3), y));
    const roof = mix(1, 0.55, S(sub(H.top, 0.6), sub(H.top, 0.1), y));
    const post = mix(0.65, 1, S(0, 0.5, sub(D.edge, abs(u))));
    const dz = K(min(abs(sub(z, H.fore)), abs(sub(z, H.aft)))), dy = K(max(sub(y, H.r), 0));
    const arch = mul(fall(H.r, add(H.r, 0.5), add(max(dz, dy), mul(min(dz, dy), 0.4))), sub(1, D.end));
    const give = mul(mul(frame, roof), mul(post, sub(1, mul(arch, 0.5))));
    const push = K(mul(mul(mul(face, along), give), D.sunk));

    const c = div(d, max(H.nose, 0.1));
    const tent = sat(sub(1, abs(sub(mul(c, 2), 1))));
    const onLid = mul(S(sub(H.lid, 0.45), sub(H.lid, 0.1), y), fall(add(H.lid, 0.1), add(H.lid, 0.4), y));
    const lift = mul(mul(mul(tent, onLid), mul(sat(sub(1, mul(du, du))), D.bonnet)), min(mul(D.depth, 0.4), 0.1));

    return [mul(push, mul(D.nx, -1)), lift, mul(push, mul(D.nz, -1))];
  }
  return { prepare, near, move };
}

export const stiffShape = stiff(plain);
