import { ADAPT, METER } from '../modules/render/features/grade/tuning.ts';

const VS =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}`;

export const MIX =   `${VS}
struct U { w: vec4f, k: vec4f };   // w: street, interior, shared, 1/width; k: 1/height, mask on, shared on, whole
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var street: texture_2d<f32>;
@group(0) @binding(2) var mask: texture_2d<f32>;
@group(0) @binding(3) var s: sampler;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  var m = vec2f(u.k.w, 0.0);
  if (u.k.y > 0.5) { m = clamp(textureSampleLevel(mask, s, p.xy * vec2f(u.w.w, u.k.x), 0.0).rg, vec2f(0.0), vec2f(1.0)); }
  let w = mix(mix(u.w.x, u.w.y, m.x), u.w.z, m.y * u.k.z);
  return vec4f(textureLoad(street, vec2i(p.xy), 0).rgb, 1.0 - w);
}`;

export const COVER =   `${VS}
@group(0) @binding(0) var now: texture_depth_2d;
@group(0) @binding(1) var laid: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  return vec4f(select(0.0, 1.0, textureLoad(now, q, 0) < textureLoad(laid, q, 0)), 0.0, 0.0, 1.0);
}`;

export const UNCOVER =   `${VS}
@group(0) @binding(0) var now: texture_depth_2d;
@group(0) @binding(1) var before: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  if (textureLoad(now, q, 0) >= textureLoad(before, q, 0)) { discard; }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}`;

export const TILES =   `${VS}
@group(0) @binding(0) var mask: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let n = vec2f(textureDimensions(mask));
  let cell = floor(p.xy);
  var sum = 0.0;
  for (var j = 0; j < 6; j++) { for (var i = 0; i < 6; i++) {
    let st = (cell + (vec2f(f32(i), f32(j)) + 0.5) / 6.0) / vec2f(16.0, 8.0);
    sum += clamp(textureLoad(mask, vec2i(min(st * n, n - 1.0)), 0).r, 0.0, 1.0);
  } }
  return vec4f(sum / 36.0, 0.0, 0.0, 1.0);
}`;

export const FOCUS =   `${VS}
struct U { k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tiles: texture_2d<f32>;
@group(0) @binding(2) var cover: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  var all_ = 0.0;
  for (var j = 0; j < 8; j++) { for (var i = 0; i < 16; i++) { all_ += textureLoad(cover, vec2i(i, j), 0).r; } }
  let t = textureLoad(tiles, q, 0);
  let c = textureLoad(cover, q, 0).r;
  let k = u.k.x * smoothstep(1.0, 4.0, all_);
  // Tiles only partly covered lean on the edge weight less, so a small doorway still counts evenly.
  let w = mix(t.y, max(t.y, ${METER.edge}) * c * c + 0.01, k);
  return vec4f(t.x, w, t.z, t.w);
}`;

export const APPLY =   `${VS}
struct U { a: vec4f, b: vec4f };   // a: base, share, offset, bias
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var metered: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let m = textureLoad(metered, vec2i(0), 0);
  let fix = mix(u.a.z, m.z, u.a.y) + u.a.w;
  return vec4f(clamp(u.a.x + fix, ${ADAPT.limits[0].toFixed(1)}, ${ADAPT.limits[1].toFixed(1)}), m.y, fix, max(m.w, 1.0));
}`;

export const scale = (up: boolean) =>   `${VS}
struct U { k: vec4f };   // k: stops, 1/width, 1/height, coverage without a mask (< 0 with one)
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(0) @binding(2) var s: sampler;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  var m = u.k.w;
  if (m < 0.0) { m = clamp(textureSampleLevel(mask, s, p.xy * u.k.yz, 0.0).r, 0.0, 1.0); }
  let g = exp2(u.k.x * m);
  return vec4f(vec3f(${up ? 'g - 1.0' : 'g'}), 1.0);
}`;
