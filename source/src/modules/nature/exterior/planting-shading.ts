
import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';
import { EVERGREEN, K0, KSTEP, LEAFY, PRESSED, W0, WORD, WSTEP, X0, XSTEP, Z0, ZSTEP } from './planting-pack.ts';

const { attribute, vec3, float, select, step, floor, fract, sin, cos, abs, max, mix, positionGeometry, normalGeometry } = TSL as N;

const SPAN = 2 ** WORD;
const raw = (): N => attribute('look', 'vec3');
const mine = (): N => raw().z.lessThan(-0.5);
const slot = (): N => floor(raw().z.negate().sub(1).mul(0.5));
const is = (x: N, i: number): N => step(i - 0.5, x).mul(step(x, i + 0.5));

export function lookOf(L: N): N {
  const g = L.z.negate().sub(1);
  return vec3(L.x, L.y, select(L.z.lessThan(-0.5), g.sub(floor(g.mul(0.5)).mul(2)), L.z));
}

const low = (v: N, n: number): N => v.sub(floor(v.div(2 ** n)).mul(2 ** n));
const high = (v: N, n: number): N => floor(v.div(2 ** n));

function codeOf(B: N, k: N): N {
  const s = (v: N): N => floor(abs(v).sub(0.5).mul(2 * SPAN).add(0.5));
  const w0 = s(B.x), w1 = s(B.y), w2 = s(B.z), w3 = floor(B.w.mul(SPAN).add(0.5));
  const c = [low(w0, 16), high(w0, 16).add(low(w1, 12).mul(16)), high(w1, 12).add(low(w2, 8).mul(256)), high(w2, 8).add(low(w3, 4).mul(4096)), high(w3, 4)];
  let out = c[0];
  for (let i = 1; i < 5; i++) out = select(k.greaterThan(i - 0.5), c[i], out);
  return out;
}

function chance(k: N): N {
  const A = attribute('iA', 'vec4');
  const h = fract(A.x.mul(0.1371).add(A.z.mul(0.2917)).add(k.mul(0.618)));
  return fract(vec3(h.mul(7.13), h.mul(13.71).add(0.31), h.mul(29.17).add(0.67)));
}

function placed(B: N) {
  const k = slot(), c = codeOf(B, k), r = chance(k);
  const size = low(high(c, 9), 4), w = max(size.sub(1), 0).mul(WSTEP).add(W0).mul(step(0.5, size));
  const h = w.mul(high(c, 13).mul(KSTEP).add(K0)).mul(mix(float(PRESSED), float(1), step(0, B.y)));
  const a = r.x.mul(6.2832);
  return { k, r, w, h, x: low(c, 5).mul(XSTEP).add(X0), z: low(high(c, 5), 4).mul(ZSTEP).add(Z0), c: cos(a), s: sin(a) };
}
const turn = (v: N, c: N, s: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

export function bedBody(B: N, plain: N): N {
  const { k, r, w, h, x, z, c, s } = placed(B);
  const p = turn(positionGeometry, c, s);
  const shrub = max(is(k, EVERGREEN), is(k, LEAFY)), ph = r.y.mul(6.2832);
  const swell = sin(p.x.mul(2.6).add(ph)).mul(cos(p.z.mul(2.3).sub(ph.mul(1.7)))).mul(shrub.mul(0.13));
  const wide = w.mul(swell.add(1)), lean = r.z.sub(0.5).mul(0.22).mul(shrub).mul(p.y);
  const out = vec3(p.x.mul(wide).add(lean.mul(w)).add(x), p.y.mul(h).mul(swell.mul(0.8).add(1)), p.z.mul(wide).add(z));
  return select(mine(), out, plain);
}

export function bedFacing(B: N, plain: N): N {
  const { w, h, c, s } = placed(B);
  const undo = vec3(step(0, B.x).mul(2).sub(1), 1, 1).mul(max(abs(B.xyz), vec3(0.001)));
  const n = turn(normalGeometry, c, s).div(vec3(max(w, 0.1), max(h, 0.1), max(w, 0.1)));
  return select(mine(), n.mul(undo), plain);
}
