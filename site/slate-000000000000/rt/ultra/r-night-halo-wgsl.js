// Shader of r-night-halo: each source is a rectangle of light blurred as bloom would blur it, drawn as one sprite.
export const LOOK = {
  gain: 1.4,    // overall strength
  tight: 0.7,   // share of light in the close glow
  wide: 0.25,   // share in the broad skirt
  size: 1.0,    // scale on the spread
  inner: 0.25,   // share of the glow kept over the sign itself, so lettering stays crisp
  sat: 1.2,     // colour of the glow
  warm: 0.7,    // 0..1 how far the glow of white signs warms, as the game's halos do
  neon: 1.6,    // gain on the glow of neon
  reach: 260,   // metres at which halos end
};

/** Two rows of tuning lead the buffer: gain, tight, wide, size | inner, reach. Then rows per source on the GPU: pos, hu | u, hv | n, depth | radiance now, flags with vividness above bit 8 | 8 weights. */
export const ROWS = 6;

export const haloWGSL = (low) => /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var<storage, read> rhS: array<vec4f>;
@group(0) @binding(2) var rhDep: texture_depth_2d;

const RH_SKIRT = ${low ? '2.0' : '2.4'};

struct RhO {
  @builtin(position) pos: vec4f,
  @location(0) o: vec2f,                         // offset in the sprite's frame, metres at the centre's depth
  @location(1) @interpolate(flat) col: vec4f,    // radiance, share of the broad skirt
  @location(2) @interpolate(flat) ext: vec4f,    // half extents, spreads of both lobes
  @location(3) @interpolate(flat) w0: vec4f,
  @location(4) @interpolate(flat) w1: vec4f,
  @location(5) @interpolate(flat) dep: vec4f,    // inverse depth at the centre, its slope along both axes, slack
  @location(6) @interpolate(flat) w2: vec4f,     // the weights in pairs, for the skirt
  @location(7) @interpolate(flat) inner: f32,
};

fn rhBehind(px: vec2f) -> f32 {
  let z = textureLoad(rhDep, clamp(vec2i(px), vec2i(0), vec2i(shU.size.xy) - 1), 0);
  return select(rnDepth(z), 1e6, z >= 0.99999);
}
fn rhScreen(v: vec3f) -> vec2f { return (v.xy / max(-v.z, 0.05) * shU.proj.xy * vec2f(0.5, -0.5) + 0.5) * shU.size.xy; }
/** 1 where nothing stands in front of view point v. */
fn rhSeen(v: vec3f, slack: f32) -> f32 {
  let z = -v.z;
  return smoothstep(z - slack * 1.8, z - slack, rhBehind(rhScreen(v)));
}
/** Integral of a soft bell, close to the normal distribution's. x in spreads. */
fn rhCdf(x: f32) -> f32 { return 0.5 + 0.5 * tanh(clamp(x * 0.8 + x * x * x * 0.035, -9.0, 9.0)); }
fn rhBox(x: f32, h: f32, s: f32) -> f32 { return rhCdf((x + h) / s) - rhCdf((x - h) / s); }

