 
export const UNJUDGED = 4095;
export const GRID = 4;

export const HALF_WGSL =   `
struct Job {
  size: vec2u,      // texels of this level
  across: u32,      // blocks per row
  down: u32,        // block rows to encode
  first: u32,       // first block row
  pitch: u32,       // blocks per row in the output
  at: u32,          // first block in the output
  slot: u32,        // where the error goes
  flags: u32,       // 1 sRGB, 2 BC4, 4 alpha is read, 8 count alpha alone
  layer: u32,
  stride: u32,      // above 1: a trial of every stride-th block each way, written nowhere
}
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> errs: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> solo: array<u32>;
@group(1) @binding(0) var<uniform> job: Job;

var<private> P: array<vec3f, 16>;
var<private> mean: vec3f;
var<private> words: vec2u;
var<workgroup> tally: array<atomic<u32>, 64>;

const TOP = vec3f(31., 63., 31.);
const UP = vec3f(8., 4., 8.);
const DOWN = vec3f(0.25, 0.0625, 0.25);
const ALL = vec3f(1.);
const UNJUDGED = 4095u;
const GRID = 4u;
// Spread of a block below which it counts as a gentle gradient.
const SMOOTH = 1500.;

// ---- BC1 ----

// a and b are 565 codes, a the larger. idx holds thirds of the way from a to b.
struct Line { a: vec3f, b: vec3f, e: vec3f, err: f32, idx: u32, sw: f32, sww: f32, swp: vec3f }

fn q(v: vec3f) -> vec3f { return clamp(floor(v * (TOP / 255.) + 0.5), vec3f(0.), TOP); }
fn wide(c: vec3f) -> vec3f { return c * UP + floor(c * DOWN); }
fn code(c: vec3f) -> u32 { let u = vec3u(c); return (u.x << 11u) | (u.y << 5u) | u.z; }

fn fit(a0: vec3f, b0: vec3f) -> Line {
  let turn = code(a0) < code(b0);
  let ca = select(a0, b0, turn); let cb = select(b0, a0, turn);
  let a = wide(ca); let d = wide(cb) - a;
  let len = dot(d, d);
  let s = d * select(0., 3. / len, len > 0.);
  let off = 0.5 - dot(a, s);
  let third = d * (1. / 3.);
  var e = vec3f(0.); var idx = 0u; var t = 0.; var tt = 0.; var tp = vec3f(0.);
  for (var i = 0u; i < 16u; i++) {
    let p = P[i];
    let k = clamp(floor(dot(p, s) + off), 0., 3.);
    let r = p - (a + third * k);
    e += r * r;
    idx |= u32(k) << (i * 2u);
    t += k; tt += k * k; tp += p * k;
  }
  return Line(ca, cb, e, dot(e, ALL), idx, t, tt, tp);
}

// The best mix of two codes for one flat colour, from the table half.ts fills. Each entry holds the heavier and the
// lighter code twice: with the heavier above (low half) and below (high half), so that either order can be built.
fn mixed(m: vec3u, below: bool) -> Line {
  let k = select(m, m >> vec3u(16u), below);
  let heavy = vec3f(k & vec3u(255u)); let light = vec3f((k >> vec3u(8u)) & vec3u(255u));
  return fit(heavy, light);
}
fn level(v: vec3f) -> Line {
  let c = vec3u(clamp(floor(v + 0.5), vec3f(0.), vec3f(255.)));
  let m = vec3u(solo[c.x], solo[256u + c.y], solo[c.z]);
  let L = mixed(m, false);
  if (L.err == 0.) { return L; }
  let N = mixed(m, true);
  if (N.err < L.err) { return N; }
  return L;
}

fn refine(start: Line) -> Line {
  var L = start;
  for (var n = 0u; n < 2u; n++) {
    let det = 16. * L.sww - L.sw * L.sw;
    if (det < 1. || L.err < 64.) { break; }
    // Least squares about the mean.
    let g = (L.swp - mean * L.sw) * (16. / det);
    let a = mean - g * (L.sw / 16.);
    let na = q(a); let nb = q(a + g * 3.);
    let ca = code(na); let cb = code(nb);
    if (ca == cb || (max(ca, cb) == code(L.a) && min(ca, cb) == code(L.b))) { break; }
    let N = fit(na, nb);
    if (N.err >= L.err) { break; }
    L = N;
  }
  return L;
}

// With the steps of a line kept, moves each channel's two codes to where they fit best. On gentle gradients the codes
// that round nearest often leave a whole block shifted, which shows as bands.
fn polish(L: Line) -> Line {
  // Sums for least squares with weight t toward b.
  let bb = L.sww / 9.; let ab = L.sw / 3. - bb; let aa = 16. - 2. * L.sw / 3. + bb;
  let sb = L.swp / 3.; let sa = mean * 16. - sb;
  let a0 = wide(L.a); let b0 = wide(L.b);
  // Error of a channel, less the constant sum of squares.
  let cost = aa * a0 * a0 + 2. * ab * a0 * b0 + bb * b0 * b0 - 2. * (a0 * sa + b0 * sb);
  var best = cost; var na = L.a; var nb = L.b;
  for (var i = -1; i <= 1; i++) {
    let ca = clamp(L.a + f32(i), vec3f(0.), TOP); let a = wide(ca);
    for (var j = -1; j <= 1; j++) {
      let cb = clamp(L.b + f32(j), vec3f(0.), TOP); let b = wide(cb);
      let c = aa * a * a + 2. * ab * a * b + bb * b * b - 2. * (a * sa + b * sb);
      let win = c < best - 0.5;
      best = select(best, c, win); na = select(na, ca, win); nb = select(nb, cb, win);
    }
  }
  if (code(na) == code(nb) || (code(na) == code(L.a) && code(nb) == code(L.b))) { return L; }
  let N = fit(na, nb);
  if (N.err < L.err) { return N; }
  return L;
}

fn along(axis: vec3f) -> Line {
  var lo = 1e9; var hi = -1e9;
  for (var i = 0u; i < 16u; i++) { let t = dot(P[i] - mean, axis); lo = min(lo, t); hi = max(hi, t); }
  let cut = (hi - lo) / 16.;
  return fit(q(mean + axis * (hi - cut)), q(mean + axis * (lo + cut)));
}

fn bc1() -> vec3f {
  var sum = vec3f(0.);
  for (var i = 0u; i < 16u; i++) { sum += P[i]; }
  mean = sum / 16.;
  var v = vec3f(0.); var o = vec3f(0.);
  for (var i = 0u; i < 16u; i++) { let d = P[i] - mean; v += d * d; o += d * d.yzz; }
  let spread = dot(v, ALL);
  var L: Line;
  if (spread < 24.) {
    L = level(mean);
  } else {
    let C = mat3x3f(vec3f(v.x, o.x, o.y), vec3f(o.x, v.y, o.z), vec3f(o.y, o.z, v.z));
    // Start from the row of the channel that varies most.
    var axis = C[0];
    if (v.y > v.x && v.y >= v.z) { axis = C[1]; } else if (v.z > v.x && v.z > v.y) { axis = C[2]; }
    axis = normalize(axis);
    for (var n = 0; n < 4; n++) { axis = normalize(C * axis); }
    L = refine(along(axis));
    if (spread < SMOOTH) { L = polish(L); }
    if (spread < L.err * 3. || spread < SMOOTH) {
      let N = level(mean);
      if (N.err < L.err) { L = N; }
    }
  }
  // Thirds 0, 1, 2, 3 are codes 0, 2, 3, 1.
  let lo = L.idx & 0x55555555u; let hi = (L.idx >> 1u) & 0x55555555u;
  words = vec2u(code(L.a) | (code(L.b) << 16u), hi | ((lo ^ hi) << 1u));
  return L.e;
}

// ---- BC4 ----

fn bc4() -> vec3f {
  var lo = 255.; var hi = 0.;
  for (var i = 0u; i < 16u; i++) { lo = min(lo, P[i].x); hi = max(hi, P[i].x); }
  var w = vec2u(u32(hi) | (u32(lo) << 8u), 0u);
  var e = 0.;
  if (hi > lo) {
    let s = 7. / (hi - lo);
    for (var i = 0u; i < 16u; i++) {
      let k = clamp(floor((P[i].x - lo) * s + 0.5), 0., 7.);
      let r = P[i].x - (lo + (hi - lo) * k / 7.);
      e += r * r;
      let n = u32(k);
      let c = select(select(8u - n, 0u, n == 7u), 1u, n == 0u);
      let bit = 16u + i * 3u;
      if (bit < 32u) {
        w.x |= c << bit;
        if (bit > 29u) { w.y |= c >> (32u - bit); }
      } else { w.y |= c << (bit - 32u); }
    }
  }
  words = w;
  return vec3f(e, 0., 0.);
}

fn srgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1. / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  let trial = job.stride > 1u;
  // Trials step sideways from row to row, so that no column of the image is favoured.
  let cell = select(vec2u(id.x, id.y + job.first), vec2u(id.x * job.stride + (id.y * 3u) % job.stride, id.y * job.stride + (id.x * 5u) % job.stride), trial);
  let o = select(cell, min(cell, (job.size + 3u) / 4u - 1u), trial) * 4u;
  if (id.x < job.across && id.y < job.down) {
    var clear = false;
    for (var i = 0u; i < 16u; i++) {
      let at = min(o + vec2u(i & 3u, i >> 2u), job.size - 1u);
      var t = textureLoad(src, vec2i(at), i32(job.layer), 0);
      if ((job.flags & 1u) != 0u) { t = vec4f(srgb(t.xyz), t.w); }
      let p = floor(t * 255. + 0.5);
      P[i] = p.xyz;
      clear = clear || p.w < 255.;
    }
    var e = vec3f(0.);
    if ((job.flags & 2u) != 0u) { e = bc4(); } else { e = bc1(); }
    if (!trial) { blocks[job.at + id.y * job.pitch + id.x] = words; }
    if (job.slot < UNJUDGED) {
      let part = select(o / 4u * GRID / ((job.size + 3u) / 4u), vec2u(0u), trial || (job.flags & 8u) != 0u);
      let at = (part.y * GRID + part.x) * 4u;
      if ((job.flags & 8u) == 0u) {
        let n = vec3u(e + 0.5);
        for (var c = 0u; c < 3u; c++) { if (n[c] > 0u) { atomicAdd(&tally[at + c], min(n[c], 1u << 20u)); } }
      }
      if (clear && (job.flags & 4u) != 0u) { atomicAdd(&tally[at + 3u], 1u); }
    }
  }
  workgroupBarrier();
  if (job.slot < UNJUDGED) {
    // In units of 16, so that a whole large level fits in 32 bits.
    let s = atomicLoad(&tally[li]);
    let n = select((s + 8u) >> 4u, s, (li & 3u) == 3u);
    if (n > 0u) { atomicAdd(&errs[job.slot * 64u + li], n); }
  }
}
`;
