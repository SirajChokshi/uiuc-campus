import { MASK_H, MASK_W, MOST, SLABS } from './door-geom.ts';


export const HEAD = 8;

const FULL =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}`;

export const COMMON =   `${FULL}
struct G { at: vec4f, n: vec4f, k: vec4f, l: vec4f };   // at: camera - centre, hw; n: nx, nz, hh, deep; k: cut, show, gain, mask; l: lining
struct S { at: vec4f, u: vec4f };   // at: foot - camera, w; u: ux, uz, h, half
struct U { fwd: vec4f, right: vec4f, up: vec4f, proj: vec4f, back: vec4f, size: vec4f, span: vec4f, clip: vec4f, g: array<G, ${MOST}>, s: array<S, ${SLABS}> };
// fwd.w count; right.w, up.w projection offsets; proj: p22, p32, fill, inside; back: backing colour; size: 1/w, 1/h, slabs;
// span: first and end row; clip: oblique depth row, or zero
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var kept: texture_depth_2d;
@group(0) @binding(2) var atlas: texture_2d<f32>;

fn bayer(v: vec2f) -> f32 { return fract(v.x * 0.5 + v.y * v.y * 0.75); }
fn ndcOf(p: vec2f) -> vec2f { return p * u.size.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0) - vec2f(u.right.w, u.up.w); }
fn depthOf(t: f32) -> f32 { return clamp(u.proj.y / max(t, 1e-3) - u.proj.x, 0.0, 1.0); }

struct L { gain: f32, wall: f32, tone: vec3f };

