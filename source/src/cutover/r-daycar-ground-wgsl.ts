import { LAWN } from './r-daycar-ground-lawn-wgsl.ts';


export const ROWS = 8;

const HEAD = (common: string, cascades: number) =>   `${common}
struct DaycarU {
  toEye: mat4x4f,   // clip to world axes around the eye
  toClip: mat4x4f,
  m0: mat4x4f, m1: mat4x4f,   // around the eye to (u, v, depth) of the movers' shadow maps
};
struct DaycarK {
  size: vec4f,   // w, h, 1/w, 1/h
  proj: vec4f,   // p22, p32, end of map 0, end of map 1
  gain: vec4f,   // x to engine, y cast strength, z 1 when tags hold all sunlight
  sun: vec4f,    // rgb sunlight share of each channel over that of luminance, w 1/map size
  map: vec4f,    // metres of depth per unit, metres per texel, of each map
  eye: vec4f,    // xyz eye, w strength of occlusion on movers
  tune: vec4f,   // x body, y tyres, z feet, w share of contact taken from sunlight
  lawn: vec4f,   // x 1 over the sunlight share blades keep, y shapes, z vehicles among them, w 1 with blades known
};
struct DaycarS { a: vec4f, b: vec4f, c: vec4f, ext: vec4f, k: vec4f, p: vec4f, q: vec4f, r: vec4f };
@group(0) @binding(0) var<uniform> daycarU: DaycarU;
@group(0) @binding(1) var<uniform> daycarK: DaycarK;
@group(0) @binding(2) var<uniform> shU: ShU;
@group(0) @binding(3) var daycarSrc: texture_2d<f32>;
@group(0) @binding(4) var daycarZ: texture_depth_2d;
@group(0) @binding(5) var daycarZ0: texture_depth_2d;
@group(0) @binding(6) var daycarRaw: texture_2d<f32>;
@group(0) @binding(7) var daycarMaps: texture_depth_2d_array;
@group(0) @binding(8) var daycarCmp: sampler_comparison;
@group(0) @binding(9) var daycarCsm: texture_depth_2d_array;
@group(0) @binding(10) var<storage, read> daycarS: array<DaycarS>;
@group(0) @binding(12) var daycarG: texture_2d<f32>;
@group(0) @binding(13) var<uniform> daycarP: LawnP;
@group(0) @binding(14) var lawnM: texture_2d<f32>;

fn daycarLin(d: f32) -> f32 { return daycarK.proj.y / (d + daycarK.proj.x); }
fn daycarAt(p: vec2f, d: f32) -> vec3f {
  let h = daycarU.toEye * vec4f(p * daycarK.size.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  return h.xyz / h.w;
}
fn daycarCheck(h: vec3u, px: vec2u, t: u32) -> u32 {
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (px.x * 0x27d4eb2fu + px.y * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return x & 3u;
}
/** Sunlight past the scenery at world point w, from the first cascade that holds it. */
fn daycarOpen(w: vec3f) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  for (var c = 0; c < ${cascades}; c++) {
    let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1];
    let st = vec2f(dot(A.xyz, w) + A.w, dot(B.xyz, w) + B.w);
    if (all(st > vec2f(0.01)) && all(st < vec2f(0.99))) {
      let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
      return textureSampleCompareLevel(daycarCsm, daycarCmp, st, c, (dot(C.xyz, w + vec3f(0.0, 0.15, 0.0)) + C.w - D.z * 4.0) / D.w);
    }
  }
  return 1.0;
}
/** Share of sunlight in the scenery pixel from its tag: -1 where nothing may be shaded, -2 without a tag. */
fn daycarTag(q: vec2i) -> f32 {
  let c = textureLoad(daycarRaw, q, 0).rgb;
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  let h = vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u);
  let t = w & 1023u;
  if ((w >> 10u) != daycarCheck(h, vec2u(q), t)) { return -2.0; }
  if ((t & 512u) != 0u) { return f32((t >> 7u) & 3u) / 3.0; }
  let kind = (t >> 6u) & 7u;
  if (kind == 3u) { return -1.0; }
  if (kind > 3u) { return -2.0; }
  let s = f32(t & 63u) / 63.0;
  // Leaves take a gentler shadow.
  if (kind == 1u) { return s * 0.6; }
  // Blades keep less of it for the scenery's contact shadows. A mover's shadow takes it all, as on the lawn.
  if (kind == 2u && daycarK.lawn.w > 0.5 && lawnFoliage(textureLoad(daycarG, q, 0))) { return min(s * daycarK.lawn.x, 1.0); }
  // Tags that leave out the sun's specular part read about two thirds of the truth.
  if (daycarK.gain.z < 0.5 && kind == 0u) { return s * 1.9 / (1.0 + s * 0.9); }
  return s;
}
${LAWN}
/** Without a tag: the share open level ground would have there. */
fn daycarGuess(p: vec3f) -> f32 {
  let e = shLum(shU.light.rgb) * saturate(shU.sun.y) * daycarOpen(p + daycarK.eye.xyz);
  return e / (e + shLum(shU.amb.rgb) * 2.6);
}
/** Deepens movers' shadows a little where open ground gets much sky light and they would read pale.
 * Shadows that are already deep, and ground only partly in sun, stay as they are. */
fn daycarFirm(s: f32) -> f32 {
  let left = 1.0 - s;
  let e = max(left - 0.2, 0.0);
  return s + 0.09 * e * e / (e * e + 0.01) * (1.0 - smoothstep(0.35, 0.8, left));
}
/** What is left of a pixel's light when \`cut\` of its sunlight \`s\` is blocked. */
fn daycarKeep(s: f32, cut: f32) -> vec3f {
  return max(vec3f(1.0) - min(daycarFirm(s) * daycarK.sun.rgb, vec3f(0.97)) * cut, vec3f(0.03));
}
`;

