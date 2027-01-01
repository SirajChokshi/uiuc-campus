
const VS =   `
struct V { @builtin(position) pos: vec4f, @location(0) st: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return V(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0), p);
}`;

export const OVER =   `${VS}
struct U { carry: mat4x4f, k: vec4f };   // k: share, how far the middle clears first, whether edges hold
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var pic: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@fragment fn fs(v: V) -> @location(0) vec4f {
  let st = v.st;
  let c = u.carry * vec4f(st.x * 2.0 - 1.0, 1.0 - st.y * 2.0, 0.0, 1.0);
  let q = c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5;
  // Where the camera has turned past the kept picture, the new one shows.
  let edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
  let inside = max(u.k.z, smoothstep(-0.06, 0.0, edge) * step(1e-3, c.w));
  // The middle, where the way leads, clears a little ahead of the rim.
  let mid = clamp(1.0 - length((st - 0.5) * vec2f(1.3, 1.0)) * 1.2, 0.0, 1.0);
  let share = clamp(u.k.x * (u.k.y + 1.0) - u.k.y * mid, 0.0, 1.0);
  return vec4f(textureSampleLevel(pic, smp, clamp(q, vec2f(0.0), vec2f(1.0)), 0.0).rgb, share * inside);
}`;

export const COPY =   `${VS}
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(v: V) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(pic, smp, v.st, 0.0).rgb, 1.0);
}`;