@vertex fn rhVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RhO {
  var o: RhO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let id = 2u + ii * ${ROWS}u;
  let K0 = rhS[0]; let K1 = rhS[1];
  let C = rhS[id + 3u];
  if (max(C.r, max(C.g, C.b)) <= 0.0) { return o; }
  let A = rhS[id]; let B = rhS[id + 1u]; let D = rhS[id + 2u];
  let flags = u32(C.w);
  let omni = (flags & 8u) != 0u; let both = (flags & 16u) != 0u; let vivid = f32((flags >> 8u) & 15u) / 15.0;
  let rel = A.xyz - shU.eye.xyz; let away = length(rel);
  let reach = K1.y;
  let v = (shU.view * vec4f(A.xyz, 1.0)).xyz; let z = -v.z;
  if (z < 0.4 || away >= reach) { return o; }

  let toEye = -rel / max(away, 1e-3);
  var n = D.xyz; var face = dot(n, toEye);
  if (both && face < 0.0) { n = -n; face = -face; }
  var on = (1.0 - smoothstep(reach * 0.7, reach, away)) * smoothstep(0.4, 2.0, z);
  if (!omni) { on *= smoothstep(0.0, 0.12, face); }
  if (on <= 0.001) { return o; }

  var U = B.xyz * A.w; var V = cross(D.xyz, B.xyz) * B.w;
  if (omni) {
    // Bodies seen from all round turn to the eye about the vertical.
    let side = normalize(vec3f(toEye.z, 0.0, -toEye.x) + vec3f(1e-5, 0.0, 0.0));
    let upright = abs(B.y) > 0.7;
    U = select(side, vec3f(0.0, 1.0, 0.0), upright) * A.w; V = select(vec3f(0.0, 1.0, 0.0), side, upright) * B.w;
  }
  let R = mat3x3f(shU.view[0].xyz, shU.view[1].xyz, shU.view[2].xyz);
  let u3 = R * U; let v3 = R * V;

  // The rectangle as it shows on screen, in metres at the centre's depth.
  let c = v.xy;
  let pu = (v + u3).xy / max(z - u3.z, 0.1) * z - c; let mu = (v - u3).xy / max(z + u3.z, 0.1) * z - c;
  let pv = (v + v3).xy / max(z - v3.z, 0.1) * z - c; let mv = (v - v3).xy / max(z + v3.z, 0.1) * z - c;
  let mid = (pu + mu + pv + mv) * 0.5;
  let ax = (pu - mu) * 0.5; let ay = (pv - mv) * 0.5;
  let px = z * shU.eye.w; let scr = px * shU.size.y;
  let lu = length(ax); let lv = length(ay);
  var eu = select(vec2f(1.0, 0.0), ax / max(lu, 1e-6), lu > 1e-4);
  if (lu < lv * 0.3) { let e = ay / max(lv, 1e-6); eu = vec2f(e.y, -e.x); if (dot(eu, ax) < 0.0) { eu = -eu; } }
  let ev = vec2f(-eu.y, eu.x);
  let hu = max(abs(dot(ax, eu)), 0.02); let hv = max(abs(dot(ay, ev)), 0.02);

  // Haze widens the skirt, as in the game's weather.
  let haze = max(max(smoothstep(0.001, 0.006, rEnvFogDensity()), smoothstep(0.05, 0.5, rEnvRain())), smoothstep(0.05, 0.6, rEnvSnow()));
  // Spreads follow the sign's breadth and are capped at shares of the view height, as bloom is. Far off they
  // shrink with the sign, so small distant signs don't swell into blobs.
  let body = max(B.w, 0.12) * (1.0 + 0.4 * vivid);
  let s1 = max(min(body * 0.45, scr * 0.011), px * 0.8) * K0.w;
  let s2 = max(min(body * 1.5, scr * 0.04), px * 2.0) * K0.w * (1.0 + 0.5 * haze);
  let pad = select(s2, s1, ${low ? 'true' : 'false'}) * RH_SKIRT;
  let bound = abs(eu) * (hu + pad) + abs(ev) * (hv + pad);
  if (any(abs(c + mid) - bound > z / shU.proj.xy)) { return o; }

  // How much of each stretch of the sign is in sight. Several taps let it slip behind an edge.
  let slack = 0.35 + D.w + z * 0.012;
  var w = array<f32, 8>();
  let W0 = rhS[id + 4u]; let W1 = rhS[id + 5u];
  var seen = 0.0;
  let st = u3 * 0.1;
  for (var i = 0; i < 8; i++) {
    let wi = select(W1[i & 3], W0[i & 3], i < 4);
    if (wi <= 0.0) { continue; }
    let at = v + u3 * ((f32(i) + 0.5) / 4.0 - 1.0);
    let k = (rhSeen(at - st + v3 * 0.5, slack) + rhSeen(at + st + v3 * 0.15, slack) + rhSeen(at - st - v3 * 0.15, slack) + rhSeen(at + st - v3 * 0.5, slack)) * 0.25;
    w[i] = wi * k; seen += wi * k;
  }
  if (seen <= 0.002) { return o; }

  let len = away * away / (away + 60.0);
  let air = exp(-len * max(rEnvFogDensity(), 0.0003));
  let far = 1.0 / (1.0 + (away / 160.0) * (away / 160.0));
  o.col = vec4f(C.rgb * (on * air * far * K0.x), K0.z * (1.0 + 0.8 * haze));
  // A core drawn in a little rounds off the corners of the box.
  o.ext = vec4f(max(hu - s1 * 0.7, hu * 0.4), max(hv - s1 * 0.7, hv * 0.4), s1, s2);
  // Neon tubing is thin, so its glow fills the gaps between the tubes.
  o.inner = mix(K1.x, max(K1.x, 0.45), vivid);
  o.w0 = vec4f(w[0], w[1], w[2], w[3]); o.w1 = vec4f(w[4], w[5], w[6], w[7]);
  o.w2 = vec4f(w[0] + w[1], w[2] + w[3], w[4] + w[5], w[6] + w[7]) * 0.5;
  // Slope of depth across the sprite, for keeping glow off what stands in front.
  var gu = 0.0; var gv = 0.0;
  if (!omni) {
    let nv = R * n;
    let k = dot(nv, v);
    // Depth along the ray through offset q on the plane z: 1/z is linear in q.
    let inv = nv.xy / (min(k, -0.05) * z);
    gu = dot(inv, eu); gv = dot(inv, ev);
  }
  o.dep = vec4f(1.0 / z + gu * dot(mid, eu) + gv * dot(mid, ev), gu, gv, slack);

  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  o.o = q * (vec2f(hu, hv) + pad);
  let p = c + mid + eu * o.o.x + ev * o.o.y;
  o.pos = vec4f(p * shU.proj.xy, 0.5 * z, z);
  return o;
}

