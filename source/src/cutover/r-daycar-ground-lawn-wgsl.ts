

export const PRESSED = 6;
export const PRESS_ROWS = 5;
export const PRESS_PAD = 0.4;
export const PRESS_HEAD = 12;

const BLADE =   `
fn lawnCheck(h: vec3u, px: vec2u, t: u32) -> u32 {
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (px.x * 0x27d4eb2fu + px.y * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return x & 3u;
}
fn lawnTurf(c: vec3f, q: vec2i) -> bool {
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  let h = vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u);
  let t = w & 1023u;
  return (t >> 6u) == 2u && (w >> 10u) == lawnCheck(h, vec2u(q), t);
}
fn lawnFoliage(g: vec4f) -> bool { return u32(round(g.a * 255.0)) == 4u; }
`;

export const PRESS =   `${BLADE}
struct LawnF { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
struct LawnP {
  toEye: mat4x4f, toClip: mat4x4f,
  size: vec4f,    // w, h, 1/w, 1/h
  k: vec4f,       // people, p22, p32, 0
  lo: vec4f, hi: vec4f,   // pixels around every person
  f: array<LawnF, ${PRESSED}>,
};
const LAWN_TALL = 0.16;
fn lawnAt(P: mat4x4f, size: vec4f, p: vec2f, d: f32) -> vec3f {
  let h = P * vec4f(p * size.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  return h.xyz / h.w;
}
fn lawnSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let e = b - a; let t = clamp(dot(p - a, e) / max(dot(e, e), 1e-5), 0.0, 1.0);
  return length(p - a - e * t);
}
fn lawnSole(p: vec2f, a: vec2f, b: vec2f, half: f32) -> f32 {
  let e = normalize(b - a + vec2f(1e-5, 0.0)) * half * 0.8;
  return max(lawnSeg(p, a + e, b - e) - half, 0.0);
}
/** How far the blades of person i give way at a blade point w: 1 right at a sole, 0 away from it. */
fn lawnYield(F: LawnF, w: vec3f) -> f32 {
  let up = w.y - F.a.y;
  if (up > LAWN_TALL || up < -0.08) { return 0.0; }
  let V = -normalize(w);
  if (V.y < 0.03) { return 0.0; }
  // Blades just in front of a shoe cover it too, so follow the view ray a little way down.
  let run = min(max(up, 0.0) / max(V.y, 0.08), 0.25);
  let m = w.xz - V.xz * run * 0.5; let e = w.xz - V.xz * run;
  let l = min(lawnSole(w.xz, F.b.xy, F.b.zw, F.a.w), min(lawnSole(m, F.b.xy, F.b.zw, F.a.w), lawnSole(e, F.b.xy, F.b.zw, F.a.w)));
  let r = min(lawnSole(w.xz, F.c.xy, F.c.zw, F.a.w), min(lawnSole(m, F.c.xy, F.c.zw, F.a.w), lawnSole(e, F.c.xy, F.c.zw, F.a.w)));
  let kl = (1.0 - smoothstep(0.02, 0.09, l)) * (1.0 - smoothstep(0.08, 0.2, F.d.x));
  let kr = (1.0 - smoothstep(0.02, 0.09, r)) * (1.0 - smoothstep(0.08, 0.2, F.d.y));
  return max(kl, kr) * (1.0 - smoothstep(0.12, LAWN_TALL, up));
}
/** Depth of a blade pressed down by person i, or 0 where it stands as it was. */
fn lawnDepth(F: LawnF, w: vec3f, d: f32, toClip: mat4x4f) -> f32 {
  let k = lawnYield(F, w);
  if (k <= 0.0) { return 0.0; }
  let V = -normalize(w);
  let floorY = F.a.y - 0.025;
  let run = min(max(w.y - floorY, 0.0) / max(V.y, 0.08), 0.45) * k;
  let c = toClip * vec4f(w - V * run, 1.0);
  let z = c.z / c.w;
  return select(0.0, min(z, 1.0), z > d + 3e-6);
}
fn lawnIn(p: vec2f, e: vec4f) -> bool { return all(p >= e.xy) && all(p <= e.zw); }
fn lawnBox(v: u32, F: LawnF, toClip: mat4x4f) -> vec4f {
  var idx = array<u32, 36>(0u,2u,1u, 1u,2u,3u, 4u,5u,6u, 5u,7u,6u, 0u,1u,4u, 1u,5u,4u, 2u,6u,3u, 3u,7u,5u, 0u,4u,2u, 2u,4u,6u, 1u,3u,5u, 3u,7u,5u);
  let c = idx[v]; let f = vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u));
  let lo = min(min(F.b.xy, F.b.zw), min(F.c.xy, F.c.zw)) - ${PRESS_PAD.toFixed(2)};
  let hi = max(max(F.b.xy, F.b.zw), max(F.c.xy, F.c.zw)) + ${PRESS_PAD.toFixed(2)};
  return toClip * vec4f(mix(lo.x, hi.x, f.x), F.a.y + mix(-0.1, LAWN_TALL, f.y), mix(lo.y, hi.y, f.z), 1.0);
}
`;