const CAST = (low: boolean) =>   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
fn daycarTap(st: vec2f, i: i32, d: f32) -> f32 { return textureSampleCompareLevel(daycarMaps, daycarCmp, st, i, d); }
/** Sunlight past the movers. The penumbra widens with the distance from the caster. */
fn daycarLit(m: mat4x4f, p: vec3f, i: i32, span: f32, texel: f32, px: vec2f) -> f32 {
  let q = (m * vec4f(p, 1.0)).xyz;
  if (any(q.xy <= vec2f(0.002)) || any(q.xy >= vec2f(0.998))) { return 1.0; }
  let o = daycarK.sun.w;
  let d = q.z - (texel * 0.7 + 0.004) / span;
  ${low ? 'return 0.5 * (daycarTap(q.xy + vec2f(0.6, 0.3) * o, i, d) + daycarTap(q.xy - vec2f(0.6, 0.3) * o, i, d));' : `
  // Two taps settle the many pixels clear of every caster or deep inside one shadow.
  let g = vec2f(1.3, 0.65) * o;
  let v0 = daycarTap(q.xy + g, i, d) + daycarTap(q.xy - g, i, d);
  if (v0 == 2.0 || v0 == 0.0) { return v0 * 0.5; }
  // On the edge the penumbra widens with the distance from the caster.
  let n = vec2f(textureDimensions(daycarMaps));
  var gap = 0.0;
  for (var j = 0; j < 2; j++) { gap = max(gap, d - textureLoad(daycarMaps, vec2i(clamp((q.xy + g * (1.0 - 2.0 * f32(j))) * n, vec2f(0.0), n - 1.0)), i, 0)); }
  let r = clamp(gap * span * 0.008 / texel, 0.7, 1.8) * o;
  let a = fract(52.9829189 * fract(dot(px, vec2f(0.06711056, 0.00583715)))) * 6.2831853;
  let rot = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
  var k = array<vec2f, 6>(vec2f(1.0, 0.0), vec2f(-0.5, 0.87), vec2f(-0.5, -0.87), vec2f(0.45, 0.3), vec2f(-0.45, 0.25), vec2f(0.05, -0.5));
  var v = 0.0;
  for (var j = 0; j < 6; j++) { v += daycarTap(q.xy + rot * k[j] * r, i, d); }
  return v / 6.0;`}
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  var c = clamp(textureLoad(daycarSrc, q, 0).rgb * daycarK.gain.x, vec3f(0.0), vec3f(6e4));
  if (daycarK.gain.y <= 0.0) { return vec4f(c, 1.0); }
  var s = daycarTag(q);
  if (s <= 0.0 && s > -1.5) { return vec4f(c, 1.0); }
  let d = textureLoad(daycarZ, q, 0);
  let lin = daycarLin(d);
  let d0 = textureLoad(daycarZ0, q, 0);
  if (lin >= daycarK.proj.w || lawnMover(q, d, d0)) { return vec4f(c, 1.0); }
  var w = daycarAt(p.xy, d0);
  if (daycarK.lawn.w > 0.5 && lawnBlade(q)) { w = lawnSeat(q, w); }
  var v = 1.0;
  if (lin < daycarK.proj.z) { v = daycarLit(daycarU.m0, w, 0, daycarK.map.x, daycarK.map.y, p.xy); }
  else { v = daycarLit(daycarU.m1, w, 1, daycarK.map.z, daycarK.map.w, p.xy); }
  if (v >= 1.0) { return vec4f(c, 1.0); }
  if (s < -1.5) { s = daycarGuess(w); }
  v = mix(v, 1.0, smoothstep(daycarK.proj.w * 0.8, daycarK.proj.w, lin));
  return vec4f(c * daycarKeep(s, (1.0 - v) * daycarK.gain.y), 1.0);
}`;

const SHAPES = (low: boolean) =>   `
struct DaycarV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) i: u32 };
@vertex fn vsBox(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> DaycarV {
  var idx = array<u32, 36>(0u,2u,1u, 1u,2u,3u, 4u,5u,6u, 5u,7u,6u, 0u,1u,4u, 1u,5u,4u, 2u,6u,3u, 3u,6u,7u, 0u,4u,2u, 2u,4u,6u, 1u,3u,5u, 3u,7u,5u);
  let S = daycarS[i];
  let c = idx[v]; let f = vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u));
  let mid = select(S.ext.w, 0.0, S.k.x > 1.5);
  let l = mix(vec3f(-S.ext.x, -0.4, mid - S.ext.y), vec3f(S.ext.x, S.ext.z, mid + S.ext.y), f) - vec3f(S.a.w, S.b.w, S.c.w);
  return DaycarV(daycarU.toClip * vec4f(S.a.xyz * l.x + S.b.xyz * l.y + S.c.xyz * l.z, 1.0), i);
}
fn daycarSeg(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let e = b - a; let t = saturate(dot(p - a, e) / max(dot(e, e), 1e-5));
  return vec2f(length(p - a - e * t), t);
}
fn daycarBox(p: vec2f, h: vec2f, r: f32) -> f32 { let q = abs(p) - h + r; return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r; }
fn daycarFall(x: f32) -> f32 { let y = saturate(1.0 - x); return y * y; }

