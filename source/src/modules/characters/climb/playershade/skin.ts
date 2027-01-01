import * as TSL from 'three/tsl';
import { INV_PI, fleshy, ggx, lum, pow5, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, clamp, int, dot, smoothstep } = T;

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

export const ambientGain = (pale: N): N => mix(float(0.12), float(0.2), pale);
export function skinAmbient(sp: N, pale: N, through: N): N {
  return mix(sp, vec3(lum(sp)).mul(vec3(1.1, 0.98, 0.85)), 0.85).mul(ambientGain(pale)).mul(min(through, 1.2));
}

export function crowdSpecular(nh: N, nl: N, nv: N, vh: N, a: N, pale: N, alb: N): N {
  return vec3(1, 0.96, 0.92).mul(skinSpecular(nh, nl, nv, sat(vh), a, pale).mul(fleshy(alb).mul(0.5).add(0.5)));
}

export function lampSpecular(nh: N, nl: N, nv: N, vh: N, a: N, pale: N, flesh: N, open: N, through: N): N {
  const s = ggx(nh, nl, nv, max(a.mul(0.95), 0.3)).mul(mix(float(SKIN_F0), float(0.4), pow5(sat(vh).oneMinus()))).mul(gainOf(pale));
  return vec3(1, 0.96, 0.92).mul(s.div(s.mul(14).add(1))).mul(through.mul(mix(1, open, 0.8)).mul(flesh.mul(0.5).add(0.5)));
}


export function sebum(f: N, onFace: N): N {
  const blob = (x: number, y: number, sx: number, sy: number, ax: N = f.x) => T.exp(sq(ax.sub(x).div(sx)).add(sq(f.y.sub(y).div(sy))).negate());
  return max(max(blob(0, 0.075, 0.035, 0.016).mul(0.25), blob(0, 0.002, 0.012, 0.014).mul(0.5)), max(blob(0.04, 0.012, 0.014, 0.01, abs(f.x)).mul(0.6), blob(0, -0.062, 0.014, 0.01).mul(0.4))).mul(onFace);
}

export const bridge = (f: N, onFace: N): N => T.exp(sq(f.x.div(0.012)).add(sq(f.y.sub(0.022).div(0.022))).negate()).mul(onFace);

export function fleshRoughness(r0: N, flesh: N, open: N, zone: N, passes: N): N {
  const r = r0.sub(0.55).mul(0.6).add(0.55).sub(zone.mul(0.1)).add(open.oneMinus().mul(0.2)).add(flesh.oneMinus().mul(0.15)).add(passes.oneMinus().mul(0.12));
  return clamp(r, 0.38, 0.85);
}

export function fleshSpecular(nh: N, nl: N, nv: N, vh: N, a: N, k: N): N {
  const F = mix(float(0.028), float(0.8), pow5(sat(vh).oneMinus()));
  const duo = ggx(nh, nl, nv, max(a.mul(1.2), 0.15)).mul(0.85).add(ggx(nh, nl, nv, max(a.mul(0.7), 0.1)).mul(0.15));
  const s = duo.mul(F).mul(k).mul(1.3);
  return vec3(1, 0.98, 0.96).mul(s.div(s.mul(6).add(1)));
}

export function fleshLampSpecular(nh: N, nl: N, nv: N, vh: N, a: N, k: N): N {
  const s = ggx(nh, nl, nv, max(a, 0.12)).mul(mix(float(0.028), float(0.8), pow5(sat(vh).oneMinus()))).mul(k).mul(1.6);
  return vec3(s.div(s.mul(6).add(1)).mul(0.5));
}

function envBrdf(r: N, nv: N): N {
  const q = vec4(-1, -0.0275, -0.572, 0.022).mul(r).add(vec4(1, 0.0425, 1.04, -0.04)).toVar();
  const a = min(sq(q.x), T.exp2(nv.mul(-9.28))).mul(q.x).add(q.y);
  return max(float(0.028).mul(q.z.sub(a.mul(1.04))).add(q.w.add(a.mul(1.04)).mul(0.6)), 0);
}

export function fleshAmbient(irr: N, n: N, V: N, nv: N, r: N, up: N, from: N, ao: N, k: N): N {
  const R = T.reflect(V.negate(), n).toVar();
  const sky = smoothstep(-0.3, 0.6, dot(R, up));
  const lobe = T.pow(max(sat(dot(R, from)), 1e-3), mix(float(24), float(6), sat(r.sub(0.3).mul(2.5))));
  const env = mix(vec3(max(lum(irr), 0)), irr, 0.4).mul(INV_PI);
  const occ = sat(sq(nv.add(ao)).sub(1).add(ao));
  return env.mul(envBrdf(r, nv).mul(sky.mul(1.2).add(0.3)).add(lobe.mul(0.12))).mul(occ.mul(k));
}
