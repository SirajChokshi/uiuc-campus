import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { livingSclera, portrait } from './iris.ts';
import { bell, lum, safeNorm, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, clamp, dot, smoothstep, length, abs, sin } = T;

const arcAt = (x: N): N => max(float(1).sub(sq(clamp(x, -1, 1))), 0.05).sqrt();

export function seatLids(l: N, inward: N, px: N) {
  const x = abs(l.x), arc = arcAt(l.x), below = arc.sub(l.y), above = l.y.add(arc);
  const nasal = l.x.mul(inward);
  const fringe = sin(l.x.mul(23).add(0.7)).mul(0.6).add(sin(l.x.mul(47).add(2.2)).mul(0.4));
  const contact = smoothstep(-0.05, 0.6, below);
  const lash = smoothstep(0.1, 1.3, below.add(fringe.mul(0.07)));
  const lower = smoothstep(-0.05, 0.45, above);
  const corner = smoothstep(0.45, 1.05, x);
  const lid = mix(float(0.25), float(1), contact).mul(mix(float(0.58), float(1), lash)).mul(mix(float(0.7), float(1), lower)).mul(mix(float(1), float(0.7), corner));

  const wobble = sin(l.x.mul(13).add(1.3)).mul(0.55).add(sin(l.x.mul(31).add(0.4)).mul(0.3)).add(sin(l.x.mul(5).add(2.1)).mul(0.25));
  const wide = max(float(0.08), px.mul(0.8));
  const line = bell(above.sub(wobble.mul(0.012).add(0.11)), wide).mul(min(float(0.1).div(wide), 1));
  const along = smoothstep(0.4, 0.9, x).oneMinus().mul(smoothstep(-0.45, -0.05, l.y).oneMinus());
  const tear = line.mul(along).mul(smoothstep(0.1, 0.8, wobble));
  const join = smoothstep(-0.1, 0.22, above).oneMinus().mul(smoothstep(0.7, 1.05, x).oneMinus());

  const inner = smoothstep(0.6, 0.98, nasal).mul(smoothstep(0.2, 1.0, l.y).oneMinus());
  return { lid, tear, corner, inner, join, at: l };
}

export function lidsOf(head: N, lidAt: N, mid: N, rad: N, px: N) {
  const l = head.xy.sub(lidAt.xy).mul(lidAt.zw), inward = T.step(mid, lidAt.x).mul(-2).add(1);
  return seatLids(l, inward, px.mul(rad).mul(lidAt.w));
}

export function seatedColour(alb: N, at: N, d: N, iris: N, tone: N, s: ReturnType<typeof seatLids>, px: N) {
  const l = lum(alb), pale = smoothstep(0.05, 0.35, tone);
  const cap = mix(float(0.2), float(0.36), pale);
  const clear = mix(float(0.26), float(0.44), pale);
  const held = mix(l, clear, smoothstep(0.04, 0.12, l).mul(0.6)).min(clear.mul(1.15));
  const q = d.div(IRIS);
  const far = max(s.corner, smoothstep(0.55, 1.0, d).mul(0.65));
  const white = mix(vec3(l), alb, 0.6).mul(held.div(max(l, 1e-3))).mul(mix(vec3(1.0, 0.97, 0.94), vec3(0.95, 0.8, 0.73), far))
    .mul(livingSclera(at, s.corner, px));
  const tissue = mix(vec3(0.13, 0.065, 0.05), vec3(0.28, 0.15, 0.12), pale);

  const pupil = smoothstep(0.1, 0.4, q).oneMinus().mul(smoothstep(0.01, 0.04, l).oneMinus());
  const rim = smoothstep(0.7, 1.0, q).mul(smoothstep(0.98, 1.15, q).oneMinus());
  const eased = alb.mul(rim.mul(smoothstep(0.02, 0.1, l).oneMinus()).mul(0.5).add(1));
  const el = max(lum(eased), 1e-4), raised = eased.mul(mix(float(1.2), float(1), smoothstep(0.015, 0.08, el)).sub(1).mul(smoothstep(0.35, 0.5, q)).add(1));
  const deep = min(max(mix(vec3(lum(raised)), raised, 1.1), 0), mix(float(1), mix(float(0.2), float(0.17), portrait(px)), smoothstep(0.85, 1.05, q))).mul(pupil.mul(-0.4).add(1));
  const limbus = smoothstep(0.95, 1.2, q).oneMinus().mul(iris.oneMinus());
  const painted = smoothstep(cap.mul(0.3), cap.mul(0.8), l).oneMinus();
  const band = smoothstep(0.82, 0.92, q).mul(smoothstep(1.05, 1.2, q).oneMinus()).mul(portrait(px).oneMinus());
  const share = mix(iris, painted, band.mul(0.35));
  return mix(mix(mix(white.mul(limbus.mul(-0.12).add(1)), tissue, s.inner.mul(0.6)), deep, share), tissue.mul(0.7), s.join.mul(mix(float(0.5), float(0.3), share)));
}

export const socketTint = (open: N): N => mix(vec3(1, 0.84, 0.78), vec3(1), sat(open));

export function eyeballRound(ball: N, from: N, V: N): N {
  const k = dot(ball, safeNorm(from.add(V.mul(0.5))));
  return mix(float(0.6), float(1.3), sat(k.mul(1.3).sub(0.15)));
}

export function irisDepth(at: N, L: N): N {
  const q = at.div(IRIS), dir = L.xy.div(max(length(L.xy), 0.2)), along = dot(q, dir);
  const r = length(q), body = smoothstep(0.15, 0.4, r).mul(smoothstep(0.9, 1.08, r).oneMinus());
  return mix(float(1), mix(float(1.3), float(0.75), sat(along.mul(0.7).add(0.5))), body);
}

export const irisLift = (at: N, sunlit: N): N => mix(float(1.6), float(0.3), sunlit).mul(mix(float(0.55), float(1), smoothstep(0.8, 1.02, length(at).div(IRIS)).oneMinus()));

export const irisOpen = (open: N, iris: N, sunlit: N): N => mix(open, mix(open, float(1), mix(float(0.5), float(0.2), sunlit)), iris);

export function wetMargin(head: N, lidAt: N, onFace: N): N {
  const l = head.xy.sub(lidAt.xy).mul(lidAt.zw);
  return bell(l.y.add(arcAt(l.x)).add(0.12), 0.14).mul(smoothstep(0.4, 0.9, abs(l.x)).oneMinus()).mul(onFace);
}

export function waterline(head: N, lidAt: N, onFace: N, px: N): N {
  const l = head.xy.sub(lidAt.xy).mul(lidAt.zw);
  const below = l.y.add(arcAt(l.x)).negate();
  const wide = max(float(0.18), px.mul(lidAt.w));
  return smoothstep(wide.mul(0.2), wide, below).oneMinus().mul(smoothstep(-0.6, -0.2, below)).mul(smoothstep(0.55, 0.95, abs(l.x)).oneMinus()).mul(onFace);
}

export const socketHollow = (eye: N): N => T.exp(sq(eye.x.div(0.022)).add(sq(eye.y.add(0.005).div(0.014))).negate());

export function socketOpen(open: N, head: N, lidAt: N, onFace: N): N {
  const eye = head.xy.sub(lidAt.xy), l = eye.mul(lidAt.zw);
  const rim = smoothstep(0.1, 0.8, abs(l.y).sub(arcAt(l.x))).oneMinus().mul(smoothstep(0.9, 1.3, abs(l.x)).oneMinus());
  return mix(open, max(open, mix(open, float(1), 0.45)), socketHollow(eye).mul(rim.oneMinus()).mul(onFace));
}
