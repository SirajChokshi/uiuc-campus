import { withLimbs } from './compose-limbs-wgsl.ts';

const FULL =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}`;

export const BODIES = 12;
export const HEAD = 24;

const BLOCK =   `${FULL}
struct Body { a: vec4f, b: vec4f, c: vec4f, ext: vec4f, px: vec4f, py: vec4f, pw: vec4f };
struct U {
  toWorld: mat4x4f, now: mat4x4f,
  m0: mat4x4f, m1: mat4x4f,   // world to (u, v, depth) of the movers' shadow maps
  gain: vec4f,   // x to engine, y from engine, z bodies, w shadow strength
  size: vec4f,   // w, h, 1/w, 1/h
  proj: vec4f,   // p22, p32, end of map 0, end of map 1
  sun: vec4f,    // toward the sun, w 1/shadow map size
  bias: vec4f,   // depth bias and metres per texel of each map
  pad0: vec4f, pad1: vec4f, pad2: vec4f,
  body: array<Body, ${BODIES}>,
};
@group(0) @binding(0) var<uniform> u: U;
fn world(p: vec2f, d: f32) -> vec4f {
  let h = u.toWorld * vec4f(p * u.size.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  return vec4f(h.xyz / h.w, 1.0);
}
`;

export const SHARE =   `${FULL}
@group(0) @binding(0) var raw: texture_2d<f32>;
fn check(h: vec3u, px: vec2u, t: u32) -> u32 {
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (px.x * 0x27d4eb2fu + px.y * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return x & 3u;
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(raw, vec2i(p.xy), 0).rgb;
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  let h = vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u);
  let t = w & 1023u;
  var s = 0.0;
  if ((w >> 10u) == check(h, vec2u(p.xy), t)) {
    if ((t & 512u) != 0u) { s = f32((t >> 7u) & 3u) / 3.0; }
    else if (((t >> 6u) & 7u) < 3u) { s = f32(t & 63u) / 63.0; }
  }
  return vec4f(s, 0.0, 0.0, 1.0);
}`;

export const SEED =   `${BLOCK}
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
struct O { @location(0) c: vec4f, @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  // A step behind, so that rounding to 24 bits never puts scenery in front of itself.
  return O(vec4f(textureLoad(src, q, 0).rgb * u.gain.y, 1.0), min(textureLoad(z, q, 0) + 2.4e-7, 1.0));
}`;

export const SOFT =   `${BLOCK}
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
@group(0) @binding(3) var share: texture_2d<f32>;
@group(0) @binding(4) var maps: texture_depth_2d_array;
@group(0) @binding(5) var cmp: sampler_comparison;
fn lit(m: mat4x4f, w: vec3f, i: i32, bias: f32, texel: f32) -> f32 {
  let q = (m * vec4f(w + u.sun.xyz * texel * 1.5, 1.0)).xyz;
  if (any(q.xy <= vec2f(0.0)) || any(q.xy >= vec2f(1.0))) { return 1.0; }
  let o = 0.9 * u.sun.w; let d = q.z - bias;
  return 0.25 * (textureSampleCompareLevel(maps, cmp, q.xy + vec2f(-o, -0.4 * o), i, d) + textureSampleCompareLevel(maps, cmp, q.xy + vec2f(0.4 * o, -o), i, d)
    + textureSampleCompareLevel(maps, cmp, q.xy + vec2f(o, 0.4 * o), i, d) + textureSampleCompareLevel(maps, cmp, q.xy + vec2f(-0.4 * o, o), i, d));
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  var c = clamp(textureLoad(src, q, 0).rgb * u.gain.x, vec3f(0.0), vec3f(6e4));
  let s = textureLoad(share, q, 0).r * u.gain.w;
  if (s > 0.0) {
    let d = textureLoad(z, q, 0);
    let lin = u.proj.y / (d + u.proj.x);
    if (lin < u.proj.w) {
      let w = world(p.xy, d).xyz;
      var v = 1.0;
      if (lin < u.proj.z) { v = lit(u.m0, w, 0, u.bias.x, u.bias.y); } else { v = lit(u.m1, w, 1, u.bias.z, u.bias.w); }
      v = mix(v, 1.0, smoothstep(u.proj.w * 0.8, u.proj.w, lin));
      c *= 1.0 - s * (1.0 - v);
    }
  }
  return vec4f(c, 1.0);
}`;

export const solid = (gbuf: boolean, motion: boolean) => withLimbs(  `${BLOCK}
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
fn flow(w: vec4f) -> vec2f {
  let n = i32(u.gain.z);
  for (var i = 0; i < n; i++) {
    let B = u.body[i];
    let l = vec3f(dot(B.a, w), dot(B.b, w), dot(B.c, w));
    if (any(abs(l) > B.ext.xyz)) { continue; }
    let a = (u.now * w).xyw;
    let b = vec3f(dot(B.px, w), dot(B.py, w), dot(B.pw, w));
    if (b.z <= 1e-4 || a.z <= 1e-4) { return vec2f(4.0); }
    return clamp((b.xy / b.z - a.xy / a.z) * vec2f(0.5, -0.5), vec2f(-2.0), vec2f(2.0));
  }
  return vec2f(4.0);
}
struct O { @location(0) c: vec4f, ${gbuf ? '@location(1) g: vec4f,' : ''} ${motion ? `@location(${gbuf ? 2 : 1}) m: vec2f,` : ''} @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  var o: O;
  o.d = textureLoad(z, q, 0);
  o.c = vec4f(clamp(textureLoad(src, q, 0).rgb * u.gain.x, vec3f(0.0), vec3f(6e4)), 1.0);
  ${gbuf ? 'o.g = vec4f(0.5, 0.5, 0.6, 7.0 / 255.0);' : ''}
  ${motion ? 'o.m = flow(world(p.xy, o.d));' : ''}
  return o;
}`, motion);

export const CELLS = 32;

export const gather = (gi: string) =>   `${FULL}
${gi}
struct G { at: vec4f, k: vec4f };   // at: x0, y, z0, cell; k.x gain
@group(0) @binding(4) var<uniform> g: G;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  let f = q.x / ${CELLS};
  let c = vec2f(f32(q.x % ${CELLS}), f32(q.y)) + 0.5;
  var n = array<vec3f, 6>(vec3f(1, 0, 0), vec3f(-1, 0, 0), vec3f(0, 1, 0), vec3f(0, -1, 0), vec3f(0, 0, 1), vec3f(0, 0, -1));
  let r = giFetch(vec3f(g.at.x + c.x * g.at.w, g.at.y, g.at.z + c.y * g.at.w), n[f], vec3f(0.0, 1.0, 0.0));
  return vec4f(r.rgb * g.k.x, r.a);
}`;
