// Shaders of gc-sun: building the prefiltered cascade pyramid and reading it.
// A cell holds two caster layers, front and back: (coverage, coverage * depth) each. Depth is measured from a base
// near the receivers of the cascade, in units that keep half floats precise. Mip levels hold ever wider kernels.
import { fl } from '../shade-gpu.js';

export const LEVELS = 4;
/** Kernel radius in shadow texels of level 0; each level doubles it. */
export const R0 = 2.45;
/** Shadow texels per side of a block of the threshold map. */
export const BLOCK = 8;

const pen = (g, F) => g * F.angle + F.near * F.nearSpan * (1 - Math.exp(-g / F.nearSpan));
/** Widest penumbra radius in metres. */
export const reach = (c, texel, F, soft = 1) => Math.min(texel * F.reach[c === 0 ? 0 : 1], pen(40, F) + 40 * F.angle * (soft - 1));

const common = (size) => /* wgsl */`
fn gcsUnit(texel: f32) -> f32 { return max(1.0, texel * ${fl(size / 2 / 16)}); }
fn gcsBase(texel: f32, range: f32) -> f32 { return range - texel * ${fl(size / 2)} - 8.0; }
`;

export function buildWGSL(size) {
  const N = size / 2, NB = size / BLOCK;
  return /* wgsl */`
${common(size)}
// a: texel, range, window in blocks, separation.
struct BU { a: vec4f };
@group(0) @binding(0) var<uniform> U: BU;
@group(0) @binding(1) var src: texture_depth_2d;
@group(0) @binding(2) var near: sampler;
@group(0) @binding(3) var<storage, read_write> span: array<vec2f>;
@group(0) @binding(4) var<storage, read_write> cut: array<f32>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var prev: texture_2d<f32>;
@group(0) @binding(7) var lin: sampler;

fn four(p: vec2i) -> vec4f { return textureGather(src, near, (vec2f(p) + 1.0) / ${fl(size)}); }

@compute @workgroup_size(8, 8) fn blocks(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy) * ${BLOCK};
  var lo = 1.0; var hi = 0.0;
  for (var j = 0; j < ${BLOCK}; j += 2) { for (var i = 0; i < ${BLOCK}; i += 2) {
    let d = four(p + vec2i(i, j));
    let e = select(d, vec4f(0.0), d >= vec4f(1.0));
    lo = min(lo, min(min(d.x, d.y), min(d.z, d.w))); hi = max(hi, max(max(e.x, e.y), max(e.z, e.w)));
  } }
  span[g.y * ${NB}u + g.x] = vec2f(lo, hi) * U.a.y;
}

@compute @workgroup_size(8, 8) fn cuts(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let w = i32(U.a.z);
  var lo = 1e9; var hi = -1e9;
  for (var j = -w; j <= w; j++) { for (var i = -w; i <= w; i++) {
    let q = clamp(p + vec2i(i, j), vec2i(0), vec2i(${NB - 1}));
    let s = span[q.y * ${NB} + q.x]; lo = min(lo, s.x); hi = max(hi, s.y);
  } }
  cut[g.y * ${NB}u + g.x] = select(1e9, (lo + hi) * 0.5, hi - lo > U.a.w);
}

@compute @workgroup_size(8, 8) fn split(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy) * 2;
  let t = cut[(p.y / ${BLOCK}) * ${NB} + p.x / ${BLOCK}];
  let base = gcsBase(U.a.x, U.a.y); let inv = 1.0 / gcsUnit(U.a.x);
  var o = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let c = vec2i(k & 1, k >> 1);
    let d = four(clamp(p - 1 + c * 2, vec2i(0), vec2i(${size - 2})));
    // Gather order: (0,1) (1,1) (1,0) (0,0).
    let ix = select(vec4f(0.0, 1.0, 1.0, 0.0), vec4f(1.0, 0.0, 0.0, 1.0), c.x == 1);
    let iy = select(vec4f(1.0, 1.0, 0.0, 0.0), vec4f(0.0, 0.0, 1.0, 1.0), c.y == 1);
    let w = mix(vec4f(0.15), vec4f(0.35), ix) * mix(vec4f(0.15), vec4f(0.35), iy) * select(vec4f(1.0), vec4f(0.0), d >= vec4f(1.0));
    let z = d * U.a.y;
    let q = clamp((z - base) * inv, vec4f(-96.0), vec4f(48.0));
    let f = select(vec4f(0.0), w, z < vec4f(t)); let b = w - f;
    o += vec4f(dot(f, vec4f(1.0)), dot(f, q), dot(b, vec4f(1.0)), dot(b, q));
  }
  textureStore(dst, g.xy, o);
}

@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2f(textureDimensions(dst));
  if (any(vec2f(g.xy) >= n)) { return; }
  let uv = (vec2f(g.xy) + 0.5) / n; let e = 0.375 / n;
  textureStore(dst, g.xy, 0.25 * (textureSampleLevel(prev, lin, uv + e, 0.0) + textureSampleLevel(prev, lin, uv - e, 0.0)
    + textureSampleLevel(prev, lin, uv + vec2f(e.x, -e.y), 0.0) + textureSampleLevel(prev, lin, uv + vec2f(-e.x, e.y), 0.0)));
}
`;
}

