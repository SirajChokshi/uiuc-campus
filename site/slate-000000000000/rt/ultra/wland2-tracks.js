// Wheel tracks on gravel and dirt lanes, after `laneWear` in the game's roadwear.ts. The ground baker keeps each
// unpaved street's lanes in its vertices (d-ground-geo.mjs `looseLanes`): uv is metres from the left edge of the
// first lane and metres along, `extra` holds the lane width in tenths of a metre (bits 8-13) and the lane count
// (bits 14-15), and vertex alpha is the strength of the wear. Ground without them is left as it is.
import { fl } from '../shade-gpu.js';

export const TRACKS = {
  wheel: 0.36,  // darkening in the wheel paths
  drip: 0.3,    // and between them
  streak: 0.12, // streaks drawn out along the lane
  back: 1.16,   // gives back the mean the tracks take
};

/** `scales`: Map of param to the material's uv scale. */
export function tracksWGSL(scales, K = (n) => fl(TRACKS[n])) {
  const v2 = (a) => `vec2f(${fl(a[0])}, ${fl(a[1])})`;
  const [[, first], ...rest] = [...scales];
  const scale = rest.reduce((e, [p, a]) => `select(${e}, ${v2(a)}, s.param == ${p}u)`, v2(first));
  return /* wgsl */`
fn wland2Scale(s: Surf) -> vec2f { return ${scale}; }
/** Tone of the wear at this point of a lane, or 1 where the ground carries no lanes. */
fn wland2Tracks(s: Surf, foot: f32, stone: f32) -> f32 {
  let count = f32(s.extra >> 14u);
  let lw = f32((s.extra >> 8u) & 63u) * 0.1;
  // The occlusion map, near 0.86 on average, is folded into s.ao.
  let on = saturate(s.ao / 0.86) * (1.0 - smoothstep(0.15, 0.5, foot));
  if (count < 0.5 || lw < 0.5 || on <= 0.0) { return 1.0; }
  // uv arrives scaled by the material's repeats per metre.
  let U = s.uv / wland2Scale(s);
  let lane = floor(U.x / lw);
  if (lane < 0.0 || lane >= count) { return 1.0; }
  let x0 = U.x - (lane + 0.5) * lw;
  let q = vec2f(x0 + lane * 7.3, U.y);
  // One read drawn out along the lane for streaks, one broader for sway and patches.
  let a = shNoise(q * vec2f(0.06, 0.02), max(log2(foot * 6.0), 0.0));
  let b = shNoise(vec2f(q.x * 0.3 + a.r * 0.15, q.y * 0.03), max(log2(foot * 20.0), 0.0));
  let x = x0 + (a.g - 0.5) * 0.5;
  let gauge = min(0.82, lw * 0.26);
  let wd = abs(abs(x) - gauge);
  let band = exp(-wd * wd * 7.0);
  let drip = exp(-x * x * 8.0);
  let wheel = band * (b.g * 1.1 + 0.4) * mix(0.35, 1.3, smoothstep(0.25, 0.75, a.r));
  let oil = drip * 0.4 * (smoothstep(0.25, 0.95, b.r + b.g * 0.4 - 0.15) * 0.8 + 0.35);
  // Fines gather between the stones.
  let m = (wheel * ${K('wheel')} + oil * ${K('drip')}) * clamp(1.0 - (stone - 1.0) * 0.5, 0.6, 1.4);
  let edge = smoothstep(lw * 0.5, lw * 0.5 - 0.3, abs(x0)) * on;
  return mix(1.0, (${K('back')} + (b.b - 0.5) * 2.0 * ${K('streak')} + (a.b - 0.5) * ${K('streak')}) * (1.0 - min(m, 0.6)), edge);
}
`;
}
