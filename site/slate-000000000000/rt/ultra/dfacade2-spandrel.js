// Opaque spandrel glass: back-painted infill over parking decks and slab edges. Bakers mark it as coated glass
// (mode 5) with flag 8 and `lit` 0. It has no room behind it, so it shows its own colour under the daylight on the
// wall, with a sheen of the surroundings on top, where clear coated glass would only mirror what stands opposite.
// ?dfacade2=0 shades it as ordinary coated glass.

import { K } from '../shade-calib.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const SPANDREL = {
  /** Gain on the pane's colour as a diffuse backing, and on the sky light and sunlight reaching it. */
  body: 2.4, sky: 1.6, sun: 0.5,
  /** Share of the mirrored light kept, how much of it takes the pane's hue, and the radiance it rolls off toward. */
  mirror: 0.8, hue: 0.6, top: 0.3,
  /** Spread of tone between panes and rise of light up one pane. */
  vary: 0.2, grad: 0.12,
};

export const spandrelWGSL = (on, S = SPANDREL) => !on ? 'fn dfacade2Is(mode: u32, fl: u32, lit: f32) -> bool { return false; }\nfn dfacade2Pane(g0: ReflGPane, c: vec3f) -> vec3f { return vec3f(0.0); }\nfn dfacade2Mix(g: ReflGPane, body: vec3f, col: vec3f) -> vec3f { return col; }' : /* wgsl */`
fn dfacade2Is(mode: u32, fl: u32, lit: f32) -> bool { return mode == 5u && (fl & 8u) != 0u && lit <= 0.0; }

/** Light leaving the backing of a spandrel pane of colour c. */
fn dfacade2Pane(g: ReflGPane, c: vec3f) -> vec3f {
  let nl = max(dot(shU.sun.xyz, g.N), 0.0);
  var vis = 0.0;
  // The baked visibility holds for the 15:45 sun only; as the sun leaves that place the cascades take over.
  let away = smoothstep(0.9995, 0.94, dot(shU.sun.xyz, normalize(vec3f(${K.sun.map(fl).join(', ')}))));
  if (nl > 0.0) {
    let live = select(1.0, away, g.baked >= 0.0);
    vis = max(g.baked, 0.0);
    if (live > 0.0) { vis = mix(vis, reflGVis(g.P, g.N), live); }
  }
  let amb = reflGAmb(g.P, g.N);
  let keep = 1.0 - smoothstep(0.15, 0.5, g.px / max(min(g.lite.x, g.lite.y), 0.2));
  let v = 1.0 + ((fract(g.seed * 0.7548777) - 0.5) * ${fl(S.vary)} + g.pane.y * ${fl(S.grad)}) * keep;
  // Sky light reaches the backing from above as well as from in front.
  let E = max(amb, shSkyFill() * 0.35) * ${fl(S.sky)} + shU.light.rgb * (nl * vis * g.sun / SH_PI) * ${fl(S.sun)};
  return min(c * ${fl(S.body)}, vec3f(0.9)) * E * v;
}

fn dfacade2Mix(g: ReflGPane, body: vec3f, col: vec3f) -> vec3f {
  let l = shLum(col);
  let hue = min(body / max(shLum(body), 1e-5), vec3f(2.5));
  let m = mix(vec3f(l), l * hue, ${fl(S.hue)}) * ${fl(S.mirror)};
  let o = body + m;
  let q = shLum(o) / ${fl(S.top)};
  return o * inverseSqrt(1.0 + q * q);
}
`;