// Vehicles. k.zw: half width and half length of the body. p: track, front axle, rear axle, wheel radius.
// q: clearance, half tyre width, middle axle or 99, height. Returns occlusion of sky light and of sunlight.
fn daycarCar(S: DaycarS, l: vec3f, mover: bool) -> vec2f {
  let r = S.p.w;
  let wx = abs(l.x) - S.p.x;
  var wz = l.z - S.p.y;
  if (abs(l.z - S.p.z) < abs(wz)) { wz = l.z - S.p.z; }
  if (abs(l.z - S.q.z) < abs(wz)) { wz = l.z - S.q.z; }
  let two = S.k.x > 0.5;
  if (mover) {
    // Wheel wells, sills and the foot of each tyre see little sky.
    if (l.y > r * 2.2 || abs(l.x) > S.k.z + 0.3 || abs(l.z - S.ext.w) > S.k.w + 0.3) { return vec2f(0.0); }
    let hub = length(vec2f(wz, l.y - r)) / r;
    let inside = 1.0 - smoothstep(-S.q.y * 1.2, S.q.y * 0.6, wx);
    let well = (1.0 - smoothstep(0.95, 1.25, hub)) * smoothstep(0.0, 0.9, (l.y - r) / r) * mix(0.35, 1.0, inside);
    let low = (1.0 - smoothstep(0.05, r * 1.4, l.y)) * 0.45;
    let tread = (1.0 - smoothstep(0.0, r * 0.7, l.y)) * (1.0 - smoothstep(r * 0.5, r * 1.0, abs(wz)));
    return vec2f(saturate(max(max(well * 0.6, low), tread * 0.55)) * daycarK.eye.w * select(1.0, 0.5, two), 0.0);
  }
  let up = 1.0 - smoothstep(0.18, 0.4, abs(l.y));
  if (up <= 0.0) { return vec2f(0.0); }
  let h = S.k.zw; let at = vec2f(l.x, l.z - S.ext.w);
  let clear = S.q.x;
  // Sky hidden by the floor: nearly all well inside, most at the edge, and little a clearance or two beyond.
  let e = daycarBox(at, h, min(0.45, h.x * 0.8));
  let reach = 0.22 + clear * 0.8;
  let weight = select(1.0, 0.5, two) * daycarK.tune.x;
  let body = 0.88 * (1.0 - smoothstep(-0.22, reach, e));
  let skirt = 0.15 * daycarFall(max(e, 0.0) / (reach * 1.8));
  let t = max(daycarBox(vec2f(wx, wz), vec2f(S.q.y + 0.01, r * 0.4), 0.04), 0.0);
  let tyre = ${low ? '0.85 * daycarFall(t / 0.28)' : 'max(0.92 * daycarFall(t / 0.24), 0.55 * daycarFall(t / 0.5))'} * daycarK.tune.y;
  let amb = 1.0 - (1.0 - saturate(body * weight)) * (1.0 - saturate(skirt * weight)) * (1.0 - saturate(tyre));
  // Sunlit ground under the overhangs is darkened too, so that a car seen from its sunlit side, whose cast shadow
  // hides behind it, still sits on the road. Past the outline it ends at once and leaves the cast shadow its shape.
  let edge = 0.8 * (1.0 - smoothstep(-0.3, 0.14 + clear * 0.2, e));
  let sun = max(select(edge, 0.0, two) * min(weight, 1.0), saturate(tyre) * 0.9);
  let rim = 1.0 - smoothstep(0.7, 1.0, e / (reach * 1.8));
  return vec2f(amb, sun * daycarK.tune.w) * up * rim;
}

