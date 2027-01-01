// Headlamp light of other vehicles, after the pools the game paints on the road (vehicles/beams.ts): a wedge that
// spreads from a point behind the lamps and fades out within 24 m. The driven car keeps the wide beam of render/headlamps.ts.
import { fl } from '../shade-gpu.js';

export const TRAFFIC = {
  length: 24,   // metres from the nose
  spread: 0.2,  // metres to each side per metre ahead
  width: 1.35,  // half width at the nose
  peak: 2.5,    // irradiance on level ground before the falloff
  setback: 1,   // the light sits this far behind the nose
  mount: 1.7,   // and this far over the road
  wash: 0.75,   // share of the light laid on whatever the albedo, as the game paints it
};

export const beamWGSL = (T = TRAFFIC) => /* wgsl */`
var<private> rnPool: vec3f;
/** Irradiance from another vehicle's headlamps. v runs from the surface to the light, D along the beam. */
fn rnTraffic(v: vec3f, D: vec3f, n: vec3f) -> f32 {
  let f = normalize(D.xz + vec2f(1e-5, 0.0));
  let o = -v.xz;
  let along = dot(o, f) - ${fl(T.setback)};
  let t = along / ${fl(T.length)};
  if (t <= 0.0 || t >= 1.0) { return 0.0; }
  let k = abs(dot(o, vec2f(-f.y, f.x))) / (along + ${fl(T.width / T.spread)});
  if (k >= 0.34) { return 0.0; }
  let high = ${fl(T.mount)} - v.y; let left = 1.0 - t;
  let across = 1.0 - smoothstep(0.0, ${fl(T.spread)}, k);
  let pool = across * across * smoothstep(0.0, 0.12, t) * pow(left, 1.6) * (1.0 - smoothstep(0.8, 2.0, abs(high)));
  // Kerbs, walls and trunks beside and beyond the pool.
  let wide = 1.0 - smoothstep(0.05, 0.34, k);
  let cut = (1.0 - smoothstep(0.9 + along * 0.03, 1.5 + along * 0.08, high)) * smoothstep(-1.5, -0.3, high);
  let dir = normalize(vec3f(v.x - f.x, v.y - 0.1, v.z - f.y));
  let wall = wide * cut * smoothstep(0.0, 1.5, along) * left * saturate(dot(n, dir) * 1.2 + 0.1) * 0.7;
  return ${fl(T.peak)} * mix(wall, pool, smoothstep(0.6, 0.9, n.y));
}
/** Pools keep part of their strength whatever lies beneath, so dark asphalt shows them. */
fn rnPoolOn(alb: vec3f) -> vec3f {
  let a = max(shLum(alb), 0.02);
  return rnPool * (mix(a + 0.04, 0.2 + 0.6 * a, ${fl(T.wash)}) / a);
}
`;
