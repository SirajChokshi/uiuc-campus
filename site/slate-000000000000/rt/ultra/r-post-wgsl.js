// Shaders of r-post. Every low-resolution step runs as a dispatch inside one compute pass.
import { fl } from '../shade-gpu.js';
import { GREY, showWGSL } from './r-post-look.js';

const HEAD = (C) => /* wgsl */`
struct RpostU { a: vec4f, b: vec4f, curve: vec4f, lift: vec4f, m0: vec4f, m1: vec4f, l0: vec4f, l1: vec4f };
// a: dt, snap, exposure offset, share of highlight easing. b: bloom, local exposure, vignette, sharpening.
// m0: prior, base, adapt down, adapt up. m1: deep, deepFrom, range up, keep.
// l0: open, openShare, openMost, crisp. l1: hold, holdShare, holdMost, crispMost.
const RPOST_GREY = ${fl(GREY)};
fn rpostLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rpostSafe(c: vec3f) -> vec3f { return clamp(select(c, vec3f(0.0), (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u)), vec3f(0.0), vec3f(6e4)); }
fn rpostLim(v: f32, most: f32) -> f32 { return v * inverseSqrt(v * v / (most * most) + 1.0); }
`;
const W = (n, name) => `@group(0) @binding(${n}) var ${name}: texture_storage_2d<rgba16float, write>;`;
const T = (n, name) => `@group(0) @binding(${n}) var ${name}: texture_2d<f32>;`;
const S = (n) => `@group(0) @binding(${n}) var rpostLin: sampler;`;
const U = (n) => `@group(0) @binding(${n}) var<uniform> rpostU: RpostU;`;
const EX = (n) => `@group(0) @binding(${n}) var<storage, read> rpostEx: vec4f;`;
const CS = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u)';
const v2 = (a, b) => `vec2f(${fl(a)}, ${fl(b)})`;

/** Averages the frame down: bloom source and mean level, then sky share and nearness for metering. */
export const gather = (C, sw, sh) => HEAD(C) + /* wgsl */`
${T(0, 'src')}
@group(0) @binding(1) var depthT: texture_depth_2d;
${S(2)}
${W(3, 'small')}
${W(4, 'info')}
${CS} {
  let size = vec2u(${sw}u, ${sh}u);
  if (any(id.xy >= size)) { return; }
  let cell = 1.0 / vec2f(size); let at = vec2f(id.xy) * cell;
  let full = vec2f(textureDimensions(depthT));
  var col = vec3f(0.0); var lv = 0.0; var sky = 0.0; var near = 0.0;
  for (var k = 0; k < 9; k++) {
    let st = at + (vec2f(f32(k % 3), f32(k / 3)) + 0.5) / 3.0 * cell;
    let c = rpostSafe(textureSampleLevel(src, rpostLin, st, 0.0).rgb);
    let y = rpostLum(c);
    // Only light well above white blooms. It is picked per tap, so the small sun disc keeps its glow, and
    // eased at the top, so glints do not sparkle in motion.
    let q = clamp(y - ${fl(C.bloom.from - C.bloom.knee)}, 0.0, ${fl(2 * C.bloom.knee)});
    col += c * (max(q * q / ${fl(4 * C.bloom.knee)}, y - ${fl(C.bloom.from)}) / max(y, 1e-5)) / (1.0 + y / ${fl(C.bloom.clamp)});
    lv += clamp(log2(max(y, 1.0 / 2048.0)), -11.0, 5.0);
  }
  for (var k = 0; k < 4; k++) {
    let st = at + (vec2f(f32(k & 1), f32(k >> 1u)) + 0.5) * 0.5 * cell;
    let z = textureLoad(depthT, vec2i(st * full), 0);
    sky += step(0.99996, z);
    near += 1.0 - step(${fl(1 - 0.1 / C.meter.near)}, z);
  }
  textureStore(small, id.xy, vec4f(col / 9.0, lv / 9.0));
  textureStore(info, id.xy, vec4f(sky * 0.25, near * 0.25, 0.0, 1.0));
}`;