/** Shade one sole throws on the ground: x close around it, y a wider and fainter spread. Both fade as the foot lifts. */
fn daycarFoot(g: vec3f, f: vec4f, lift: vec2f, size: f32) -> vec2f {
  let s = daycarSeg(g.xz, f.xy, f.zw);
  let up = max(mix(lift.x, lift.y, s.y) - 0.02, 0.0);
  let on = 1.0 - smoothstep(0.02, 0.22, up);
  let x = max(s.x - 0.05 * size, 0.0);
  let tight = daycarFall(x / (0.045 * size + up * 0.5)) * on;
  let soft = daycarFall(x / (0.2 * size + up * 0.8)) * (1.0 - 0.7 * smoothstep(0.0, 0.4, up));
  return vec2f(tight, soft);
}
/** The shadow of a shoe where it meets the ground, which the shadow map's bias and the caster's inset leave open. */
fn daycarJoin(g: vec2f, f: vec4f, lift: vec2f, size: f32) -> f32 {
  let m = daycarU.m0;
  let beam = normalize(vec3f(m[0].z, m[1].z, m[2].z));
  let run = beam.xz / max(-beam.y, 0.2) * 0.08 * size;
  let e = normalize(f.zw - f.xy + vec2f(1e-5, 0.0)) * 0.04 * size;
  var k = 0.0;
  for (var i = 0; i < 4; i++) {
    let t = f32(i) / 3.0;
    let s = daycarSeg(g - run * t, f.xy + e, f.zw - e);
    let up = max(mix(lift.x, lift.y, s.y) - 0.03, 0.0);
    k = max(k, (1.0 - smoothstep(0.025 * size, 0.04 * size, s.x)) * (1.0 - smoothstep(0.01, 0.06, up)));
  }
  return k;
}
// People. k.zw: hips. p, q: heel and toe of each foot. r: lift of left heel and toe, right heel and toe. Size rides in ext.z.
// The front of a sole rests on its ball or its tip, whichever is lower.
// The feet and the body share one even shade, so it never piles up between the feet. z: the joined shadow of the shoes.
fn daycarPerson(S: DaycarS, l: vec3f, mover: bool) -> vec3f {
  let size = S.ext.z / 0.8;
  let low = 1.0 - smoothstep(0.0, 0.3 * size, l.y);
  if (mover && low <= 0.0) { return vec3f(0.0); }
  let a = daycarFoot(l, S.p, S.r.xy, size);
  let b = daycarFoot(l, S.q, S.r.zw, size);
  let tight = max(a.x, b.x);
  let mid = (S.k.zw * 2.0 + (S.p.xy + S.p.zw + S.q.xy + S.q.zw) * 0.5) * 0.25;
  let seated = S.ext.w > 1.5;
  let body = 1.0 - smoothstep(0.05 * size, select(0.5, 0.6, seated) * size, length(l.xz - mid));
  let soft = max(max(a.y, b.y), body * 0.6);
  let amb = saturate(select(0.1 * soft + 0.22 * tight, 0.25 * max(soft, body) + 0.22 * tight, seated) * daycarK.tune.z);
  if (mover) {
    // The foot of each shoe is darkened, so no pale edge shows between it and the ground.
    let own = saturate((0.25 * soft + 0.3 * tight) * daycarK.tune.z);
    return vec3f(own * low * daycarK.eye.w, 0.0, 0.0);
  }
  let up = 1.0 - smoothstep(0.12, 0.3, abs(l.y));
  let rim = 1.0 - smoothstep(0.75, 1.0, max(abs(l.x), abs(l.z)) / S.ext.x);
  var join = 0.0;
  if (S.ext.w > 0.5 && up > 0.0 && daycarK.gain.y > 0.0 && length(l.xz - mid) < 0.9 * size) { join = max(daycarJoin(l.xz, S.p, S.r.xy, size), daycarJoin(l.xz, S.q, S.r.zw, size)) * (1.0 - 0.5 * daycarK.gain.w); }
  return vec3f(amb, 0.08 * tight * daycarK.tune.w, join) * up * rim;
}

