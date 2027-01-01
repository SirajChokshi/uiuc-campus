
import { MIRROR } from './spray-mirror-wgsl.ts';
import { COMMON } from './spray-wgsl.ts';

const FOAM = 0.45;

const RINGS =   `
fn wakeAt(p: vec3f, w: vec2f, foot: f32, tol: f32, D: ptr<function, Stir>) {
  for (var i = 0; i < i32(u.more.x); i++) {
    let j = u.rings[i]; let v = p.xz - j.xy; let r = length(v) + 1e-3;
    let x = r - (j.z * 0.9 + 0.15);
    if (abs(x) > 1.4 || abs(p.y - j.w) > tol) { continue; }
    let k = exp(x * x * -3.0) * (1.0 - ss(0.5, 4.0, j.z));
    (*D).slope += v / r * sin(x * 14.0) * k * 0.14 * (1.0 - ss(0.15, 0.45, foot));
    (*D).stir = max((*D).stir, k);
    (*D).churn = max((*D).churn, (1.0 - ss(0.1, 0.6, r - j.z * 0.5)) * (1.0 - ss(0.0, 1.2, j.z)) * FOAM);
    (*D).level = j.w;
  }
  // Live's rings ride on its wind ripples, which break them up. The engine's calmer mirror has fewer.
  if ((*D).stir > 0.0) {
    let t = u.eye.w;
    let g = wave(w / 6.7 - vec2f(fract(t * 0.11), 0.0), 6.7, foot) * 0.75 + wave(w.yx / 2.3 - vec2f(fract(t * 0.2), 0.3), 2.3, foot).yx * 0.6;
    (*D).slope += g * 0.035 * saturate((*D).stir * 1.5);
  }
}
fn rainAt(p: vec3f, w: vec2f, foot: f32, dist: f32, V: vec3f, tol: f32, D: ptr<function, Stir>) {}
`;

const RAIN = [[0.5, 0.3, 0.9, 11.7], [0.36, 1.9, 1.2, 47.3], [0.26, 3.4, 1.6, 83.1]];