/** Metering over 16x8 tiles and adaptation. Writes [exposure, metered level, correction, 1] like the baseline. */
export const meter = (C) => { const M = C.meter; return HEAD(C) + /* wgsl */`
${U(0)}
${T(1, 'small')}
${T(2, 'info')}
@group(0) @binding(3) var<storage, read_write> ex: vec4f;
var<workgroup> part: array<vec4f, 128>;
fn rpostSum(k: u32, v: vec4f) -> vec4f {
  workgroupBarrier(); part[k] = v; workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (k < s) { part[k] += part[k + s]; } workgroupBarrier(); }
  return part[0];
}
@compute @workgroup_size(128) fn main(@builtin(local_invocation_index) k: u32) {
  let cell = vec2f(f32(k % 16u), f32(k / 16u)); let sz = vec2f(1.0 / 16.0, 1.0 / 8.0);
  let dim = vec2f(textureDimensions(small));
  var acc = vec3f(0.0);
  for (var j = 0; j < 6; j++) { for (var i = 0; i < 6; i++) {
    let p = vec2i((cell + (vec2f(f32(i), f32(j)) + 0.5) / 6.0) * sz * dim);
    acc += vec3f(textureLoad(small, p, 0).a, textureLoad(info, p, 0).xy) / 36.0;
  } }
  let st = (cell + 0.5) * sz; let dc = st - vec2f(0.5, 0.52);
  // The car under the camera and the sky count for less than the street ahead.
  let w = mix(0.35, 1.0, exp(-dot(dc, dc) / 0.16)) * mix(1.0, ${fl(M.sky)}, acc.y) * mix(1.0, ${fl(M.nearWeight)}, acc.z);
  let s = rpostSum(k, vec4f(acc.x, acc.x * acc.x, 1.0, 0.0) * w);
  let mean = s.x / s.z; let dev = clamp(sqrt(max(s.y / s.z - mean * mean, 0.0)), 0.75, 2.5);
  let d = acc.x - mean; let c = clamp(d, -dev * 1.3, dev * 1.5); let stray = abs(d - c) / dev;
  let kw = w * exp2(clamp(c, -2.5, 2.5) * 0.25) / (stray * stray * 2.0 + 1.0);
  let e = clamp(d, -4.0, 4.0); let q = mix(1.0, 0.4, acc.y) * exp2(e * 1.5);
  let kept = rpostSum(k, vec4f(c * kw, kw, e * q, q));
  if (k != 0u) { return; }
  let now = mean + kept.x / max(kept.y, 1e-4);
  let short = rpostU.m0.x - now; let room = (rpostU.m0.x + ${fl(M.ceiling)}) - (mean + kept.z / max(kept.w, 1e-4));
  // Ordinary framing differences move exposure little; real shade is opened further.
  let x = max(short - rpostU.m1.y, 0.0);
  let cc = short * select(rpostU.m0.w, rpostU.m0.z, short < 0.0) + x * x / (x + 0.6) * rpostU.m1.x;
  let h = max(0.6 - abs(cc - room), 0.0) / 0.6; let held = min(cc, room) - h * h * 0.15;
  let gg = mix(cc, max(held, min(cc, max(short, 0.0) * rpostU.m1.w)), 0.8);
  let r = gg / select(rpostU.m1.z, ${fl(M.range[0])}, gg < 0.0); let r2 = r * r;
  let goal = gg / pow(r2 * r2 * r2 + 1.0, 1.0 / 6.0);
  let old = ex; let gap = goal - old.z; let dt = clamp(rpostU.a.x, 0.0, 0.25);
  let ease = 1.0 - exp(-dt * select(${fl(M.toDark)}, ${fl(M.toLight)}, gap < 0.0));
  let hold = gap * gap / (gap * gap + ${fl(M.steady ** 2)});
  let stride = max(min(abs(gap) * ease * hold, dt * ${fl(M.fastest)}), select(0.0, 1.0 / 1024.0, dt > 0.0));
  let fix = select(old.z + sign(gap) * min(stride, abs(gap)), goal, rpostU.a.y > 0.5 || old.w < 0.5);
  ex = vec4f(clamp(rpostU.m0.y + rpostU.a.z + fix, -3.0, 4.0), now, fix, 1.0);
}`; };

