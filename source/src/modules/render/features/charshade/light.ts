import * as THREE from 'three/webgpu';
import { T, If, float, vec3, vec4, mix, max, min, pow, clamp, saturate, smoothstep, dot, normalize, exp, type N } from '../../tsl.ts';
import { K } from './tune.ts';
import { homeFill, homeRim } from '../roomspeople/home.ts';

export const INV_PI = 1 / Math.PI;
export const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
export const sq = (x: N): N => x.mul(x);
export const pow5 = (x: N): N => sq(sq(x)).mul(x);
export const safeNorm = (v: N): N => normalize(v.add(vec3(1e-5, 3e-5, 2e-5)));
export const bell = (x: N, w: N | number): N => exp(sq(x.div(w)).negate());

export const U = {
  key: u4(0, 1, 0, 0),
  fill: u4(0, 1, 0, 1),
  up: u4(0, 1, 0, 1),
  tint: u4(1, 1, 1, 1),
  bounce: u4(),
  sunward: u4(0, 1, 0, 0),
  sunC: u4(),
};

function factors(color: N, from: N): N[] | null {
  if (color === from) return [];
  if (!color?.isOperatorNode || color.op !== '*') return null;
  for (const [inner, k] of [[color.aNode, color.bNode], [color.bNode, color.aNode]]) { const f = factors(inner, from); if (f) return [...f, k]; }
  return null;
}

export interface Light { L: N; C: N; vis: N; R: N; key: boolean }

export function arriving(input: N): Light {
  const { lightColor, lightNode: l, lightDirection: L, reflectedLight: R } = input;
  const f = l?.shadowNode && l.baseColorNode && l.colorNode === l.shadowColorNode ? factors(lightColor, l.shadowColorNode) : null;
  if (!f) return { L, C: lightColor, vis: float(1), R, key: l?.light?.name === 'env.sun' };
  return { L: vec3(L).toVar(), C: vec3(f.reduce((c: N, k: N) => c.mul(k), l.baseColorNode)).toVar(), vis: float(l.shadowNode).toVar(), R, key: true };
}

export function ggx(nh: N, nl: N, nv: N, a: N): N {
  const a2 = sq(a), d = sq(nh).mul(a2.sub(1)).add(1);
  return a2.mul(nl).mul(0.5 * INV_PI).div(sq(d).mul(mix(nl.mul(nv).mul(2), nl.add(nv), a).add(0.02)));
}

export function envBrdf(f0: N, r: N, nv: N, f90: N): N {
  const q = vec4(-1, -0.0275, -0.572, 0.022).mul(r).add(vec4(1, 0.0425, 1.04, -0.04)).toVar();
  const a = min(sq(q.x), T.exp2(nv.mul(-9.28))).mul(q.x).add(q.y).toVar();
  return max(f0.mul(q.z.sub(a.mul(1.04))).add(q.w.add(a.mul(1.04)).mul(f90)), 0);
}

export const spread = (x: N, w: N): N => min(max(x, sq(saturate(x.add(w).div(w.mul(2.4)))).mul(w).mul(1.15)), 1);

export const bounceAO = (ao: N, alb: N): N => {
  const a = alb.mul(2.0404).sub(0.3324), b = alb.mul(-4.7951).add(0.6417), c = alb.mul(2.7552).add(0.6903);
  return max(a.mul(ao).add(b).mul(ao).add(c).mul(ao), vec3(ao));
};

export const openness = (v: N): N => float(1).sub(min(max(float(0.97).sub(v), 0).mul(K.form), 0.75));
export const skyness = (v: N): N => smoothstep(0.1, 0.85, v).mul(0.7).add(0.3);

export function sunlit(b: N, sunVis: N): N {
  if (!sunVis || !b.object?.receiveShadow) return float(U.sunward.w).toVar();
  const out = float(U.sunward.w).toVar(), at = T.modelWorldMatrix.mul(vec4(0, 2.1, 0, 1)).xyz.add(U.sunward.xyz.mul(0.3)).toVar(), d = at.sub(T.positionWorld);
  If(U.key.w.greaterThan(0.01).and(T.positionView.z.greaterThan(-16)).and(dot(d, d).lessThan(12)), () => {
    out.assign(float(sunVis(at.add(vec3(0.3, 0, 0.2)))).add(sunVis(at.sub(vec3(0.3, 0, 0.2)))).mul(0.5));
  });
  return out;
}

export interface Fill { irr: N; key: N; dir: N; shape: N }

