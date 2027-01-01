// Gravel and dirt lanes: loose ground (family 2, class 5) that the game lays as roadway, marked by a depth
// priority of 4 or more in `extra`. The baker keeps only the broadest variation of the game's ground shader and
// drops its wheel wear, so lanes come out even. Yards, beds and building sites (lower priority) are left alone.
import { fl } from '../shade-gpu.js';

export const LANE = {
  grey: 0.75,    // saturation kept on gravel
  wear: 0.14,    // swing of tone across worn and dusty patches
  mottle: 0.1,   // swing of tone over half a metre or so
  grain: 0.3,    // contrast added to the scan's own stones
  even: 0.5,     // share of the rough-diffuse swing between back and front light taken out
};

/** Layer + 1 in bits 8-15 of param, and the mean luminance of the baked scan. */
export const LANES = { 6: { name: 'gravel', mean: 0.24 }, 7: { name: 'dirt', mean: 0.087 } };

export const laneOf = (m) => {
  const p = (m.param ?? 0) >>> 0, l = (p >> 8) & 255;
  return (m.family === 'ground' || m.family === 2) && (p & 255) === 5 && LANES[l] ? l : 0;
};

export function laneWGSL(on, K = (n) => fl(LANE[n]), low = false, tracks = '') {
  return tracks + /* wgsl */`
fn wlandIsLane(s: Surf) -> bool {
  if ((s.family & 255u) != 2u) { return false; }
  if ((s.param & 255u) != 5u) { return false; }
  let l = (s.param >> 8u) & 255u;
  return l == 6u || l == 7u;
}
fn wlandLane(s: Surf) -> Surf {
  // Only ground laid as roadway.
  if ((s.extra & 255u) < 32u) { return s; }
  var o = s;
  let gravel = ((s.param >> 8u) & 255u) == 6u;
  let rel = shU.eye.xyz - s.pos; let dist = length(rel); let V = rel / max(dist, 1e-3);
  let foot = dist * shU.eye.w / sqrt(max(V.y, 0.08));
  let p = s.pos.xz;
  let q = vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  let a = shNoise(q / 16.0, max(log2(foot * 16.0), 0.0));
  var b = vec4f(0.5);
  ${low ? '' : `if (${on('high')}) { b = shNoise(vec2f(p.y, -p.x) / 4.1 + 0.21, max(log2(foot * 62.4), 0.0)); }`}
  let mean = select(${fl(LANES[7].mean)}, ${fl(LANES[6].mean)}, gravel);
  let l0 = max(shLum(s.albedo), 1e-3);
  let stone = clamp(l0 / mean, 0.5, 1.8);
  // Damp and packed patches, where fines gather between the stones.
  let worn = smoothstep(0.2, 0.8, a.r * 0.5 + a.g * 0.5) - 0.5;
  let mid = (b.r - 0.5) * 1.2 + (b.g - 0.5) * 0.8;
  var tone = 1.0 - ${K('wear')} * 2.0 * worn * (1.3 - 0.3 * stone) + ${K('mottle')} * 2.0 * mid;
  ${tracks ? `if ((s.extra >> 14u) != 0u) {
    // Where wheel tracks run they carry most of the variation.
    o.ao = 0.86;
    if (${on('tracks')}) { tone = mix(1.0, tone, 0.75) * wland2Tracks(s, foot, stone); }
  }` : ''}
  tone *= 1.0 + ${K('grain')} * (stone - 1.0);
  // The rough diffuse lobe brightens ground with the sun behind and darkens it against the sun more than live does.
  let L = shU.sun.xyz; let nl = max(L.y, 0.05); let nv = max(V.y, 0.05);
  let st = dot(L, V) - nl * nv;
  let lobe = 1.0 + 0.6 * select(st, st / max(max(nl, nv), 0.08), st > 0.0);
  tone *= mix(1.0, 1.0 / lobe, ${K('even')} * smoothstep(0.05, 0.2, L.y) * saturate(shLum(shU.light.rgb) * 0.5));
  var c = s.albedo;
  if (gravel) { c = mix(vec3f(l0), c, ${K('grey')}); }
  o.albedo = max(c * max(tone, 0.4), vec3f(0.0));
  return o;
}
`;
}
