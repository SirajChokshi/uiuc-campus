// Shaders of r-taa: one resolve pass, and specular anti-aliasing for the surface hook.

/** Rigid bodies whose own motion is known: the player's car first, then nearby vehicles. */
export const BODIES = 12;
/** vec4s per body and before the first body. */
export const BODY = 8, HEAD = 8;

const BLOCK = /* wgsl */`
struct RtaaBody {
  x: vec4f, y: vec4f, z: vec4f,  // view space -> the body's box, centred
  ext: vec4f,                    // half extents, w bounding radius squared
  c: vec4f,                      // centre in view space
  px: vec4f, py: vec4f, pw: vec4f, // view space now -> clip x, y, w of the last frame
};
struct RtaaU {
  toPrev: mat4x4f,   // view space now -> clip space of the last frame
  proj: vec4f,       // p00, p11, p22, p32
  size: vec4f,       // w, h, 1/w, 1/h
  jit: vec4f,        // xy shift of the image in pixels, z 1 on reset, w number of bodies
  opt: vec4f,        // x 1 with the detail boost, y weight of this frame's samples, z 1 with per-surface tuning
  body: array<RtaaBody, ${BODIES}>,
};
`;

/** `lean` reads history with three taps instead of five, takes depth from one texel and drops the boost. */
export const resolveWGSL = (GBUF, lean = false, mv = false) => GBUF + BLOCK + /* wgsl */`
@group(0) @binding(0) var<uniform> rtaaU: RtaaU;
@group(0) @binding(1) var<storage, read> rtaaEx: vec4f;
@group(0) @binding(2) var rtaaCur: texture_2d<f32>;
@group(0) @binding(3) var rtaaHist: texture_2d<f32>;
@group(0) @binding(4) var rtaaDepth: texture_depth_2d;
@group(0) @binding(5) var rtaaGbuf: texture_2d<f32>;
@group(0) @binding(6) var rtaaLin: sampler;
${lean ? '' : '@group(0) @binding(7) var rtaaNear: sampler;\n'}${mv ? '@group(0) @binding(8) var rtaaMove: texture_2d<f32>;\n' : ''}
// Frames of history kept at rest, and in motion over fine texture and over strong edges.
const RTAA_STILL = 14.0; const RTAA_FINE = 2.5; const RTAA_EDGE = 4.5;
// The same for foliage, where longer history only blurs, for road, which barely aliases, for distant scenery
// and for movers followed by motion vectors.
const RTAA_LEAF = vec2f(2.5, 3.5); const RTAA_ROAD = vec2f(2.2, 3.5); const RTAA_FAR = vec2f(2.2, 3.0);
${mv ? 'const RTAA_MOVER = vec2f(2.0, 3.5);' : ''}
// Width of the clipping box in deviations, at rest and in motion.
const RTAA_WIDE = 1.35; const RTAA_TIGHT = 1.0;
// Detail given back to moving pixels in the output, making up for resampling.
const RTAA_BOOST = 0.25;
// On built surfaces in motion, share of that boost kept and share of the current sample's own detail added.
const RTAA_KEEP = 0.4; const RTAA_FRESH = 0.2;
const RTAA_WORLD = 0u; const RTAA_BODY = 1u; const RTAA_LOST = 2u;

// One image serves as output and history. Its colour includes the boost, and its alpha records that boost so the
// next frame can take it out again: sign for bodies, exponent for frames gathered, mantissa for the boost.
// Every value is exact in half floats.
const RTAA_STEP = 0.25 / 511.0;
const RTAA_GONE = -32768.0;
fn rtaaPack(cls: u32, n: f32, q: f32) -> f32 {
  if (cls == RTAA_LOST) { return RTAA_GONE; }
  let level = select(floor(n) + 12.0, round((n - 1.0) * 4.0), n < 5.0);
  return bitcast<f32>((cls << 31u) | ((u32(level) + 114u) << 23u) | (u32(q + 512.0) << 13u));
}
fn rtaaAge(b: vec4u) -> vec4f {
  let l = vec4f((b >> vec4u(23u)) & vec4u(255u)) - 114.0;
  return select(l - 12.0, l * 0.25 + 1.0, l < vec4f(16.5));
}
fn rtaaLift(b: vec4u) -> vec4f { return (vec4f((b >> vec4u(13u)) & vec4u(1023u)) - 512.0) * RTAA_STEP; }

fn rtaaLum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
fn rtaaSafe(c: vec3f) -> vec3f {
  let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(2e4));
}
// Blending happens in a compressed range, so single bright samples do not flicker.
fn rtaaIn(c: vec3f, g: f32) -> vec3f {
  let x = c * g; let t = x / (1.0 + rtaaLum(x));
  return vec3f(rtaaLum(t), 0.5 * t.r - 0.5 * t.b, -0.25 * t.r + 0.5 * t.g - 0.25 * t.b);
}
fn rtaaOut(c: vec3f, g: f32) -> vec3f {
  let t = max(vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z), vec3f(0.0));
  return min(t / (max(1.0 - rtaaLum(t), 2e-3) * g), vec3f(2e4));
}
fn rtaaAt(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(rtaaU.size.xy) - 1); }
fn rtaaTap(p: vec2i, g: f32) -> vec3f { return rtaaIn(rtaaSafe(textureLoad(rtaaCur, rtaaAt(p), 0).rgb), g); }
fn rtaaLinZ(z: f32) -> f32 { return rtaaU.proj.w / (z + rtaaU.proj.z); }
fn rtaaK(o: vec2f) -> f32 { return exp2(-4.5 * dot(o, o)); }
fn rtaaFamily(p: vec2i) -> u32 {
  let g = uGbuf(textureLoad(rtaaGbuf, rtaaAt(p), 0), vec4f(0.0), vec4f(0.0));
  return select(255u, g.family, g.ok);
}
/** People and vehicles: families 6 and 7, and 80-95 of the cars plugin. Every other family is scenery. */
fn rtaaMover(f: u32) -> bool { return f == 6u || f == 7u || (f >= 80u && f <= 95u); }
fn rtaaLeafy(f: u32) -> bool { return f == 3u || (f >= 128u && f <= 143u); }
fn rtaaPaved(f: u32) -> bool { return f == 2u || (f >= 16u && f <= 19u) || f == 174u || f == 175u; }

struct RtaaPast { c: vec3f, around: vec3f, gain: f32 };
fn rtaaH(uv: vec2f) -> vec3f { return textureSampleLevel(rtaaHist, rtaaLin, uv, 0.0).rgb; }
/** History through a cubic kernel sharper than Catmull-Rom, in ${lean ? 'three' : 'five'} bilinear taps. */
fn rtaaPast(uv: vec2f) -> RtaaPast {
  let s = uv * rtaaU.size.xy; let t = floor(s - 0.5) + 0.5; let f = s - t;
  let c = 0.85; let f2 = f * f; let f3 = f2 * f;
  let w0 = c * (-f + 2.0 * f2 - f3); let w1 = 1.0 + (c - 3.0) * f2 + (2.0 - c) * f3;
  let w2 = c * f + (3.0 - 2.0 * c) * f2 + (c - 2.0) * f3; let w3 = c * (f3 - f2);
  let w12 = w1 + w2; let inv = rtaaU.size.zw; let mid = w12.x * w12.y;
  let m = (t + w2 / w12) * inv;
${lean ? `  let low = f < vec2f(0.5);
  let o = select(t + 2.0, t - 1.0, low) * inv; let wo = select(w3, w0, low) * w12.yx;
  let hx = rtaaH(vec2f(o.x, m.y)); let hy = rtaaH(vec2f(m.x, o.y));
  let r = rtaaH(m) * mid + hx * wo.x + hy * wo.y;
  let sum = mid + wo.x + wo.y; let around = (hx + hy) * 0.5;` : `  let a = (t - 1.0) * inv; let b = (t + 2.0) * inv;
  let hn = rtaaH(vec2f(m.x, a.y)); let hw = rtaaH(vec2f(a.x, m.y)); let he = rtaaH(vec2f(b.x, m.y)); let hs = rtaaH(vec2f(m.x, b.y));
  let r = hn * (w12.x * w0.y) + hw * (w0.x * w12.y) + rtaaH(m) * mid + he * (w3.x * w12.y) + hs * (w12.x * w3.y);
  let sum = w12.x * (w0.y + w12.y + w3.y) + (w0.x + w3.x) * w12.y; let around = (hn + hw + he + hs) * 0.25;`}
  return RtaaPast(max(r / sum, vec3f(0.0)), around, mid / sum);
}

@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let g = exp2(select(0.5, clamp(rtaaEx.x, -3.0, 4.0), rtaaEx.w > 0.5));
  let jit = rtaaU.jit.xy;

${lean ? `  let lin = rtaaLinZ(textureLoad(rtaaDepth, p, 0)); let zo = vec2i(0);
` : `  // Across a silhouette the nearer surface decides how the pixel moved. Two gathers cover seven texels.
  let za = textureGather(rtaaDepth, rtaaNear, vec2f(p) * rtaaU.size.zw);
  let zb = textureGather(rtaaDepth, rtaaNear, vec2f(p + 1) * rtaaU.size.zw);
  let z0 = za.y; var z = z0; var zo = vec2i(0);
  if (za.w < z) { z = za.w; zo = vec2i(-1, -1); }
  if (za.z < z) { z = za.z; zo = vec2i(0, -1); }
  if (za.x < z) { z = za.x; zo = vec2i(-1, 0); }
  if (zb.z < z) { z = zb.z; zo = vec2i(1, 0); }
  if (zb.x < z) { z = zb.x; zo = vec2i(0, 1); }
  if (zb.y < z) { z = zb.y; zo = vec2i(1, 1); }
  let l0 = rtaaLinZ(z0); var lin = rtaaLinZ(z);
  if (l0 - lin < l0 * 0.03) { lin = l0; zo = vec2i(0); }
