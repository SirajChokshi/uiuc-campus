
import { COMMON } from './spray-wgsl.ts';

const LIGHT =   `
/** Droplets scatter light every way and most of all onward. */
fn lit(p: vec3f, n: vec3f, thin: f32, sun: f32, local: vec3f, alb: vec3f) -> vec3f {
  let dist = length(p);
  let wrap = dot(n, u.sun.xyz) * 0.5 + 0.5;
  let mu = saturate(dot(p / dist, u.sun.xyz));
  let k = wrap * 0.55 + mu * mu * mu * mu * mix(0.5, 1.3, thin);
  let e = (u.light.rgb * k * sun + local * 0.36) / PI + u.amb.rgb * 1.1;
  return haze(alb * e * u.vapour.w, dist);
}
`;

export const LATER =   `${COMMON}${LIGHT}
@group(0) @binding(5) var<storage, read> P: array<vec4f>;
@group(0) @binding(6) var Z: texture_2d<f32>;
const G = 9.8;
const SEG = 6.0;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) q: vec4f,
  @location(1) s: vec4f,    // alpha, scale, mode or height, height over the floor
  @location(2) p: vec3f,
  @location(3) n: vec4f,    // normal, sunlight
  @location(4) @interpolate(flat) k: vec3f,
  @location(5) local: vec3f,
};
fn steep(mid: vec2f, floorY: f32) -> f32 { return ss(0.35, 0.7, normalize(vec3f(-mid.x, -floorY, -mid.y)).y); }
fn gustAt(t: f32, E: vec4f) -> f32 { return sin(t * 0.9 + E.x) * 0.35 + sin(t * 2.3 + E.y) * 0.15 + 1.0; }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  let A = P[ii * 5u]; let B = P[ii * 5u + 1u]; let C = P[ii * 5u + 2u]; let D = P[ii * 5u + 3u]; let E = P[ii * 5u + 4u];
  let q = vec2f(f32(vi & 1u) * 2.0 - 1.0, f32(vi >> 1u) / SEG);
  let kind = C.w; let life = A.w; let seed = D.x; let time = u.eye.w;
  let at = A.xyz - u.eye.xyz; let mid = E.xy - u.eye.xz; let wind = u.wind.xz; let floorY = E.z - u.eye.y;
  let age = fract(time / life + B.w);
  let far = 1.0 - ss(u.up.w * 0.75, u.up.w, length(mid));
  var o: O; var p: vec3f; var a: f32; var sc: f32; var mode = 0.0;
  let across = normalize(vec3f(-at.z, 0.0, at.x) + vec3f(1e-4, 0.0, 0.0));
  if (kind < 1.5) {
    var t = mix(D.y, D.z, q.y); var fade = 1.0; mode = B.w;
    if (kind > 0.5) { mode = 0.0; let head = age * (life + D.y); t = clamp(head - (1.0 - q.y) * D.y, 0.0, life); fade = ss(0.05, 0.35, age) * (1.0 - ss(0.8, 1.0, age)); }
    let f = t / life; let born = time - t;
    let push = wind * gustAt(born, E) * E.w * 0.05;
    let spill = min(mode, 1.0); let panel = mode > 1.5;
    let waver = vec2f(sin(born * 5.1 + seed * 40.0), cos(born * 4.3 + seed * 70.0)) * (C.y * select(mix(0.35, 0.15, spill), 0.03, panel)) * f;
    let off = push * t * t + waver;
    let c = at + B.xyz * t + vec3f(off.x, t * t * (-G / 2.0), off.y);
    let dir = normalize(vec3f(B.x, B.y - t * G, B.z) + vec3f(push.x, 0.0, push.y) * t * 2.0 + vec3f(0.0, 1e-4, 0.0));
    let dist = max(length(c), 0.05); let eye = -c / dist;
    let s0 = cross(dir, eye); let sl = length(s0);
    let side = select(select(u.right.xyz, s0 / max(sl, 0.05), sl > 0.05), normalize(vec3f(-B.z, 0.0, B.x) + vec3f(1e-5, 0.0, 0.0)), panel);
    let w = mix(C.x, C.y, select(mix(sqrt(f), ss(0.0, 0.7, f), min(D.w, 1.0)), f, panel));
    let wide = max(w, dist * u.right.w * 1.2);
    p = c + side * q.x * wide;
    let rate = 1.7 / max(life, 0.3);
    o.q = vec4f(q.x, f, fract(time * rate) - rate * t, q.y);
    let facing = select(1.0, mix(0.35, 1.0, ss(-0.3, 0.3, dot(normalize(vec3f(B.x, 0.0, B.z) + vec3f(0.0, 0.0, 1e-5)), eye))), panel);
    a = C.z * fade * facing * (w / wide) * ss(0.2, 1.2, dist);
    sc = select(clamp(C.y / clamp(life * 1.7, 1.2, 3.6), mix(0.06, 0.12, spill), 0.5), 1.0, panel);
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
  } else if (kind > 4.5) {
    let H = C.y; let fly = sqrt(H * 2.0 / G) * q.y * 1.4;
    let push = wind * gustAt(time, E) * E.w * 0.05 * fly * fly;
    let bob = sin(time * 1.7 + seed * 30.0) * 0.03 + sin(time * 4.1 + seed * 50.0) * 0.015 + 1.0;
    let lean = ss(0.5, 1.0, normalize(-at).y) * q.y * H * 0.6;
    let pad = select(1.6, 1.15, D.w < 0.95);
    p = at + across * q.x * C.x * pad + vec3f(push.x, q.y * H * bob, push.y) + vec3f(across.z, 0.0, -across.x) * lean;
    o.q = vec4f(q.x * pad, q.y, 0.0, 0.0);
    a = C.z * select(1.0, 1.0 - steep(mid, at.y), D.w < 0.95 && D.y < 0.5) * ss(0.2, 1.2, length(at));
    sc = C.x; mode = H;
  } else {
    let grow = sin(age * PI);
    p = at + across * q.x * C.x * (age * 0.6 + 0.7) + vec3f(0.0, q.y * C.y * (grow * 0.6 + 0.6), 0.0);
    o.q = vec4f(q.x, q.y, age, seed); a = C.z * grow; sc = C.x;
  }
  var froth = D.w;
  if (D.w > 1.5) { a *= steep(mid, floorY) * 3.0 + 1.0; froth -= 2.0; }
  let even = select(0.35, 2.5, kind > 4.5 && D.z > 0.5);
  o.n = vec4f(normalize(normalize(vec3f(p.x - mid.x, 0.6, p.z - mid.y)) + normalize(-p) * even), open(p));
  o.s = vec4f(a * far * u.more.w, sc, mode, p.y - floorY);
  o.local = lamps(p);
  o.p = p; o.k = vec3f(kind, seed, froth);
  o.pos = u.toClip * vec4f(p, 1.0);
  return o;
}

fn tap(st: vec2f, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(Z, tile, st, gx, gy); }
fn hash1(n: f32) -> f32 { return fract(sin(n * 12.9898) * 43758.5453); }

/** A dome of falling water. Returns alpha and tone. */
fn veil(x: f32, y: f32, reach: f32, H: f32, inner: f32, seed: f32, gx: vec2f, gy: vec2f) -> vec2f {
  let time = u.eye.w; let ax = abs(x); let off = vec2f(seed * 7.3, seed * 3.1);
  let sc = clamp(H * 0.5, 1.2, 2.4); let dx = gx / sc; let dy = gy / sc;
  let wob = tap(vec2f(x * 0.45, y * 0.3 + fract(time * 0.12)) + off, dx * 0.5, dy * 0.5).z;
  let top = (1.0 - ax * ax * 0.75) * 0.95 + (wob - 0.5) * 0.08;
  let yy = clamp(y / max(top, 0.2), 0.0, 1.0);
  let s = sqrt(1.0 - yy + 0.004) * 0.5 + 0.5;
  let across = x / s * reach / sc; let run = s * H * 1.8 / sc;
  let f1 = tap(vec2f(across * 0.9, run * 0.7 - fract(time * 0.9)) + off, dx * 0.7, dy * 0.7);
  let mx = x * reach / sc; let my = y * H / sc;
  let f3 = tap(vec2f(mx * 1.1, my * 0.8 + fract(time * 1.1)) + off + 0.5, dx * 0.7, dy * 0.7);
  let fan = x / (y + 0.12);
  let f4 = tap(vec2f(fan * reach / sc * 0.6, my * 0.7 - fract(time * 1.2)) + off + 0.25, dx * 0.7, dy * 0.7);
  let b = across * 9.0 + seed * 20.0 + wob * 3.0;
  let bundle = sin(b) * 0.3 + sin(b * 2.3 + 1.7) * 0.2 + 0.5;
  let r = ax / s + (wob - 0.5) * 0.14;
  let outer = 1.0 - ss(0.78, 1.08, r);
  let shell = outer * max(ss(inner * 0.6, inner + 0.2, r), ss(0.6, 0.88, yy) * 0.85) * mix(0.45, 1.35, ss(0.3, 0.7, bundle));
  let face = outer * mix(0.42, 0.2, inner);
  let rise = (1.0 - ss(0.15, 0.6, abs(fan))) * (1.0 - ss(0.7, 0.95, yy));
  let crown = (1.0 - ss(0.8, 1.0, yy - (f1.x + f3.y) * 0.08)) * (1.0 - ss(0.92, 1.0, y));
  let foot = ss(0.0, 0.1, y) * mix(0.6, 1.0, ss(0.0, 0.5, y));
  let br = ss(0.55, 0.95, s);
  let water = ((f1.x * mix(2.1, 1.2, br) + f1.y * mix(1.0, 2.3, br)) * shell + (f3.y * 1.4 + f3.x * 0.5) * face + (f4.x * 1.3 + f4.y * 0.5) * rise) * (f1.z * 0.8 + 0.6);
  return vec2f(min(water + shell * 0.04, 1.5) * crown * foot, saturate(water) * 0.45 + 0.85);
}

/** One panel of a curtain of trickles. */
fn fall(x: f32, f: f32, run: f32, full: f32, seed: f32, gx: vec2f, gy: vec2f) -> vec2f {
  let k = vec2f(0.22, 0.5); let k2 = vec2f(0.31, 1.0); let st = vec2f(x, run);
  let n = tap(st * k + vec2f(seed * 7.3, seed * 3.1), gx * k, gy * k);
  let n2 = tap(st * k2 + vec2f(seed * 3.7, seed * 5.3), gx * k2, gy * k2);
  let l = (x * 0.5 + 0.5) * 5.0; let id = floor(l) + seed * 97.0;
  let h1 = hash1(id); let h2 = hash1(id + 31.7); let h3 = hash1(id + 7.1); let h = h1 + h3 * 0.37;
  let bead = sin((run * 2.0 + h) * 6.2832) * 0.3 + sin((run * 5.0 + h * 3.7) * 6.2832) * 0.2 + 0.5;
  let br = ss(h3 * 0.3 + 0.2, 1.1, f);
  let d = abs(fract(l) - ((h1 - 0.5) * 0.4 + 0.5 + (bead - 0.5) * br * 0.2));
  let px = max(abs(gx.x), abs(gy.x)) * 2.5; let blur = ss(0.25, 0.9, px);
  let wid = mix(0.12, 0.3, h3) * mix(1.3, 0.8, f) * (bead * 0.6 + 0.7);
  let line = mix(1.0 - ss(0.0, wid + px * 0.6, d), wid * 1.2, blur);
  let on = (1.0 - ss(full - 0.15, full + 0.15, h2 * 0.9)) * mix(0.5, 1.1, h1);
  let pulse = mix(bead * 0.6 + 0.55, ss(0.25, 0.85, bead) * 1.1 + 0.35, br);
  let trickle = line * on * mix(pulse, 0.75, blur);
  let loose = (n.x * 0.7 + n2.y * br * 0.9) * (full + 0.3);
  let sheet = mix(0.22, 0.04, ss(0.0, 0.7, f)) * (n.z + 0.3) * full;
  return vec2f((trickle + loose + sheet) * ss(0.0, 0.04, f), saturate(trickle + loose) * 0.45 + 0.85);
}

/** An upright plume. */
fn plume(x: f32, y: f32, w: f32, H: f32, seed: f32, gx: vec2f, gy: vec2f) -> vec2f {
  let time = u.eye.w; let sc = clamp(H * 0.45, 0.9, 2.6);
  let m = vec2f(x * w, y * H) / sc; let mx = gx / sc; let my = gy / sc; let o = vec2f(seed * 7.3, seed * 3.1);
  let up = tap(vec2f(m.x * 0.91, m.y * 0.7 - fract(time * 1.1)) + o, mx * 0.8, my * 0.8);
  let up2 = tap(vec2f(m.x * 1.33, m.y * 0.9 - fract(time * 0.8)) + o.yx, mx, my);
  let dn = tap(vec2f(m.x * 0.77, m.y * 0.9 + fract(time * 0.9)) + o + 0.5, mx * 0.8, my * 0.8);
  let reach = tap(vec2f(x * 0.7, fract(time * 0.15)) + o, vec2f(mx.x, 0.0), vec2f(my.x, 0.0)).z;
  let ax = abs(x); let waist = mix(0.45, 1.0, ss(0.0, 0.45, y));
  let crownY = (reach - 0.5) * 0.25 + 0.9 - ax * ax * 0.12;
  let topK = (1.0 - ss(crownY - 0.35, crownY + 0.05, y - (up.x + up2.y) * 0.12)) * (1.0 - ss(0.85, 1.0, y));
  let core = 1.0 - ss(waist * 0.45, waist * 1.15, ax);
  let skirt = (1.0 - ss(0.5, 1.5, ax)) * (1.0 - ss(0.6, 0.95, y));
  let thread = (up.x + up2.x * 0.5) * core * mix(1.9, 1.35, y);
  let beads = (up2.y * core * mix(0.5, 1.5, y) + (dn.y + dn.x * 0.3) * skirt * 0.7) * 1.45;
  let mist = core * core * 0.09 * (up.z + 0.5);
  return vec2f(((thread + beads) * (up.z * 0.8 + 0.6) + mist) * topK * ss(0.0, 0.04, y), saturate(thread + beads) * 0.45 + 0.85);
}

@fragment fn fs(o: O) -> @location(0) vec4f {
  let kind = o.k.x; let seed = o.k.y; let froth = o.k.z; let time = u.eye.w;
  let st = vec2f(o.q.x * o.s.y + seed * 7.3, o.q.z + seed * 3.1); let gx = dpdx(st); let gy = dpdy(st);
  let fl = o.q.xy * max(o.s.y * 0.9, 0.6); let fx = dpdx(fl); let fy = dpdy(fl);
  let sq = o.q.xy * 0.35 + seed * 5.1; let sx = dpdx(sq); let sy = dpdy(sq);
  let pm = o.q.xy * o.s.yz; let px = dpdx(pm); let py = dpdy(pm);
  var a = 0.0; var tone = 1.0; var thin = 0.5; var n = normalize(o.n.xyz);
  if (kind < 0.5 && o.s.z > 1.5) {
    let r = fall(o.q.x, o.q.y, o.q.z, froth, seed, gx, gy); a = r.x; tone = r.y; thin = saturate(1.0 - a);
  } else if (kind < 1.5) {
    let n1 = tap(st, gx * 0.6, gy * 0.6); let k2 = vec2f(1.5, 2.0);
    let n2 = tap(st * k2 + 0.37, gx * k2 * 0.6, gy * k2 * 0.6);
    let f = o.q.y; let body = ss(0.0, 0.7, 1.0 - abs(o.q.x));
    let br = ss(mix(0.2, 0.1, froth), mix(0.8, 0.5, froth), f);
    let surge = n1.z * 1.4 + 0.3;
    let thread = (n1.x + n2.x * 0.3) * mix(1.6, mix(1.0, 0.65, froth), br);
    let beads = (n1.y + n2.y * 0.4) * mix(0.6, 2.0, br);
    a = (thread + beads) * surge * body + body * body * mix(0.03, 0.08, froth) * surge;
    if (kind > 0.5) {
      let puff = saturate(1.0 - length(vec2f(o.q.x, o.q.w * 2.0 - 1.0)));
      a = (n1.y + n2.y * 0.6 + n1.x * 0.4) * ss(0.0, 0.7, puff) * 0.8;
    }
    let crowd = (ss(0.1, 0.6, f) * 0.8 + 0.2) * ss(0.0, 0.05, f) * (1.0 - ss(0.6, 1.0, f) * 0.75);
    a *= mix(crowd, ss(0.0, 0.04, f) * mix(1.1, 0.7, f), o.s.z);
    tone = saturate(thread + beads) * 0.45 + 0.85; thin = saturate(1.0 - a);
  } else if (kind < 2.5) {
    let m = tap(sq + vec2f(0.0, o.q.z * 0.2), sx, sy).z;
    a = ss(0.0, 1.0, saturate(1.0 - length(o.q.xy))) * mix(0.45, 1.2, ss(0.15, 0.85, m)) * ss(0.0, o.s.y * 0.6, o.s.w);
    thin = 1.0;
  } else if (kind < 3.5) {
    let r = length(o.q.xy); let ring = 1.0 - ss(0.2, 1.0, r); let dir = o.q.xy / max(r, 0.05);
    let ph = fract(time * 0.5); let ph2 = fract(time * 0.5 + 0.5);
    let f = mix(tap(fl - dir * ph2 * 0.25 + 0.5, fx, fy), tap(fl - dir * ph * 0.25, fx, fy), 1.0 - abs(ph * 2.0 - 1.0));
    if (o.q.z > 0.5) {
      let wv = fract(r * 4.0 - time * 1.3 + seed + f.z * 0.8);
      a = ss(0.6, 0.85, wv) * (1.0 - ss(0.85, 1.0, wv)) * ss(0.15, 0.35, r) * (1.0 - ss(0.35, 1.0, r)) * ss(0.35, 0.75, f.z);
    } else { a = ss(1.0 - ring, 1.6 - ring, f.w * 0.75 + f.z * 0.3) * ss(0.0, 0.4, ring); }
    n = vec3f(0.0, 1.0, 0.0); thin = 0.0;
  } else if (kind > 4.5) {
    var r: vec2f;
    if (froth < 0.95) { r = veil(o.q.x, o.q.y, o.s.y, o.s.z, froth, seed, px, py); } else { r = plume(o.q.x, o.q.y, o.s.y, o.s.z, seed, px, py); }
    a = r.x; tone = r.y; thin = saturate(1.0 - a);
  } else {
    let m = tap(vec2f(sq.x * 1.5, sq.y - o.q.z * 0.5), sx, sy);
    a = saturate(1.0 - length(vec2f(o.q.x, o.q.y * 0.9))) * (m.x + m.y + 0.25) * ss(0.0, 0.15, o.q.y);
  }
  a = saturate(a * o.s.x);
  return vec4f(lit(o.p, n, thin, o.n.w, o.local, vec3f(0.8, 0.85, 0.88) * tone) * a, a);
}
`;

