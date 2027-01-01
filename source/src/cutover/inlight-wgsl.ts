
const OUT: Record<string, string> = {
  output: 'vec4f(c, 1.0 - sun)',
  normal: 'vec4f(n, rough)',
  albedo: 'vec4f(alb, metal)',
  indirect: 'vec4f(select(0.0, -1.0, solid), 0.0, 0.0, select(0.0, 1.0 - floor(sun * 63.0 + 0.5) / 2048.0, solid))',
};

export const seedWGSL = (names: string[], gbuf: boolean, albedo: boolean) =>   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
struct U { view: mat4x4f, toWorld: mat4x4f, k: vec4f, at: vec4f };   // k: gain, 1/w, 1/h; at: x0, z0, 1/cell, on
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
@group(0) @binding(3) var share: texture_2d<f32>;
${gbuf ? '@group(0) @binding(4) var g0: texture_2d<f32>;' : ''}
${albedo ? '@group(0) @binding(5) var g1: texture_2d<f32>;' : ''}
@group(0) @binding(6) var<storage, read> cells: array<vec4f>;
fn unoct(e: vec2f) -> vec3f {
  let q = e * 2.0 - 1.0; var n = vec3f(q.x, 1.0 - abs(q.x) - abs(q.y), q.y); let t = max(-n.y, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0);
  return normalize(n);
}
struct O { ${names.map((_, i) => `@location(${i}) o${i}: vec4f,`).join(' ')} @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  var d = textureLoad(z, q, 0);
  var c = clamp(textureLoad(src, q, 0).rgb * u.k.x, vec3f(0.0), vec3f(6e4));
  // Scenery left inside the building gives way to the room.
  if (u.at.w > 0.0 && d < 1.0) {
    let h = u.toWorld * vec4f(p.xy * u.k.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
    let w = h.xyz / h.w;
    let g = floor((w.xz - u.at.xy) * u.at.z);
    let size = vec2f(u.k.w, f32(arrayLength(&cells)) / u.k.w);
    if (all(g >= vec2f(0.0)) && all(g < size)) {
      let v = cells[u32(g.y) * u32(u.k.w) + u32(g.x)];
      if (v.z > 0.0 && w.y >= v.x && w.y <= v.y) { d = 1.0; c = vec3f(0.0); }
    }
  }
  let solid = d < 1.0;
  // Drawn at the engine's own size, which an upscaler keeps below the frame's.
  let sn = vec2f(textureDimensions(share));
  let sun = select(0.0, textureLoad(share, vec2i(min(p.xy * u.k.yz * sn, sn - 1.0)), 0).r, solid);
  var n = vec3f(0.0); var rough = 0.0; var alb = vec3f(0.0); var metal = 0.0;
  ${gbuf ? `let a = textureLoad(g0, q, 0);
  if (solid && a.w > 0.0) { n = normalize((u.view * vec4f(unoct(a.xy), 0.0)).xyz); rough = max(a.z, 0.5); }` : ''}
  ${albedo ? 'let b = textureLoad(g1, q, 0); if (solid) { alb = b.rgb * b.rgb; metal = b.a; }' : ''}
  return O(${names.map((k) => OUT[k] ?? 'vec4f(0.0)').join(', ')}, min(d + 2.4e-7, 1.0));
}`;

export const SHARE =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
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
