
export const MIRROR =   `
fn toUV(p: vec3f) -> vec3f {
  let c = u.toClip * vec4f(p, 1.0);
  return vec3f((c.xy / max(c.w, 1e-3)) * vec2f(0.5, -0.5) + 0.5, c.w);
}
fn depthOf(p: vec3f) -> f32 { return -dot(p, u.back.xyz); }
fn behindUV(st: vec2f) -> vec3f { return behind(st * u.size.xy); }
fn scene(st: vec2f) -> vec3f { return textureSampleLevel(src, edgeS, st, 0.0).rgb; }

/** What ray R from p meets on screen: uv and how far it went, or z < 0. */
fn trace(p: vec3f, R: vec3f, start: f32, grow: f32, steps: i32) -> vec3f {
  var t = start; var prev = 0.0;
  let o = p + vec3f(0.0, 0.03, 0.0);
  for (var i = 0; i < steps; i++) {
    let q = o + R * t; let s = toUV(q);
    if (s.z < 0.2 || any(s.xy < vec2f(0.0)) || any(s.xy > vec2f(1.0))) { break; }
    let b = behindUV(s.xy); let gap = s.z - depthOf(b);
    if (gap > 0.0 && gap < (t - prev) * 2.0 + 0.6 + s.z * 0.04 && b.y - p.y > t * 0.015 + 0.05) {
      var a = prev; var c = t;
      for (var k = 0; k < 4; k++) {
        let m = (a + c) * 0.5; let sm = toUV(o + R * m);
        if (sm.z > depthOf(behindUV(sm.xy))) { c = m; } else { a = m; }
      }
      return vec3f(toUV(o + R * c).xy, c);
    }
    prev = t; t *= grow;
  }
  return vec3f(0.0, 0.0, -1.0);
}
fn edgeOf(st: vec2f) -> f32 { let e = min(st, 1.0 - st); return ss(0.0, 0.08, e.x) * ss(0.0, 0.1, e.y); }
/** Sky where the ray leaves the screen, or the sky's usual colour. */
fn skyward(p: vec3f, R: vec3f) -> vec3f {
  let usual = mix(u.fog.rgb, u.amb.rgb * 1.4, ss(0.0, 0.6, R.y));
  let s = toUV(p + R * 2000.0);
  if (s.z <= 0.0) { return usual; }
  let st = clamp(s.xy, vec2f(0.01), vec2f(0.99));
  if (length(behindUV(st)) < 3000.0) { return usual; }
  return mix(usual, min(scene(st), vec3f(8.0)), ss(0.0, 0.2, min(min(s.x, s.y), min(1.0 - s.x, 1.0 - s.y)) + 0.1));
}
fn upward(R: vec3f) -> vec3f { return normalize(vec3f(R.x, max(abs(R.y), 0.01), R.z)); }
`;
