import { HASH } from './r-wet-fall-gpu.js';
import { CURTAINS, NEAR, FAR } from './r-wet-fall-model.js';

export const LAMPS = 8;
export const HEAD = 12;
const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(1)).join(', ')})`;

export const fallWGSL = (coverWGSL) => /* wgsl */`
struct RwfU {
  vp: mat4x4f,
  eye: vec4f,    // xyz, w radians per pixel
  right: vec4f,  // camera right, w proj[10]
  up: vec4f,     // camera up, w proj[14]
  vel: vec4f,    // velocity of drops, w opacity
  drift: vec4f,  // xyz drift, w seconds
  rush: vec4f,   // velocity of the eye, w darkness
  wind: vec4f,   // xz direction, z travel of gust bands, w gust strength
  more: vec4f,   // x distant rain, y ground, z storm, w lamps
  col: vec4f,    // rgb of drops, w share shown unlit
  veil: vec4f,   // rgb of curtains low down, w opacity
  top: vec4f,    // rgb of curtains high up, w extinction of the air
  count: vec4f,  // x clusters, y drops, z drops per lamp
  cur: array<vec4f, ${CURTAINS * 2}>,
  lamp: array<vec4f, ${LAMPS * 3}>,
};
@group(0) @binding(0) var<uniform> rwf: RwfU;
@group(0) @binding(1) var rwfDepth: texture_depth_2d;
@group(0) @binding(2) var rwfNoise: texture_2d<f32>;
@group(0) @binding(3) var rwfRep: sampler;
${coverWGSL}
${HASH}
const RWF_OFF = vec4f(2.0, 2.0, 2.0, 1.0);

/** Share of rain reaching p, and the ground under it. Crowns let some through; under a solid roof none falls. */
fn rwfOpen(p: vec3f) -> vec2f {
  let c = rwCover(p);
  let k = saturate(c.w);
  let x = saturate(c.x);
  return vec2f(mix(1.0, x * smoothstep(0.25, 0.4, x), k), mix(rwf.more.y, c.y, k));
}
fn rwfAhead() -> vec3f { return cross(rwf.up.xyz, rwf.right.xyz); }
fn rwfAcross() -> vec2f { return normalize(rwf.right.xz + vec2f(1e-4, 0.0)); }
fn rwfLin(z: f32) -> f32 { return rwf.up.w / (z + rwf.right.w); }

/** 0..1 density of the gust at p. Bands cross the view and run deep, so drops along one line of sight share a gust. */
fn rwfPatch(p: vec3f, across: vec2f, way: f32) -> f32 {
  let rel = p.xz - rwf.eye.xz; let b = dot(rel, vec2f(across.y, -across.x)); let t = rwf.drift.w;
  let a = (dot(rel, across) + (p.y - rwf.more.y) * way * 0.45) / (max(b, 0.0) * 0.07 + 0.6) - rwf.wind.z;
  let warp = sin(a * 0.23 + b * 0.08 + t * 0.4) * 1.5;
  return smoothstep(-0.9, 0.9, sin(a * 0.75 + warp) + sin(a * 1.31 + b * 0.12 - t * 0.9 + 1.7) * 0.55);
}

/** Light of lamp i caught by a drop at p. */
fn rwfLamp(i: u32, p: vec3f, view: vec3f) -> vec3f {
  let L = rwf.lamp[i * 3u]; let C = rwf.lamp[i * 3u + 1u]; let D = rwf.lamp[i * 3u + 2u];
  let to = L.xyz - p; let d = max(length(to), 1e-3); let dir = to / d;
  let f = saturate(dot(view, dir)); let f2 = f * f; let f4 = f2 * f2;
  if (C.w > 0.5) {
    let along = -dot(to, D.xyz);
    if (along <= 0.0 || along >= L.w) { return vec3f(0.0); }
    let cone = smoothstep(D.w, mix(D.w, 1.0, 0.6), along / d);
    let w = 1.0 - along / L.w;
    return C.rgb * cone * w * smoothstep(0.0, 1.5, along) * (0.8 + 1.0 * f4 * f4) / (1.0 + along * along * 0.02);
  }
  let r = length(to * vec3f(1.1, 0.9, 1.1)) / L.w;
  let w = saturate(1.0 - r * r);
  let phase = f4 * f4 * 1.0 + f4 * 0.7 + f2 * 0.7 + 0.25;
  return C.rgb * w * w * phase * mix(0.04, 1.0, smoothstep(-0.15, 0.3, dir.y)) / (r * r * 3.0 + 0.4);
}

