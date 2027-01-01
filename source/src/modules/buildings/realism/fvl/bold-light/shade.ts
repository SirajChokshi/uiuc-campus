
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { SURF } from '../../../mesh.ts';
import { FLAG, UNIT } from '../../weathering-fit.ts';
import { clearOfModels, liftShare } from './reach-light.ts';
import { UNKNOWN, skyLight } from './sky.ts';

const T: N = TSL;
const { float, int, vec2, vec3, mix, max, min, abs, dot, exp, select, step, smoothstep, saturate, normalize, luminance, length } = T;

export const SHADE = {
  knee: 0.06, slope: 0.75, most: 4.5,
  cast: 0.4, under: 0.3,
  warm: 0.7,
  matte: 0.6,
  relief: 1.6,
  foot: 0.35, corner: 0.4, eave: 0.4, reveal: 0.4, deep: 0.8,
};
const K: Record<keyof typeof SHADE, N> = Object.fromEntries(Object.entries(SHADE).map(([k, v]) => [k, float(v)])) as never;

export const shadeGain = (seen: number) => Math.min(SHADE.most, Math.max(1, SHADE.knee / Math.max(seen, 1e-4)) ** SHADE.slope);

export const CLEAR: readonly number[] = [SURF.glass, SURF.glass_grid, SURF.panel_translucent, SURF.solar, SURF.lamp];

const RANGE = 32767 / UNIT;
const UNSET = 100;

interface Wear { a0: N; flags: N }