`}  let zp = p + zo;

  let at = (vec2f(zp) + 0.5 - jit) * rtaaU.size.zw;
  let ndc = at * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let vp = vec4f(ndc / rtaaU.proj.xy * lin, -lin, 1.0);

${mv ? `  var cls = RTAA_WORLD;
  var vel = vec2f(0.0); var seen = true;
  let fam = rtaaFamily(zp);
  let mover = rtaaMover(fam);
  // x above 2 marks no vector (8) or no valid past (4).
  let flow = textureLoad(rtaaMove, rtaaAt(zp), 0).xy;
  if (flow.x <= 2.0) {
    vel = flow;
    if (mover) { cls = RTAA_BODY; }
  } else if (mover || flow.x < 6.0) {
    cls = RTAA_LOST;
  } else {
    let prev = (rtaaU.toPrev * vp).xyw;
    vel = prev.xy / max(prev.z, 1e-5) * vec2f(0.5, -0.5) + 0.5 - at;
    seen = prev.z > 0.0;
  }
` : `  var cls = RTAA_WORLD;
  var prev = (rtaaU.toPrev * vp).xyw;
  let fam = rtaaFamily(zp);
  if (rtaaMover(fam)) {
    cls = RTAA_LOST;
    let n = i32(rtaaU.jit.w);
    for (var k = 0; k < n; k++) {
      let r = vp.xyz - rtaaU.body[k].c.xyz;
      if (dot(r, r) > rtaaU.body[k].ext.w) { continue; }
      let l = vec3f(dot(rtaaU.body[k].x, vp), dot(rtaaU.body[k].y, vp), dot(rtaaU.body[k].z, vp));
      if (all(abs(l) < rtaaU.body[k].ext.xyz)) {
        cls = RTAA_BODY;
        prev = vec3f(dot(rtaaU.body[k].px, vp), dot(rtaaU.body[k].py, vp), dot(rtaaU.body[k].pw, vp));
        break;
      }
    }
  }

  let vel = prev.xy / max(prev.z, 1e-5) * vec2f(0.5, -0.5) + 0.5 - at;
  let seen = prev.z > 0.0;