const slices = (L) => `vec4f(${[0, 1, 2, 3].map((i) => fl(L.from + i * L.step)).join(', ')})`;

/** Coarse cells of exposed level: x level, y weight. Sky counts for less, so it does not drag rooflines. */
export const cells = (C) => { const L = C.local, [gw, gh] = L.cells; return HEAD(C) + /* wgsl */`
${T(0, 'small')}
${T(1, 'info')}
${EX(2)}
${W(3, 'dst')}
${CS} {
  let size = vec2u(${gw}u, ${gh}u);
  if (any(id.xy >= size)) { return; }
  let dim = vec2f(textureDimensions(small)); let e = rpostEx.x - RPOST_GREY;
  var s = vec2f(0.0);
  for (var k = 0; k < 16; k++) {
    let st = (vec2f(id.xy) + (vec2f(f32(k & 3), f32(k >> 2u)) - 1.5) * 0.5 + 0.5) / vec2f(size);
    let p = vec2i(clamp(st, vec2f(0.0), vec2f(0.9999)) * dim);
    let on = 1.0 - textureLoad(info, p, 0).x * ${fl(1 - L.sky)};
    s += vec2f(clamp(textureLoad(small, p, 0).a + e, -6.0, 4.0) * on, on);
  }
  textureStore(dst, id.xy, vec4f(s.x / max(s.y, 1e-3), s.y / 16.0, 0.0, 1.0));
}`; };

/** Four-slice bilateral grid: the level of nearby surfaces of like brightness. */
export const grid = (C) => { const L = C.local, [gw, gh] = L.grid, [cw, ch] = L.cells; return HEAD(C) + /* wgsl */`
${T(0, 'src')}
${S(1)}
${W(2, 'dst')}
${CS} {
  let size = vec2u(${gw}u, ${gh}u);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size);
  let lv = ${slices(L)}; var sum = lv * 0.1; var wt = vec4f(0.1);
  for (var k = 0; k < 20; k++) {
    let f = f32(k) + 0.5; let r = f / 20.0;
    let v = textureSampleLevel(src, rpostLin, st + vec2f(cos(f * 2.39996), sin(f * 2.39996)) * sqrt(r) * ${fl(L.reach)} / ${v2(cw, ch)}, 0.0).xy;
    let d = (lv - v.x) / ${fl(L.spread)}; let q = d * d * 0.25 + 1.0; let q2 = q * q; let w = (1.0 - r * 0.8) * v.y / (q2 * q2);
    sum += w * v.x; wt += w;
  }
  textureStore(dst, id.xy, sum / wt);
}`; };

/** Halves the bloom source. */
export const down = (C) => HEAD(C) + /* wgsl */`
${T(0, 'src')}
${S(1)}
${W(2, 'dst')}
fn rpostTap(st: vec2f) -> vec3f {
  return textureSampleLevel(src, rpostLin, st, 0.0).rgb;
}
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size); let px = 1.0 / vec2f(textureDimensions(src));
  let c = rpostTap(st) * 0.5 + (rpostTap(st + px) + rpostTap(st - px) + rpostTap(st + vec2f(px.x, -px.y)) + rpostTap(st + vec2f(-px.x, px.y))) * 0.125;
  textureStore(dst, id.xy, vec4f(c, 1.0));
}`;

