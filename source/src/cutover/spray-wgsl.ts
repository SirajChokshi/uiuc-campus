
export const CASCADES = 4, LAMPS = 6, RINGS = 8, JETS = 4;
export const HEAD = 23;
export const FLOATS = (HEAD + CASCADES * 4 + LAMPS * 3 + RINGS * 2 + JETS * 2) * 4;

export const COMMON =   `
struct Lamp { pos: vec4f, col: vec4f, dir: vec4f };   // pos, range; rgb, decay; dir, cone
struct U {
  toClip: mat4x4f, toEye: mat4x4f,
  eye: vec4f,     // xyz world, w time
  size: vec4f,    // w, h, 1/w, 1/h
  right: vec4f,   // w metres per pixel at unit depth
  up: vec4f,      // w reach of spray
  wind: vec4f,    // xz wind, w shadow strength
  sun: vec4f,     // xyz toward the sun, w cascades in use
  light: vec4f,   // rgb, w lamps
  amb: vec4f,     // rgb, w 1 when the G-buffer is bound
  fog: vec4f,     // rgb, w density
  more: vec4f,    // x rings, y jets, z strength of rings, w strength of spray
  vapour: vec4f,  // rgb, w gain of spray light
  rect: vec4f,    // clip-space box of the rings
  wet: vec4f,     // x rain, y height of the water it falls on, z 1 on running water, w strength of the bend
  back: vec4f,    // xyz toward the back of the view, w wind strength
  sky: vec4f,     // x height of the true sun, y how the engine shades water, z kind of water, w 1 when it moves, 2 when ponds mirror the screen
  csm: array<vec4f, ${CASCADES * 4}>,
  lamps: array<Lamp, ${LAMPS}>,
  rings: array<vec4f, ${RINGS}>,   // x, z, age, height
  runs: array<vec4f, ${RINGS}>,    // offset x, z, seconds, strength of a stretch of trail
  jets: array<vec4f, ${JETS}>,     // x, z, fade, height
  reach: array<vec4f, ${JETS}>,    // x metres to where a jet's spray lands
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tile: sampler;
@group(0) @binding(2) var csmT: texture_depth_2d_array;
@group(0) @binding(3) var cmp: sampler_comparison;
@group(0) @binding(4) var zT: texture_depth_2d;
const PI = 3.14159265;

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn behind(px: vec2f) -> vec3f {
  let q = vec2i(clamp(px, vec2f(0.0), u.size.xy - 1.0));
  let h = u.toEye * vec4f((vec2f(q) + 0.5) * u.size.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), textureLoad(zT, q, 0), 1.0);
  return h.xyz / h.w;
}
/** Sunlight past the scenery. */
fn open(p: vec3f) -> f32 {
  let w = p + u.eye.xyz;
  let n = i32(u.sun.w);
  for (var c = 0; c < n; c++) {
    let A = u.csm[c * 4]; let B = u.csm[c * 4 + 1];
    let st = vec2f(dot(A.xyz, w) + A.w, dot(B.xyz, w) + B.w);
    if (all(st > vec2f(0.01)) && all(st < vec2f(0.99))) {
      let C = u.csm[c * 4 + 2]; let D = u.csm[c * 4 + 3];
      let d = (dot(C.xyz, w) + C.w - D.z * 3.0) / D.w;
      return mix(1.0, textureSampleCompareLevel(csmT, cmp, st, c, d), u.wind.w);
    }
  }
  return 1.0;
}
fn lamp(i: i32, p: vec3f) -> vec3f {
  let l = u.lamps[i]; let v = p - l.pos.xyz; let d = max(length(v), 0.05);
  let q = saturate(1.0 - pow(d / l.pos.w, 4.0));
  var k = q * q / pow(max(d, 0.5), l.col.w);
  if (l.dir.w > -0.5) { k *= smoothstep(l.dir.w, mix(l.dir.w, 1.0, 0.3), dot(v / d, l.dir.xyz)); }
  return l.col.rgb * k;
}
fn lamps(p: vec3f) -> vec3f {
  var s = vec3f(0.0);
  for (var i = 0; i < i32(u.light.w); i++) { s += lamp(i, p); }
  return s;
}
fn haze(c: vec3f, d: f32) -> vec3f { return mix(c, u.fog.rgb, saturate(1.0 - exp(-d * u.fog.w))); }
/** Light on thin sheets of water the old client shades as plain surfaces, matched to it by eye. */
fn plainLight(p: vec3f, facing: f32) -> vec3f {
  let sky = mix(vec3f(lum(u.amb.rgb)), u.amb.rgb, 0.5);
  return (u.light.rgb * facing * open(p) + lamps(p) * 0.5) / PI + sky * 1.2;
}
`;

