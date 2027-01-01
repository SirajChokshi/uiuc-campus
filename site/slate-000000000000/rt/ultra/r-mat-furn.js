// r-mat part `furn`: surfaces of street furniture (u-furn).
// bake/r-mat-furn.mjs moves those materials to families 168-173, out of furn's reach, and bakes cleaned albedo,
// calibrated roughness, whole metalness and placed wear into their textures. This hook unpacks furn's vertex
// data, names the class, sets the sheen of painted metal and widens highlights on thin far parts.
// It reads no texture of its own.
// Switch c-r-mat-furn: off leaves the unpacked, baked surfaces under the generic response.
// Low tier: one lobe in place of the lacquer, no filtering or cavity shading.

import { FF } from './r-mat-furn-lib.js';
import { swapped } from './r-mat-swap.js';

export default async (P) => {
  const changed = await swapped(P);
  if (!changed) return null;
  const wgsl = /* wgsl */`
fn matFurnSurf(s0: Surf) -> Surf {
  var s = s0;
  let p = s.param;
  if ((p & 1u) != 0u) { s.albedo = s.emis * 0.25; s.emis = vec3f(0.0); }
  var cls = (p >> 4u) & 31u;
  let mcls = (p >> 9u) & 31u;
  var coat = f32((p >> 18u) & 7u) / 7.0;
  var metal = 0.0;
  let kept = (p & 4u) != 0u;
  if ((p & 33554432u) != 0u) {
    // Tree grates: cast iron under a film of street dust.
    metal = s.metal;
  } else if ((p & 2u) != 0u) {
    metal = s.metal;
    if (kept) {
      // Distant props keep their source maps; split half metal here.
      metal = smoothstep(0.4, 0.6, metal);
      let l = max(shLum(s.albedo), 1e-3);
      s.albedo = mix(s.albedo, mix(vec3f(l), s.albedo, 0.3) * (select(0.55, 0.16, mcls == MAT_ANODISED) / l), metal);
    }
    if (metal > 0.3) { cls = mcls; coat = 0.0; }
  } else if (cls >= MAT_STEEL && cls <= MAT_IRON) { metal = s.metal; }
  if (kept) { s.rough = mix(f32((p >> 21u) & 15u) / 15.0, min(s.rough, 1.0), 0.25); }
  s.metal = metal;
  if (!${P.on()}) { return s; }
  matClass = cls;
  matCoat = 0.0;
  // Dust and grime baked into the roughness dull the sheen.
  // Coloured and pale paint needs less of it, or its colour washes out.
  coat *= (1.0 - smoothstep(0.4, 0.62, s.rough)) * mix(1.0, 0.35, smoothstep(0.04, 0.1, shLum(s.albedo)));
  // Coated paint sits near roughness 0.3, where the shared street reflections apply in full.
  s.rough -= 0.05 * coat;
  // Slender, fluted poles turn through many normals in one pixel, and a narrow lobe breaks into white specks there.
  var calm = 0.0;
  if ((p & 8u) != 0u) {
    calm = smoothstep(0.002, 0.012, distance(s.pos, shU.eye.xyz) * shU.eye.w);
    s.rough = max(s.rough, mix(0.5, 0.75, calm));
    coat *= 0.5 * (1.0 - calm);
    matF0 = mix(0.04, 0.025, calm);
  }
  if (${P.high}) {
    // The stored normal, free of the jitter of screen derivatives, steers shadow bias and horizon occlusion.
    let m = uMat();
    let n = select(normalize(s.n), m.n, m.ok);
    shGeo = n;
    // Thin curved parts turn through many normals inside one pixel; widen the lobe there.
    let px = distance(s.pos, shU.eye.xyz) * shU.eye.w;
    let spread = min(max(px - 0.004, 0.0) * f32((p >> 14u) & 15u) * (40.0 / 15.0), 1.0);
    let a = s.rough * s.rough;
    s.rough = sqrt(sqrt(min(a * a + spread * spread * 0.08, 1.0)));
    if (coat > 0.01) {
      // Upward faces such as lids and pole bases take the full coat.
      let up = smoothstep(0.3, 0.9, n.y);
      matCoat = saturate(coat * mix(0.9, 1.0, up));
      matCoatRough = max(0.16, s.rough * 0.55);
      matF0 = mix(0.04, 0.06, coat);
      if ((p & 8u) != 0u) { matCoatRough = max(matCoatRough, 0.4); matF0 = 0.04; }
    }
    if (s.family == ${FF.stone}u || s.family == ${FF.wood}u) { matCavity = mix(1.0, s.ao, 0.5); }
  } else if (coat > 0.01 && (p & 8u) == 0u) {
    matF0 = mix(0.04, 0.06, coat);
  }
  return s;
}
`;
  return {
    wgsl,
    hooks: { surface: `if (s.family < ${FF.paint}u || s.family > ${FF.mixed}u) { return s; }\nreturn matFurnSurf(s);` },
    stats: () => ({ changed }),
  };
};
