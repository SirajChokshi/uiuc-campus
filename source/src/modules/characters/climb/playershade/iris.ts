import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { bell, lum } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, dot, smoothstep, length, abs, sin, floor, fract } = T;

const hash = (x: N): N => fract(sin(x.mul(12.9898).add(7.3)).mul(43758.5453));

function around(t: N, n: number, seed: number): N {
  const x = fract(t).mul(n), i = floor(x), f = fract(x), u = f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(hash(i.add(seed)), hash(T.mod(i.add(1), n).add(seed)), u);
}

function noise(p: N): N {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  const h = (o: N) => hash(dot(i.add(o), vec2(1, 57)));
  return mix(mix(h(vec2(0, 0)), h(vec2(1, 0)), u.x), mix(h(vec2(0, 1)), h(vec2(1, 1)), u.x), u.y);
}

const turnsOf = (at: N): N => T.atan(at.y, at.x.add(1e-5)).mul(1 / (2 * Math.PI)).add(0.5);

export const portrait = (px: N): N => smoothstep(0.02, 0.055, px);

export function livingIris(alb: N, under: N, at: N, px: N): N {
  const q = length(at).div(IRIS), t = turnsOf(at), l0 = lum(alb), l1 = lum(under);
  const far = portrait(px);
  const inner = smoothstep(0.15, 0.25, q).mul(smoothstep(0.5, 0.65, q).oneMinus());
  const pupilEdge = inner.mul(smoothstep(0.005, 0.03, abs(l1.sub(l0))));
  const soft = mix(alb, under, pupilEdge.mul(0.7));
  const hole = smoothstep(0.01, 0.035, lum(soft)).oneMinus().mul(smoothstep(0.35, 0.55, q).oneMinus());
  const lifted = soft.add(vec3(0.008, 0.005, 0.004).mul(hole));
  const body = smoothstep(0.4, 0.5, q).mul(smoothstep(0.88, 1.0, q).oneMinus()).mul(smoothstep(0.012, 0.04, l0));
  const calm = mix(lifted, under, body.mul(mix(float(0.1), float(0.3), far)));
  const p = at.div(IRIS);
  const mottle = noise(p.mul(16)).sub(0.5).add(noise(p.mul(36).add(4.7)).sub(0.5).mul(0.6));
  const warp = noise(p.mul(6).add(1.9)).sub(0.5).mul(0.025).add(noise(p.mul(16).add(6.1)).sub(0.5).mul(0.008));
  const run = smoothstep(0.3, 0.7, noise(vec2(t.mul(40), q.mul(5)).add(3.3)));
  const strand = bell(around(t.add(warp), 140, 71).sub(0.5), 0.12).mul(run)
    .add(bell(around(t.sub(warp.mul(0.7)).add(0.21), 220, 83).sub(0.5), 0.1).mul(run.oneMinus()).mul(0.7));
  const fleck = smoothstep(0.7, 0.85, noise(p.mul(26).add(8.8)));
  const near = mix(float(1), float(0.3), far);
  const detail = mottle.mul(0.22).add(strand.sub(0.25).mul(0.35)).sub(fleck.mul(0.1));
  const textured = calm.mul(detail.mul(body).mul(near).add(1));
  const wob = around(t, 12, 31).sub(0.5).mul(0.06);
  const rim = bell(q.add(wob).sub(0.95), 0.14);
  return max(mix(textured, under, rim.mul(mix(float(0.5), float(0.25), far))), 0);
}

export function livingSclera(at: N, corner: N, px: N): N {
  const d = length(at), t = turnsOf(at), near = smoothstep(0.04, 0.1, px).oneMinus();
  const out = max(corner, smoothstep(IRIS * 1.05, 1.0, d));
  const mottle = noise(at.mul(6)).sub(0.5).add(noise(at.mul(15).add(3.1)).sub(0.5).mul(0.5));
  const wander = noise(at.mul(4)).sub(0.5).mul(0.2).add(noise(at.mul(11).add(5.3)).sub(0.5).mul(0.05));
  const v1 = bell(around(t.add(wander), 13, 41).sub(0.5), 0.08);
  const v2 = bell(around(t.sub(wander.mul(1.3)).add(0.37), 23, 51).sub(0.5), 0.05);
  const reach = smoothstep(IRIS * 1.1, 0.85, d).mul(smoothstep(0.25, 0.55, noise(at.mul(3).add(9.1))));
  const vessel = max(v1, v2.mul(0.7)).mul(reach).mul(near);
  const ivory = mix(vec3(1.04, 0.99, 0.9), vec3(1.0, 0.86, 0.8), out.mul(0.85));
  const shade = mottle.mul(0.28).mul(mix(float(0.5), float(1), near)).add(1);
  return ivory.mul(shade).mul(mix(vec3(1), vec3(1.0, 0.68, 0.64), vessel.mul(0.85)));
}

export function calmScene(light: N, glow: N, sunlit: N): N {
  return mix(glow.add(light.mul(0.15)), light, sunlit);
}

export const catchGrow = (px: N): N => mix(float(1.12), float(1.4), portrait(px));

export const gazeContrast = (iris: N, px: N): N => mix(float(1), mix(float(1.12), float(0.95), iris), portrait(px));

export function irisPool(at: N, px: N): N {
  const q = at.div(IRIS), r = length(q);
  const body = smoothstep(0.3, 0.5, r).mul(smoothstep(0.95, 1.1, r).oneMinus());
  const k = mix(float(1.3), float(0.8), smoothstep(-0.7, 0.5, q.y));
  return mix(float(1), k, body.mul(mix(float(0.75), float(1), portrait(px))));
}