export const SPRAY =   `${COMMON}
@group(0) @binding(5) var<storage, read> P: array<vec4f>;
@group(0) @binding(6) var Z: texture_2d<f32>;
const G = 9.8;
const SEG = 6.0;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) q: vec4f,
  @location(1) s: vec4f,    // alpha, scale, height over the floor, sunlight
  @location(2) p: vec3f,
  @location(3) n: vec3f,
  @location(4) @interpolate(flat) k: vec3f,   // kind, seed, froth
  @location(5) lit: vec3f,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  let A = P[ii * 5u]; let B = P[ii * 5u + 1u]; let C = P[ii * 5u + 2u]; let D = P[ii * 5u + 3u]; let E = P[ii * 5u + 4u];
  let q = vec2f(f32(vi & 1u) * 2.0 - 1.0, f32(vi >> 1u) / SEG);
  let kind = C.w; let life = A.w; let seed = D.x; let time = u.eye.w;
  let at = A.xyz - u.eye.xyz; let mid = E.xy - u.eye.xz; let wind = u.wind.xz;
  let age = fract(time / life + B.w);
  let far = 1.0 - ss(u.up.w * 0.75, u.up.w, length(mid));
  var o: O; var p: vec3f; var a: f32; var sc: f32;
  if (kind < 1.5) {
    var t = mix(D.y, D.z, q.y); var fade = 1.0;
    if (kind > 0.5) { let head = age * (life + D.y); t = clamp(head - (1.0 - q.y) * D.y, 0.0, life); fade = ss(0.05, 0.4, age); }
    let f = t / life; let born = time - t;
    let gust = sin(born * 0.9 + E.x) * 0.35 + sin(born * 2.3 + E.y) * 0.15 + 1.0;
    let push = wind * gust * E.w * 0.05;
    let waver = vec2f(sin(born * 5.1 + seed * 40.0), cos(born * 4.3 + seed * 70.0)) * (C.y * 0.35) * f;
    let off = push * t * t + waver;
    let c = at + B.xyz * t + vec3f(off.x, t * t * (-G / 2.0), off.y);
    let dir = normalize(vec3f(B.x, B.y - t * G, B.z) + vec3f(push.x, 0.0, push.y) * t * 2.0 + vec3f(0.0, 1e-4, 0.0));
    let dist = max(length(c), 0.05);
    let s0 = cross(dir, -c / dist); let sl = length(s0);
    let side = select(u.right.xyz, s0 / max(sl, 0.05), sl > 0.05);
    let w = mix(C.x, C.y, mix(sqrt(f), ss(0.0, 0.6, f), D.w));
    let wide = max(w, dist * u.right.w * 1.2);
    p = c + side * q.x * wide;
    let rate = 1.7 / max(life, 0.3);
    o.q = vec4f(q.x, f, fract(time * rate) - rate * t, q.y);
    a = C.z * fade * (w / wide) * ss(0.2, 1.2, dist);
    sc = clamp(C.y / (max(life, 0.3) * 1.6), 0.12, 0.6);
  } else if (kind < 2.5) {
    let c = at + (B.xyz + vec3f(wind.x, 0.0, wind.y) * E.w * 0.25) * age * life;
    let r = mix(C.x, C.y, age); let an = seed * 6.283 + age * 0.6; let y = q.y * 2.0 - 1.0;
    let o2 = vec2f(q.x * cos(an) - y * sin(an), q.x * sin(an) + y * cos(an));
    p = c + (u.right.xyz * o2.x + u.up.xyz * o2.y) * r;
    o.q = vec4f(q.x, y, age, seed);
    a = C.z * sin(age * PI) * ss(r, r * 3.0, length(c)); sc = r;
  } else if (kind < 3.5) {
    let y = q.y * 2.0 - 1.0;
    p = at + vec3f(q.x, 0.0, y) * C.x;
    o.q = vec4f(q.x, y, D.y, seed); a = C.z; sc = C.x;
  } else {
    let side = normalize(vec3f(-at.z, 0.0, at.x) + vec3f(1e-4, 0.0, 0.0));
    let grow = sin(age * PI);
    p = at + side * q.x * C.x * (age * 0.6 + 0.7) + vec3f(0.0, q.y * C.y * (grow * 0.6 + 0.6), 0.0);
    o.q = vec4f(q.x, q.y, age, seed); a = C.z * grow; sc = C.x;
  }
  let away = vec3f(p.x - mid.x, 0.6, p.z - mid.y);
  o.n = normalize(normalize(away) + normalize(-p) * 0.35);
  o.s = vec4f(a * far * u.more.w, sc, p.y + u.eye.y - E.z, open(p));
  o.lit = lamps(p);
  o.p = p; o.k = vec3f(kind, seed, D.w);
  o.pos = u.toClip * vec4f(p, 1.0);
  return o;
}

@fragment fn fs(o: O) -> @location(0) vec4f {
  let kind = o.k.x; let seed = o.k.y; let froth = o.k.z;
  let st = vec2f(o.q.x * o.s.y + seed * 7.3, o.q.z + seed * 3.1);
  let gx = dpdx(st); let gy = dpdy(st);
  let fl = o.q.xy * max(o.s.y * 0.9, 0.6); let fx = dpdx(fl); let fy = dpdy(fl);
  let sq = o.q.xy * 0.35 + seed * 5.1; let sx = dpdx(sq); let sy = dpdy(sq);
  var a = 0.0; var tone = 1.0; var thin = 0.5; var n = normalize(o.n);
  if (kind < 1.5) {
    let n1 = textureSampleGrad(Z, tile, st, gx, gy);
    let k2 = vec2f(1.6, 2.0);
    let n2 = textureSampleGrad(Z, tile, st * k2 + 0.37, gx * k2, gy * k2);
    let f = o.q.y; let edge = 1.0 - abs(o.q.x); let body = ss(0.0, 0.8, edge);
    let breakup = ss(mix(-0.1, 0.2, froth), mix(0.5, 1.0, froth), f);
    let surge = (n2.z - 0.5) * mix(0.5, 0.8, froth);
    let dens = n1.x * 0.6 + n2.x * 0.4 + surge;
    let cut = mix(mix(0.4, 0.15, froth), mix(0.78, 0.66, froth), breakup);
    let rope = ss(cut - 0.15, cut + 0.3, dens + (body - 0.6) * 0.5);
    let beads = saturate(max(n1.y, n2.y) * 1.6) * ss(0.0, 0.35, edge);
    let veil = body * body * froth * saturate(n1.z * 0.6 + surge) * mix(1.0, 0.7, breakup);
    a = max(rope * body * mix(1.0, 0.65, breakup) * mix(0.75, 1.0, froth), beads * 0.9) + veil;
    if (kind > 0.5) {
      let puff = saturate(1.0 - length(vec2f(o.q.x, o.q.w * 2.0 - 1.0)));
      a = max(ss(0.35, 0.8, dens + puff * 0.5 - 0.25) * froth, beads) * ss(0.0, 0.5, puff);
    }
    a *= ss(0.0, 0.04, f) * (1.0 - ss(0.65, 1.0, f) * mix(0.3, 0.6, froth));
    tone = (saturate(dens) * 0.7 + 0.5 + beads * 0.5) * mix(mix(0.95, 0.75, froth), 1.1, ss(0.0, 3.0, o.s.z));
    thin = saturate(1.0 - a);
  } else if (kind < 2.5) {
    let m = textureSampleGrad(Z, tile, sq + vec2f(0.0, o.q.z * 0.2), sx, sy).z;
    let r = saturate(1.0 - length(o.q.xy));
    a = r * r * ss(0.2, 0.8, m + r * 0.3) * ss(0.0, o.s.y, o.s.z);
    thin = 1.0;
  } else if (kind < 3.5) {
    let r = length(o.q.xy); let ring = 1.0 - ss(0.2, 1.0, r); let dir = o.q.xy / max(r, 0.05);
    let ph = fract(u.eye.w * 0.5); let ph2 = fract(u.eye.w * 0.5 + 0.5); let w = 1.0 - abs(ph * 2.0 - 1.0);
    let f = mix(textureSampleGrad(Z, tile, fl - dir * ph2 * 0.25 + 0.5, fx, fy), textureSampleGrad(Z, tile, fl - dir * ph * 0.25, fx, fy), w);
    a = ss(1.0 - ring, 1.6 - ring, f.w * 0.75 + f.z * 0.3) * ss(0.0, 0.4, ring);
    n = vec3f(0.0, 1.0, 0.0); thin = 0.0;
  } else {
    let m = textureSampleGrad(Z, tile, vec2f(sq.x * 1.5, sq.y - o.q.z * 0.5), sx, sy);
    let shape = saturate(1.0 - length(vec2f(o.q.x, o.q.y * 0.9)));
    a = ss(0.1, 0.7, shape * 1.4 + m.x - 0.6 + m.y * 0.5) * ss(0.0, 0.15, o.q.y);
  }
  a = saturate(a * o.s.x);
  let dist = length(o.p);
  // Droplets scatter light every way and most of all onward.
  let wrap = dot(n, u.sun.xyz) * 0.5 + 0.5;
  let mu = saturate(dot(o.p / dist, u.sun.xyz));
  let k = wrap * 0.55 + mu * mu * mu * mu * mix(0.5, 1.3, thin);
  let e = (u.light.rgb * k * o.s.w + o.lit * 0.36) / PI + u.amb.rgb * 1.1;
  let c = haze(vec3f(0.72, 0.77, 0.8) * tone * e * u.vapour.w, dist);
  return vec4f(c * a, a);
}
`;