const TRAIL =   `
const LIFE = 3.0; const BODY = 0.3; const SPREAD = 0.95; const REACH = 3.75;

fn wakeAt(p: vec3f, w: vec2f, foot: f32, tol: f32, D: ptr<function, Stir>) {
  var near = vec4f(REACH, 0.0, LIFE, 0.0); var best = REACH * REACH; var level = 1e9;
  for (var i = 0; i < i32(u.more.x); i++) {
    let j = u.rings[i]; let s = u.runs[i]; let v = p.xz - j.xy;
    if (dot(v, v) > 68.0 || abs(p.y - j.w) > tol) { continue; }
    let t = saturate(dot(v, s.xy) / max(dot(s.xy, s.xy), 1e-4));
    let o = v - s.xy * t; let r2 = dot(o, o);
    if (r2 < best) { best = r2; near = vec4f(o, max(j.z - s.z * t, 0.0), s.w); level = j.w; }
  }
  if (best >= REACH * REACH) { return; }
  (*D).level = level;
  let time = u.eye.w;
  let mid = textureSampleLevel(Z, tile, w / 11.3, log2(max(foot * 256.0 / 11.3, 1.0)));
  let r = length(near.xy) + 1e-3; let dir = near.xy / r; let age = near.z;
  let life = 1.0 - ss(0.6, LIFE, age);
  let k = life * (life * 0.5 + 0.5) * near.w;
  let drift = dir * age * 0.25;
  let q = w - drift;
  let g1 = wave(q / 2.6 + vec2f(fract(time * 0.11), 0.0), 2.6, foot);
  let g2 = wave(q.yx / 1.9 + vec2f(fract(time * -0.13), 0.37), 1.9, foot).yx;
  let front = age * SPREAD + BODY;
  let x = r - front + (mid.y - 0.5) * 0.7 + dot(g1, dir) * 0.06;
  let e = x / (age * 0.18 + 0.24);
  let env = exp(e * e * select(-0.7, -4.0, e > 0.0));
  let group = mix(0.65, 1.25, ss(0.3, 0.7, mid.x));
  let arm = cos(x * 13.0 + (mid.x - 0.5) * 8.0) * env * (1.0 - ss(0.08, 0.3, foot)) * group * mix(1.0, 0.7, saturate(age / 2.5));
  let core = (1.0 - ss(front * 0.4, front + 0.15, r)) * mix(1.0, 0.45, saturate(age / 1.5));
  (*D).slope += (dir * arm * 0.42 + (g1 + g2) * (core * 0.13 + env * 0.07)) * k;
  let bub = (1.0 - ss(0.1, 0.45, r)) * (1.0 - ss(0.05, 0.6, age)) * near.w;
  if (bub > 0.01) {
    let q3 = w - drift * 1.5 + g1 * 0.03;
    let fine = textureSampleLevel(Z, tile, q3 / 0.9, log2(max(foot * 256.0 / 0.9, 1.0)));
    let clump = textureSampleLevel(Z, tile, q3 / 2.3 + 0.21, log2(max(foot * 256.0 / 2.3, 1.0))).y;
    let m = ss(0.5, 0.9, fine.w * 0.7 + fine.z * 0.3 + (clump - 0.5) * 0.6 + (bub - 0.7) * 0.4);
    (*D).top = vec4f(0.62, 0.64, 0.64, m * saturate(bub * 1.6) * (1.0 - ss(0.03, 0.1, foot)) * 0.28);
  }
}

fn hash4(c: vec2f) -> vec4f {
  var q = fract(c.xyxy * vec4f(0.1031, 0.103, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
fn fmod(a: vec2f, b: f32) -> vec2f { return a - b * floor(a / b); }
fn sheet(w: vec2f, size: f32, a: f32, vel: f32, foot: f32) -> vec2f {
  let l = length(u.wind.xz); let h = select(vec2f(1.0, 0.0), u.wind.xz / max(l, 1e-4), l > 1e-3);
  let c = cos(a); let s = sin(a); let d = vec2f(h.x * c - h.y * s, h.x * s + h.y * c);
  let g = wave(vec2f(dot(w, d), w.y * d.x - w.x * d.y) / size - vec2f(fract(u.eye.w * vel / size), 0.0), size, foot);
  return vec2f(g.x * d.x - g.y * d.y, g.x * d.y + g.y * d.x);
}
fn drops(w: vec2f, cell: f32, turn: f32, rate: f32, seed: f32, grain: f32, share: f32, drop: ptr<function, f32>) -> vec2f {
  let held = 1.0 - ss(0.09, 0.2, grain / cell);
  if (held <= 0.0) { return vec2f(0.0); }
  let cs = cos(turn); let sn = sin(turn);
  let g = vec2f(w.x * cs + w.y * sn, w.y * cs - w.x * sn) / cell;
  let base = floor(g - 0.5); let rel = g - base; let px = grain / cell;
  let wv = min(max(0.1, px * 2.2), 0.2); let thin = min(0.18 / wv, 1.0);
  let sr = max(0.014 / cell, px * 0.8); let sk = min(0.035 / cell / sr, 1.0);
  var acc = vec2f(0.0);
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i & 1), f32(i >> 1));
    let id = fmod(base + o, 512.0) + seed;
    let own = hash4(id);
    let clock = u.eye.w * (own.x * 0.5 + 0.75) * rate + own.y;
    let age = fract(clock); let n = floor(clock) % 256.0;
    let h = hash4(id + vec2f(n * 7.31, n * 3.17));
    let on = saturate((share * 1.1 - h.w) * 10.0);
    let v = rel - (h.xy + o); let r = length(v) + 1e-4;
    let x = (r - sqrt(age) * mix(0.6, 1.0, h.z) * 0.4) / wv;
    let env = exp(x * x * select(-0.35, -3.0, x > 0.0));
    let life = ss(0.0, 0.06, age) * (1.0 - age) * mix(1.0, 1.0 - age, 0.5);
    acc += v / r * (sin(x * 5.5) * env * life * on * (1.0 - ss(0.425, 0.5, r)) * mix(0.6, 1.1, h.z) * thin);
    let sp = (1.0 - ss(sr * 0.1, sr, r)) * (1.0 - ss(0.03, 0.16, age)) * ss(0.2, 0.5, h.z) * on;
    *drop = max(*drop, sp * sk * held);
  }
  return vec2f(acc.x * cs - acc.y * sn, acc.x * sn + acc.y * cs) * held;
}
fn rainAt(p: vec3f, w: vec2f, foot: f32, dist: f32, V: vec3f, tol: f32, D: ptr<function, Stir>) {
  let rain = u.wet.x;
  if (rain <= 0.01 || dist > 60.0 || abs(p.y - u.wet.y) > tol * 2.0) { return; }
  let moving = u.wet.z; let fade = 1.0 - ss(40.0, 60.0, dist);
  (*D).level = p.y;
  (*D).slope += (sheet(w, 1.3, 0.9, 0.35, foot * 1.4) + sheet(w, 1.1, -1.3, 0.3, foot * 1.4)) * rain * mix(0.025, 0.012, moving) * fade;
  let storm = ss(0.65, 1.0, rain);
  if (storm > 0.01) {
    let gust = textureSampleLevel(Z, tile, w / 53.0, 0.0).y;
    let chop = sheet(w, 11.0, 0.45, 1.0, foot * 1.6) + sheet(w, 4.6, -0.5, 0.7, foot * 1.8) * 0.8;
    (*D).slope += chop * storm * mix(0.7, 1.3, ss(0.3, 0.7, gust)) * mix(1.0, 0.6, moving) * mix(1.0, 0.6, ss(0.15, 0.8, foot)) * 0.15 * fade;
  }
  (*D).mist = rain * rain * mix(0.5, 1.0, ss(3.0, 20.0, dist)) * fade;
  let grain = sqrt(foot * dist * u.right.w / sqrt(max(V.y, 0.08)));
  if (dist < 40.0 && grain < 0.1) {
    let share = saturate(rain * 1.25); var drop = 0.0; var sum = vec2f(0.0);
${RAIN.map(([c, t, r, s]) => `    sum += drops(w, ${c}, ${t}, ${r}, ${s}, grain, share, &drop);`).join('\n')}
    (*D).slope += sum * (1.0 - ss(14.0, 40.0, dist)) * mix(0.7, 1.0, rain) * mix(0.85, 0.6, moving);
    let a = drop * (1.0 - ss(6.0, 16.0, dist)) * 0.6;
    if (a > (*D).top.a) { (*D).top = vec4f(0.8, 0.82, 0.85, a); }
  }
}
`;

