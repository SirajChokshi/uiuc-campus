import * as TSL from 'three/tsl';
import { bell, lum, safeNorm, sat, strandSheen, strands } from './light.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, clamp, dot, smoothstep } = T;

export const LOCK = T.property('vec3', 'chrLock') as N;

const stops = (here: N, around: N): N => clamp(T.log2(here.add(0.006).div(around.add(0.006))), -1.5, 1.5);

export function lockLight(t: N, n: N, V: N, L: N, shift: N, alb: N, straight: N, open: N) {
  const fibre = LOCK.x, deep = LOCK.y, gloss = LOCK.z;
  const pig = max(alb, 0.004).sqrt();
  const h = strands(t, n, V, L, shift, alb, pig, straight, open);
  const shade = deep.mul(0.25).add(1).mul(fibre.mul(0.1).add(1));
  const catcher = clamp(fibre.add(deep.mul(0.6)).add(1), 0.15, 2.2);
  const cone = dot(t, L).add(dot(t, V)).add(shift);
  const crisp = bell(cone.add(0.08), 0.09).mul(smoothstep(0, 0.5, dot(n, L))).mul(0.012).mul(straight);
  return {
    diffuse: h.diffuse.mul(shade),
    spec: h.spec.mul(0.95).add(mix(vec3(lum(pig)), pig, 0.5).mul(crisp)).mul(catcher).mul(gloss),
  };
}

export function lockFill(R: N, irr: N, ao: N, t: N, n: N, V: N, L: N, shift: N, alb: N, shine: N, w: N, lift = 1.12) {
  const deep = LOCK.y, fibre = LOCK.x, pig = max(alb, 0.004).sqrt();
  const lit = irr.mul(ao), d = vec3(R.indirectDiffuse).toVar(), sp = vec3(R.indirectSpecular).toVar();
  const fill = d.mul(deep.mul(0.32).add(1).mul(fibre.mul(0.12).add(1)).mul(lift));
  R.indirectDiffuse.assign(mix(d, fill, w));
  const sheen = strandSheen(safeNorm(t.add(n.mul(shift))), n, V, L, pig);
  const broken = clamp(fibre.mul(0.8).add(deep.mul(0.5)).add(1), 0.2, 1.8);
  const sky = mix(sp, vec3(lum(sp)), 0.4).mul(deep.mul(0.3).add(0.85));
  R.indirectSpecular.assign(mix(sp, sky.add(lit.mul(sheen).mul(shine).mul(broken)), w));
}

export function cardSurface(texel: N, blur: N, map: N, baked: N, mean: N, known: N, open: N, shine: N, lod: N, cut: N) {
  const here = lum(texel.rgb).toVar(), near = lum(blur.rgb).toVar();
  const cover = mix(blur.a, map.z, baked).toVar();
  const thin = smoothstep(0.5, 0.97, cover).oneMinus().max(smoothstep(cut, 0.9, texel.a).oneMinus()).toVar();
  const core = thin.oneMinus().toVar();
  const fine = clamp(stops(here, near).mul(1.4), -1, 1).mul(core).toVar();
  const drawn = map.xy.mul(2).sub(1);
  const fibre = clamp(mix(fine, drawn.x.add(fine.mul(0.35)), baked), -1, 1).toVar();
  const deep = clamp(mix(fine.mul(0.4), drawn.y.mul(1.1), baked), -1, 1).toVar();
  const shift = clamp(fibre.mul(0.15).add(deep.mul(0.12)), -0.35, 0.35);
  const patch = max(stops(near, mean).sub(0.25), 0).mul(known).mul(core);
  const faint = smoothstep(cut, 0.8, texel.a).oneMinus();
  const gain = T.exp2(patch.mul(-0.45).add(fibre.mul(0.08))).mul(mix(float(1), clamp(near.div(max(here, 1e-4)), 0.6, 1), faint));
  const gloss = sat(lod.mul(-0.12).add(1.15)).mul(thin.mul(-0.7).add(1));
  return { lock: vec3(fibre, deep, gloss), shift, gain, shine: min(shine, 1.3).mul(mix(0.7, 1, open)), cover };
}

export function cardColour(c: N, hair: { gain: N }, strand: N): N {
  return mix(c, c.mul(hair.gain), strand);
}

export function cardAlpha(kind: 'hair' | 'fringe' | 'edge', filled: N, raw: N, lod: N, cut: N, strand: N, cover: N): N {
  if (kind === 'edge') {
    const was = sat(smoothstep(0.03, cut, filled));
    const reach = smoothstep(0.0, cut.mul(0.75), filled);
    const soft = max(was, mix(reach, sat(cover.mul(1.1)), 0.35).mul(smoothstep(0.0, 0.06, filled)));
    return mix(was, mix(was, sat(soft), 0.8), strand).mul(sat(lod.mul(-0.3).add(1.5)));
  }
  if (kind === 'fringe') return sat(raw.mul(lod.mul(0.1).add(1)));
  return filled;
}

export function maneSurface(tex: N, seen: N, mane: N, shift: N) {
  const uv = T.uv(), ux = uv.dFdx().mul(8).toVar(), uy = uv.dFdy().mul(8).toVar();
  LOCK.assign(vec3(0, 0, 1));
  T.If(mane.greaterThan(0.01), () => {
    const here = lum(max(seen, 0)), near = lum(tex.sample(uv).grad(ux, uy).rgb);
    const fibre = clamp(stops(here, near).mul(1.5), -1, 1).mul(0.5).toVar();
    LOCK.assign(vec3(fibre, fibre.mul(0.5), 1));
    shift.assign(fibre.mul(0.15));
  });
}