`}  let uv = i.uv + vel;

  var keep = cls != RTAA_LOST && rtaaU.jit.z < 0.5 && seen && all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  var age = 0.0; var back = 0.0;
  if (keep) {
    let m = textureGather(3, rtaaHist, rtaaLin, uv);
    let b = bitcast<vec4u>(m);
    let body = m < vec4f(0.0);
    // What a mover covered last frame is not the history of the world behind it.
    if (cls == RTAA_WORLD) { keep = !any(body); }
    else { keep = any(body) && !any(m < vec4f(RTAA_GONE * 0.75)); }
    let ages = rtaaAge(b);
    age = max(max(ages.x, ages.y), max(ages.z, ages.w));
    let lf = rtaaLift(b); let fr = fract(uv * rtaaU.size.xy - 0.5);
    back = mix(mix(lf.w, lf.z, fr.x), mix(lf.x, lf.y, fr.x), fr.y);
  }

  let c = rtaaTap(p, g);
  let e = rtaaTap(p + vec2i(1, 0), g); let w = rtaaTap(p + vec2i(-1, 0), g);
  let s = rtaaTap(p + vec2i(0, 1), g); let u = rtaaTap(p + vec2i(0, -1), g);

  if (!keep) {
    // Each sample shows the point its offset minus the jitter away from this pixel.
    let kc = rtaaK(-jit);
    let k = vec4f(rtaaK(vec2f(1.0, 0.0) - jit), rtaaK(vec2f(-1.0, 0.0) - jit), rtaaK(vec2f(0.0, 1.0) - jit), rtaaK(vec2f(0.0, -1.0) - jit));
    let soft = (c * kc + e * k.x + w * k.y + s * k.z + u * k.w) / (kc + dot(k, vec4f(1.0)));
    return vec4f(rtaaOut(soft, g), rtaaPack(cls, 1.0, 0.0));
  }

  let mean = (c + e + w + s + u) * 0.2;
  let dev = sqrt(max((c * c + e * e + w * w + s * s + u * u) * 0.2 - mean * mean, vec3f(0.0)));
  let lo = min(c, min(min(e, w), min(s, u))); let hi = max(c, max(max(e, w), max(s, u)));

  // History blurs whenever it is read between texels, however slowly the pixel moves.
  let px = vel * rtaaU.size.xy;
  let off = abs(fract(px + 0.5) - 0.5);
  let moving = max(saturate(length(px) / 1.5), saturate(max(off.x, off.y) * 4.0));
  var past: RtaaPast;
  if (moving > 0.0) { past = rtaaPast(uv); } else { let v = rtaaH(uv); past = RtaaPast(v, v, 1.0); }
  var h = rtaaIn(past.c, g);
  h.x -= back * past.gain;
  let edge = saturate(dev.x * 9.0);
  var gam = mix(RTAA_WIDE, RTAA_TIGHT, moving);
  var most = mix(RTAA_FINE, RTAA_EDGE, edge);
  if (rtaaU.opt.z > 0.5 && cls == RTAA_WORLD) {
    if (rtaaLeafy(fam)) {
      most = mix(RTAA_LEAF.x, RTAA_LEAF.y, edge);
    } else {
      if (rtaaPaved(fam)) { most = mix(RTAA_ROAD.x, RTAA_ROAD.y, edge); }
      let far = smoothstep(40.0, 120.0, lin);
      gam = mix(gam, max(gam, 1.5), far); most = mix(most, mix(RTAA_FAR.x, RTAA_FAR.y, edge), far);
    }
  }${mv ? ' else if (rtaaU.opt.z > 0.5) { most = mix(RTAA_MOVER.x, RTAA_MOVER.y, edge); }' : ''}
  let ext = dev * gam;
  let hc = clamp(h, max(lo, mean - ext), min(hi, mean + ext));
  let n = min(age + 1.0, mix(RTAA_STILL, most, moving));
  // In motion, frames whose sample fell near the pixel's centre count for more.
  let a = saturate(mix(1.0, rtaaU.opt.y, moving) / max(n, 1.0));
  let res = mix(hc, c, a);
${lean ? '  let q = 0.0;' : `  // Mostly from the history, which adds no shimmer of the current sample.
  var q = 0.0;
  if (moving > 0.0 && rtaaU.opt.x > 0.5) {
    var detail = (hc.x - rtaaIn(past.around, g).x) * RTAA_BOOST * moving * (1.0 - a) * (1.0 - 0.7 * edge);
    if (rtaaLeafy(fam)) { detail *= 0.8; }
    else if (cls == RTAA_WORLD && !rtaaPaved(fam) && rtaaU.opt.z > 0.5) {
      // Brick, signs and railings: lean on the current sample's fine texture, sparing flat areas and hard edges.
      let fine = smoothstep(0.003, 0.012, dev.x) * (1.0 - 0.4 * edge);
      detail = detail * RTAA_KEEP + (c.x - mean.x) * RTAA_FRESH * moving * fine;
    }
    q = clamp(round(clamp(detail, -0.5 * dev.x, 0.5 * dev.x) / RTAA_STEP), -511.0, 511.0);
  }`}
  return vec4f(rtaaOut(vec3f(res.x + q * RTAA_STEP, res.yz), g), rtaaPack(cls, n, q));
}
`;

/** Hands on a copy where a later stage might draw into the history. */
export const COPY = /* wgsl */`
@group(0) @binding(0) var rtaaSrc: texture_2d<f32>;
@fragment fn fs(i: FsIn) -> @location(0) vec4f { return vec4f(textureLoad(rtaaSrc, vec2i(i.pos.xy), 0).rgb, 1.0); }
`;

/** Geometric specular anti-aliasing (Tokuyoshi and Kaplanyan): widen the lobe where normals turn fast across a pixel. */
export const specWGSL = (on) => /* wgsl */`
fn rtaaSpec(s: Surf) -> Surf {
  let fam = s.family & 255u;
  // Families of other plugins look after their own highlights.
  if (fam > 7u || fam == 3u) { return s; }
  let n = normalize(s.n);
  let du = dpdx(n); let dv = dpdy(n);
  if (s.rough >= 0.6 || !${on}) { return s; }
  let kern = min(0.25 * (dot(du, du) + dot(dv, dv)), 0.1);
  var o = s;
  let r = max(s.rough, 0.045); let a = r * r;
  o.rough = max(s.rough, sqrt(sqrt(min(a * a + kern, 1.0))));
  return o;
}
`;
