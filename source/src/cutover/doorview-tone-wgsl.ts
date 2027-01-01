
export const TFLOATS = 8;
export const TONE =   `
struct T { a: vec4f, b: vec4f };
// a: nominal stops, wanted stops, weight, scale; b: 1 with a texel, 1 when live's frame exposure bounds it
@group(0) @binding(0) var<uniform> t: T;
@group(0) @binding(1) var ev: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> o: array<f32, 4>;
@compute @workgroup_size(1) fn main() {
  var now = t.a.x;
  if (t.b.x > 0.5) { let m = textureLoad(ev, vec2i(0), 0); now = mix(now, m.x, saturate(m.w)); }
  let E = exp2(now); let W = exp2(t.a.y);
  // In an outdoor frame live can only take light off.
  let seen = select(mix(E, W, t.a.z), E * (1.0 - clamp(1.0 - W / max(E, 1e-4), 0.0, 0.8) * t.a.z), t.b.y > 0.5);
  o[0] = seen / E * t.a.w; o[1] = t.a.y; o[2] = log2(seen); o[3] = now;
}`;