export const wakeCode = (trail: boolean) =>   `${COMMON}
@group(0) @binding(5) var src: texture_2d<f32>;
@group(0) @binding(6) var Z: texture_2d<f32>;
@group(0) @binding(7) var edgeS: sampler;
@group(0) @binding(8) var gT: texture_2d<f32>;
${MIRROR}
@group(0) @binding(9) var W: texture_2d<f32>;
fn wave(q: vec2f, size: f32, foot: f32) -> vec2f {
  return (textureSampleLevel(W, tile, q, log2(max(foot * 256.0 / size, 1.0))).xy * 255.0 - 128.0) * (3.0 / 127.0);
}
struct Stir { slope: vec2f, churn: f32, level: f32, mist: f32, top: vec4f, stir: f32 };
const FOAM = ${FOAM.toFixed(2)};
${trail ? TRAIL : RINGS}

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(mix(u.rect.xy, u.rect.zw, vec2f(f32(i & 1u), f32(i >> 1u))), 0.0, 1.0);
}
/** Exact unpolarised Fresnel reflectance of water. */
fn fres(c0: f32) -> f32 {
  let c = saturate(c0); let g = sqrt(c * c + 0.7769); let a = (g - c) / (g + c); let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return a * a * (b * b + 1.0) * 0.5;
}
fn wet(q: vec2i, p: vec3f, y: f32, tol: f32) -> f32 {
  var m = 1.0 - ss(tol * 0.5, tol, abs(p.y - y));
  if (u.amb.w > 0.5) {
    let g = textureLoad(gT, q, 0);
    // Water is glossy ground (family 2).
    m *= step(g.z, 0.2) * step(abs(g.w * 255.0 - 3.0), 0.5);
  }
  return m;
}
/** Tilt of the engine's own ripples at this pixel. */
fn under(q: vec2i) -> vec2f {
  // The screen trace of the newer ponds ignores the G-buffer's coarse normal.
  if (u.amb.w < 0.5 || (u.sky.w > 1.5 && u.sky.y > 1.5)) { return vec2f(0.0); }
  let e = textureLoad(gT, q, 0).xy * 2.0 - 1.0;
  let y = 1.0 - abs(e.x) - abs(e.y);
  return select(vec2f(0.0), e / max(y, 0.5), y > 0.5);
}
fn sat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(lum(c)), c, k), vec3f(0.0)); }
fn dayK() -> f32 { return ss(0.06, 0.22, u.sun.y) * ss(0.3, 1.5, lum(u.light.rgb)); }
fn mirror(c: f32, dist: f32) -> f32 {
  if (u.sky.y < 0.5) { let k = 1.0 - saturate(c); return 0.02 + 0.98 * k * k * k * k * k; }
  return min(fres(max(c, 0.02)) * mix(1.3, 2.0, ss(10.0, 60.0, dist)), 0.97);
}
/** Light the body of the engine's fitted water returns, before Fresnel. */
fn bodyOf(V: vec3f, sunE: vec3f) -> vec3f {
  let k = i32(u.sky.z); let pond = u.sky.y > 1.5; let day = dayK();
  var shade = vec3f(0.040, 0.043, 0.012); var lit = vec3f(0.058, 0.064, 0.026);
  if (k == 1) { shade = select(vec3f(0.050, 0.047, 0.010), vec3f(0.050, 0.047, 0.004), pond); lit = select(vec3f(0.100, 0.096, 0.022), vec3f(0.140, 0.130, 0.006), pond); }
  if (k == 4) { shade = vec3f(0.044, 0.044, 0.010); lit = select(vec3f(0.070, 0.068, 0.012), vec3f(0.070, 0.068, 0.028), pond); }
  if (k == 6) { shade = select(vec3f(0.040, 0.044, 0.010), vec3f(0.040, 0.044, 0.009), pond); lit = select(vec3f(0.060, 0.066, 0.022), vec3f(0.062, 0.066, 0.018), pond); }
  let ease = mix(0.45, 1.0, ss(0.12, 0.46, V.y));
  let fill = sat(u.amb.rgb, 0.6) * mix(0.8, select(1.2, 1.5, pond), day);
  return sunE * lit * ease * select(0.75, 1.0, pond) * (1.0 - fres(saturate(u.sun.y))) + fill * shade;
}
/** What the engine makes of scenery seen in its water. */
fn graded(c: vec3f) -> vec3f {
  if (u.sky.y < 0.5) { return c; }
  let pond = u.sky.y > 1.5; let day = dayK();
  return sat(c, mix(1.0, select(1.3, 1.35, pond), day)) * mix(1.0, select(0.8, 1.15, pond), day);
}
/** Where on screen the level surface mirrors the point that ray R from p reaches after far. */
fn seenAt(p: vec3f, R: vec3f, far: f32) -> vec3f {
  let t = p + R * far;
  return toUV(vec3f(t.x, 2.0 * p.y - t.y, t.z));
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(pos.xy);
  let p = behind(pos.xy);
  let dist = length(p); let V = -p / dist;
  let foot = dist * u.right.w / max(V.y, 0.08);
  let tol = 0.12 + dist * 0.004;
  let w = p.xz + u.eye.xz;
  let time = u.eye.w;
  let lod = log2(max(foot * 256.0 / 2.9, 1.0));
  var froth = textureSampleLevel(Z, tile, w / 2.9, lod).z;
  var D = Stir(vec2f(0.0), 0.0, 1e9, 0.0, vec4f(0.0), 0.0);
  wakeAt(p, w, foot, tol, &D);
  for (var i = 0; i < i32(u.more.y); i++) {
    let j = u.jets[i]; let v = p.xz - j.xy; let r = length(v) + 1e-3; let reach = u.reach[i].x;
    if (r > reach * 6.0 || abs(p.y - j.w) > tol) { continue; }
    let dir = v / r; let rr = r / reach;
    let ph = fract(time * 0.4); let ph2 = fract(time * 0.4 + 0.5); let wg = 1.0 - abs(ph * 2.0 - 1.0);
    let even = 1.0 / sqrt(wg * wg + (1.0 - wg) * (1.0 - wg));
    let run = dir * ss(0.0, 0.5, rr) * 1.4;
    let q0 = w - run * ph; let q1 = w - run * ph2 + vec2f(3.1, 1.7);
    let mid = textureSampleLevel(Z, tile, w / 11.3, max(lod - 2.0, 0.0)).y;
    let k = exp(max(rr - 0.9, 0.0) * -0.8) * (1.0 - ss(4.5, 6.0, rr)) * j.z;
    let rings = sin(r * 9.0 - time * 6.5 + mid * 8.0) * (1.0 - ss(0.1, 0.4, foot));
    let c0 = textureSampleLevel(Z, tile, q0 / 2.9, lod).xy - 0.5; let c1 = textureSampleLevel(Z, tile, q1 / 2.9, lod).xy - 0.5;
    D.slope += (dir * rings * 0.05 + (c0 * wg + c1 * (1.0 - wg)) * even * 0.3 * (1.0 - ss(0.1, 0.5, foot))) * k;
    let l0 = textureSampleLevel(Z, tile, q0 / 3.7, lod).z - 0.5; let l1 = textureSampleLevel(Z, tile, q1 / 3.7, lod).z - 0.5;
    froth = mix(froth, (l0 * wg + l1 * (1.0 - wg)) * even * 0.6 + 0.62, 1.0 - ss(1.2, 1.8, rr));
    D.churn = max(D.churn, (1.0 - ss(0.3, 1.5, rr + (mid - 0.5) * 0.8)) * 0.75 * j.z);
    D.level = j.w;
  }
  rainAt(p, w, foot, dist, V, tol, &D);
  let m = wet(q, p, D.level, tol);
  let steep = length(D.slope);
  if (m <= 0.0 || (steep < 5e-4 && D.churn < 0.05 && D.top.a <= 0.0 && D.mist <= 0.0)) { discard; }
  // Stock water is less of a mirror than live's, and the same tilt reads harsher on it.
  let slope = D.slope * u.more.z * select(1.0, 0.5, u.sky.y < 0.5);
  let base = textureLoad(src, q, 0).rgb;
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let lit = open(p + vec3f(0.0, 0.1, 0.0));
  let sunE = u.light.rgb * saturate(u.sun.y) * lit / PI;
  let local = lamps(p) / PI;

  var c = base;
  if (steep > 5e-4) {
    // Live's trace follows part of the tilt. The engine's own ripples stay underneath.
    let t0 = under(q); let t1 = vec2f(-slope.x, -slope.y);
    let ease = mix(mix(0.45, 0.3, u.wet.z), 0.7, ss(6.0, 80.0, dist)) * (1.0 - D.mist * 0.6);
    let R0 = upward(reflect(-V, normalize(vec3f(t0.x, 1.0, t0.y))));
    let R1 = normalize(mix(upward(reflect(-V, normalize(vec3f(t0.x + t1.x, 1.0, t0.y + t1.y)))), R0, ease));
    let n0 = normalize(vec3f(t0.x, 1.0, t0.y));
    let f0 = mirror(dot(n0, V), dist); let f1 = mirror(dot(normalize(vec3f(t0.x + t1.x, 1.0, t0.y + t1.y)), V), dist);
    let h0 = trace(p, R0, 0.4, 1.6, 15);
    let far = select(400.0, h0.z, h0.z > 0.0);
    // The same image, read where the level water already shows it, keeps the engine's own grading.
    let a0 = seenAt(p, R0, far); let a1 = seenAt(p, R1, far);
    let st = pos.xy * u.size.zw + (a1.xy - a0.xy);
    var moved = base; var held = 0.0; var fm = f0;
    if (a1.z > 0.1 && all(st > vec2f(0.0)) && all(st < vec2f(1.0))) {
      let b = behindUV(st);
      held = wet(vec2i(st * u.size.xy), b, D.level, tol) * edgeOf(st);
      moved = scene(st); fm = mirror(-normalize(b).y, length(b));
    }
    // Split the pixel into body and mirror.
    var body: vec3f;
    if (u.sky.y > 0.5) { body = min(bodyOf(V, sunE), base / max(1.0 - f0, 0.05) * 0.9); }
    else {
      var m0: vec3f;
      if (h0.z > 0.0) { m0 = min(scene(h0.xy), vec3f(8.0)); } else { m0 = skyward(p, R0); }
      body = max(base - m0 * f0, base * 0.3) / max(1.0 - f0, 0.05);
    }
    var m1 = max(moved - body * (1.0 - fm), vec3f(0.0)) / max(fm, 0.02);
    if (held < 0.99) {
      let own = max(base - body * (1.0 - f0), vec3f(0.0)) / max(f0, 0.02);
      let s1 = toUV(p + R1 * far); let s0 = toUV(p + R0 * far);
      var alt = own;
      if (s1.z > 0.1 && s0.z > 0.1 && all(s1.xy > vec2f(0.0)) && all(s1.xy < vec2f(1.0))) {
        let seen = min(scene(s1.xy), vec3f(8.0));
        alt = select(graded(seen), own * clamp((lum(seen) + 0.02) / (lum(min(scene(clamp(s0.xy, vec2f(0.0), vec2f(1.0))), vec3f(8.0))) + 0.02), 0.4, 2.5), h0.z <= 0.0);
      }
      m1 = mix(alt, m1, held);
    }
    let bent = body * (1.0 - f1) + min(m1, vec3f(12.0)) * f1;
    c = mix(base, bent, saturate(steep * 80.0) * u.wet.w);
    let H = normalize(V + u.sun.xyz);
    let nh = max(dot(n, H), 0.1); let c2 = nh * nh; let a2 = 0.0013;
    let glint = exp((c2 - 1.0) / (c2 * a2)) / (c2 * c2 * a2 * PI) * 0.25 / max(V.y, 0.1) * fres(dot(V, H)) * 0.12;
    c += u.light.rgb * lit * min(glint, 0.25) * saturate(steep * 20.0);
  }
  if (D.mist > 0.0) {
    let o = vec2f(0.0, 0.012 * D.mist); let st = pos.xy * u.size.zw;
    c = mix(c, (scene(st + o) + scene(st - o) + c) / 3.0, D.mist * 0.6);
  }
  let E = sunE + u.amb.rgb + local;
  let foam = ss(1.0 - D.churn - 0.1, 1.0 - D.churn + 0.35, froth * 0.85) * ss(0.05, 0.3, D.churn) * 0.7;
  c = mix(c, vec3f(0.5, 0.49, 0.45) * E, foam);
  c = mix(c, D.top.rgb * E, D.top.a);
  let o = mix(base, clamp(c, vec3f(0.0), vec3f(64.0)), m);
  // One bad pixel would spread through the engine's temporal resolve.
  return vec4f(select(base, o, (bitcast<vec3u>(o) & vec3u(0x7f800000u)) != vec3u(0x7f800000u)), 1.0);
}
`;
