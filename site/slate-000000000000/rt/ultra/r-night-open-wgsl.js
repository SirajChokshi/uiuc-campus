// Shaders of r-night-open.
import { fl } from '../shade-gpu.js';
import { CROPS } from './r-night-open-model.js';

/** The towns' glow over the horizon, after features/sky/shading.ts. `esU.key.z` is its weight and `.w` its level. */
const CITY = /* wgsl */`fn rnCity(d: vec3f, y: f32, base: vec3f) -> vec3f {
  let w = esU.key.z;
  if (w <= 0.0) { return base; }
  let a = atan2(d.z, d.x + 1e-5);
  let west = cos(a + 2.6) * 0.5 + 0.5; let e = cos(a + 0.5) * 0.5 + 0.5; let s = cos(a - 1.5) * 0.5 + 0.5;
  let k = west * 0.45 + e * e * e * e * 0.3 + 0.75 - s * s * s * 1.6;
  let fall = exp(y * (k * 1.5 - 6.5)) * 0.8 + exp(y * -1.8) * 0.2;
  let dim = mix(1.0, 0.45, saturate(-k * 1.3) * fall);
  return base * mix(1.0, dim, w) + vec3f(0.046, 0.035, 0.028) * (max(k, 0.0) * fall * esU.key.w * w);
}
`;
const NIGHT = 'c += mix(esU.nightH.rgb, esU.nightZ.rgb, 1.0 - exp(-max(d.y, 0.0) * 5.0));', CLEAR = 'fn esClear(';

/** Adds that glow to a shader of r-env-sky. */
export const patchSky = (code) => (code.includes(NIGHT) && code.includes(CLEAR)
  ? code.replace(CLEAR, CITY + CLEAR).replace(NIGHT, 'c += rnCity(d, y, mix(esU.nightH.rgb, esU.nightZ.rgb, 1.0 - exp(-max(d.y, 0.0) * 5.0)));') : code);

/** Families the hook acts on. */
export const GATE = [2, 3];

/**
 * Body of the `final` hook. The daytime response of plants opens their fill by absolute irradiance, which at night
 * lifts every plant. `w` names the weight; `g(name)` gives a gain.
 */
export const fieldHook = (g, w) => `let w = ${w};
if (w <= 0.0) { return base; }
var gain = 1.0;
if ((s.family & 255u) == 2u) {
  if (((s.param >> 8u) & 255u) != ${CROPS}u) { return base; }
  gain = ${g('crop')};
} else {
  let mode = select(0u, (s.param >> 8u) & 15u, ((s.param >> 20u) & 15u) == 10u);
  if (mode != 5u && !(mode == 6u && (s.param >> 24u) != 0u) && !(mode == 0u && (s.param & 255u) == 2u)) { return base; }
  gain = ${g('plant')};
}
let tint = mix(vec3f(1.0), vec3f(${g('red')}, 1.0, ${g('blue')}), max(shGreen(s.albedo), 0.5));
return base * mix(vec3f(1.0), tint * gain, w);`;
export const fixed = (K) => (n) => fl(K[n]);
