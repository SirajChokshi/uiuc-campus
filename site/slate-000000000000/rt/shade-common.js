// Uniform block and helpers shared by the lighting shader and the screen passes.
import { NC } from './shade-csm.js';

/** vec4 fields of the shared uniform block, in order. */
const FIELDS = [
  ['view', 4], ['toWorld', 4],
  'eye',    // xyz eye, w metres per pixel at unit depth
  'sun',    // xyz toward the sun, w ground height
  'light',  // rgb sunlight, w 1 when shadows are on
  'amb',    // rgb mean sky radiance, w 1 when the side channel is written
  'size',   // w, h, 1/w, 1/h
  'proj',   // p00, p11, p22, p32
  'gi',     // x0, z0, 1/width, 1/depth in metres
  'giSize', // texels x, y, 1 when on, number of facade style rows
  'misc',   // x lighting repeats, y frame, z ao on, w ssr on
  'post',   // x dt, y snap, z exposure offset in stops, w debug view
  ['sh', 9],
  ['csm', NC * 4],
  ['cost', 8], // live cost switches of ultra plugins
  ['env', 24], // time of day and weather (ultra/r-env.js)
  ['peek', 148], // windows opened onto interiors (peek.js)
];
export const AT = {};
let n = 0;
const body = FIELDS.map((f) => { const [k, c] = Array.isArray(f) ? f : [f, 1]; AT[k] = n * 4; n += c; return `${k}: ${Array.isArray(f) ? (c === 4 && k !== 'csm' ? 'mat4x4f' : `array<vec4f, ${c}>`) : 'vec4f'}`; });
export const BLOCK = n * 4;

export const COMMON = /* wgsl */`
struct ShU { ${body.join(', ')} };
const SH_PI = 3.14159265;
fn shLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn shIgn(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn shBounce(v: f32, alb: vec3f) -> vec3f {
  let a = alb * 2.0404 - 0.3324; let b = alb * -4.7951 + 0.6417; let c = alb * 2.7552 + 0.6903;
  return max(vec3f(v), ((v * a + b) * v + c) * v);
}
fn shSpecOcc(ndv: f32, v: f32, r: f32) -> f32 { return saturate(pow(max(ndv + v, 1e-3), exp2(-16.0 * r - 1.0)) - 1.0 + v); }
fn shDfg(f0: vec3f, d: vec2f) -> vec3f {
  let s = f0 * d.x + d.y; let ems = 1.0 - (d.x + d.y); let avg = f0 + (1.0 - f0) * 0.047619;
  return s + s * avg / (1.0 - ems * avg) * ems;
}
`;

/**
 * The contract carries one colour per pixel, so what the screen passes need to know of a surface rides in the
 * lowest four mantissa bits of each half float (under 0.8% either way, dithered). Two check bits tell it apart
 * from colour that something else wrote or altered.
 *   matte:  0 | kind (3) | share of sunlight (6)
 *   glossy: 1 | roughness (3) | specular weight (4) | share of sunlight (2)
 */
export const TAG = /* wgsl */`
const SH_SOLID = 0u; const SH_LEAF = 1u; const SH_TURF = 2u; const SH_UNLIT = 3u;
fn shHalf(c: vec3f) -> vec3u {
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  return vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
}
fn shCheck(h: vec3u, px: vec2u, t: u32) -> u32 {
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (px.x * 0x27d4eb2fu + px.y * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return x & 3u;
}
fn shTag(c: vec3f, px: vec2f, t: u32) -> vec3f {
  let p = vec2u(px);
  // Round to the nearest step of 16 with a little dither, so smooth gradients do not band.
  var h = shHalf(clamp(c, vec3f(1e-3), vec3f(6e4)));
  let dith = u32(shIgn(px) * 15.99);
  h = min((h + dith) & vec3u(0x7ff0u), vec3u(0x7b00u));
  let w = t | (shCheck(h, p, t) << 10u);
  h |= vec3u(w & 15u, (w >> 4u) & 15u, w >> 8u);
  return vec3f(unpack2x16float(h.x | (h.y << 16u)), unpack2x16float(h.z).x);
}
struct ShTag { ok: bool, glossy: bool, kind: u32, sun: f32, rough: f32, spec: f32 };
fn shRead(c: vec3f, px: vec2i) -> ShTag {
  var o = ShTag(false, false, 0u, 0.0, 1.0, 0.0);
  let h = shHalf(c);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u);
  let t = w & 1023u;
  if ((w >> 10u) != shCheck(h, vec2u(px), t)) { return o; }
  o.ok = true;
  if ((t & 512u) != 0u) {
    o.glossy = true;
    o.rough = 0.05 + f32(t & 7u) * (0.57 / 7.0);
    let s = f32((t >> 3u) & 15u) / 15.0; o.spec = s * s;
    o.sun = f32((t >> 7u) & 3u) / 3.0;
  } else {
    o.sun = f32(t & 63u) / 63.0; o.kind = (t >> 6u) & 7u;
    if (o.kind > 3u) { o.ok = false; o.kind = 0u; }
  }
  return o;
}
`;