export function facadeShade(o: { sun: N; key: N; night: N; wear?: Wear }) {
  const st = vec2(0.2, 0).toVar('bShade'), sky = skyLight();

  const wall = (tint: N, layer: N) => {
    const clear = CLEAR.map((s) => layer.equal(int(s))).reduce((a: N, b: N) => a.or(b));
    st.assign(vec2(luminance(min(tint, vec3(0.78))), select(clear, float(0), float(1))));
  };
  const paint = (col: N, m: N) => { st.assign(vec2(mix(st.x, luminance(col), m), st.y)); };
  const cover = (m: N) => { st.assign(vec2(st.x, st.y.mul(float(m).oneMinus()))); };

  const place = (P: N, Ng: N, ground: N, baked: N) => {
    const known = step(-5000, ground);
    const h = P.y.sub(ground).toVar(), vis = float(st.y).toVar();
    let solid: N = st.y, sure: N = known, inside: N = float(UNSET), below0: N = float(UNSET);
    if (o.wear) {
      const { a0, flags } = o.wear;
      const f = int(flags.add(0.5)).toVar();
      const on = (b: number): N => float(select(f.bitAnd(int(b)).notEqual(int(0)), float(1), float(0)));
      const up = a0.x.mul(RANGE).toVar();
      const measured = step(0.01, abs(up.sub(UNSET))).toVar();
      h.assign(mix(h, up, measured));
      sure = max(known, measured);
      const end = (d: N, b: number): N => mix(float(UNSET), d.mul(RANGE), on(b));
      inside = mix(float(UNSET), max(min(end(a0.z, FLAG.inL), end(a0.w, FLAG.inR)), 0), on(FLAG.skin)).toVar();
      const down = a0.y.mul(RANGE).toVar();
      below0 = mix(float(UNSET), max(down, 0), on(FLAG.skin).mul(on(FLAG.ledge).oneMinus()));
      const over = max(on(FLAG.shade).mul(exp(max(down, 0).mul(-1 / 1.2))), on(FLAG.ledge).mul(exp(max(down, 0).mul(-1 / 0.4)))).mul(step(-0.05, down));
      vis.mulAssign(K.corner.mul(exp(inside.mul(-1 / 1.8))).oneMinus());
      vis.mulAssign(K.eave.mul(over).oneMinus());
      vis.mulAssign(K.reveal.mul(on(FLAG.reveal)).oneMinus());
      vis.mulAssign(liftShare(flags));
      solid = st.y.mul(clearOfModels(flags));
    }
    const upright = smoothstep(0.6, 0.3, abs(Ng.y));
    vis.mulAssign(K.foot.mul(exp(max(h, 0).mul(-1 / 0.8))).mul(sure).mul(upright).oneMinus());
    vis.mulAssign(saturate(K.deep.mul(float(baked).oneMinus())).oneMinus());
    sky.place(mix(float(UNKNOWN), h, sure), inside, below0, solid);
    st.assign(vec2(st.x, vis));
  };

  class Light extends THREE.PhysicalLightingModel {
    override indirect(b: N) {
      const c = b.context, R = c.reflectedLight;
      const Ng = normalize(T.normalWorldGeometry).toVar();
      const day = smoothstep(0.1, 0.6, o.night).oneMinus();
      const below = saturate(Ng.y.negate()).toVar();
      const side = max(saturate(dot(Ng.xz, Ng.xz).mul(1.4)), below).mul(day).mul(c.envInside ? c.envInside.oneMinus() : 1).toVar();

      const alb = max(luminance(T.diffuseContribution), 1e-3).toVar();
      const keyL = luminance(o.key).toVar(), keyN = max(keyL, 0.1).toVar();
      const sunny = smoothstep(0.3, 2.5, keyL).mul(smoothstep(0, 0.12, o.sun.y)).toVar();
      const got = luminance(c.envKey ?? R.directDiffuse).mul(Math.PI).div(alb.mul(keyN));
      const shade = saturate(got.div(max(dot(Ng, o.sun), 0.25).mul(0.5))).oneMinus().toVar();
      const k = side.mul(shade).mul(sunny).mul(smoothstep(0, 0.05, st.y)).mul(smoothstep(0.6, 0.3, T.metalness)).toVar();

      const irr = vec3(c.irradiance).toVar(), irrL = max(luminance(irr), 1e-3).toVar();

      const seen = max(max(st.x, alb.mul(0.6)).mul(irrL).mul(1 / Math.PI), 1e-4);
      const gain = K.knee.div(seen).max(1).pow(K.slope).min(K.most);
      const az = o.sun.xz.div(max(length(o.sun.xz), 0.05)).toVar();
      const away = smoothstep(0.3, -0.2, dot(Ng.xz, az));
      const share = mix(K.cast, 1, away).mul(mix(1, K.under, below)).mul(st.y).toVar();
      const lift = gain.sub(1).mul(share).toVar();

      const street0 = vec3(1.08, 1.0, 0.9).mul(mix(vec3(1), vec3(o.key).div(keyN), 0.5)).toVar(), street = street0.div(luminance(street0));
      const hue = mix(irr.div(irrL), street, K.warm.mul(saturate(lift.mul(2).add(0.4))));
      const tilt = vec3(T.normalWorld).sub(Ng.mul(dot(T.normalWorld, Ng))).toVar();
      const form = tilt.y.add(dot(tilt.xz, az).mul(0.5)).mul(K.relief).add(1).clamp(0.6, 1.6);
      c.irradiance.assign(mix(irr, hue.mul(irrL).mul(lift.add(1)).mul(form), k));
      const move = sky.shape(c, Ng, az, side.mul(shade).mul(sunny).mul(smoothstep(0.6, 0.3, T.metalness)), lift.mul(k));
      super.indirect(b);

      const dry = smoothstep(0.55, 0.72, T.roughness).mul(T.metalness.oneMinus());
      const cut = K.matte.mul(dry).mul(k).mul(saturate(lift.add(0.3))).toVar();
      const moved = luminance(R.indirectSpecular).mul(cut).toVar();
      R.indirectSpecular.mulAssign(cut.oneMinus());
      R.indirectDiffuse.addAssign(vec3(T.diffuseContribution).div(max(alb, 0.01)).min(3).mul(moved));
      sky.scatter(R, move);
    }
  }

  const install = (m: THREE.MeshStandardNodeMaterial) => {
    const mat = m as N, key = mat.customProgramCacheKey.bind(mat);
    mat.setupLightingModel = () => new Light();
    mat.customProgramCacheKey = () => `${key()}:facade-shade`;
  };
  return { wall, paint, cover, place, install };
}