struct RwfO {
  @builtin(position) pos: vec4f,
  @location(0) c: vec4f,
  @location(1) @interpolate(flat) l: vec4f,
  @location(2) k: vec4f,
};

@vertex fn rwfRainVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RwfO {
  var o: RwfO; o.pos = RWF_OFF;
  let c = rwfCorner(vi);
  let nC = u32(rwf.count.x); let nD = u32(rwf.count.y); let per = max(u32(rwf.count.z), 1u);
  let isDrop = ii >= nC; let halo = ii >= nC + nD;
  // Seeds stay with their drop while the counts change.
  let id = select(select(ii, ii - nC + 100000u, isDrop), ii - nC - nD + 200000u, halo) * 8u;
  let s = vec4f(rwfRand(id), rwfRand(id + 1u), rwfRand(id + 2u), rwfRand(id + 3u));
  let size = rwfRand(id + 4u); let rnd = rwfRand(id + 5u);
  let ahead = rwfAhead(); let flat = vec3f(ahead.x, 0.0, ahead.z);
  var box = select(${v3(FAR)}, ${v3(NEAR)}, isDrop);
  var centre = rwf.eye.xyz + flat * select(20.0, 4.0, isDrop) + vec3f(0.0, select(3.0, 1.5, isDrop), 0.0);
  var li = 0u;
  if (halo) {
    li = (ii - nC - nD) / per;
    let L = rwf.lamp[li * 3u]; let D = rwf.lamp[li * 3u + 2u];
    if (rwf.lamp[li * 3u + 1u].w > 0.5) { box = vec3f(9.0, 1.8, 9.0); centre = L.xyz + D.xyz * 6.0 + vec3f(0.0, 0.2, 0.0); }
    else { box = vec3f(L.w * 1.1, L.w * 0.9, L.w * 1.1); centre = L.xyz - vec3f(0.0, L.w * 0.38, 0.0); }
  }
  let speed = 0.8 + 0.1 * floor(s.w * 4.0);
  let rel = fract(s.xyz + (vec3f(rwf.drift.x, rwf.drift.y * speed, rwf.drift.z) - centre) / box) - 0.5;
  let p = centre + rel * box;
  let toCam = rwf.eye.xyz - p; let d = max(length(toCam), 1e-3); let view = -toCam / d;
  // Off screen or behind the eye.
  let mid = rwf.vp * vec4f(p, 1.0);
  let pad = select(3.5, 1.0, isDrop) * 2.0;
  if (mid.w < -pad || abs(mid.x) > mid.w + pad || abs(mid.y) > mid.w + pad) { return o; }
  let q = abs(rel);
  let edge = 1.0 - smoothstep(0.36, 0.5, max(max(q.x, q.z), q.y));

  let storm = rwf.more.z;
  let rush = saturate(length(rwf.rush.xyz) / 12.0);
  let sway = vec2f(rnd - 0.5, fract(rnd * 5.3) - 0.5) * mix(0.5, 0.3, storm);
  var thick = 0.5; var sq = 1.0;
  let gusty = select(rwf.wind.w * (1.0 - rush), 0.0, halo);
  if (gusty > 0.001) {
    let across = rwfAcross(); let way = clamp(dot(rwf.wind.xy, across) * 3.0, -1.0, 1.0);
    thick = rwfPatch(p, across, way);
    let keep = select(1.0, smoothstep(0.0, 0.25, thick * 1.0 + 0.85 - fract(s.w * 17.3 + s.z * 3.7)), isDrop);
    sq = mix(1.0, keep * mix(0.8, 1.25, thick), gusty);
  }
  let fall = vec3f(rwf.vel.x + sway.x, rwf.vel.y, rwf.vel.z + sway.y);
  let seen = fall - rwf.rush.xyz * select(0.35, 1.0, isDrop);
  let pace = max(length(seen), 1e-3); let dir = seen / pace;
  let stretch = clamp(pace / 10.0, 1.0, 2.4);
  let w0 = 0.0025 + 0.0025 * size; let w = max(w0, d * rwf.eye.w * (0.6 + 0.2 * rwf.rush.w));
  var fade: f32; var width = 1.6; var tall = 2.4;
  if (isDrop) {
    fade = sqrt(w0 / w) * smoothstep(1.2, 3.5, d) * mix(0.35, 1.5, rnd) * sq * (1.0 + 0.25 * storm) * (1.0 + 0.6 * rwf.rush.w) / sqrt(stretch);
    width = w; tall = (0.09 + 0.1 * size) * stretch * (1.0 - 0.15 * storm) * (1.0 + (thick - 0.5) * 0.2 * gusty);
  } else {
    fade = smoothstep(8.0, 15.0, d) * rwf.more.x * mix(0.6, 1.3, rnd) * sq;
  }
  fade *= edge * rwf.vel.w;
  if (fade < 0.002) { return o; }
  let open = rwfOpen(p);
  fade *= open.x;
  // A card of streaks must not hang into a roofed space at either end.
  if (!isDrop && fade >= 0.002) { fade *= min(rwfOpen(p - vec3f(0.0, 2.0, 0.0)).x, rwfOpen(p + vec3f(0.0, 2.0, 0.0)).x); }
  if (fade < 0.002) { return o; }

  let lean = rwf.right.xyz * (dot(view, rwf.right.xyz) * dot(dir, -ahead) * (1.0 - rush) * -0.6);
  var axis = normalize(dir + lean);
  // In a storm every streak falls the same way on screen. Driving speed brings the perspective back.
  let even = storm * (1.0 - rush) * 0.95;
  if (even > 0.001) {
    let R = rwf.right.xyz; let U = rwf.up.xyz;
    let s0 = clamp(dot(fall, R) / max(-dot(fall, U), 3.0), -0.6, 0.6);
    // Facing along the wind, gusts still drive the rain a little across the view.
    let slope = clamp(s0 + 0.22 * clamp(dot(rwf.wind.xy, R.xz) * 4.0, -1.0, 1.0) * (1.0 - smoothstep(0.15, 0.45, abs(s0))), -0.6, 0.6);
    // An axis parallel to the image plane keeps one slope everywhere on screen.
    axis = normalize(mix(axis, normalize(R * slope - U), even));
  }
  let side = normalize(cross(axis, toCam) + vec3f(1e-5, 0.0, 0.0));
  let at = p + side * (c.x * width) + axis * (c.y * tall);

  var light = vec3f(0.0);
  let nL = u32(rwf.more.w);
  if (nL > 0u) {
    if (halo) { light = rwfLamp(li, p, view) * (0.3 + 2.0 * rnd * rnd); }
    else {
      let lp = select(at, p, isDrop);
      for (var i = 0u; i < nL; i++) { light += rwfLamp(i, lp, view); }
      light *= select(0.5, 0.3 + 2.0 * rnd * rnd, isDrop);
    }
    light *= rwf.rush.w * clamp(d / 12.0, 1.0, 2.2);
    light /= 1.0 + 0.25 * max(max(light.x, light.y), light.z);
  }
  if (halo && max(max(light.x, light.y), light.z) < 1e-3) { return o; }
  o.pos = rwf.vp * vec4f(at, 1.0);
  o.c = vec4f(c, fade, select(rwf.col.w, 0.0, halo));
  o.l = vec4f(light, select(rnd, -1.0, isDrop));
  o.k = vec4f(saturate(d * rwf.eye.w * 7.0), 0.0, 0.0, 0.0);
  return o;
}

