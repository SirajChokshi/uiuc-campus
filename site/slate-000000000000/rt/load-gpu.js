/* boot bundle */
// load-wgsl.js
const UNJUDGED = 4095;
const KERNEL_WGSL = `
struct Job {
  size: vec2u,      // texels of this level
  across: u32,      // blocks per row
  down: u32,        // block rows to encode
  first: u32,       // first block row
  pitch: u32,       // blocks per row in the output
  at: u32,          // first block in the output
  slot: u32,        // where the error goes
  flags: u32,       // 1 sRGB, 2 channels vary apart, 4 colour counts by alpha
  layer: u32,
}
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> errs: array<atomic<u32>>;
@group(1) @binding(0) var<uniform> job: Job;

var<private> P: array<vec4f, 16>;
var<private> A: array<vec4f, 4>;   // the channel kept apart, four texels a vector
var<private> mean: vec4f;
var<private> words: vec4u;
var<workgroup> tally: array<atomic<u32>, 4>;

const ALL = vec4f(1.);
const ENOUGH = 128.;
const CLOSE = 1920.;
const HARD = 1280.;
const LANES = vec4u(0u, 1u, 2u, 3u);
const UNJUDGED = 4095u;

// A line through the channels of the block. e is the squared error of each channel.
struct Line { a: vec4f, b: vec4f, e: vec4f, idx: vec2u, err: f32 }
// A line through one channel.
struct One { a: f32, b: f32, idx: vec2u, err: f32 }

// ---- endpoints ----

fn quant6(v0: vec4f) -> vec4f {
  let v = clamp(v0, vec4f(0.), vec4f(255.));
  let e = min(2. * floor(v * 0.5 + 0.5), vec4f(254.));
  let o = min(2. * floor(v * 0.5), vec4f(254.)) + 1.;
  let de = e - v; let d1 = o - v;
  return select(o, e, dot(de, de) <= dot(d1, d1));
}
fn quant(v: vec4f, top: f32, up: f32, down: f32) -> vec4f {
  let c = clamp(floor(v * (top / 255.) + 0.5), vec4f(0.), vec4f(top));
  return c * up + floor(c * down);
}
// kind: 0 mode 6, 5 or 7 endpoint bits.
fn q(v: vec4f, kind: u32) -> vec4f {
  if (kind == 0u) { return quant6(v); }
  if (kind == 7u) { return quant(v, 127., 2., 1. / 64.); }
  return quant(v, 31., 8., 0.25);
}
fn q1(v: f32, kind: u32) -> f32 {
  if (kind == 8u) { return clamp(floor(v + 0.5), 0., 255.); }
  let c = clamp(floor(v * (63. / 255.) + 0.5), 0., 63.);
  return c * 4. + floor(c * 0.0625);
}

// ---- fitting ----

// Sums for the least-squares fit of the last line tried.
var<private> sw: f32;
var<private> sww: f32;
var<private> swp: vec4f;

// Finds each texel's step between a and b. Weights are round(64 k / top).
fn fit(a: vec4f, b: vec4f, top: f32, m: vec4f) -> Line {
  let d = (b - a) * m;
  let len = dot(d, d);
  let s = d * select(0., top / len, len > 0.);
  let off = 0.5 - dot(a, s);
  let base = a + 0.5;
  let step = d * (1. / 64.);
  let ws = 64. / top;
  var e = vec4f(0.);
  var idx = vec2u(0u);
  var t = 0.; var tt = 0.; var tp = vec4f(0.);
  for (var h = 0u; h < 2u; h++) {
    var x = 0u;
    for (var j = 0u; j < 8u; j++) {
      let p = P[h * 8u + j];
      let k = clamp(floor(dot(p, s) + off), 0., top);
      let w = floor(k * ws + 0.5);
      let r = (p - floor(base + step * w)) * m;
      e += r * r;
      x |= u32(k) << (j * 4u);
      t += w; tt += w * w; tp += p * w;
    }
    idx = select(idx, vec2u(x), vec2<bool>(h == 0u, h == 1u));
  }
  sw = t; sww = tt; swp = tp;
  return Line(a, b, e, idx, dot(e, ALL));
}

fn solve(lo: vec4f, hi: vec4f, kind: u32, top: f32, m: vec4f) -> Line {
  let L = fit(q(lo, kind) * m, q(hi, kind) * m, top, m);
  if (L.err == 0.) { return L; }
  let det = 16. * sww - sw * sw;
  if (det < 300.) { return L; }
  // Least squares about the mean: the line's extent g and where it starts.
  let g = (swp - sw * mean) * (1024. / det);
  let a = mean - g * (sw / 1024.);
  let na = q(a, kind) * m; let nb = q(a + g, kind) * m;
  if (all(na == L.a) && all(nb == L.b)) { return L; }
  let N = fit(na, nb, top, m);
  if (N.err < L.err) { return N; }
  return L;
}

fn pack4(k: vec4u) -> u32 {
  let v = k << vec4u(0u, 4u, 8u, 12u);
  return v.x | v.y | v.z | v.w;
}

fn fit1(a: f32, b: f32, top: f32) -> One {
  let d = b - a;
  let s = select(0., top / d, d != 0.);
  let off = 0.5 - a * s;
  var e = vec4f(0.); var t = vec4f(0.); var tt = vec4f(0.); var tp = vec4f(0.);
  var idx = vec2u(0u);
  for (var r = 0u; r < 4u; r++) {
    let p = A[r];
    let k = clamp(floor(p * s + off), vec4f(0.), vec4f(top));
    let w = floor(k * (64. / top) + 0.5);
    let x = p - floor(a + 0.5 + w * (d / 64.));
    e += x * x; t += w; tt += w * w; tp += p * w;
    idx = select(idx, idx | vec2u(pack4(vec4u(k)) << ((r & 1u) * 16u)), vec2<bool>((r < 2u), (r >= 2u)));
  }
  sw = dot(t, ALL); sww = dot(tt, ALL); swp.x = dot(tp, ALL);
  return One(a, b, idx, dot(e, ALL));
}

fn solve1(lo: f32, hi: f32, kind: u32, top: f32, mu: f32) -> One {
  let L = fit1(q1(lo, kind), q1(hi, kind), top);
  if (L.err == 0.) { return L; }
  let det = 16. * sww - sw * sw;
  if (det < 300.) { return L; }
  let g = (swp.x - sw * mu) * (1024. / det);
  let a = mu - g * (sw / 1024.);
  let na = q1(a, kind); let nb = q1(a + g, kind);
  if (na == L.a && nb == L.b) { return L; }
  let N = fit1(na, nb, top);
  if (N.err < L.err) { return N; }
  return L;
}

// ---- axes ----

// Principal axis of the channels in m.
fn axis(C: mat4x4f, m: vec4f) -> vec4f {
  let v = vec4f(C[0].x, C[1].y, C[2].z, C[3].w) * m;
  let top = max(max(v.x, v.y), max(v.z, v.w));
  if (top <= 0.) { return vec4f(0.); }
  var ax = C[3];
  if (top == v.x) { ax = C[0]; } else if (top == v.y) { ax = C[1]; } else if (top == v.z) { ax = C[2]; }
  ax = ax * m;
  for (var k = 0; k < 3; k++) { ax = (C * (ax / max(max(abs(ax.x), abs(ax.y)), max(abs(ax.z), abs(ax.w))))) * m; }
  return normalize(ax);
}
// How far the texels reach along an axis, from the mean.
fn span(ax: vec4f) -> vec2f {
  var t0 = 1e9; var t1 = -1e9;
  for (var i = 0u; i < 16u; i++) {
    let t = dot(P[i], ax);
    t0 = min(t0, t); t1 = max(t1, t);
  }
  return vec2f(t0, t1) - dot(mean, ax);
}

// ---- packing ----

fn rot(v: vec4f, r: u32) -> vec4f {
  switch r {
    case 1u: { return v.wyzx; }
    case 2u: { return v.xwzy; }
    case 3u: { return v.xywz; }
    default: { return v; }
  }
}
// The indices without the top bit of the first, which is always zero.
fn drop(x: u32, bits: u32) -> u32 {
  let low = (1u << (bits - 1u)) - 1u;
  return (x & low) | ((x >> 1u) & ~low);
}
// Eight steps of four bits each, closed up to two or three bits.
fn two(x: u32) -> u32 {
  var v = (x & 0x03030303u) | ((x >> 2u) & 0x0c0c0c0cu);
  v = (v & 0x000f000fu) | ((v >> 4u) & 0x00f000f0u);
  return (v & 0xffu) | ((v >> 8u) & 0xff00u);
}
fn three(x: u32) -> u32 {
  var v = (x & 0x07070707u) | ((x >> 1u) & 0x38383838u);
  v = (v & 0x003f003fu) | ((v >> 2u) & 0x0fc00fc0u);
  return (v & 0xfffu) | ((v >> 4u) & 0xfff000u);
}
fn bits2(idx: vec2u) -> u32 { return drop(two(idx.x) | (two(idx.y) << 16u), 2u); }
fn bits3(idx: vec2u) -> vec2u {
  let x = three(idx.x); let y = three(idx.y);
  return vec2u(drop(x | (y << 24u), 3u) | (y << 23u), y >> 9u);
}
fn write6(a0: vec4f, b0: vec4f, idx: vec2u) {
  let a = vec4u(a0); let b = vec4u(b0);
  let pr = (a >> vec4u(1u)) | ((b >> vec4u(1u)) << vec4u(7u));
  words = vec4u(
    64u | (pr.x << 7u) | (pr.y << 21u),
    (pr.y >> 11u) | (pr.z << 3u) | (pr.w << 17u) | ((a.x & 1u) << 31u),
    (b.x & 1u) | (drop(idx.x, 4u) << 1u),
    idx.y);
}
// Both ends of each colour channel, side by side.
fn pairs(ca: vec4f, cb: vec4f, n: u32) -> vec4u {
  return (vec4u(ca) >> vec4u(8u - n)) | ((vec4u(cb) >> vec4u(8u - n)) << vec4u(n));
}

// ---- choosing ----

struct Pair { c: Line, a: One, pick: u32, mode: u32, err: f32 }

fn apart(pick: u32, ax: vec4f, limit: f32, careful: bool) -> Pair {
  let one = select(vec4f(0.), ALL, LANES == vec4u(pick));
  let m = ALL - one;
  let mu = dot(mean, one);
  let t = span(ax);
  for (var r = 0u; r < 4u; r++) { A[r] = vec4f(dot(P[r * 4u], one), dot(P[r * 4u + 1u], one), dot(P[r * 4u + 2u], one), dot(P[r * 4u + 3u], one)); }
  let l4 = min(min(A[0], A[1]), min(A[2], A[3])); let h4 = max(max(A[0], A[1]), max(A[2], A[3]));
  let lo = min(min(l4.x, l4.y), min(l4.z, l4.w)); let hi = max(max(h4.x, h4.y), max(h4.z, h4.w));
  let c5 = solve(mean + ax * t.x, mean + ax * t.y, 7u, 3., m);
  let a5 = solve1(lo, hi, 8u, 3., mu);
  var got = Pair(c5, a5, pick, 5u, c5.err + a5.err);
  let now = min(got.err, limit);
  let hard = careful && now > HARD;
  if (hard || now > CLOSE) {
    if (hard || c5.err > a5.err) {
      let a = solve1(a5.a, a5.b, 6u, 3., mu);
      if (a.err < min(got.err, limit)) {
        let c = solve(c5.a, c5.b, 5u, 7., m);
        if (c.err + a.err < got.err) { got = Pair(c, a, pick, 41u, c.err + a.err); }
      }
    }
    if ((hard || c5.err <= a5.err) && c5.err * 0.9 < min(got.err, limit)) {
      let a = solve1(a5.a, a5.b, 6u, 7., mu);
      if (a.err + c5.err * 0.9 < min(got.err, limit)) {
        let c = solve(c5.a, c5.b, 5u, 3., m);
        if (c.err + a.err < got.err) { got = Pair(c, a, pick, 40u, c.err + a.err); }
      }
    }
  }
  return got;
}

fn turned(idx: vec2u, top: u32) -> bool { return (idx.x & 15u) > (top >> 1u); }

// Error of each channel, counting colour by coverage.
fn covered(c: Line, a: One, pick: u32, ct: f32, at: f32) -> vec4f {
  let one = select(vec4f(0.), ALL, LANES == vec4u(pick));
  let lo = c.a + one * a.a; let d = (c.b - c.a) + one * (a.b - a.a);
  let ts = mix(vec4f(ct), vec4f(at), one);
  var sum = vec4f(0.);
  for (var i = 0u; i < 16u; i++) {
    let sh = (i & 7u) * 4u;
    let kc = f32((select(c.idx.x, c.idx.y, i >= 8u) >> sh) & 15u);
    let ka = f32((select(a.idx.x, a.idx.y, i >= 8u) >> sh) & 15u);
    let w = floor(mix(vec4f(kc), vec4f(ka), one) * (64. / ts) + 0.5);
    let e = P[i] - floor(lo + 0.5 + d * w / 64.);
    let f = vec4f(e.xyz * (P[i].w / 255.), e.w);
    sum += f * f;
  }
  return sum;
}

fn encode() -> vec4f {
  var mu = vec4f(0.);
  for (var i = 0u; i < 16u; i++) { mu += P[i]; }
  mu /= 16.;
  mean = mu;
  var c0 = vec4f(0.); var c1 = vec4f(0.); var c2 = vec4f(0.);
  for (var i = 0u; i < 16u; i++) {
    let d = P[i] - mu;
    c0 += d * d; c1 += d * d.yzwx; c2 += d * d.zwxy;
  }
  let cover = (job.flags & 4u) != 0u;
  let total = dot(c0, ALL);
  if (total == 0.) {
    let a = quant6(mu);
    write6(a, a, vec2u(0u));
    var e = mu - a;
    if (cover) { e = vec4f(e.xyz * (mu.w / 255.), e.w); }
    return 16. * e * e;
  }
  // c1 holds rg, gb, ba, ar and c2 holds rb, ga.
  let C = mat4x4f(vec4f(c0.x, c1.x, c2.x, c1.w), vec4f(c1.x, c0.y, c1.y, c2.y), vec4f(c2.x, c1.y, c0.z, c1.z), vec4f(c1.w, c2.y, c1.z, c0.w));
  let ax = axis(C, ALL);
  let t = span(ax);
  let L = solve(mu + ax * t.x, mu + ax * t.y, 0u, 15., ALL);
  if (L.err > ENOUGH && dot(select(vec4f(0.), ALL, c0 > vec4f(0.)), ALL) > 1.) {
    let careful = (job.flags & 2u) != 0u;
    // Estimate what each split leaves over, and try the most promising.
    var est = vec4f(1e12);
    var AX: mat4x4f;
    for (var k = 0u; k < 4u; k++) {
      let is = LANES == vec4u(k);
      let v = dot(c0, select(vec4f(0.), ALL, is));
      if (v > 0.) {
        let x = axis(C, select(ALL, vec4f(0.), is));
        let on = dot(x, C * x);
        est = select(est, vec4f(total - v - on + 0.03 * (on + v)), is);
        AX[k] = x;
      }
    }
    var best: Pair;
    best.err = L.err; best.mode = 6u;
    let tries = select(1, 2, careful && L.err > CLOSE);
    var near = 1e30;
    for (var n = 0; n < tries; n++) {
      let least = min(min(est.x, est.y), min(est.z, est.w));
      // A second split is worth trying only when it looks about as good.
      if (least > near) { break; }
      near = least * 1.3;
      var pick = 3u;
      if (least == est.x) { pick = 0u; } else if (least == est.y) { pick = 1u; } else if (least == est.z) { pick = 2u; }
      est = select(est, vec4f(1e12), LANES == vec4u(pick));
      let got = apart(pick, AX[pick], best.err, careful);
      if (got.err < best.err) { best = got; }
    }
    if (best.mode != 6u) {
      let r = (best.pick + 1u) & 3u;
      let ct = select(3u, 7u, best.mode == 41u); let at = select(3u, 7u, best.mode == 40u);
      var ca = rot(best.c.a, r); var cb = rot(best.c.b, r); var ci = best.c.idx;
      if (turned(ci, ct)) { let s = ca; ca = cb; cb = s; ci ^= vec2u(ct * 0x11111111u); }
      var aa = best.a.a; var ab = best.a.b; var ai = best.a.idx;
      if (turned(ai, at)) { let s = aa; aa = ab; ab = s; ai ^= vec2u(at * 0x11111111u); }
      if (best.mode == 5u) {
        let p = pairs(ca, cb, 7u); let pa = u32(aa) | (u32(ab) << 8u);
        words = vec4u(32u | (r << 6u) | (p.x << 8u) | (p.y << 22u), (p.y >> 10u) | (p.z << 4u) | (pa << 18u), pa >> 14u, 0u);
        let x = bits2(ci); let y = bits2(ai);
        words.z |= x << 2u; words.w = (x >> 30u) | (y << 1u);
      } else {
        let p = pairs(ca, cb, 5u); let pa = (u32(aa) >> 2u) | ((u32(ab) >> 2u) << 6u);
        let wide = best.mode == 41u;
        words = vec4u(16u | (r << 5u) | select(0u, 128u, wide) | (p.x << 8u) | (p.y << 18u) | (p.z << 28u), (p.z >> 4u) | (pa << 6u), 0u, 0u);
        let x = bits2(select(ci, ai, wide)); let y = bits3(select(ai, ci, wide));
        words.y |= x << 18u;
        words.z = (x >> 14u) | (y.x << 17u);
        words.w = (y.x >> 15u) | (y.y << 17u);
      }
      if (cover) { return covered(best.c, best.a, best.pick, f32(ct), f32(at)); }
      return best.c.e + select(vec4f(0.), vec4f(best.a.err), LANES == vec4u(best.pick));
    }
  }
  if (turned(L.idx, 15u)) { write6(L.b, L.a, L.idx ^ vec2u(0xffffffffu)); } else { write6(L.a, L.b, L.idx); }
  if (cover) { return covered(L, One(0., 0., vec2u(0u), 0.), 4u, 15., 15.); }
  return L.e;
}

fn srgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1. / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  if (id.x < job.across && id.y < job.down) {
    let o = vec2u(id.x, id.y + job.first) * 4u;
    for (var i = 0u; i < 16u; i++) {
      let at = min(o + vec2u(i & 3u, i >> 2u), job.size - 1u);
      var t = textureLoad(src, vec2i(at), i32(job.layer), 0);
      if ((job.flags & 1u) != 0u) { t = vec4f(srgb(t.xyz), t.w); }
      P[i] = floor(t * 255. + 0.5);
    }
    let e = vec4u(encode() + 0.5);
    blocks[job.at + id.y * job.pitch + id.x] = words;
    if (job.slot < UNJUDGED) {
      for (var c = 0u; c < 4u; c++) { if (e[c] > 0u) { atomicAdd(&tally[c], min(e[c], 1u << 20u)); } }
    }
  }
  workgroupBarrier();
  if (li < 4u && job.slot < UNJUDGED) {
    // In units of 16, so that a whole large level fits in 32 bits.
    let s = atomicLoad(&tally[li]) >> 4u;
    if (s > 0u) { atomicAdd(&errs[job.slot * 4u + li], s); }
  }
}
`;
// first2-enc.js
let ch = null;
const post = (m) => {
	try {
		(ch ??= new BroadcastChannel("first2-enc")).postMessage(m);
	} catch {}
};
let t0 = 0;
const encBegin = () => {
	t0 = performance.now();
	post({ busy: 1 });
};
const encEnd = (n) => post({
	busy: 0,
	ms: performance.now() - t0,
	n
});
// stall-enc.js
/** Longest one hold lasts without word, and longest batches are held in one stretch. */
const LAPSE = 2500, MOST = 6e3;
/** How often a waiting encoder says it is alive, so that load-plan.js doesn't take it for stalled. */
const ALIVE = 1e3;
function encHold(Channel = globalThis.BroadcastChannel, now = () => performance.now()) {
	let until = 0, wake = null, since = 0, ch = null, running = false, asked = false;
	try {
		ch = Channel ? new Channel("stall-enc") : null;
		ch?.unref?.();
		if (ch) ch.onmessage = ({ data: m }) => {
			if (!m || m.hold === void 0) return;
			until = m.hold ? now() + LAPSE : 0;
			if (!m.hold) {
				since = 0;
				wake?.();
			} else if (m.ask) {
				asked = running;
				ch.postMessage({
					ack: m.ask,
					busy: running ? 1 : 0
				});
			}
		};
	} catch {}
	return {
		get held() {
			return now() < until;
		},
		/** Whether a batch is under way. */
		set running(v) {
			running = v;
			if (!v && asked) {
				asked = false;
				ch?.postMessage({ idle: 1 });
			}
		},
		close() {
			ch?.close();
		},
		/** Resolves once a batch may start. `alive` is called now and then meanwhile. */
		async turn(alive) {
			while (now() < until) {
				since ||= now();
				const left = Math.min(until, since + MOST) - now();
				if (left <= 0) return;
				alive?.();
				await new Promise((r) => {
					const t = setTimeout(r, Math.min(left, ALIVE));
					wake = () => {
						clearTimeout(t);
						r();
					};
				});
				wake = null;
			}
		}
	};
}
// mqcodec-fill.js
/** Binding of the whole chain. */
const CHAIN = {
	binding: 3,
	visibility: 4,
	texture: {
		sampleType: "float",
		viewDimension: "2d"
	}
};
const LOAD = "P[i] = floor(t * 255. + 0.5);\n    }\n";
const FILL_WGSL = `
@group(0) @binding(3) var fillChain: texture_2d<f32>;
// Colour above texel p of level l, in 0..255.
fn fillAbove(p: vec2u, l: u32, last: u32) -> vec3f {
  var q = p; var c = vec4f(0.);
  for (var k = l + 1u; k <= last; k++) {
    q = q >> vec2u(1u);
    c = textureLoad(fillChain, vec2i(q), i32(k));
    if (c.w > 0.) { break; }
  }
  return floor(c.xyz * 255. + 0.5);
}
// Each quarter of a block lies under one coarser texel.
fn fillClear(o: vec2u) {
  let last = textureNumLevels(fillChain) - 1u;
  let l = firstLeadingBit(textureDimensions(fillChain).x / job.size.x);
  if (l >= last) { return; }
  for (var h = 0u; h < 4u; h++) {
    let b = (h & 1u) * 2u + (h >> 1u) * 8u;
    if (min(min(P[b].w, P[b + 1u].w), min(P[b + 4u].w, P[b + 5u].w)) > 0.) { continue; }
    let c = fillAbove(min(o + vec2u((h & 1u) * 2u, (h >> 1u) * 2u), job.size - 1u), l, last);
    for (var j = 0u; j < 4u; j++) {
      let i = b + (j & 1u) + (j >> 1u) * 4u;
      if (P[i].w == 0.) { P[i] = vec4f(c, 0.); }
    }
  }
}
`;
/** The encoder `code` with the lookup added wherever colour counts by coverage (flag 4), or null for other code. */
function withFill(code) {
	const main = code.indexOf("@compute");
	if (main < 0 || !code.includes(LOAD)) return null;
	return (code.slice(0, main) + FILL_WGSL + code.slice(main)).replace(LOAD, `${LOAD}    if ((job.flags & 4u) != 0u) { fillClear(o); }\n`);
}
// load-gpu.js
const MIP = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn at(p: vec2i, i: i32) -> vec4f { return textureLoad(src, p * 2 + vec2i(i & 1, i >> 1), 0); }
@compute @workgroup_size(8, 8) fn plain(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy);
  textureStore(dst, p, (at(p, 0) + at(p, 1) + at(p, 2) + at(p, 3)) * 0.25);
}
@compute @workgroup_size(8, 8) fn color(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy); var c = vec3f(0.0); var a = 0.0;
  for (var i = 0; i < 4; i++) { let t = at(p, i); c += lin(t.rgb); a += t.a; }
  textureStore(dst, p, vec4f(enc(c * 0.25), a * 0.25));
}
@compute @workgroup_size(8, 8) fn cover(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy); var c = vec3f(0.0); var u = vec3f(0.0); var a = 0.0;
  for (var i = 0; i < 4; i++) { let t = at(p, i); let l = lin(t.rgb); c += l * t.a; u += l; a += t.a; }
  textureStore(dst, p, vec4f(enc(select(u * 0.25, c / max(a, 1e-5), a > 1e-4)), a * 0.25));
}`;
const JOBS = 16, LEVELS = 12, ROOM = 24 << 20, FAITHFUL = 36;
const blocks = (e) => Math.max(1, e >> 2);
const chain = (e) => {
	const o = [0];
	for (; e >= 1; e >>= 1) o.push(o[o.length - 1] + blocks(e) ** 2 * 16);
	return o;
};
const filled = withFill(KERNEL_WGSL);
let dev, pipe, mips, out, errs, back, jobs, jobGroup, words, broken = "";
const scratch = /* @__PURE__ */ new Map();
async function open(force) {
	const ad = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
	if (!ad) return false;
	const info = ad.info ?? {};
	if (!force && (info.isFallbackAdapter || ad.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${info.vendor} ${info.architecture} ${info.description}`))) return false;
	dev = await ad.requestDevice();
	dev.lost.then((i) => {
		broken = i.message || "lost";
	});
	dev.addEventListener("uncapturederror", (e) => {
		broken = e.error.message;
	});
	const C = 4;
	const l0 = dev.createBindGroupLayout({ entries: [
		{
			binding: 0,
			visibility: C,
			texture: {
				sampleType: "float",
				viewDimension: "2d-array"
			}
		},
		{
			binding: 1,
			visibility: C,
			buffer: { type: "storage" }
		},
		{
			binding: 2,
			visibility: C,
			buffer: { type: "storage" }
		},
		...filled ? [CHAIN] : []
	] });
	const l1 = dev.createBindGroupLayout({ entries: [{
		binding: 0,
		visibility: C,
		buffer: {
			type: "uniform",
			hasDynamicOffset: true
		}
	}] });
	const l2 = dev.createBindGroupLayout({ entries: [{
		binding: 0,
		visibility: C,
		texture: {}
	}, {
		binding: 1,
		visibility: C,
		storageTexture: {
			access: "write-only",
			format: "rgba8unorm"
		}
	}] });
	const k = dev.createShaderModule({ code: filled ?? "\nstruct Job {\n  size: vec2u,      // texels of this level\n  across: u32,      // blocks per row\n  down: u32,        // block rows to encode\n  first: u32,       // first block row\n  pitch: u32,       // blocks per row in the output\n  at: u32,          // first block in the output\n  slot: u32,        // where the error goes\n  flags: u32,       // 1 sRGB, 2 channels vary apart, 4 colour counts by alpha\n  layer: u32,\n}\n@group(0) @binding(0) var src: texture_2d_array<f32>;\n@group(0) @binding(1) var<storage, read_write> blocks: array<vec4u>;\n@group(0) @binding(2) var<storage, read_write> errs: array<atomic<u32>>;\n@group(1) @binding(0) var<uniform> job: Job;\n\nvar<private> P: array<vec4f, 16>;\nvar<private> A: array<vec4f, 4>;   // the channel kept apart, four texels a vector\nvar<private> mean: vec4f;\nvar<private> words: vec4u;\nvar<workgroup> tally: array<atomic<u32>, 4>;\n\nconst ALL = vec4f(1.);\nconst ENOUGH = 128.;\nconst CLOSE = 1920.;\nconst HARD = 1280.;\nconst LANES = vec4u(0u, 1u, 2u, 3u);\nconst UNJUDGED = 4095u;\n\n// A line through the channels of the block. e is the squared error of each channel.\nstruct Line { a: vec4f, b: vec4f, e: vec4f, idx: vec2u, err: f32 }\n// A line through one channel.\nstruct One { a: f32, b: f32, idx: vec2u, err: f32 }\n\n// ---- endpoints ----\n\nfn quant6(v0: vec4f) -> vec4f {\n  let v = clamp(v0, vec4f(0.), vec4f(255.));\n  let e = min(2. * floor(v * 0.5 + 0.5), vec4f(254.));\n  let o = min(2. * floor(v * 0.5), vec4f(254.)) + 1.;\n  let de = e - v; let d1 = o - v;\n  return select(o, e, dot(de, de) <= dot(d1, d1));\n}\nfn quant(v: vec4f, top: f32, up: f32, down: f32) -> vec4f {\n  let c = clamp(floor(v * (top / 255.) + 0.5), vec4f(0.), vec4f(top));\n  return c * up + floor(c * down);\n}\n// kind: 0 mode 6, 5 or 7 endpoint bits.\nfn q(v: vec4f, kind: u32) -> vec4f {\n  if (kind == 0u) { return quant6(v); }\n  if (kind == 7u) { return quant(v, 127., 2., 1. / 64.); }\n  return quant(v, 31., 8., 0.25);\n}\nfn q1(v: f32, kind: u32) -> f32 {\n  if (kind == 8u) { return clamp(floor(v + 0.5), 0., 255.); }\n  let c = clamp(floor(v * (63. / 255.) + 0.5), 0., 63.);\n  return c * 4. + floor(c * 0.0625);\n}\n\n// ---- fitting ----\n\n// Sums for the least-squares fit of the last line tried.\nvar<private> sw: f32;\nvar<private> sww: f32;\nvar<private> swp: vec4f;\n\n// Finds each texel's step between a and b. Weights are round(64 k / top).\nfn fit(a: vec4f, b: vec4f, top: f32, m: vec4f) -> Line {\n  let d = (b - a) * m;\n  let len = dot(d, d);\n  let s = d * select(0., top / len, len > 0.);\n  let off = 0.5 - dot(a, s);\n  let base = a + 0.5;\n  let step = d * (1. / 64.);\n  let ws = 64. / top;\n  var e = vec4f(0.);\n  var idx = vec2u(0u);\n  var t = 0.; var tt = 0.; var tp = vec4f(0.);\n  for (var h = 0u; h < 2u; h++) {\n    var x = 0u;\n    for (var j = 0u; j < 8u; j++) {\n      let p = P[h * 8u + j];\n      let k = clamp(floor(dot(p, s) + off), 0., top);\n      let w = floor(k * ws + 0.5);\n      let r = (p - floor(base + step * w)) * m;\n      e += r * r;\n      x |= u32(k) << (j * 4u);\n      t += w; tt += w * w; tp += p * w;\n    }\n    idx = select(idx, vec2u(x), vec2<bool>(h == 0u, h == 1u));\n  }\n  sw = t; sww = tt; swp = tp;\n  return Line(a, b, e, idx, dot(e, ALL));\n}\n\nfn solve(lo: vec4f, hi: vec4f, kind: u32, top: f32, m: vec4f) -> Line {\n  let L = fit(q(lo, kind) * m, q(hi, kind) * m, top, m);\n  if (L.err == 0.) { return L; }\n  let det = 16. * sww - sw * sw;\n  if (det < 300.) { return L; }\n  // Least squares about the mean: the line's extent g and where it starts.\n  let g = (swp - sw * mean) * (1024. / det);\n  let a = mean - g * (sw / 1024.);\n  let na = q(a, kind) * m; let nb = q(a + g, kind) * m;\n  if (all(na == L.a) && all(nb == L.b)) { return L; }\n  let N = fit(na, nb, top, m);\n  if (N.err < L.err) { return N; }\n  return L;\n}\n\nfn pack4(k: vec4u) -> u32 {\n  let v = k << vec4u(0u, 4u, 8u, 12u);\n  return v.x | v.y | v.z | v.w;\n}\n\nfn fit1(a: f32, b: f32, top: f32) -> One {\n  let d = b - a;\n  let s = select(0., top / d, d != 0.);\n  let off = 0.5 - a * s;\n  var e = vec4f(0.); var t = vec4f(0.); var tt = vec4f(0.); var tp = vec4f(0.);\n  var idx = vec2u(0u);\n  for (var r = 0u; r < 4u; r++) {\n    let p = A[r];\n    let k = clamp(floor(p * s + off), vec4f(0.), vec4f(top));\n    let w = floor(k * (64. / top) + 0.5);\n    let x = p - floor(a + 0.5 + w * (d / 64.));\n    e += x * x; t += w; tt += w * w; tp += p * w;\n    idx = select(idx, idx | vec2u(pack4(vec4u(k)) << ((r & 1u) * 16u)), vec2<bool>((r < 2u), (r >= 2u)));\n  }\n  sw = dot(t, ALL); sww = dot(tt, ALL); swp.x = dot(tp, ALL);\n  return One(a, b, idx, dot(e, ALL));\n}\n\nfn solve1(lo: f32, hi: f32, kind: u32, top: f32, mu: f32) -> One {\n  let L = fit1(q1(lo, kind), q1(hi, kind), top);\n  if (L.err == 0.) { return L; }\n  let det = 16. * sww - sw * sw;\n  if (det < 300.) { return L; }\n  let g = (swp.x - sw * mu) * (1024. / det);\n  let a = mu - g * (sw / 1024.);\n  let na = q1(a, kind); let nb = q1(a + g, kind);\n  if (na == L.a && nb == L.b) { return L; }\n  let N = fit1(na, nb, top);\n  if (N.err < L.err) { return N; }\n  return L;\n}\n\n// ---- axes ----\n\n// Principal axis of the channels in m.\nfn axis(C: mat4x4f, m: vec4f) -> vec4f {\n  let v = vec4f(C[0].x, C[1].y, C[2].z, C[3].w) * m;\n  let top = max(max(v.x, v.y), max(v.z, v.w));\n  if (top <= 0.) { return vec4f(0.); }\n  var ax = C[3];\n  if (top == v.x) { ax = C[0]; } else if (top == v.y) { ax = C[1]; } else if (top == v.z) { ax = C[2]; }\n  ax = ax * m;\n  for (var k = 0; k < 3; k++) { ax = (C * (ax / max(max(abs(ax.x), abs(ax.y)), max(abs(ax.z), abs(ax.w))))) * m; }\n  return normalize(ax);\n}\n// How far the texels reach along an axis, from the mean.\nfn span(ax: vec4f) -> vec2f {\n  var t0 = 1e9; var t1 = -1e9;\n  for (var i = 0u; i < 16u; i++) {\n    let t = dot(P[i], ax);\n    t0 = min(t0, t); t1 = max(t1, t);\n  }\n  return vec2f(t0, t1) - dot(mean, ax);\n}\n\n// ---- packing ----\n\nfn rot(v: vec4f, r: u32) -> vec4f {\n  switch r {\n    case 1u: { return v.wyzx; }\n    case 2u: { return v.xwzy; }\n    case 3u: { return v.xywz; }\n    default: { return v; }\n  }\n}\n// The indices without the top bit of the first, which is always zero.\nfn drop(x: u32, bits: u32) -> u32 {\n  let low = (1u << (bits - 1u)) - 1u;\n  return (x & low) | ((x >> 1u) & ~low);\n}\n// Eight steps of four bits each, closed up to two or three bits.\nfn two(x: u32) -> u32 {\n  var v = (x & 0x03030303u) | ((x >> 2u) & 0x0c0c0c0cu);\n  v = (v & 0x000f000fu) | ((v >> 4u) & 0x00f000f0u);\n  return (v & 0xffu) | ((v >> 8u) & 0xff00u);\n}\nfn three(x: u32) -> u32 {\n  var v = (x & 0x07070707u) | ((x >> 1u) & 0x38383838u);\n  v = (v & 0x003f003fu) | ((v >> 2u) & 0x0fc00fc0u);\n  return (v & 0xfffu) | ((v >> 4u) & 0xfff000u);\n}\nfn bits2(idx: vec2u) -> u32 { return drop(two(idx.x) | (two(idx.y) << 16u), 2u); }\nfn bits3(idx: vec2u) -> vec2u {\n  let x = three(idx.x); let y = three(idx.y);\n  return vec2u(drop(x | (y << 24u), 3u) | (y << 23u), y >> 9u);\n}\nfn write6(a0: vec4f, b0: vec4f, idx: vec2u) {\n  let a = vec4u(a0); let b = vec4u(b0);\n  let pr = (a >> vec4u(1u)) | ((b >> vec4u(1u)) << vec4u(7u));\n  words = vec4u(\n    64u | (pr.x << 7u) | (pr.y << 21u),\n    (pr.y >> 11u) | (pr.z << 3u) | (pr.w << 17u) | ((a.x & 1u) << 31u),\n    (b.x & 1u) | (drop(idx.x, 4u) << 1u),\n    idx.y);\n}\n// Both ends of each colour channel, side by side.\nfn pairs(ca: vec4f, cb: vec4f, n: u32) -> vec4u {\n  return (vec4u(ca) >> vec4u(8u - n)) | ((vec4u(cb) >> vec4u(8u - n)) << vec4u(n));\n}\n\n// ---- choosing ----\n\nstruct Pair { c: Line, a: One, pick: u32, mode: u32, err: f32 }\n\nfn apart(pick: u32, ax: vec4f, limit: f32, careful: bool) -> Pair {\n  let one = select(vec4f(0.), ALL, LANES == vec4u(pick));\n  let m = ALL - one;\n  let mu = dot(mean, one);\n  let t = span(ax);\n  for (var r = 0u; r < 4u; r++) { A[r] = vec4f(dot(P[r * 4u], one), dot(P[r * 4u + 1u], one), dot(P[r * 4u + 2u], one), dot(P[r * 4u + 3u], one)); }\n  let l4 = min(min(A[0], A[1]), min(A[2], A[3])); let h4 = max(max(A[0], A[1]), max(A[2], A[3]));\n  let lo = min(min(l4.x, l4.y), min(l4.z, l4.w)); let hi = max(max(h4.x, h4.y), max(h4.z, h4.w));\n  let c5 = solve(mean + ax * t.x, mean + ax * t.y, 7u, 3., m);\n  let a5 = solve1(lo, hi, 8u, 3., mu);\n  var got = Pair(c5, a5, pick, 5u, c5.err + a5.err);\n  let now = min(got.err, limit);\n  let hard = careful && now > HARD;\n  if (hard || now > CLOSE) {\n    if (hard || c5.err > a5.err) {\n      let a = solve1(a5.a, a5.b, 6u, 3., mu);\n      if (a.err < min(got.err, limit)) {\n        let c = solve(c5.a, c5.b, 5u, 7., m);\n        if (c.err + a.err < got.err) { got = Pair(c, a, pick, 41u, c.err + a.err); }\n      }\n    }\n    if ((hard || c5.err <= a5.err) && c5.err * 0.9 < min(got.err, limit)) {\n      let a = solve1(a5.a, a5.b, 6u, 7., mu);\n      if (a.err + c5.err * 0.9 < min(got.err, limit)) {\n        let c = solve(c5.a, c5.b, 5u, 3., m);\n        if (c.err + a.err < got.err) { got = Pair(c, a, pick, 40u, c.err + a.err); }\n      }\n    }\n  }\n  return got;\n}\n\nfn turned(idx: vec2u, top: u32) -> bool { return (idx.x & 15u) > (top >> 1u); }\n\n// Error of each channel, counting colour by coverage.\nfn covered(c: Line, a: One, pick: u32, ct: f32, at: f32) -> vec4f {\n  let one = select(vec4f(0.), ALL, LANES == vec4u(pick));\n  let lo = c.a + one * a.a; let d = (c.b - c.a) + one * (a.b - a.a);\n  let ts = mix(vec4f(ct), vec4f(at), one);\n  var sum = vec4f(0.);\n  for (var i = 0u; i < 16u; i++) {\n    let sh = (i & 7u) * 4u;\n    let kc = f32((select(c.idx.x, c.idx.y, i >= 8u) >> sh) & 15u);\n    let ka = f32((select(a.idx.x, a.idx.y, i >= 8u) >> sh) & 15u);\n    let w = floor(mix(vec4f(kc), vec4f(ka), one) * (64. / ts) + 0.5);\n    let e = P[i] - floor(lo + 0.5 + d * w / 64.);\n    let f = vec4f(e.xyz * (P[i].w / 255.), e.w);\n    sum += f * f;\n  }\n  return sum;\n}\n\nfn encode() -> vec4f {\n  var mu = vec4f(0.);\n  for (var i = 0u; i < 16u; i++) { mu += P[i]; }\n  mu /= 16.;\n  mean = mu;\n  var c0 = vec4f(0.); var c1 = vec4f(0.); var c2 = vec4f(0.);\n  for (var i = 0u; i < 16u; i++) {\n    let d = P[i] - mu;\n    c0 += d * d; c1 += d * d.yzwx; c2 += d * d.zwxy;\n  }\n  let cover = (job.flags & 4u) != 0u;\n  let total = dot(c0, ALL);\n  if (total == 0.) {\n    let a = quant6(mu);\n    write6(a, a, vec2u(0u));\n    var e = mu - a;\n    if (cover) { e = vec4f(e.xyz * (mu.w / 255.), e.w); }\n    return 16. * e * e;\n  }\n  // c1 holds rg, gb, ba, ar and c2 holds rb, ga.\n  let C = mat4x4f(vec4f(c0.x, c1.x, c2.x, c1.w), vec4f(c1.x, c0.y, c1.y, c2.y), vec4f(c2.x, c1.y, c0.z, c1.z), vec4f(c1.w, c2.y, c1.z, c0.w));\n  let ax = axis(C, ALL);\n  let t = span(ax);\n  let L = solve(mu + ax * t.x, mu + ax * t.y, 0u, 15., ALL);\n  if (L.err > ENOUGH && dot(select(vec4f(0.), ALL, c0 > vec4f(0.)), ALL) > 1.) {\n    let careful = (job.flags & 2u) != 0u;\n    // Estimate what each split leaves over, and try the most promising.\n    var est = vec4f(1e12);\n    var AX: mat4x4f;\n    for (var k = 0u; k < 4u; k++) {\n      let is = LANES == vec4u(k);\n      let v = dot(c0, select(vec4f(0.), ALL, is));\n      if (v > 0.) {\n        let x = axis(C, select(ALL, vec4f(0.), is));\n        let on = dot(x, C * x);\n        est = select(est, vec4f(total - v - on + 0.03 * (on + v)), is);\n        AX[k] = x;\n      }\n    }\n    var best: Pair;\n    best.err = L.err; best.mode = 6u;\n    let tries = select(1, 2, careful && L.err > CLOSE);\n    var near = 1e30;\n    for (var n = 0; n < tries; n++) {\n      let least = min(min(est.x, est.y), min(est.z, est.w));\n      // A second split is worth trying only when it looks about as good.\n      if (least > near) { break; }\n      near = least * 1.3;\n      var pick = 3u;\n      if (least == est.x) { pick = 0u; } else if (least == est.y) { pick = 1u; } else if (least == est.z) { pick = 2u; }\n      est = select(est, vec4f(1e12), LANES == vec4u(pick));\n      let got = apart(pick, AX[pick], best.err, careful);\n      if (got.err < best.err) { best = got; }\n    }\n    if (best.mode != 6u) {\n      let r = (best.pick + 1u) & 3u;\n      let ct = select(3u, 7u, best.mode == 41u); let at = select(3u, 7u, best.mode == 40u);\n      var ca = rot(best.c.a, r); var cb = rot(best.c.b, r); var ci = best.c.idx;\n      if (turned(ci, ct)) { let s = ca; ca = cb; cb = s; ci ^= vec2u(ct * 0x11111111u); }\n      var aa = best.a.a; var ab = best.a.b; var ai = best.a.idx;\n      if (turned(ai, at)) { let s = aa; aa = ab; ab = s; ai ^= vec2u(at * 0x11111111u); }\n      if (best.mode == 5u) {\n        let p = pairs(ca, cb, 7u); let pa = u32(aa) | (u32(ab) << 8u);\n        words = vec4u(32u | (r << 6u) | (p.x << 8u) | (p.y << 22u), (p.y >> 10u) | (p.z << 4u) | (pa << 18u), pa >> 14u, 0u);\n        let x = bits2(ci); let y = bits2(ai);\n        words.z |= x << 2u; words.w = (x >> 30u) | (y << 1u);\n      } else {\n        let p = pairs(ca, cb, 5u); let pa = (u32(aa) >> 2u) | ((u32(ab) >> 2u) << 6u);\n        let wide = best.mode == 41u;\n        words = vec4u(16u | (r << 5u) | select(0u, 128u, wide) | (p.x << 8u) | (p.y << 18u) | (p.z << 28u), (p.z >> 4u) | (pa << 6u), 0u, 0u);\n        let x = bits2(select(ci, ai, wide)); let y = bits3(select(ai, ci, wide));\n        words.y |= x << 18u;\n        words.z = (x >> 14u) | (y.x << 17u);\n        words.w = (y.x >> 15u) | (y.y << 17u);\n      }\n      if (cover) { return covered(best.c, best.a, best.pick, f32(ct), f32(at)); }\n      return best.c.e + select(vec4f(0.), vec4f(best.a.err), LANES == vec4u(best.pick));\n    }\n  }\n  if (turned(L.idx, 15u)) { write6(L.b, L.a, L.idx ^ vec2u(0xffffffffu)); } else { write6(L.a, L.b, L.idx); }\n  if (cover) { return covered(L, One(0., 0., vec2u(0u), 0.), 4u, 15., 15.); }\n  return L.e;\n}\n\nfn srgb(c: vec3f) -> vec3f {\n  return select(1.055 * pow(c, vec3f(1. / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));\n}\n\n@compute @workgroup_size(8, 8)\nfn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {\n  if (id.x < job.across && id.y < job.down) {\n    let o = vec2u(id.x, id.y + job.first) * 4u;\n    for (var i = 0u; i < 16u; i++) {\n      let at = min(o + vec2u(i & 3u, i >> 2u), job.size - 1u);\n      var t = textureLoad(src, vec2i(at), i32(job.layer), 0);\n      if ((job.flags & 1u) != 0u) { t = vec4f(srgb(t.xyz), t.w); }\n      P[i] = floor(t * 255. + 0.5);\n    }\n    let e = vec4u(encode() + 0.5);\n    blocks[job.at + id.y * job.pitch + id.x] = words;\n    if (job.slot < UNJUDGED) {\n      for (var c = 0u; c < 4u; c++) { if (e[c] > 0u) { atomicAdd(&tally[c], min(e[c], 1u << 20u)); } }\n    }\n  }\n  workgroupBarrier();\n  if (li < 4u && job.slot < UNJUDGED) {\n    // In units of 16, so that a whole large level fits in 32 bits.\n    let s = atomicLoad(&tally[li]) >> 4u;\n    if (s > 0u) { atomicAdd(&errs[job.slot * 4u + li], s); }\n  }\n}\n" }), m = dev.createShaderModule({ code: MIP });
	const ml = dev.createPipelineLayout({ bindGroupLayouts: [l2] });
	const [p, ...ms] = await Promise.all([dev.createComputePipelineAsync({
		layout: dev.createPipelineLayout({ bindGroupLayouts: [l0, l1] }),
		compute: {
			module: k,
			entryPoint: "main"
		}
	}), ...[
		"plain",
		"color",
		"cover"
	].map((entryPoint) => dev.createComputePipelineAsync({
		layout: ml,
		compute: {
			module: m,
			entryPoint
		}
	}))]);
	pipe = p;
	mips = ms;
	out = dev.createBuffer({
		size: ROOM,
		usage: 132
	});
	errs = dev.createBuffer({
		size: 65536,
		usage: 140
	});
	back = dev.createBuffer({
		size: 25166080,
		usage: 9
	});
	jobs = dev.createBuffer({
		size: 49152,
		usage: 72
	});
	words = /* @__PURE__ */ new Uint32Array(12288);
	jobGroup = dev.createBindGroup({
		layout: l1,
		entries: [{
			binding: 0,
			resource: {
				buffer: jobs,
				size: 48
			}
		}]
	});
	layout0 = l0;
	layout2 = l2;
	return true;
}
let layout0, layout2;
function take(e) {
	const list = scratch.get(e) ?? [];
	scratch.set(e, list);
	const free = list.find((s) => !s.busy);
	if (free) {
		free.busy = true;
		return free;
	}
	const offs = chain(e), n = offs.length - 1;
	const tex = dev.createTexture({
		size: [
			e,
			e,
			1
		],
		format: "rgba8unorm",
		mipLevelCount: n,
		usage: 30
	});
	const v = (l, dimension) => tex.createView({
		dimension,
		baseMipLevel: l,
		mipLevelCount: 1
	});
	const s = {
		tex,
		offs,
		n,
		busy: true,
		enc: [],
		mip: []
	}, whole = filled ? [{
		binding: CHAIN.binding,
		resource: tex.createView({ dimension: "2d" })
	}] : [];
	for (let l = 0; l < n; l++) {
		s.enc.push(dev.createBindGroup({
			layout: layout0,
			entries: [
				{
					binding: 0,
					resource: v(l, "2d-array")
				},
				{
					binding: 1,
					resource: { buffer: out }
				},
				{
					binding: 2,
					resource: { buffer: errs }
				},
				...whole
			]
		}));
		if (l) s.mip.push(dev.createBindGroup({
			layout: layout2,
			entries: [{
				binding: 0,
				resource: v(l - 1, "2d")
			}, {
				binding: 1,
				resource: v(l, "2d")
			}]
		}));
	}
	list.push(s);
	return s;
}
async function run(batch) {
	const e = dev.createCommandEncoder();
	e.clearBuffer(errs, 0, 256);
	let at = 0, j = 0;
	for (const b of batch) {
		b.s = take(b.edge);
		b.at = at;
		at += b.s.offs[b.s.n];
		dev.queue.copyExternalImageToTexture({ source: b.bitmap }, {
			texture: b.s.tex,
			premultipliedAlpha: false
		}, [b.edge, b.edge]);
	}
	const pass = e.beginComputePass();
	for (let l = 1; l < LEVELS; l++) for (const b of batch) {
		if (l >= b.s.n) continue;
		pass.setPipeline(mips[b.kind !== "color" ? 0 : b.how.mask & 8 ? 2 : 1]);
		pass.setBindGroup(0, b.s.mip[l - 1]);
		const g = Math.ceil((b.edge >> l) / 8);
		pass.dispatchWorkgroups(g, g);
	}
	pass.setPipeline(pipe);
	batch.forEach((b, i) => {
		const flags = b.kind !== "color" ? 2 : b.how.mask & 8 ? 4 : 0;
		for (let l = 0; l < b.s.n; l++, j++) {
			const s = b.edge >> l, n = blocks(s);
			words.set([
				s,
				s,
				n,
				n,
				0,
				n,
				(b.at + b.s.offs[l]) / 16,
				l ? UNJUDGED : i,
				flags,
				0
			], j * 64);
			pass.setBindGroup(0, b.s.enc[l]);
			pass.setBindGroup(1, jobGroup, [j * 256]);
			pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
		}
	});
	pass.end();
	dev.queue.writeBuffer(jobs, 0, words, 0, j * 64);
	e.copyBufferToBuffer(out, 0, back, 0, at);
	e.copyBufferToBuffer(errs, 0, back, at, 256);
	dev.queue.submit([e.finish()]);
	await back.mapAsync(1, 0, at + 256);
	const got = back.getMappedRange(0, at + 256), err = new Uint32Array(got, at, 64);
	const res = batch.map((b, i) => {
		let worst = 0;
		for (let c = 0; c < 4; c++) if (b.how.mask & 1 << c) worst = Math.max(worst, err[i * 4 + c] * 16);
		const mse = worst / (b.edge * b.edge), db = mse > 0 ? 10 * Math.log10(65025 / mse) : 99;
		const judged = b.how.mode === "auto" && !b.how.want;
		const r = {
			id: b.id,
			cls: b.cls,
			w: b.w,
			h: b.h,
			db: judged ? db : 0,
			gpu: true
		};
		if (judged && db < FAITHFUL && b.how.plain) {
			r.bitmap = b.bitmap;
			r.size = b.edge * b.edge * 4;
		} else {
			r.format = "bc7-rgba-unorm";
			r.offs = b.s.offs;
			r.buf = got.slice(b.at, b.at + b.s.offs[b.s.n]);
			r.size = r.buf.byteLength;
		}
		b.s.busy = false;
		return r;
	});
	back.unmap();
	if (broken) throw new Error(broken);
	res.forEach((r, i) => {
		if (!r.bitmap) batch[i].bitmap.close();
		postMessage(r, [r.bitmap ?? r.buf]);
	});
}
let queue = [], busy = false;
const hold = encHold();
async function pump() {
	if (busy) return;
	busy = true;
	while (queue.length) {
		if (hold.held) await hold.turn(() => postMessage({ gpuMs: 0 }));
		const batch = [];
		let size = 0;
		while (queue.length && batch.length < JOBS) {
			const n = queue[0].edge * queue[0].edge * 1.4;
			if (batch.length && size + n > ROOM) break;
			batch.push(queue.shift());
			size += n;
		}
		const t = performance.now();
		encBegin();
		hold.running = true;
		try {
			if (broken) throw new Error(broken);
			await run(batch);
			hold.running = false;
			encEnd(batch.length);
			postMessage({ gpuMs: performance.now() - t });
		} catch (err) {
			broken ||= String(err?.message ?? err);
			hold.running = false;
			encEnd(0);
			for (const b of [...batch, ...queue.splice(0)]) postMessage({
				id: b.id,
				retry: b.bitmap,
				why: broken
			}, [b.bitmap]);
		}
	}
	busy = false;
}
onmessage = async ({ data: m }) => {
	if (m.open) {
		let ok = false;
		try {
			ok = await open(m.force);
		} catch {
			ok = false;
		}
		postMessage({ opened: ok });
		return;
	}
	if (m.close) {
		dev?.destroy();
		close();
		return;
	}
	if (broken) {
		postMessage({
			id: m.id,
			retry: m.bitmap,
			why: broken
		}, [m.bitmap]);
		return;
	}
	queue.push(m);
	pump();
};
