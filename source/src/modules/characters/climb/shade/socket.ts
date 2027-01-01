import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { bell, lum, safeNorm, sat, sq } from './light.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, clamp, dot, smoothstep, length, abs, sin } = T;

const arcAt = (x: N): N => max(float(1).sub(sq(clamp(x, -1, 1))), 0.05).sqrt();

export function seatLids(l: N, inward: N, px: N) {
  const x = abs(l.x), arc = arcAt(l.x), below = arc.sub(l.y), above = l.y.add(arc);
  const nasal = l.x.mul(inward);
  const fringe = sin(l.x.mul(23).add(0.7)).mul(0.6).add(sin(l.x.mul(47).add(2.2)).mul(0.4));
  const contact = smoothstep(0.0, 0.55, below);
  const lash = smoothstep(0.1, 1.5, below.add(fringe.mul(0.07)));
  const lower = smoothstep(-0.02, 0.36, above);
  const corner = smoothstep(0.45, 1.05, x);
  const lid = mix(float(0.2), float(1), contact).mul(mix(float(0.52), float(1), lash)).mul(mix(float(0.62), float(1), lower)).mul(mix(float(1), float(0.7), corner));

  const wobble = sin(l.x.mul(13).add(1.3)).mul(0.55).add(sin(l.x.mul(31).add(0.4)).mul(0.3)).add(sin(l.x.mul(5).add(2.1)).mul(0.25));
  const wide = max(float(0.065), px.mul(0.7));
  const line = bell(above.sub(wobble.mul(0.025).add(0.11)), wide).mul(min(float(0.1).div(wide), 1));
  const along = smoothstep(0.35, 0.85, x).oneMinus().mul(smoothstep(-0.45, -0.05, l.y).oneMinus());
  const tear = line.mul(along).mul(smoothstep(-0.6, 0.6, wobble).mul(0.75).add(0.25));

  const inner = smoothstep(0.6, 0.98, nasal).mul(smoothstep(0.2, 1.0, l.y).oneMinus());
  return { lid, tear, corner, inner, at: l };
}

export function lidsOf(head: N, lidAt: N, mid: N, rad: N, px: N) {
  const l = head.xy.sub(lidAt.xy).mul(lidAt.zw), inward = T.step(mid, lidAt.x).mul(-2).add(1);
  return seatLids(l, inward, px.mul(rad).mul(lidAt.w));
}

export function seatedColour(alb: N, at: N, d: N, iris: N, tone: N, s: ReturnType<typeof seatLids>, px: N) {
  const l = lum(alb), pale = smoothstep(0.05, 0.35, tone);
  const cap = mix(float(0.2), float(0.36), pale);
  const over = max(l.sub(cap.mul(0.6)), 0), held = min(l, cap.mul(0.6)).add(over.div(over.div(cap.mul(0.6)).add(1)));
  const q = d.div(IRIS);
  const far = max(s.corner, smoothstep(0.55, 1.0, d).mul(0.65));
  const near = smoothstep(0.03, 0.08, px).oneMinus();
  const mottle = sin(at.x.mul(19).add(at.y.mul(11))).mul(sin(at.y.mul(23).sub(at.x.mul(7)).add(1.7))).mul(near);
  const ang = T.atan(at.y, at.x), vessel = bell(sin(ang.mul(7).add(sin(d.mul(9)).mul(0.6))), 0.08).mul(smoothstep(0.6, 0.9, d)).mul(near);
  const white = alb.mul(held.div(max(l, 1e-3))).mul(mix(vec3(1.0, 0.96, 0.92), vec3(0.92, 0.76, 0.68), far))
    .mul(mottle.mul(0.035).add(1)).mul(mix(vec3(1), vec3(1, 0.82, 0.8), vessel.mul(0.5)));
  const tissue = mix(vec3(0.13, 0.065, 0.05), vec3(0.28, 0.15, 0.12), pale);

  const pupil = smoothstep(0.12, 0.3, q).oneMinus().mul(smoothstep(0.02, 0.12, l).oneMinus());
  const rim = smoothstep(0.7, 1.0, q).mul(smoothstep(1.0, 1.12, q).oneMinus());
  const eased = alb.mul(rim.mul(smoothstep(0.02, 0.08, l).oneMinus()).mul(0.4).add(1));
  const deep = min(max(mix(vec3(lum(eased)), eased, 1.1), 0), mix(float(1), float(0.12), smoothstep(0.75, 1.0, q))).mul(mix(float(1.08), float(0.9), sat(q))).mul(pupil.mul(-0.6).add(1));
  const limbus = smoothstep(0.95, 1.25, q).oneMinus().mul(iris.oneMinus());
  return mix(mix(white.mul(limbus.mul(-0.25).add(1)), tissue, s.inner.mul(0.6)), deep, iris).mul(rim.mul(-0.12).add(1));
}

export const socketTint = (open: N): N => mix(vec3(1, 0.84, 0.78), vec3(1), sat(open));

export function eyeballRound(ball: N, from: N, V: N): N {
  const k = dot(ball, safeNorm(from.add(V.mul(0.5))));
  return mix(float(0.6), float(1.3), sat(k.mul(1.3).sub(0.15)));
}

export function irisDepth(at: N, L: N): N {
  const q = at.div(IRIS), dir = L.xy.div(max(length(L.xy), 0.2)), along = dot(q, dir);
  const r = length(q), body = smoothstep(0.15, 0.4, r).mul(smoothstep(0.7, 0.95, r).oneMinus());
  return mix(float(1), mix(float(1.25), float(0.72), sat(along.mul(0.6).add(0.5))), body);
}

export const irisLift = (at: N, sunlit: N): N => mix(float(2.0), float(0.3), sunlit).mul(mix(float(0.15), float(1), smoothstep(0.72, 0.98, length(at).div(IRIS)).oneMinus()));

export const irisOpen = (open: N, iris: N, sunlit: N): N => mix(open, mix(open, float(1), 0.45), iris.mul(sunlit.oneMinus()));

export function wetMargin(head: N, lidAt: N, onFace: N): N {
  const l = head.xy.sub(lidAt.xy).mul(lidAt.zw);
  return bell(l.y.add(arcAt(l.x)).add(0.12), 0.14).mul(smoothstep(0.4, 0.9, abs(l.x)).oneMinus()).mul(onFace);
}
