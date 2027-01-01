
import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { livingIris } from './iris.ts';
import { INV_PI, lum, safeNorm, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, clamp, dot, cross, smoothstep, length, abs, sin, floor, fract } = T;

const hash = (x: N): N => fract(sin(x.mul(12.9898).add(4.1)).mul(43758.5453));

const span = (px: N): N => px.mul(2 / 0.64);

export function opening(sky: N, key: N, V: N, hang: N): N {
  const flat = safeNorm(key.sub(sky.mul(dot(key, sky))));
  const ahead = safeNorm(V.sub(sky.mul(dot(V, sky))));
  const across = safeNorm(cross(sky, ahead));
  const lean = dot(flat, across);
  const side = across.mul(clamp(lean.mul(2.5).add(0.5), -0.7, 1));
  const high = clamp(float(0.32).sub(hang.mul(0.35)), 0.04, 0.42);
  return safeNorm(ahead.add(side.mul(0.6)).add(sky.mul(high)));
}

function ring(turns: N, n: number, seed: number): N {
  const x = turns.mul(n), i = floor(x), f = fract(x), u = f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(hash(i.add(seed)), hash(T.mod(i.add(1), n).add(seed)), u);
}

function skyline(turns: N): N {
  const b = turns.mul(15), bi = floor(b), bf = fract(b), wide = hash(bi.add(3)).mul(0.4).add(0.45);
  const block = hash(bi).mul(0.32).add(0.04).mul(smoothstep(0.0, 0.12, bf).mul(smoothstep(wide, wide.add(0.12), bf).oneMinus()));
  const t = turns.mul(10).add(0.3), ti = floor(t), tf = fract(t).sub(0.5);
  const crown = max(float(1).sub(sq(tf.mul(2.5))), 0).sqrt().mul(hash(ti.add(31)).mul(0.3).add(0.06));
  return max(block, crown).add(ring(turns, 37, 41).mul(0.04));
}

export function catchlight(r: N, sky: N, src: N, px: N, grow: N | number = 1): N {
  const aa = max(span(px), 0.012);
  const across = safeNorm(cross(sky, src)), up = cross(src, across), off = r.sub(src);
  const size = clamp(aa.mul(3), 0.17, 0.32).mul(grow);
  const qx = dot(off, across).div(size), qy = dot(off, up).div(size);
  const soft = clamp(aa.div(size), 0.3, 0.8);
  const tx = qx.add(qy.mul(0.15));
  const d = length(vec2(tx.div(0.85), qy.div(0.7)));
  const core = smoothstep(float(0.75).sub(soft), float(0.75).add(soft), d).oneMinus();
  const fall = mix(float(0.7), float(1.2), smoothstep(0.9, 0.0, d));
  const sliver = smoothstep(0.0, 0.45, length(vec2(qx.add(1.5).mul(0.9), qy.add(0.3).mul(1.5)))).oneMinus().mul(0.2);
  return max(core.mul(fall), sliver).mul(smoothstep(0.3, 0.6, dot(r, src)));
}

export function scene(r: N, src: N, px: N, blur: N | number = 1) {
  const aa = max(span(px).mul(1.2), 0.015).mul(blur);
  const w = T.cameraWorldMatrix.mul(vec4(r, 0)).xyz;
  const turns = T.atan(w.z, w.x.add(1e-5)).mul(1 / (2 * Math.PI)).add(0.5), el = w.y.add(0.22);
  const top = skyline(turns);
  const open = smoothstep(top.sub(aa), top.add(aa), el);
  const ground = smoothstep(float(0).sub(aa), float(0).add(aa), el).oneMinus();
  const toward = sat(dot(r, src));
  const cloud = ring(fract(turns.add(el.mul(0.08))), 15, 61).mul(0.4).add(0.8);
  const skyB = mix(float(0.35), float(1.5), sq(toward)).mul(cloud);
  const wall = ring(turns, 27, 83).mul(0.18).add(0.06);
  const glow = smoothstep(-0.1, 0.6, el).mul(mix(float(0.2), float(0.7), sq(toward))).mul(cloud);
  return { light: mix(mix(wall, float(0.07), ground), skyB, open), open, glow };
}

