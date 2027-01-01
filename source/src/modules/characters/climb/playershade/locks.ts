import * as TSL from 'three/tsl';
import { INV_PI, bell, lum, safeNorm, sat, sq, strandSheen, strands } from '../shade/light.ts';
import { PATCH_STOPS } from './strand-pixels.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, clamp, dot, step, smoothstep } = T;

export const LOCK = T.property('vec3', 'chrLock') as N;

const stops = (here: N, around: N): N => clamp(T.log2(here.add(0.006).div(around.add(0.006))), -1.5, 1.5);
const hue = (pig: N): N => pig.div(max(lum(pig), 1e-3));
const outline = (n: N, V: N): N => sq(sat(dot(n, V)).oneMinus());

export function lockLight(t: N, n: N, V: N, L: N, shift: N, alb: N, straight: N, open: N) {
  const fibre = LOCK.x, deep = LOCK.y, gloss = LOCK.z;
  const pig = max(alb, 0.004).sqrt(), nl = dot(n, L).toVar();
  const h = strands(t, n, V, L, shift, alb, pig, straight, open);
  const shade = deep.mul(0.52).add(1).mul(fibre.mul(0.14).add(1));
  const catcher = clamp(fibre.add(deep.mul(0.3)).add(1), 0.3, 1.8);
  const cone = dot(t, L).add(dot(t, V)).add(shift).toVar();
  const crisp = bell(cone.add(0.08), 0.12).mul(smoothstep(0, 0.5, nl)).mul(0.008).mul(straight);
  const band = bell(cone.sub(0.12), 0.32).mul(smoothstep(-0.1, 0.5, nl)).mul(0.017).mul(straight);
  const rim = outline(n, V).mul(sat(dot(V, L.negate()).mul(0.6).add(0.5))).mul(smoothstep(-0.6, 0.2, nl));
  const fuzz = alb.mul(pig.add(0.4)).mul(rim.mul(2 * INV_PI)).mul(fibre.mul(0.5).add(deep.mul(0.3)).add(1));
  return {
    diffuse: h.diffuse.mul(shade).add(fuzz),
    spec: h.spec.mul(mix(vec3(1), hue(pig), 0.15)).mul(0.9).add(mix(vec3(lum(pig)), pig, 0.6).mul(crisp)).add(pig.mul(band)).mul(catcher).mul(gloss),
  };
}

export function lockFill(R: N, irr: N, ao: N, t: N, n: N, V: N, L: N, shift: N, alb: N, shine: N, w: N, card = true) {
  const deep = LOCK.y, fibre = LOCK.x, pig = max(alb, 0.004).sqrt();
  const lit = irr.mul(ao), d = vec3(R.indirectDiffuse).toVar(), sp = vec3(R.indirectSpecular).toVar();
  const fill = d.mul(deep.mul(card ? 0.55 : 0.42).add(1).mul(fibre.mul(card ? 0.18 : 0.12).add(1)).mul(card ? 1.4 : 1));
  const rim = lit.mul(alb).mul(outline(n, V).mul(fibre.mul(0.5).add(1)).mul(0.15));
  R.indirectDiffuse.assign(mix(d, fill.add(rim), w));
  const tone = mix(vec3(1), hue(pig), card ? 0.9 : 0.75).toVar();
  const sheen = strandSheen(safeNorm(t.add(n.mul(shift))), n, V, L, pig).toVar();
  const broken = clamp(fibre.mul(0.6).add(deep.mul(0.3)).add(1), 0.4, 1.5);
  const sky = mix(sp, vec3(lum(sp)).mul(tone), 0.75).mul(card ? deep.mul(0.06).add(0.3) : deep.mul(0.1).add(0.5));
  const glow = lit.mul(mix(sheen, vec3(lum(sheen)).mul(tone), 0.75)).mul(shine).mul(broken).mul(card ? 0.6 : 0.8);
  R.indirectSpecular.assign(mix(sp, sky.add(glow), w));
}

export function cardSurface(texel: N, blur: N, map: N, baked: N, shell: N, tuft: N, mean: N, known: N, open: N, shine: N, lod: N, cut: N) {
  const here = lum(texel.rgb).toVar(), near = lum(blur.rgb).toVar();
  const drawn = map.xyz.mul(2).sub(1).toVar();
  const thin = smoothstep(0.5, 0.97, blur.a).oneMinus().max(smoothstep(cut, 0.9, texel.a).oneMinus()).toVar();
  const core = thin.oneMinus().toVar();
  const fine = clamp(stops(here, near).mul(1.4), -1, 1).mul(core).toVar();
  const fibre = clamp(mix(fine, drawn.x.mul(1.3).add(fine.mul(0.1)), baked), -1, 1).toVar();
  const deep = clamp(mix(fine.mul(0.3), drawn.y.mul(1.45), baked), -1, 1).toVar();
  const shift = clamp(fibre.mul(0.14).add(deep.mul(0.08)), -0.3, 0.3);
  const broad = max(stops(near, mean).sub(0.25), 0).mul(known).mul(core).toVar();
  const patch = mix(broad.mul(-0.45), drawn.z.mul(-0.7 * PATCH_STOPS).sub(broad.mul(0.2)).sub(0.1), baked);
  const faint = smoothstep(cut, 0.8, texel.a).oneMinus();
  const gain = T.exp2(patch.add(fibre.mul(0.14))).mul(mix(float(1), clamp(near.div(max(here, 1e-4)), 0.6, 1), faint));
  const gloss = sat(lod.mul(-0.12).add(1.15)).mul(thin.mul(-0.7).add(1));
  return { lock: vec3(fibre, deep, gloss), shift, gain, shine: min(shine, 1.3).mul(mix(0.7, 1, open)), cover: map.w, shell: shell.mul(baked), tuft: tuft.mul(baked) };
}

export function cardColour(c: N, hair: { gain: N }, strand: N): N {
  return mix(c, c.mul(hair.gain), strand);
}

export const shellOpen = (ao: N, baked: N): N => mix(ao, float(1), baked.mul(0.45));

export function cardAlpha(kind: 'hair' | 'fringe' | 'edge', filled: N, raw: N, lod: N, cut: N, strand: N, hair: { cover: N; shell: N; tuft: N }, edged: N, nrm: N): N {
  if (kind === 'fringe') return sat(raw.mul(lod.mul(0.1).add(1)));
  const fade = sat(lod.mul(-0.3).add(1.5)).toVar(), near = edged.mul(strand).mul(fade).toVar();
  const on = hair.shell.mul(near).toVar();
  const tuft = hair.tuft.mul(near).mul(smoothstep(0.35, 0.7, T.abs(dot(nrm, T.positionViewDirection)))).toVar();
  const laid = step(0.01, tuft);
  const line = mix(filled, hair.cover.mul(min(lod, 4).mul(0.12).add(1)), on).toVar();
  if (kind === 'edge') {
    const was = sat(smoothstep(0.03, cut, filled));
    const soft = smoothstep(0.02, cut.mul(1.4), line);
    return mix(mix(was, soft, on).mul(fade), sat(filled).mul(tuft.mul(-0.4).add(1)), laid);
  }
  return line.mul(laid.mul(-0.8).add(1));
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
