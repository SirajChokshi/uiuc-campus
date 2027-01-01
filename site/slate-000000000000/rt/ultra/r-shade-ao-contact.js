// Contact shadows traced inside r-ao's near pass: a march toward the sun through the depth buffer that removes only
// the share of light that came straight from the sun. The look follows the separate pass r-shadow used to draw.
import { fl } from '../shade-gpu.js';

export const CONTACT = {
  steps: 12, lowSteps: 6,
  /** Ray length in metres, and its growth per metre of depth. */
  len: 1.08, grow: 0.035,
  /** Depths over which contact shadows fade out, in the full and the low tier. */
  fade: [40, 60], lowFade: [20, 30],
  /** Assumed thickness of what the depth buffer shows. */
  thick: 0.22,
  /** Makes up a little for the thin casters that fewer steps than the former 16 miss. */
  gain: 1.1,
  /** Strength on, and cast by, people and vehicles that the cars plugin marks and grounds itself. */
  movers: 0.4, fromMovers: 0.5,
};

/** Share of a pixel's light that contact shadows may remove. Needs TAG. */
export const SHARE = /* wgsl */`
fn shadeShare(tag: ShTag, alpha: f32) -> f32 {
  if (!tag.ok || tag.kind == SH_LEAF || tag.kind == SH_UNLIT) { return 0.0; }
  // The cars plugin marks people and vehicles with alpha 0.5; their curved, finely shaded bodies take less.
  let mover = select(1.0, ${fl(CONTACT.movers)}, abs(alpha - 0.5) < 0.01);
  // Glossy tags hold two coarse bits of it, and much of their light is reflection.
  if (tag.glossy) { return max(tag.sun - 0.2, 0.0) * 0.6 * (1.0 - saturate(tag.spec * 2.0)) * mover; }
  return tag.sun * mover;
}
`;

/** The march. Needs VIEW, raoU, raoDepth and raoCol. raoU.h: x steps, yz fade. */
export const MARCH = SHARE + /* wgsl */`
fn shadeContact(st: vec2f, p: vec3f, d: f32, n: vec3f, L: vec3f, ndl: f32, turf: f32, jr: f32) -> f32 {
  let mpp = d * shU.eye.w;
  var len = (${fl(CONTACT.len)} + d * ${fl(CONTACT.grow)}) * mix(1.0, 0.6, turf);
  len *= min(1.0, shU.size.y * 0.2 / max(length((raoToUV(p + L * len) - st) * shU.size.xy), 1.0));
  let bias = mpp * 1.5 + mix(0.006, 0.03, turf);
  let o = p + n * bias;
  let slab = ${fl(CONTACT.thick)} + d * 0.012;
  let pr = shU.proj.xy * vec2f(0.5, -0.5);
  let o0 = o.xy * pr; let o1 = L.xy * pr; let h0 = dot(o, n);
  let steps = i32(raoU.h.x); let inv = 1.0 / raoU.h.x;
  let hi = vec2i(shU.size.xy) - 1;
  var hit = 0.0; var prev = 0.0;
  for (var k = 0; k < steps; k++) {
    let fi = f32(k);
    let f0 = (fi + mix(0.5, jr, saturate(fi * 0.5))) * inv;
    let f = f0 * (f0 * 0.75 + 0.25);
    let t = len * f + mpp; let zq = -(o.z + L.z * t); let iz = 1.0 / max(zq, 1e-3);
    let s = (o0 + o1 * t) * iz + 0.5; let e = min(s, 1.0 - s); let rim = min(e.x, e.y);
    if (zq < 0.1 || rim < 0.0) { break; }
    let hp = min(vec2i(s * shU.size.xy), hi);
    let zs = raoLin(textureLoad(raoDepth, hp, 0)); let gap = zq - zs;
    if (gap > 0.0) {
      let back = slab + (t - prev) * abs(L.z) + t * 0.25;
      let low = bias * 0.7 + t * 0.03;
      let up = (h0 + ndl * t) * (zs * iz) - h0 + bias;
      // Only what stands clearly above the receiver's plane casts, which spares the crown and seams of a road.
      let rise = low + 0.012 + t * 0.03;
      let cov = saturate(gap / low) * saturate((back - gap) / (back * 0.5) + 1.0) * saturate((up - rise) / rise) * saturate(rim * 20.0) * (1.0 - smoothstep(0.6, 1.0, f));
      if (cov > hit) {
        // Leaves are too broken up in the depth buffer to cast cleanly; the shadow map covers them.
        let oc = textureLoad(raoCol, hp, 0);
        var w = select(1.0, 0.0, shRead(oc.rgb, hp).kind == SH_LEAF);
        // Grounding under people and vehicles is the cars plugin's own.
        w *= select(1.0, ${fl(CONTACT.fromMovers)}, abs(oc.a - 0.5) < 0.01);
        hit = max(hit, cov * w);
      }
    }
    prev = t;
    if (hit > 0.97) { break; }
  }
  return min(hit * ${fl(CONTACT.gain)}, 1.0) * (1.0 - smoothstep(raoU.h.y, raoU.h.z, d)) * smoothstep(0.06, 0.2, ndl) * mix(1.0, 0.6, turf);
}
`;