fn rwfH(x: f32) -> f32 { return rwfRand(bitcast<u32>(i32(floor(x)))); }

@fragment fn rwfRainFs(o: RwfO) -> @location(0) vec4f {
  let c = o.c.xy; var a: f32; var glint = 1.0;
  if (o.l.w < 0.0) {
    a = min((1.0 - abs(c.x)) * (1.0 - smoothstep(0.2, 1.0, abs(c.y))) * o.c.z * 0.36, 0.5);
  } else {
    // Several streaks on one card.
    let x = (c.x * 0.5 + 0.5) * 8.0; let col = floor(x) + floor(o.l.w * 997.0) * 8.0;
    let yy = (c.y + 1.0) * 1.5 + rwfH(col); let id = col * 8.0 + floor(yy) + 100000.0;
    let h1 = rwfH(id); let h2 = rwfH(id + 200000.0);
    let off = abs(fract(x) - (h1 * 0.6 + 0.2)) * 2.0; let lw = max(o.k.x, 0.2);
    let line = saturate(1.0 - off / lw) * min(0.6 / lw, 1.0);
    let y = (fract(yy) - (h2 * 0.4 + 0.3)) / (h1 * 0.14 + 0.14);
    let body = (1.0 - smoothstep(0.3, 1.0, abs(y))) * smoothstep(0.3, 0.9, fract(h2 * 7.7)) * (1.0 - smoothstep(0.6, 1.0, length(c)));
    a = min(line * body * o.c.z * 0.45, 0.4);
    glint = 0.3 + 1.2 * h1 * h1;
  }
  let amb = a * o.c.w;
  return vec4f(rwf.col.rgb * amb + o.l.rgb * (a * glint), amb);
}