/** Lookup for solid surfaces, in place of r-shadow's `shadeSurface`. Needs rshPen, rshTap and RshR. */
export function surfaceWGSL({ size, F }) {
  return /* wgsl */`
${common(size)}
fn gcsLod(rt: f32) -> f32 { return min(log2(max(rt, 0.5) * ${fl(1 / R0)}), ${fl(LEVELS - 1)}); }

/** Receiver with its plane, for the few taps taken at contact. */
fn gcsPlane(c: i32, A: vec4f, B: vec4f, f: vec3f, an: f32, uvM: vec2f, st: vec2f, z: f32, D: vec4f) -> RshR {
  let sl = vec2f(dot(A.xyz, f), dot(B.xyz, f)) / uvM / max(an, 0.02);
  return RshR(st, z, sl * min(1.0, 6.0 / max(length(sl), 1e-4)) / uvM, 1.0 / D.w, c, D.z * 3.0 + 0.02);
}
fn gcsNarrow(r: RshR, e: vec2f) -> f32 { let o = vec2f(0.58, 0.23) * e; return 0.5 * (rshTap(r, o) + rshTap(r, -o)); }
fn gcsCover(m: vec4f, q: f32, w: f32) -> f32 {
  let a = vec2f(m.x, m.z);
  return dot(a, saturate((q - vec2f(m.y, m.w) / max(a, vec2f(1e-4))) / w));
}

fn gcsSurface(c: i32, pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, lead: bool) -> f32 {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  // A cascade dropped for the night reads as open sky.
  if (dot(C.xyz, C.xyz) < 0.5) { return 1.0; }
  let texel = D.z;
  let ndl = -dot(nrm, C.xyz);
  let f = nrm * select(1.0, -1.0, ndl < 0.0);
  let an = abs(ndl); let slope = sqrt(saturate(1.0 - an * an));
  let tanT = min(slope / max(an, 0.02), 6.0);
  let p = pos - C.xyz * (texel * (0.35 + 0.45 * tanT) + 0.002) + f * (texel * (0.25 + 0.6 * slope));
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); let z = dot(C.xyz, p) + C.w;
  if (c >= ${F.soft}) { return textureSampleCompareLevel(shCsm, shCmp, st, c, z / D.w); }

  let lo = max(texel * ${fl(F.least)}, min(depth * shU.eye.w * 0.5, texel * 3.0));
  let hi = max(lo, min(texel * select(${fl(F.reach[1])}, ${fl(F.reach[0])}, c == 0), rshPen(40.0)));
  let unit = gcsUnit(texel); let iu = 1.0 / unit;
  let q = (z - gcsBase(texel, D.w)) * iu;
  let w = (texel * 1.5 + 0.01) * iu + 0.02;
  let top = max(round(gcsLod(hi / texel)), 0.0);
  let m = textureSampleLevel(gcsMap, shLin, st, c, top);
  let a = vec2f(m.x, m.z);
  let d = q - vec2f(m.y, m.w) / max(a, vec2f(1e-4));
  let o = a * saturate(d / w);
  let cover = o.x + o.y;
  // Within this band of a layer the receiver may lie among its casters, where one mean depth says too little.
  let band = (hi * tanT + texel * 4.0 + 0.05) * iu;
  let among = (a > vec2f(0.004)) & (abs(d) < vec2f(band * 2.0));
  if (!any(among) && (cover <= 0.005 || cover >= 0.995)) { return select(0.0, 1.0, cover < 0.5); }

  let gap = dot(o, min(d, vec2f(100.0))) / max(cover, 1e-4) * unit;
  let rt = clamp(rshPen(gap), lo, hi) / texel;
  let t = saturate((rt - 1.3) / 0.9);
  var v = 0.0;
  if (t > 0.0) { v = 1.0 - saturate(gcsCover(textureSampleLevel(gcsMap, shLin, st, c, max(gcsLod(rt), 0.0)), q, w)); }
  if (t < 1.0) {
    let uvM = vec2f(length(A.xyz), length(B.xyz));
    v = mix(gcsNarrow(gcsPlane(c, A, B, f, an, uvM, st, z, D), max(lo, texel) * uvM), v, t);
  }
  return v;
}
`;
}

/** Lookup in place of `shadeLeafKernel`. `angle` is the sun's angular radius as the composed filter has it. */
export function leafWGSL({ F, angle, K = { lo: '2.4', px: '0.5', pxMost: '3.0', least: '0.035', leastMost: '5.0', gap: '6.0', most: '4.0' } }) {
  return /* wgsl */`
fn gcsLeaf(c: i32, pos: vec3f, depth: f32, lead: bool) -> f32 {
  let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3]; let texel = D.z;
  if (dot(C.xyz, C.xyz) < 0.5) { return 1.0; }
  let t = shadeLeafAt(c, pos);
  if (c >= ${F.soft}) { return textureSampleCompareLevel(shCsm, shCmp, t.xy, c, t.z); }
  let lo = max(max(texel * ${K.lo}, min(depth * shU.eye.w * ${K.px}, texel * ${K.pxMost})), min(${K.least}, texel * ${K.leastMost}));
  let rad = clamp(${angle} * ${K.gap}, lo, max(lo, texel * ${K.most}));
  let unit = gcsUnit(texel);
  let q = (t.z * D.w - gcsBase(texel, D.w)) / unit;
  let w = (rad * 2.0 + 0.1) / unit;
  return 1.0 - saturate(gcsCover(textureSampleLevel(gcsMap, shLin, t.xy, c, max(gcsLod(rad / texel), 0.0)), q + w * 0.45, w));
}
`;
}