export function gather(irr: N, n: N, open: N, sky: N, lit: N): Fill {
  const sunny = lit.mul(U.key.w).toVar(), up = dot(n, U.up.xyz).toVar();
  const face = pow(max(saturate(dot(n, U.fill.xyz).mul(0.7).add(0.4)), 1e-3), K.sharp);
  const near = face.mul(mix(float(1), open.mul(sky.mul(0.6).add(0.4)), 0.4)).mul(K.gain);
  const rest = mix(float(1), sky, 0.45).mul(K.floor).mul(up.mul(K.top).mul(U.bounce.w.add(1)).add(1));
  const tint = U.tint.xyz;
  const shape = mix(vec3(1), max(vec3(2).sub(tint), 0.5).mul(rest).add(tint.mul(near)), U.fill.w).mul(U.tint.w).toVar();
  const near3 = irr.mul(tint).mul(near.mul(U.fill.w).add(0.15)).toVar();
  homeFill(shape, near3, irr, n, U.fill.xyz, U.up.xyz, open, sky, tint);
  const flat = safeNorm(U.key.xyz.sub(U.up.xyz.mul(dot(U.key.xyz, U.up.xyz))));
  const across = dot(n, flat).toVar();
  const spill = sq(saturate(across.mul(0.6).add(up.mul(0.4)).add(0.45))).mul(sky).mul(K.spill);
  const answer = saturate(across.mul(-0.55).add(0.55)).mul(saturate(up.mul(-0.7).add(0.9))).mul(K.bounce);
  const day = vec3(0.96, 1, 1.05).mul(spill.add(0.45)).add(U.bounce.xyz.mul(answer));
  return { irr: max(irr.mul(mix(shape, day, sunny.mul(K.inSun))), 0).toVar(), key: near3, dir: U.fill.xyz, shape };
}

export function sunRim(n: N, V: N, open: N, lit: N): N {
  const edge = sq(saturate(dot(n, V)).oneMinus()), toward = saturate(dot(n, U.key.xyz).mul(1.5).add(0.3));
  const behind = saturate(dot(U.key.xyz, V).mul(-1.2).add(0.4));
  return U.sunC.xyz.mul(edge.mul(edge.mul(0.5).add(0.5)).mul(toward).mul(behind).mul(open).mul(lit.mul(U.key.w)));
}

export function skyRim(irr: N, n: N, V: N, open: N, sky: N): N {
  const edge = smoothstep(0.45, 0.95, saturate(dot(n, V)).oneMinus()).toVar();
  const up = dot(n, U.up.xyz), behind = saturate(dot(U.fill.xyz, V).mul(-0.5).add(0.65));
  const side = saturate(dot(n, U.fill.xyz).mul(0.6).add(0.55)).mul(behind);
  const reach = smoothstep(-0.5, 0.35, up).mul(open).mul(mix(float(0.35), float(1), sky));
  return homeRim(mix(irr, vec3(lum(irr)), 0.35).mul(edge.mul(edge).mul(reach).mul(side.mul(1.1).add(0.4)).mul(U.up.w).mul(K.rim)), irr, n, V, U.fill.xyz, U.up.xyz, open, sky, U.tint.xyz);
}

export interface HairOut { diffuse: N; spec: N }
export function strands(t: N, n: N, V: N, L: N, shift: N, alb: N, pig: N, straight: N, vis: N): HairOut {
  const tl = dot(t, L).toVar(), tv = dot(t, V).toVar(), nl = dot(n, L).toVar(), cone = tl.add(tv).add(shift).toVar(), lv = dot(L, V).toVar();
  const az = clamp(lv.sub(tl.mul(tv)).mul(T.inverseSqrt(max(sq(tl).oneMinus().mul(sq(tv).oneMinus()), 0.02))), -1, 1).toVar();
  const fres = pow5(saturate(lv.mul(0.5).add(0.5)).sqrt().oneMinus()).mul(0.95).add(0.05).toVar();
  const w = float(K.hairWidth);
  const R = bell(cone.add(0.1), w).mul(fres).mul(az.mul(0.05).add(0.16)).mul(2.2).mul(K.hairR);
  const TRT = bell(cone.sub(0.16), w.mul(2)).mul(fres.oneMinus()).mul(az.mul(0.015).add(0.035)).mul(2.6).mul(K.hairR);
  const TT = bell(cone.add(0.04), 0.35).mul(sq(sq(saturate(az.negate()))));
  const front = smoothstep(-0.3, 0.35, nl).mul(vis);
  const wrap = saturate(nl.mul(0.62).add(0.38)).toVar();
  const multi = wrap.mul(sq(tl).oneMinus().mul(0.3).add(0.75));
  const TT2 = pig.mul(alb).add(alb.mul(0.3)).mul(TT.mul(smoothstep(0.3, 0.75, nl).oneMinus()).mul(0.5));
  return {
    diffuse: mix(alb.mul(pig), alb, wrap).mul(multi.mul(1.35 * INV_PI)).add(TT2).mul(vis),
    spec: vec3(R).add(pig.mul(TRT)).mul(front).mul(straight.mul(0.65).add(0.35)),
  };
}

export function strandSheen(t: N, n: N, V: N, L: N, pig: N): N {
  const cone = dot(t, L).add(dot(t, V)).toVar();
  return vec3(bell(cone.add(0.1), 0.26).mul(0.02)).add(pig.mul(bell(cone.sub(0.15), 0.4).mul(0.06))).mul(smoothstep(-0.2, 0.6, dot(n, L)));
}