/** What this pixel looks through. gain < 0: the near side stays. wall >= 0: view depth of the lining met. */
fn look(p: vec2f, d0: f32, lo: i32, hi: i32) -> L {
  var o = L(-1.0, -1.0, vec3f(0.0));
  let ndc = ndcOf(p);
  let ray = u.fwd.xyz + u.right.xyz * ndc.x + u.up.xyz * ndc.y;
  let seen = select(u.proj.y / (u.proj.x + d0), 1e9, d0 >= 1.0);
  let slabs = i32(u.size.z);
  if (slabs > 0 && d0 < 1.0) {
    let w = ray * seen;
    for (var i = 0; i < slabs; i++) {
      let b = u.s[i]; let q = w - b.at.xyz;
      let a = dot(q.xz, b.u.xy); let t = dot(q.xz, vec2f(-b.u.y, b.u.x));
      if (a > -b.u.w && a < b.at.w + b.u.w && abs(t) < b.u.w && q.y > -b.u.w && q.y < b.u.z + b.u.w) { return o; }
    }
  }
  let c = floor(p) % 4.0;
  let grain = bayer(floor(c * 0.5)) * 0.25 + bayer(c % 2.0) + 1.0 / 32.0;
  for (var i = lo; i < hi; i++) {
    let g = u.g[i];
    let side = vec2f(-g.n.y, g.n.x);
    let e = vec3f(dot(g.at.xz, g.n.xy), dot(g.at.xz, side), g.at.y);
    let d = vec3f(dot(ray.xz, g.n.xy), dot(ray.xz, side), ray.y);
    // Only inward: from within the passage, out through the outer face lies the street.
    if (d.x >= -1e-5 || grain >= g.k.y) { continue; }
    let within = e.x <= 0.0 && e.x > -g.n.w - 0.02 && abs(e.y) < g.at.w + 0.05 && abs(e.z) < g.n.z + 0.05;
    var t = 0.0;
    if (!within) {
      if (e.x <= 0.0) { continue; }
      t = -e.x / d.x;
      let hit = e + d * t;
      if (abs(hit.y) >= g.at.w || abs(hit.z) >= g.n.z || seen < (g.k.x - e.x) / d.x) { continue; }
      if (g.k.w != 0.0) {
        let q = clamp(vec2f(hit.y * g.k.w / g.at.w, hit.z / g.n.z) * 0.5 + 0.5, vec2f(0.0), vec2f(0.9999));
        let cell = vec2i(q * vec2f(${MASK_W}.0, ${MASK_H}.0));
        if (textureLoad(atlas, vec2i(cell.x, cell.y + i * ${MASK_H}), 0).r < 0.5) { continue; }
      }
    }
    o.gain = g.k.z;
    if (g.l.w > 0.5) {
      let dy = select(d.y, 1e-5, abs(d.y) < 1e-5); let dz = select(d.z, 1e-5, abs(d.z) < 1e-5);
      let end = max((-g.n.w - e.x) / d.x, 0.0);
      let ts = (select(-g.at.w, g.at.w, dy > 0.0) - e.y) / dy;
      let ty = (select(-g.n.z, g.n.z, dz > 0.0) - e.z) / dz;
      let w = min(ts, ty);
      if (w < end) {
        o.wall = max(w, t);
        let face = select(select(1.15, 0.6, dz > 0.0), 0.85, ts < ty);
        o.tone = g.l.rgb * face * mix(1.0, 0.7, clamp((o.wall - t) * 0.8, 0.0, 1.0));
      }
    }
    return o;
  }
  return o;
}
fn any_(p: vec2f, d0: f32) -> L { return look(p, d0, 0, i32(u.fwd.w)); }
fn some(p: vec2f, d0: f32) -> L { return look(p, d0, i32(u.span.x), i32(u.span.y)); }
`;

const outs = (n: number) => `struct O { ${Array.from({ length: n }, (_, i) => `@location(${i}) o${i}: vec4f,`).join(' ')} @builtin(frag_depth) d: f32 };`;
const rest = (n: number, f: (i: number) => string) => Array.from({ length: n - 1 }, (_, i) => f(i + 1) + ', ').join('');

export const HOLD = `${COMMON}
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  if (some(p.xy, textureLoad(kept, vec2i(p.xy), 0)).gain >= 0.0) { discard; }
  return 0.0;
}`;

export const BACK = `${COMMON}
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let d0 = textureLoad(kept, vec2i(p.xy), 0);
  if (any_(p.xy, d0).gain >= 0.0) { discard; }
  return d0;
}`;

export const open = (n: number) => `${COMMON}
${outs(n)}
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let l = some(p.xy, textureLoad(kept, vec2i(p.xy), 0));
  if (l.gain < 0.0) { discard; }
  if (l.wall >= 0.0) { return O(vec4f(l.tone, 1.0), ${rest(n, () => 'vec4f(0.0)')}select(depthOf(l.wall), 0.0, u.clip.w != 0.0)); }
  return O(vec4f(u.back.rgb, 1.0), ${rest(n, () => 'vec4f(0.0)')}1.0);
}`;

export const CLEAR = `${COMMON}
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  if (some(p.xy, textureLoad(kept, vec2i(p.xy), 0)).gain < 0.0) { discard; }
  return 1.0;
}`;

export const STRAIGHTEN = `${COMMON}
@group(0) @binding(3) var bent: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let q = vec2i(p.xy);
  let l = some(p.xy, textureLoad(kept, q, 0));
  if (l.gain < 0.0) { discard; }
  if (l.wall >= 0.0) { return depthOf(l.wall); }
  let d = textureLoad(bent, q, 0);
  if (d >= 1.0) { return 1.0; }
  let r = ndcOf(p.xy) * vec2f(length(u.right.xyz), length(u.up.xyz));
  let t = u.clip.w / (d - dot(u.clip.xyz, vec3f(r, -1.0)));
  return depthOf(t);
}`;

export const MERGE = `${COMMON}
@group(0) @binding(3) var prior: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let q = vec2i(p.xy);
  if (some(p.xy, textureLoad(kept, q, 0)).gain >= 0.0) { discard; }
  return textureLoad(prior, q, 0);
}`;

export const through = (n: number) => `${COMMON}
${Array.from({ length: n }, (_, i) => `@group(0) @binding(${3 + i}) var s${i}: texture_2d<f32>;`).join('\n')}
@group(0) @binding(${3 + n}) var sz: texture_depth_2d;
${outs(n)}
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  if (any_(p.xy, textureLoad(kept, q, 0)).gain < 0.0) { discard; }
  return O(textureLoad(s0, q, 0), ${rest(n, (i) => `textureLoad(s${i}, q, 0)`)}textureLoad(sz, q, 0));
}`;

export const GAIN = `${COMMON}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let g = any_(p.xy, textureLoad(kept, vec2i(p.xy), 0)).gain;
  if (g < 0.0) { discard; }
  return vec4f(vec3f(g), 1.0);
}`;

export const COVER = `${COMMON}
@group(0) @binding(3) var mid: texture_depth_2d;
@group(0) @binding(4) var last: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  let open = select(0.0, 1.0, any_(p.xy, textureLoad(kept, q, 0)).gain >= 0.0);
  let both = select(0.0, 1.0, textureLoad(last, q, 0) < textureLoad(mid, q, 0));
  return vec4f(select(open, 1.0 - open, u.proj.w > 0.5), both, 0.0, 1.0);
}`;

export const FADE =   `${FULL}
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(src, vec2i(p.xy), 0).rgb, 1.0); }
`;