fn rhCdf4(x: vec4f) -> vec4f { return 0.5 + 0.5 * tanh(clamp(x * 0.8 + x * x * x * 0.035, vec4f(-9.0), vec4f(9.0))); }
/** The eight stretches along the long axis, each blurred by s. */
fn rhAlong(x: f32, h: f32, s: f32, w0: vec4f, w1: vec4f) -> f32 {
  let st = h / (4.0 * s); let x0 = (x + h) / s;
  let k = vec4f(0.0, 1.0, 2.0, 3.0);
  let a = rhCdf4(x0 - k * st); let b = rhCdf4(x0 - (k + 4.0) * st);
  let c = rhCdf(x0 - 8.0 * st);
  return dot(a - vec4f(a.yzw, b.x), w0) + dot(b - vec4f(b.yzw, c), w1);
}
fn rhAlong4(x: f32, h: f32, s: f32, w: vec4f) -> f32 {
  let st = h / (2.0 * s); let x0 = (x + h) / s;
  let a = rhCdf4(x0 - vec4f(0.0, 1.0, 2.0, 3.0) * st);
  return dot(a - vec4f(a.yzw, rhCdf(x0 - 4.0 * st)), w);
}

@fragment fn rhFs(i: RhO) -> @location(0) vec4f {
  let e = i.ext;
  let d = length(max(abs(i.o) - e.xy, vec2f(0.0)));
  let s = ${low ? 'e.z' : 'e.w'};
  let edge = 1.0 - smoothstep(s * 1.2, s * RH_SKIRT, d);
  if (edge <= 0.0) { discard; }
  var g = rhAlong(i.o.x, e.x, e.z, i.w0, i.w1) * rhBox(i.o.y, e.y, e.z) * rhS[0].y;
  ${low ? '' : 'g += rhAlong4(i.o.x, e.x, e.w, i.w2) * rhBox(i.o.y, e.y, e.w) * i.col.w;'}
  // Over the sign itself less is added, which keeps its lettering legible.
  let over = rhBox(i.o.x, e.x, e.z * 0.6) * rhBox(i.o.y, e.y, e.z * 0.6);
  g *= edge * mix(1.0, i.inner, over);
  if (g <= 1e-4) { discard; }
  // Whatever stands well in front of the sign's plane takes less of its glow.
  let zc = 1.0 / max(i.dep.x, 1e-4);
  let zp = clamp(1.0 / max(i.dep.x + dot(i.dep.yz, i.o), 1e-4), zc * 0.6, zc * 1.6);
  let front = smoothstep(zp - i.dep.w - 3.0 - zp * 0.15, zp - i.dep.w - 0.5, rhBehind(i.pos.xy));
  return vec4f(i.col.rgb * (g * mix(0.35, 1.0, front)), 0.0);
}
`;