export const LAWN =   `${PRESS}
fn lawnBlade(q: vec2i) -> bool {
  if (!lawnFoliage(textureLoad(daycarG, q, 0))) { return false; }
  return lawnTurf(textureLoad(daycarRaw, q, 0).rgb, q);
}
/** Whether a mover stands in pixel q, in front of the scenery or of pressed blades. */
fn lawnMover(q: vec2i, d: f32, d0: f32) -> bool {
  if (d < d0) { return true; }
  if (d < d0 + 1e-6 || daycarP.k.x < 0.5) { return false; }
  return textureLoad(lawnM, q, 0).r > 0.5;
}
/** Height of the lawn under a blade point w. */
fn lawnFloor(q: vec2i, w: vec3f) -> f32 {
  var best = 1e6; var y = w.y - 0.03;
  for (var i = i32(daycarK.lawn.z); i < min(i32(daycarK.lawn.y), i32(daycarK.lawn.z) + 4); i++) {
    let o = -vec3f(daycarS[i].a.w, daycarS[i].b.w, daycarS[i].c.w);
    let up = w.y - o.y;
    let r = length(w.xz - o.xz);
    if (r < 5.0 && r < best && up > -0.12 && up < 0.25) { best = r; y = o.y; }
  }
  if (best < 1.5) { return min(y, w.y); }
  // Farther off the lawn may slope, so read it between the blades.
  let n = vec2i(daycarK.size.xy) - 1;
  let px = clamp(0.05 / max(length(w) * shU.eye.w, 1e-4), 1.5, 12.0);
  var taps = array<vec2f, 3>(vec2f(0.0, 1.0), vec2f(1.2, 0.5), vec2f(-1.2, 0.5));
  for (var i = 0; i < 3; i++) {
    let t = clamp(q + vec2i(round(taps[i] * px)), vec2i(0), n);
    if (lawnFoliage(textureLoad(daycarG, t, 0))) { continue; }
    let h = daycarAt(vec2f(t) + 0.5, textureLoad(daycarZ0, t, 0)).y;
    if (h < w.y + 0.02 && h > w.y - LAWN_TALL && lawnTurf(textureLoad(daycarRaw, t, 0).rgb, t)) { return min(h, w.y); }
  }
  return min(y, w.y);
}
/** Where the view ray through a blade point meets the lawn. */
fn lawnSeat(q: vec2i, w: vec3f) -> vec3f {
  let V = -normalize(w);
  let up = clamp(w.y - lawnFloor(q, w), 0.0, LAWN_TALL);
  return w - V * min(up / max(V.y, 0.08), 0.5);
}
/** The same on the lawn under one person. */
fn lawnSeatOn(w: vec3f, floorY: f32) -> vec3f {
  let V = -normalize(w);
  let up = clamp(w.y - floorY, 0.0, LAWN_TALL);
  return w - V * min(up / max(V.y, 0.08), 0.5);
}
`;

const PRESS_V =   `
struct LawnV { @builtin(position) p: vec4f, @location(0) @interpolate(flat) i: u32 };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> LawnV {
  return LawnV(lawnBox(v, lawnP.f[i], lawnP.toClip), i);
}
`;

export const pressCode =   `${PRESS}
@group(0) @binding(0) var<uniform> lawnP: LawnP;
@group(0) @binding(1) var lawnRaw: texture_2d<f32>;
@group(0) @binding(2) var lawnZ0: texture_depth_2d;
@group(0) @binding(3) var lawnG: texture_2d<f32>;
${PRESS_V}
@fragment fn fs(v: LawnV) -> @builtin(frag_depth) f32 {
  let q = vec2i(v.p.xy);
  if (!lawnFoliage(textureLoad(lawnG, q, 0)) || !lawnTurf(textureLoad(lawnRaw, q, 0).rgb, q)) { discard; }
  let d0 = textureLoad(lawnZ0, q, 0);
  let z = lawnDepth(lawnP.f[v.i], lawnAt(lawnP.toEye, lawnP.size, v.p.xy, d0), d0, lawnP.toClip);
  if (z <= 0.0) { discard; }
  return z;
}`;

export const pressedCode =   `${PRESS}
@group(0) @binding(0) var<uniform> lawnP: LawnP;
@group(0) @binding(1) var lawnZ: texture_depth_2d;
@group(0) @binding(2) var lawnZ0: texture_depth_2d;
${PRESS_V}
@fragment fn fs(v: LawnV) -> @location(0) vec4f {
  let q = vec2i(v.p.xy);
  let d = textureLoad(lawnZ, q, 0); let d0 = textureLoad(lawnZ0, q, 0);
  // Only pressed blades lie behind the scenery.
  if (d < d0 + 1e-6) { discard; }
  let w = lawnAt(lawnP.toEye, lawnP.size, v.p.xy, d0);
  var z1 = lawnDepth(lawnP.f[v.i], w, d0, lawnP.toClip);
  for (var i = 0; i < i32(lawnP.k.x); i++) {
    if (u32(i) != v.i && lawnIn(v.p.xy, lawnP.f[i].e)) { z1 = max(z1, lawnDepth(lawnP.f[i], w, d0, lawnP.toClip)); }
  }
  if (d >= z1 - 1e-6) { discard; }
  return vec4f(1.0);
}`;

export const openedCode =   `${PRESS}
@group(0) @binding(0) var<uniform> lawnP: LawnP;
@group(0) @binding(1) var lawnM: texture_2d<f32>;
${PRESS_V}
@fragment fn fs(v: LawnV) -> @builtin(frag_depth) f32 {
  if (textureLoad(lawnM, vec2i(v.p.xy), 0).r < 0.5) { discard; }
  return 1.0;
}`;
