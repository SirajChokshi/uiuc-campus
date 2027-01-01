import * as TSL from 'three/tsl';
import { fillForm, sunSkin } from './complexion.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, clamp, dot, normalize, smoothstep } = T;
export const INV_PI = 1 / Math.PI;
export const sat = (x: N): N => clamp(x, 0, 1);
export const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
export const sq = (x: N): N => x.mul(x);
export const pow5 = (x: N): N => sq(sq(x)).mul(x);
export const safeNorm = (v: N): N => normalize(v.add(vec3(1e-5, 3e-5, 2e-5)));
export const bell = (x: N, w: N | number): N => T.exp(sq(x.div(w)).negate());

export function ggx(nh: N, nl: N, nv: N, a: N): N {
  const a2 = sq(a), d = sq(nh).mul(a2.sub(1)).add(1);
  return a2.mul(nl).mul(0.5 * INV_PI).div(sq(d).mul(mix(nl.mul(nv).mul(2), nl.add(nv), a).add(0.02)));
}

export const spread = (x: N, w: N): N => {
  const q = sat(x.add(w).div(w.mul(2.4)));
  return min(max(x, sq(q).mul(w).mul(1.15)), 1);
};

export const fleshy = (alb: N): N => smoothstep(0.02, 0.2, alb.r.sub(alb.g).div(alb.r.add(0.02))).mul(smoothstep(0.004, 0.03, lum(alb)));

export const paleness = (alb: N): N => smoothstep(0.06, 0.4, lum(alb));

export function skinDiffuse(alb: N, lit: N, pale: N): N {
  const top = smoothstep(0.3, 1, lit.g);
  const l = lum(alb), rich = max(mix(vec3(l), alb, top.mul(pale.mul(0.3).add(0.1)).add(1.03)), 0);
  const deep = rich.mul(mix(vec3(1, 0.9, 0.86), vec3(1), sat(lit.g.mul(1.6).add(0.2))));
  const hold = mix(float(0.88), float(1), pale).mul(top.mul(mix(float(-0.12), float(-0.24), pale)).add(1));
  return sunSkin(alb, deep, lit).mul(lit).mul(hold).mul(INV_PI);
}

export function skinFill(irr: N, alb: N, ao: N, pale: N, up: N, inside: N, sunlit: N, toward: N = up): N {
  const l = max(lum(irr), 0), blue = sat(irr.b.sub(irr.r).div(l.add(1e-4)).mul(1.6)).mul(inside.oneMinus());
  const warm = mix(irr, vec3(l).mul(vec3(1.12, 0.99, 0.8)), blue.mul(0.9));
  const shape = fillForm(up, toward, ao, sunlit);
  const lift = mix(mix(float(1.55), float(1.1), pale).mul(mix(float(1), float(0.92), inside)), float(1), sunlit);
  const occ = min(vec3(1, 0.7, 0.62).mul(float(1).sub(ao)).mul(0.45).add(ao), 1);
  return warm.mul(alb).mul(occ).mul(shape.mul(lift).mul(INV_PI));
}

export function strands(t: N, n: N, V: N, L: N, shift: N, alb: N, pig: N, straight: N, open: N) {
  const tl = dot(t, L).toVar(), tv = dot(t, V).toVar(), nl = dot(n, L).toVar(), cone = tl.add(tv).add(shift).toVar();
  const az = clamp(dot(L, V).sub(tl.mul(tv)).mul(T.inverseSqrt(max(sq(tl).oneMinus().mul(sq(tv).oneMinus()), 0.02))), -1, 1).toVar();
  const fres = pow5(sat(dot(L, V).mul(0.5).add(0.5)).sqrt().oneMinus()).mul(0.95).add(0.05).toVar();
  const R = bell(cone.add(0.1), 0.18).mul(fres).mul(az.mul(0.05).add(0.16)).mul(1.25);
  const TRT = bell(cone.sub(0.16), 0.26).mul(fres.oneMinus()).mul(az.mul(0.015).add(0.035)).mul(1.8);
  const TT = bell(cone.add(0.04), 0.35).mul(sq(sq(sat(az.negate()))));
  const self = mix(float(0.6), float(1), open).mul(smoothstep(-0.35, 0.45, nl.add(open.sub(0.8).mul(0.3)))).toVar();
  const wrap = sat(nl.mul(0.62).add(0.38)).toVar();
  const multi = wrap.mul(sq(tl).oneMinus().mul(0.3).add(0.75));
  const tinted = mix(alb.mul(pig), alb, wrap);
  return {
    diffuse: tinted.mul(multi.mul(1.25 * INV_PI)).mul(mix(float(0.75), float(1), open))
      .add(pig.mul(alb).add(alb.mul(0.3)).mul(TT.mul(0.4).mul(smoothstep(0.3, 0.75, nl).oneMinus()).mul(open))),
    spec: vec3(R).add(pig.mul(TRT)).mul(self).mul(straight.mul(0.65).add(0.35)),
  };
}

export function strandSheen(t: N, n: N, V: N, L: N, pig: N): N {
  const cone = dot(t, L).add(dot(t, V)).toVar(), front = smoothstep(-0.2, 0.6, dot(n, L));
  return vec3(bell(cone.add(0.1), 0.24).mul(0.016)).add(pig.mul(bell(cone.sub(0.15), 0.4).mul(0.05))).mul(front);
}
