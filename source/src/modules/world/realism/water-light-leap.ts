
import * as TSL from 'three/tsl';
import { DAY, DAY_LOOK, signedMap } from './water-light-leap-look.ts';
import { KINDS } from './water-site.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, smoothstep, saturate, luminance } = T;

interface Shared { sun: N; light: N; ambient: N; around: Uint16Array; aroundTex: { version: number } }

const here = T.property('vec4', 'leapLight');
const sunlit = T.property('float', 'leapSunlit');

const layouts = new WeakMap<object, N>();

export const daylight = (U: Shared): N => smoothstep(DAY[0], DAY[1], U.sun.y);

export function mapLayout(U: Shared): N {
  let u = layouts.get(U);
  if (u) return u;
  let seen = -1;
  u = T.uniform(0).setGroup(T.renderGroup);
  u.onRenderUpdate(() => {
    if (U.aroundTex.version !== seen) { seen = U.aroundTex.version; u.value = signedMap(U.around) ? 1 : 0; }
  });
  layouts.set(U, u);
  return u;
}

export function around(s: N, signed: N): { s: N; fill: N } {
  const fill = mix(float(1), smoothstep(0.05, 0.6, T.abs(s.y)), signed).toVar();
  const leaf = mix(s.y, saturate(s.y.mul(8)), signed);
  const under = mix(s.z, s.x, signed.mul(T.step(fill, 0.01)));
  return { s: vec4(s.x, leaf, under, s.w).toVar(), fill };
}

export function dayLook(kind: N): N {
  const row = (i: number): N => { const o = DAY_LOOK[KINDS[i]]; return o ? vec4(o.rich, o.gain, o.shade, 1) : vec4(1, 1, 0, 0); };
  let v = row(0);
  for (let i = 1; i < KINDS.length; i++) v = T.select(kind.equal(i), row(i), v);
  return T.varying(v);
}

export function placeLight(U: Shared, f: { look: N; canopy: N; off: N; moving: N }) {
  const sun = luminance(U.light).toVar(), amb = max(luminance(U.ambient), 1e-4).toVar();
  const clear = smoothstep(2, 5, sun.div(amb));
  const enclosed = max(f.moving.mul(mix(0.75, 1, f.canopy)), f.canopy.mul(smoothstep(2, 10, f.off).oneMinus()));
  here.assign(vec4(daylight(U).mul(f.look.w).mul(clear), enclosed.mul(f.look.z), sun, amb));
  sunlit.assign(0);
}

export function noteSun(light: N) { sunlit.assign(luminance(light)); }

export function gradeSky(U: Shared, sky: N, plain: N, look: N): N {
  const day = daylight(U).mul(look.w).toVar();
  return max(mix(vec3(luminance(sky)), sky, mix(plain, look.x, day)), 0).mul(mix(1, look.y, day));
}

const shade = (): N => smoothstep(0.05, 0.5, sunlit.div(max(here.z, 1e-4))).oneMinus().mul(here.x).mul(here.y);

export function shadeFill(irr: N, plain: N): N {
  const l = max(luminance(irr), 1e-5).toVar();
  const level = luminance(plain).div(l);
  const toned = mix(vec3(l), irr, 0.2).mul(vec3(1.05, 1.1, 0.55)).mul(level).mul(0.55);
  return mix(plain, toned, shade());
}

export function shadeSeen(seen: N): N {
  const l = luminance(seen).toVar(), rel = l.div(here.w).toVar();
  const mid = smoothstep(0.6, 1.8, rel).oneMinus().mul(smoothstep(0.04, 0.16, rel));
  const toned = mix(vec3(l), seen, 0.6).mul(vec3(1.05, 1.08, 0.6)).mul(0.55);
  return mix(seen, toned, shade().mul(mid));
}
