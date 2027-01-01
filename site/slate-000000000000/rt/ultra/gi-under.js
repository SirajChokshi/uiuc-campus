// Deeper shade under large overhangs. A part of gi (gi-parts.js).
//
// The bake holds back bounced sunlight on the downward face of each probe (bake/wfill-hold.mjs). A sloped
// underside also reads a side face, which keeps that bounce in full, and broad soffits stay brighter than the
// game draws them. Here such faces are brought down toward a share of the light arriving from below.
//
// Only where little sky is seen upward and the light is nearly even from above and below, as beneath a wide
// roof or deck. Cornices and sills on an open front see the sky above them and keep their light, and so do upright
// walls. Dim undersides are left alone, and the effect fades with the daylight.
// gi.tune({ under }) or ?giunder= scales it; 1 is the default. ?giskip=under leaves it out.
import { fl } from '../shade-gpu.js';

export const UNDER = {
  tilt: [0.25, 0.55],    // downward share of the normal over which it sets in
  even: [1.4, 1.8],      // light from above over light from below, across which it fades out
  open: [0.4, 0.6],      // share of the sky seen upward, across which it fades out
  strong: [0.3, 0.55],   // irradiance E on the face over which it sets in
  keep: 0.65,            // share of the light from below that a face is brought down to
  least: 0.45,           // least share of its own light a face keeps
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export default async (ctx, gi) => {
  const { M } = gi, Q = ctx.Q;
  // Tuned on volumes whose bounce under overhangs was held back in the bake.
  if (!M.calibration?.bounce?.hold) return null;
  const K = gi.slot('under', Q.has('giunder') ? +Q.get('giunder') : 1);
  const r = ([a, b], x) => `smoothstep(${fl(a)}, ${fl(b)}, ${x})`;
  const sky = lum(M.amb ?? [0.3, 0.3, 0.3]);
  const wgsl = /* wgsl */`
fn giUnderLight(n: vec3f, g: vec3f, dist: f32, kind: u32) -> f32 {
  // By day only: after dark the volume carries lamps.
  let day = smoothstep(0.0, 0.15, shU.sun.y) * smoothstep(${fl(0.2 * sky)}, ${fl(0.5 * sky)}, shLum(shU.amb.rgb));
  let w = ${r(UNDER.tilt, '-g.y')} * ${r(UNDER.tilt, '-n.y')} * day * ${K} * giIn;
  if (w <= 0.0) { return 1.0; }
  let up = giFace(2.0);
  let below = shLum(giFace(3.0).rgb) * (GI_SCALE * SH_PI);
  let above = shLum(up.rgb) * (GI_SCALE * SH_PI);
  let cover = (1.0 - ${r(UNDER.even, 'above / max(below, 1e-3)')}) * (1.0 - ${r(UNDER.open, 'up.a')});
  if (cover <= 0.0) { return 1.0; }
  let here = shLum(giRead(n, select(0.3, 0.12, ${gi.high})).rgb) / max(shLum(giU.k.rgb), 1e-4) * SH_PI;
  let to = clamp(below * ${fl(UNDER.keep)} / max(here, 1e-3), ${fl(UNDER.least)}, 1.0);
  return mix(1.0, to, saturate(w * cover * ${r(UNDER.strong, 'here')}));
}
`;
  return {
    wgsl, light: 'giUnderLight', order: 'relief',
    // Built surfaces. Ground, paving, foliage, glass, interiors, furniture and movers keep their light.
    takes: (f) => `!(${f} == 2u || ${f} == 3u || ${f} == 4u || ${f} == 6u || ${f} == 7u || (${f} >= 16u && ${f} <= 19u) || ${f} == 33u || (${f} >= 80u && ${f} <= 95u) || (${f} >= 97u && ${f} <= 100u) || (${f} >= 112u && ${f} <= 143u) || (${f} >= 168u && ${f} <= 191u))`,
    kind: () => '0u',
  };
};