export const FLOW =   `${COMMON}
@group(0) @binding(5) var<storage, read> M: array<vec4f>;   // per mesh: colour
@group(0) @binding(6) var Z: texture_2d<f32>;
@group(0) @binding(7) var edgeS: sampler;
struct I { @location(0) w: vec3f, @location(1) g: vec3f, @location(2) uv: vec2f, @location(3) span: vec4f };
struct O { @builtin(position) pos: vec4f, @location(0) g: vec3f, @location(1) uv: vec2f, @location(2) span: vec4f, @location(3) p: vec3f, @location(4) e: vec3f };
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1.0, 0.0)), w.x), mix(hash2(i + vec2f(0.0, 1.0)), hash2(i + vec2f(1.0, 1.0)), w.x), w.y);
}
@vertex fn vs(i: I) -> O {
  let time = u.eye.w % 600.0; let g = i.g;
  let down = 1.0 - ss(i.span.x - 0.6, i.span.x, g.y);
  let ph = time * 11.0 + g.y * 9.0 + g.x * 17.0 + g.z * 13.0;
  var o: O;
  o.p = i.w - u.eye.xyz + vec3f(sin(ph), cos(ph * 1.3), cos(ph * 0.8)) * down * 0.006;
  o.pos = u.toClip * vec4f(o.p, 1.0);
  o.g = g; o.uv = i.uv; o.span = i.span;
  let n = normalize(vec3f(g.x, 0.3, g.z) + vec3f(1e-4, 0.0, 0.0));
  o.e = plainLight(o.p, 0.3 + 0.5 * saturate(dot(n, u.sun.xyz))) * 0.65;
  return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f {
  let time = u.eye.w % 600.0; let g = o.g;
  let fallen = saturate((o.span.x - g.y) / (o.span.x - o.span.y));
  let s = sqrt(fallen + 0.05) * 9.0;
  let around = atan2(g.z, g.x) * 14.0 + length(g.xz) * 6.0;
  let run = s - time * 7.0;
  let surge = noise(vec2f(around, run)) * 0.65 + noise(vec2f(around * 2.3, run * 2.1 - time * 3.0)) * 0.35;
  let k = mix(1.0, ss(0.25, 0.75, surge) * 1.1 + 0.5, (ss(0.0, 0.5, fallen) * 0.7 + 0.3) * o.span.z);
  let c = textureSample(Z, edgeS, o.uv) * M[i32(o.span.w)];
  let a = saturate(c.a * k) * u.more.w * (1.0 - ss(u.up.w * 0.75, u.up.w, length(o.p.xz)));
  return vec4f(haze(c.rgb * o.e * u.vapour.w, length(o.p)) * a, a);
}
`;
