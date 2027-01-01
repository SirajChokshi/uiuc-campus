// Shared glass optics of r-refl: reflGlass and reflWave. Analytic, without derivatives or textures.
// The curves are fitted to the exact Fresnel equations for both polarisations, with the bounces between
// every surface of the unit (bake/r-refl-glass-fit.mjs). Reflectance stays within 0.01 of that solution up to 85 degrees for the first three kinds.

export const OPTICS = /* wgsl */`
const REFL_CLEAR = 0u; const REFL_DOUBLE = 1u; const REFL_LOWE = 2u; const REFL_COAT = 3u;
struct ReflGlass { refl: vec3f, trans: vec3f };

/** How far reflectance has risen and transmittance fallen toward grazing. */
fn reflGRise(u4: f32, b: vec2f) -> vec2f { return u4 * (1.0 + b) / (1.0 + b * u4); }

/** Face-on transmittance of a solar-control coating: the more it mirrors, the less it lets through. */
fn reflGCoatT(l: f32) -> f32 { return clamp(0.66 - 1.9 * l, 0.12, 0.5); }

fn reflGlass(kind: u32, tint: vec3f, cosv: f32) -> ReflGlass {
  let u = 1.0 - saturate(cosv); let u2 = u * u; let u4 = u2 * u2;
  var R0 = vec3f(0.078, 0.08, 0.079); var T0 = vec3f(0.877, 0.896, 0.889); var b = vec2f(0.14, 0.26);
  var top = vec3f(1.0);
  if (kind == REFL_DOUBLE) { R0 = vec3f(0.141, 0.144, 0.143); T0 = vec3f(0.773, 0.806, 0.795); b = vec2f(0.64, 1.14); }
  else if (kind >= REFL_LOWE) {
    R0 = vec3f(0.108, 0.118, 0.122); T0 = vec3f(0.69, 0.74, 0.71); b = vec2f(0.44, 0.68);
    var shift = 0.35;
    if (kind == REFL_COAT) {
      R0 = clamp(tint, vec3f(0.05), vec3f(0.6));
      let l = dot(R0, vec3f(0.2126, 0.7152, 0.0722)); let hue = R0 / l;
      T0 = reflGCoatT(l) * mix(vec3f(1.0), clamp(hue, vec3f(0.6), vec3f(1.4)), 0.4);
      // The coating lies behind body-tinted glass, which filters its reflection twice and holds back the rise.
      b = vec2f(0.0, 0.9); shift = 0.25;
      top = mix(top, min(hue, vec3f(2.2)), 0.4 * (1.0 - u4 * u4));
    }
    // Off axis the path through a thin film shortens and its spectrum slides toward blue.
    R0 = mix(R0, vec3f(R0.r * 1.2 + 0.01, R0.rg), saturate(u2 * 1.6) * shift);
  }
  let g = reflGRise(u4, b);
  return ReflGlass(min(R0 + (top - R0) * g.x, vec3f(1.0)), T0 * (1.0 - g.y));
}

fn reflGHash(x: f32) -> vec3f {
  var q = fract(vec3f(x) * vec3f(0.1031, 0.1030, 0.0973) + vec3f(0.31, 0.57, 0.83));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

/** Slope of the glass at one point of a pane, in radians along its width and height. */
fn reflGSlope(at: vec2f, size: vec2f, seed: f32, px: f32) -> vec2f {
  let S = max(size, vec2f(0.1)); let m = min(S.x, S.y);
  let keep = 1.0 - smoothstep(0.06, 0.25, px / m);
  if (keep <= 0.0) { return vec2f(0.0); }
  let h = reflGHash(seed);
  let a = clamp(at, vec2f(-1.0), vec2f(1.0));
  // Pillowing of a plate held at its edges: up to 2 mm of bow per metre of span, 2-6 mrad at the rim, mostly inward.
  let bow = (0.002 + 0.0045 * h.x) * select(-1.0, 0.7, h.z > 0.85) * min(m, 2.0) / S;
  let w = 1.0 - a * a;
  var d = (a * w.yx * bow + (h.yz - 0.5) * 0.003) * keep;
  // Roller wave of tempered glass, crests 0.3 m apart across the pane, 1-2 mrad.
  let fine = 1.0 - smoothstep(0.025, 0.07, px);
  if (fine > 0.0) {
    let y = a.y * S.y * (0.5 / 0.3) + h.y * 7.0 + a.x * 0.15;
    let t = fract(y) * 2.0 - 1.0;
    d.y += (1.0 - 2.0 * abs(t)) * (0.001 + 0.0012 * h.z) * fine * w.x;
  }
  return d;
}

fn reflWave(N: vec3f, at: vec2f, size: vec2f, seed: f32, px: f32, amount: f32) -> vec3f {
  let d = reflGSlope(at, size, seed, px) * amount;
  let l = length(N.xz);
  let T = select(vec3f(1.0, 0.0, 0.0), vec3f(N.z, 0.0, -N.x) / max(l, 0.05), l > 0.05);
  return normalize(N + T * d.x + cross(N, T) * d.y);
}
`;