export const up = (C) => HEAD(C) + /* wgsl */`
${T(0, 'here')}
${T(1, 'below')}
${S(2)}
${W(3, 'dst')}
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size); let px = 1.0 / vec2f(textureDimensions(below));
  let b = (textureSampleLevel(below, rpostLin, st + px * vec2f(1.0, 0.0), 0.0).rgb + textureSampleLevel(below, rpostLin, st - px * vec2f(1.0, 0.0), 0.0).rgb
    + textureSampleLevel(below, rpostLin, st + px * vec2f(0.0, 1.0), 0.0).rgb + textureSampleLevel(below, rpostLin, st - px * vec2f(0.0, 1.0), 0.0).rgb) * 0.25;
  textureStore(dst, id.xy, vec4f(mix(textureLoad(here, id.xy, 0).rgb, b, ${fl(C.bloom.wide)}), 1.0));
}`;

/** Exposure, local exposure, bloom and the display transform. Alpha carries luma for the last pass. */
export const grade = (C) => { const L = C.local; return HEAD(C) + showWGSL() + /* wgsl */`
${U(0)}
${T(1, 'src')}
${S(2)}
${EX(3)}
${T(4, 'glow')}
${T(5, 'gridT')}
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let k = exp2(rpostEx.x);
  var c = rpostSafe(textureLoad(src, vec2i(i.pos.xy), 0).rgb) * k;
  let g = textureSampleLevel(gridT, rpostLin, i.uv, 0.0);
  let l = log2(max(rpostLum(c), 1e-5)) - RPOST_GREY; let t = (l - ${fl(L.from)}) / ${fl(L.step)};
  let a = mix(mix(mix(g.x, g.y, saturate(t)), g.z, saturate(t - 1.0)), g.w, saturate(t - 2.0));
  let d = l - a; let m = a + d * ${fl(L.own)};
  // The deepest blacks keep their depth.
  let open = rpostLim(max(rpostU.l0.x - m, 0.0) * rpostU.l0.y, rpostU.l0.z) * mix(0.5, 1.0, smoothstep(-4.5, -2.5, m));
  let hold = rpostLim(max(m - rpostU.l1.x, 0.0) * rpostU.l1.y, rpostU.l1.z);
  let e = d / 2.5; let e2 = e * e;
  let crisp = rpostLim(d * rpostU.l0.w, rpostU.l1.w) / (e2 * e2 + 1.0);
  let v = (i.uv - 0.5) * vec2f(1.6, 1.2);
  // Light that only the opened exposure pushed high is eased back, so skies seen from shade keep their shape.
  let over = max(m - ${fl(L.ease)}, 0.0);
  let ease = min(over * over / (over + 1.0) * ${fl(L.easeShare)}, max(rpostEx.z, 0.0) * rpostU.a.w);
  c = c * exp2((open - hold - ease + crisp) * rpostU.b.y - dot(v, v) * rpostU.b.z) + textureSampleLevel(glow, rpostLin, i.uv, 0.0).rgb * (exp2(rpostEx.x * ${fl(C.bloom.follow)}) * rpostU.b.x);
  let o = rpostShow(c, rpostU.curve.xyz, rpostU.lift.xyz);
  return vec4f(o, rpostLum(o));
}`; };

const OUT = (C) => HEAD(C) + /* wgsl */`
${T(0, 'src')}
fn rpostIgn(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn rpostDither(s: vec3f, p: vec2f) -> vec4f {
  let n = rpostIgn(p) + rpostIgn(p.yx + vec2f(47.0, 17.0)) - 1.0;
  return vec4f(s + min(min(s, 1.0 - s) * 255.0, vec3f(1.0)) * n / 255.0, 1.0);
}
fn rpostAt(p: vec2i) -> vec4f { return textureLoad(src, clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1), 0); }
`;

