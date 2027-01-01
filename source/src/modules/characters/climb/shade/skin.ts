import * as TSL from 'three/tsl';
import { fleshy, ggx, lum, pow5, sat, sq } from './light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, min, abs, clamp, int } = T;

export const SKIN_F0 = 0.024, SKIN_F90 = 0.3;

export function oilZone(f: N, onFace: N): N {
  const blob = (x: number, y: number, sx: number, sy: number, ax: N = f.x) => T.exp(sq(ax.sub(x).div(sx)).add(sq(f.y.sub(y).div(sy))).negate());
  return max(max(blob(0, 0.08, 0.035, 0.018).mul(0.3), blob(0, 0.012, 0.012, 0.03)), blob(0.045, 0.022, 0.016, 0.011, abs(f.x)).mul(0.6)).mul(onFace);
}

export function skinRoughness(r0: N, pale: N, flesh: N, open: N, zone: N, passes: N): N {
  const band = r0.mul(0.35).add(0.46).add(pale.oneMinus().mul(0.06)).sub(zone.mul(0.03)).add(open.oneMinus().mul(0.15))
    .add(flesh.oneMinus().mul(0.1)).add(passes.oneMinus().mul(0.06));
  return clamp(band, 0.58, 0.88);
}

export function skinBreakup(m: N, tex: unknown, uv: N, on: N) {
  const turned = vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8)));
  const coarse = T.texture(tex, turned.mul(1 / 0.22)).depth(int(5));
  const patch = m.w.sub(0.5), fleck = coarse.z.sub(0.5).mul(2.2).add(coarse.w.sub(0.5).mul(0.8));
  const pit = max(m.z.sub(0.5).negate(), 0);
  const shift = patch.mul(-0.16).add(fleck.mul(-0.12)).add(pit.mul(0.3)).mul(on);
  const through = mix(float(1), clamp(float(0.95).add(patch.mul(1.1)).add(fleck.mul(1.5)).sub(pit.mul(1.6)), 0.3, 1.6), on);
  return { shift, through };
}

export const skinSheen = (sheen: N, passes: N): N => mix(float(0.3), float(1), min(sheen, 1)).add(max(sheen.sub(1), 0).mul(0.5)).mul(mix(float(0.4), float(1), passes));

const gainOf = (pale: N): N => mix(float(0.5), float(0.85), pale);

export function skinSpecular(nh: N, nl: N, nv: N, vh: N, a: N, pale: N): N {
  const F = mix(float(SKIN_F0), float(0.4), pow5(vh.oneMinus()));
  const broad = max(a, 0.32), oil = max(a.mul(0.68), 0.2);
  const duo = ggx(nh, nl, nv, broad).mul(0.85).add(ggx(nh, nl, nv, oil).mul(0.15));
  const s = duo.mul(F).mul(gainOf(pale));
  return s.div(s.mul(14).add(1));
}

export function bodySpecular(nh: N, nl: N, nv: N, vh: N, a: N, pale: N, flesh: N, open: N, through: N): N {
  const k = through.mul(mix(1, open, 0.8)).mul(flesh.mul(0.5).add(0.5));
  return vec3(1, 0.96, 0.92).mul(skinSpecular(nh, nl, nv, sat(vh), a, pale).mul(k));
}

export const ambientGain = (pale: N): N => mix(float(0.2), float(0.32), pale);
export function skinAmbient(sp: N, pale: N, through: N): N {
  return mix(sp, vec3(lum(sp)).mul(vec3(1.1, 0.98, 0.85)), 0.85).mul(ambientGain(pale)).mul(min(through, 1.2));
}

export function crowdSpecular(nh: N, nl: N, nv: N, vh: N, a: N, pale: N, alb: N): N {
  return vec3(1, 0.96, 0.92).mul(skinSpecular(nh, nl, nv, sat(vh), a, pale).mul(fleshy(alb).mul(0.5).add(0.5)));
}