export const VAPOUR =   `${COMMON}
@group(0) @binding(5) var<storage, read> P: array<vec4f>;
@group(0) @binding(6) var Z: texture_2d<f32>;
@group(0) @binding(7) var edgeS: sampler;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) p: vec3f, @location(2) c: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  let A = P[ii * 2u]; let S = P[ii * 2u + 1u];
  let uv = vec2f(f32(vi & 1u), f32(vi >> 1u));
  let base = A.xyz - u.eye.xyz; let r = A.w; let a = S.y * 40.0;
  let t = fract(S.x + u.eye.w * 0.07);
  let reach = ss(620.0, 480.0, length(base));
  let c = base + vec3f(t * t * r * 7.0 + sin(a) * r * 0.5, t * r * 5.0 + r * 0.2, t * t * r * 3.0 + cos(a) * r * 0.5);
  let size = r * (t * 2.2 + 0.9);
  let k = uv - 0.5; let an = a + t * 1.2; let cs = cos(an); let sn = sin(an);
  let off = vec2f(k.x * cs - k.y * sn, k.x * sn + k.y * cs) * size * 2.0;
  var o: O;
  o.p = c + u.right.xyz * off.x + u.up.xyz * off.y;
  o.pos = u.toClip * vec4f(o.p, 1.0);
  o.uv = vec4f(uv, ss(0.0, 0.12, t) * ss(1.0, 0.35, t) * reach * 0.32, size);
  // Lit from above; the underside of a billow stays a little greyer.
  let shade = mix(0.86, 1.08, saturate(off.y / (size * 1.6) * 0.5 + 0.5));
  o.c = vec4f(haze(u.vapour.rgb * shade * mix(0.8, 1.0, open(c)), length(c)), 0.0);
  return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f {
  let m = textureSample(Z, edgeS, o.uv.xy);
  // Soft where a billow meets what stands behind it.
  let d = length(o.p);
  let soft = saturate((length(behind(o.pos.xy)) - d) / max(o.uv.w * 0.6, 0.5));
  let a = m.a * o.uv.z * soft;
  return vec4f(o.c.rgb * m.rgb * a, a);
}
`;

export const COPY =   `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy), 0); }
`;