/** Contrast-adaptive sharpening after temporal anti-aliasing. */
export const sharpen = (C) => OUT(C) + /* wgsl */`
${U(1)}
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let c = rpostAt(p); let n = rpostAt(p + vec2i(0, -1)).a; let s = rpostAt(p + vec2i(0, 1)).a; let w = rpostAt(p + vec2i(-1, 0)).a; let e = rpostAt(p + vec2i(1, 0)).a;
  let lo = min(c.a, min(min(n, s), min(w, e))); let hi = max(c.a, max(max(n, s), max(w, e)));
  let amp = sqrt(saturate(min(lo, 1.0 - hi) / max(hi, 1e-3)));
  let k = -amp * rpostU.b.w;
  let y = clamp((c.a + (n + s + w + e) * k) / (1.0 + 4.0 * k), lo, hi);
  return rpostDither(saturate(c.rgb + (y - c.a)), i.pos.xy);
}`;

/** One-pass edge anti-aliasing in the manner of FXAA, used when nothing temporal runs. */
export const antialias = (C) => { const A = C.aa; return OUT(C) + /* wgsl */`
${S(1)}
fn rpostL(st: vec2f) -> f32 { return textureSampleLevel(src, rpostLin, st, 0.0).a; }
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let px = 1.0 / vec2f(textureDimensions(src));
  let c = rpostAt(p); let m = c.a;
  let n = rpostAt(p + vec2i(0, -1)).a; let s = rpostAt(p + vec2i(0, 1)).a; let w = rpostAt(p + vec2i(-1, 0)).a; let e = rpostAt(p + vec2i(1, 0)).a;
  let lo = min(m, min(min(n, s), min(w, e))); let hi = max(m, max(max(n, s), max(w, e))); let range = hi - lo;
  if (range < max(${fl(A.floor)}, hi * ${fl(A.edge)})) { return rpostDither(c.rgb, i.pos.xy); }
  let nw = rpostAt(p + vec2i(-1, -1)).a; let ne = rpostAt(p + vec2i(1, -1)).a; let sw = rpostAt(p + vec2i(-1, 1)).a; let se = rpostAt(p + vec2i(1, 1)).a;
  let hor = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e);
  let ver = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);
  let flat = hor >= ver;
  let l1 = select(w, n, flat); let l2 = select(e, s, flat);
  let g1 = abs(l1 - m); let g2 = abs(l2 - m); let first = g1 >= g2;
  let grad = 0.25 * max(g1, g2);
  let across = select(vec2f(px.x, 0.0), vec2f(0.0, px.y), flat) * select(1.0, -1.0, first);
  let along = select(vec2f(0.0, px.y), vec2f(px.x, 0.0), flat);
  let avg = 0.5 * (m + select(l2, l1, first));
  let mid = i.uv + across * 0.5;
  var a = mid - along; var b = mid + along; var da = rpostL(a) - avg; var db = rpostL(b) - avg;
  
  for (var k = 0; k < 6; k++) {
    let ea = abs(da) >= grad; let eb = abs(db) >= grad;
    if (ea && eb) { break; }
    let stride = along * select(select(2.0, 1.5, k == 0), f32(4 << u32(max(k - 4, 0))), k >= 4);
    if (!ea) { a -= stride; da = rpostL(a) - avg; }
    if (!eb) { b += stride; db = rpostL(b) - avg; }
  }
  let ra = select(i.uv.y - a.y, i.uv.x - a.x, flat); let rb = select(b.y - i.uv.y, b.x - i.uv.x, flat);
  let endv = select(db, da, ra < rb);
  var off = select(0.0, 0.5 - min(ra, rb) / (ra + rb), (endv < 0.0) != (m < avg));
  let sub = saturate(abs(((n + s + w + e) * 2.0 + nw + ne + sw + se) / 12.0 - m) / range);
  let sub2 = sub * sub * (3.0 - 2.0 * sub);
  off = max(off, sub2 * sub2 * ${fl(A.sub)});
  return rpostDither(textureSampleLevel(src, rpostLin, i.uv + across * off, 0.0).rgb, i.pos.xy);
}`; };

/** Straight copy, when the last step is switched off. */
export const copy = (C) => OUT(C) + '@fragment fn fs(i: FsIn) -> @location(0) vec4f { return rpostDither(rpostAt(vec2i(i.pos.xy)).rgb, i.pos.xy); }';