@fragment fn fsBox(v: DaycarV) -> @location(0) vec4f {
  let q = vec2i(v.pos.xy);
  let d = textureLoad(daycarZ, q, 0);
  let d0 = textureLoad(daycarZ0, q, 0);
  let mover = lawnMover(q, d, d0);
  var w = daycarAt(v.pos.xy, select(d0, d, mover));
  let S = daycarS[v.i];
  let pad = select(0.0, 0.5, S.k.x > 1.5 && daycarK.lawn.w > 0.5 && !mover);
  var l = vec3f(dot(S.a.xyz, w) + S.a.w, dot(S.b.xyz, w) + S.b.w, dot(S.c.xyz, w) + S.c.w);
  let mid = select(S.ext.w, 0.0, S.k.x > 1.5);
  if (abs(l.x) > S.ext.x + pad || abs(l.z - mid) > S.ext.y + pad || l.y < -0.4 || l.y > S.ext.z + 0.2) { discard; }
  if (pad > 0.0 && l.y > 0.0 && length(l.xz) < 1.0 && lawnBlade(q)) {
    w = lawnSeatOn(w, -S.b.w);
    l = vec3f(dot(S.a.xyz, w) + S.a.w, dot(S.b.xyz, w) + S.b.w, dot(S.c.xyz, w) + S.c.w);
  }
  if (abs(l.x) > S.ext.x || abs(l.z - mid) > S.ext.y || l.y < -0.4 || l.y > S.ext.z) { discard; }
  var o: vec3f;
  if (S.k.x > 1.5) { o = daycarPerson(S, l, mover); } else { o = vec3f(daycarCar(S, l, mover), 0.0); }
  o *= S.k.y;
  if (o.x + o.y + o.z < 0.004) { discard; }
  if (mover) { return vec4f(vec3f(1.0 - o.x), 1.0); }
  let lin = daycarLin(d0);
  var sh = daycarTag(q);
  if (sh < -1.5) { sh = daycarGuess(w); }
  if (sh < 0.0) { discard; }
  let sunK = min(select(sh, daycarFirm(sh), daycarK.gain.y > 0.0) * daycarK.sun.rgb, vec3f(0.97));
  // Inside a mover's own cast shadow only sky light is left to occlude.
  var lit = 1.0;
  if (sh > 0.02 && daycarK.gain.y > 0.0 && lin < daycarK.proj.w) {
    let i = select(1, 0, lin < daycarK.proj.z);
    var t: vec3f;
    if (i == 0) { t = (daycarU.m0 * vec4f(w, 1.0)).xyz; } else { t = (daycarU.m1 * vec4f(w, 1.0)).xyz; }
    if (all(t.xy > vec2f(0.0)) && all(t.xy < vec2f(1.0))) { lit = 1.0 - (1.0 - textureSampleCompareLevel(daycarMaps, daycarCmp, t.xy, i, t.z - 0.02 / daycarK.map[i * 2])) * daycarK.gain.y; }
  }
  let sky = 1.0 - sunK; let sun = sunK * lit;
  let kept = lit - max(lit - 1.0 + daycarK.gain.y, 0.0) * o.z;
  let k = (sky * (1.0 - o.x) + sunK * kept * (1.0 - o.y)) / max(sky + sun, vec3f(0.03));
  return vec4f(max(k, vec3f(0.04)), 1.0);
}`;

export const groundCode = (common: string, cascades: number, low: boolean) => HEAD(common, cascades) + CAST(low) + SHAPES(low);