@vertex fn rwfVeilVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RwfO {
  var o: RwfO; o.pos = RWF_OFF;
  let P = rwf.cur[ii * 2u]; let S = rwf.cur[ii * 2u + 1u];
  if (S.y < 0.002) { return o; }
  let c = rwfCorner(vi);
  let to = rwf.eye.xz - P.xz; let side = vec2f(to.y, -to.x) / max(length(to), 1e-3);
  let up = mix(-3.0, S.x, c.y * 0.5 + 0.5);
  // Lean part of the way with the drops, the foot ahead of the top.
  let slant = clamp(dot(rwf.vel.xz, rwfAcross()) / max(-rwf.vel.y, 1.0) * 0.7, -0.35, 0.35);
  let xz = P.xz + side * (c.x * P.w - slant * (up - S.x * 0.2));
  let open = rwfOpen(P.xyz + vec3f(0.0, 3.0, 0.0)).x;
  // A curtain mostly hidden behind walls, or standing just before one, gives way.
  let dim = vec2f(textureDimensions(rwfDepth)); var seen = 0.0;
  for (var i = 0; i < 9; i++) {
    let q = rwf.vp * vec4f(P.x + side.x * P.w * f32(i % 3 - 1) * 0.6, P.y + 2.0 + f32(i / 3) * 0.2 * S.x, P.z + side.y * P.w * f32(i % 3 - 1) * 0.6, 1.0);
    let uv = q.xy / max(q.w, 1e-3) * vec2f(0.5, -0.5) + 0.5;
    let z = textureLoad(rwfDepth, vec2i(clamp(uv, vec2f(0.0), vec2f(0.999)) * dim), 0);
    seen += smoothstep(-0.8, 0.6, (rwfLin(z) - q.w) / P.w) / 9.0;
  }
  o.pos = rwf.vp * vec4f(xz.x, P.y + up, xz.y, 1.0);
  o.c = vec4f(c.x, up, S.y * open * smoothstep(0.15, 0.5, seen), 0.0);
  o.l = vec4f(P.w, S.x, 0.0, S.z);
  return o;
}

@fragment fn rwfVeilFs(o: RwfO) -> @location(0) vec4f {
  // A broad, soft veil of mist: rounded masses with faint, gently drawn-out texture.
  let W = o.l.x; let H = o.l.y; let rnd = o.l.w; let up = o.c.y; let v = saturate(up / H); let t = rwf.drift.w;
  let x = o.c.x * W / H;
  let mist = textureSampleLevel(rwfNoise, rwfRep, vec2f(x * 1.1 + rnd * 5.1, v * 0.7 + t * 0.05 + rnd), 0.0);
  let fine = textureSampleLevel(rwfNoise, rwfRep, vec2f(x * 3.0 + rnd * 3.3 + (mist.b - 0.5) * 0.25, v * 0.9 + t * 0.12 + rnd * 2.1), 0.0).g;
  let r = length(vec2f(o.c.x, max(v - 0.25, 0.0) * 1.3)) + (mist.b - 0.5) * 0.4;
  let body = (1.0 - smoothstep(0.2, 1.0, r)) * (1.0 - smoothstep(0.6, 1.0, abs(o.c.x))) * (1.0 - smoothstep(0.7, 1.0, v));
  let foot = smoothstep(-0.5, H * 0.15, up);
  let fill = 0.6 + mist.r * 0.25 + fine * 0.15;
  // Melt into whatever the card cuts through.
  let here = 1.0 / o.pos.w;
  let gap = rwfLin(textureLoad(rwfDepth, vec2i(o.pos.xy), 0)) - here;
  let soft = smoothstep(0.0, 0.8, gap / W);
  let a = min(body * foot * fill * o.c.z * rwf.veil.w, 0.5) * soft * exp(-here * rwf.top.w * 0.8);
  return vec4f(mix(rwf.veil.rgb, rwf.top.rgb, smoothstep(0.1, 0.6, v)) * a, a);
}
`;