export function surroundTone(seen: N, level: N): N {
  const hue = seen.div(max(lum(seen), 1e-4));
  return mix(vec3(1, 0.98, 0.95), hue, 0.3).mul(level.mul(INV_PI));
}

export const IRIS_RELIEF = T.property('float', 'chrIrisRelief') as N;

export function atlasShift(e: { r: N; u: N }, ux: N, uy: N, rad: N, most = 0.03): (move: N) => N {
  const k = 100 / 0.014, p = T.positionView.mul(k), px = p.dFdx(), py = p.dFdy();
  const n = cross(px, py), nn = n.div(max(length(n), 1e-6));
  const a = cross(py, nn), b = cross(nn, px), det = max(dot(px, a), 1e-4);
  return (move) => {
    const om = e.r.mul(move.x).add(e.u.mul(move.y)).mul(rad).mul(k);
    const shift = ux.mul(dot(a, om)).add(uy.mul(dot(b, om))).div(det);
    return shift.mul(min(float(1), float(most).div(max(length(shift), 1e-6))));
  };
}

export function deeperIris(tex: N, dress: (t: N) => N, uv: N, ux: N, uy: N, shift: (m: N) => N, move: N, at: N, eye: N): N {
  const q = length(at.add(move)).div(IRIS);
  const inner = smoothstep(0.4, 0.55, q).oneMinus(), edge = max(smoothstep(0.7, 0.85, q), inner);
  const deeper = move.mul(0.5).add(vec2(0.006, 0.012)).mul(edge.oneMinus());
  const st = uv.add(shift(move.add(deeper)));
  const blur = mix(mix(float(2.5), float(4), edge), float(6), inner);
  return T.Fn(() => {
    const out = vec3(0).toVar();
    T.If(eye.greaterThan(0.5).and(q.lessThan(1.25)), () => { out.assign(dress(tex.sample(st).grad(ux.mul(blur), uy.mul(blur))).rgb); });
    return out;
  })();
}

export function acrossIris(tex: N, dress: (t: N) => N, uv: N, ux: N, uy: N, shift: (m: N) => N, move: N, at: N, eye: N): N {
  const seen = at.add(move), q = length(seen).div(IRIS);
  const side = (a: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    const turned = vec2(seen.x.mul(c).sub(seen.y.mul(s)), seen.x.mul(s).add(seen.y.mul(c)));
    return dress(tex.sample(uv.add(shift(turned.sub(at)))).grad(ux.mul(2), uy.mul(2))).rgb;
  };
  return T.Fn(() => {
    const out = vec3(0).toVar();
    T.If(eye.greaterThan(0.5).and(q.lessThan(1.25)), () => { out.assign(side(0.14).add(side(-0.14)).add(side(0.3)).add(side(-0.3)).mul(0.25)); });
    return out;
  })();
}

export function irisLayers(alb: N, under: N, across: N, at: N, px: N): N {
  const q = length(at).div(IRIS), l0 = lum(alb), l1 = lum(across);
  const body = smoothstep(0.4, 0.52, q).mul(smoothstep(0.9, 1.02, q).oneMinus());
  IRIS_RELIEF.assign(clamp(l0.sub(l1).div(l0.add(l1).add(0.01)).mul(2), -1, 1).mul(body));
  const even = alb.mul(clamp(l0.add(l1.mul(4)).div(5).div(max(l0, 1e-4)), 0.6, 1.6));
  return livingIris(mix(alb, even, body.mul(0.85)), under, at, px);
}

export function irisBowl(at: N, L: N): N {
  const q = at.div(IRIS), r = length(q), dir = L.xy.div(max(length(L.xy), 0.25)), along = dot(q, dir);
  const body = smoothstep(0.25, 0.45, r).mul(smoothstep(0.92, 1.08, r).oneMinus());
  const gather = sat(along.negate().mul(1.4)).mul(smoothstep(0.35, 0.7, r));
  const shade = sat(along.mul(1.3));
  const k = float(1).add(gather.mul(0.7)).sub(shade.mul(0.3));
  return mix(float(1), k, body).mul(IRIS_RELIEF.mul(0.2).add(1));
}
