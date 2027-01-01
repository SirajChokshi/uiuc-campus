// gc-up2-cast: follows the shadows that people and cars cast on still scenery, so that the resolve can relight its
// history as they pass.
//
// The embedder lays those shadows over the lit image in its `hdr` hook. The ratio of the image after that hook to
// the image before it is the darkening alone, free of the surface's texture. It is followed on a grid of 4x4 input
// pixels. Darkening is read against the sunlight share in the surface tag, so that jitter moving samples between
// sunlit and self-shaded texels does not look like a moving shadow.

/** Input pixels along each side of a cell. */
export const CELL = 4;
const TAPS = [[0, 0], [2, 1], [3, 3], [1, 2]];
const TILE = 8, SPAN = TILE + 2;

const tap = ([x, y]) => `min(o + vec2i(${x}, ${y}), hi)`;
const four = (f) => `vec4f(${TAPS.map(f).join(', ')})`;
const LUM = `fn castSafe(c: vec3f) -> vec3f { return clamp(c, vec3f(0.0), vec3f(2e4)); }
fn castLum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
fn castPack(v: vec4f) -> vec2u { return vec2u(pack2x16float(v.xy), pack2x16float(v.zw)); }
fn castUnpack(v: vec2u) -> vec4f { return vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); }`;
const load = TAPS.map((t, i) => `let c${i} = castSafe(textureLoad(castSrc, ${tap(t)}, 0).rgb);`).join(' ');
const LUMS = 'vec4f(castLum(c0), castLum(c1), castLum(c2), castLum(c3))', MEAN = '(c0 + c1 + c2 + c3) * 0.25';

// Before the hook, per cell: the luma of each tap and their mean colour.
export const BEFORE = /* wgsl */`
@group(0) @binding(0) var castSrc: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> castPre: array<vec4u>;
${LUM}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) {
  let sz = textureDimensions(castSrc); let n = (sz + ${CELL - 1}u) / ${CELL}u;
  if (any(i.xy >= n)) { return; }
  let hi = vec2i(sz) - 1; let o = vec2i(i.xy) * ${CELL};
  ${load}
  castPre[i.y * n.x + i.x] = vec4u(castPack(${LUMS}), castPack(vec4f(${MEAN}, 0.0)));
}`;

// State per cell: darkening and sunlight share when last taken (share < 0: unknown), recent change signed by its
// direction, and the gain applied so far to each channel in stops. The output holds rgb the gain for this frame in
// stops and a how recently the cell changed.
export const AFTER = /* wgsl */`
struct CastU {
  a: vec4f, // x 1 to start afresh, y change that counts, z change that counts while one is under way, w share of recency kept per frame
  b: vec4f, // x gain in stops for full recency, y most gain in stops, z 1 when tags hold all sunlight, w threshold factor on foliage
  c: vec4f, // x threshold factor on turf, y floor under the sunlight share, z strength of the tint
};
@group(0) @binding(0) var<uniform> cu: CastU;
@group(0) @binding(1) var<storage, read> castPre: array<vec4u>;
@group(0) @binding(2) var castSrc: texture_2d<f32>;
@group(0) @binding(3) var castRaw: texture_2d<f32>;
@group(0) @binding(4) var castGbuf: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> castLast: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> castNext: array<vec4u>;
@group(0) @binding(7) var castFix: texture_storage_2d<rgba16float, write>;
${LUM}
// Below CAST_NONE is rounding in the embedder's round trip through its own half floats.
const CAST_NONE = 0.006; const CAST_MOST = 0.92;

/** Share of a pixel's light that a mover's shadow takes, as the embedder derives it from the tag. y: 1 leaf, 0.5 turf. */
fn castShare(p: vec2i) -> vec2f {
  let c = textureLoad(castRaw, p, 0).rgb;
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  let h = vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u); let t = w & 1023u;
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (u32(p.x) * 0x27d4eb2fu + u32(p.y) * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  if ((w >> 10u) != (x & 3u)) { return vec2f(0.0); }
  if ((t & 512u) != 0u) { return vec2f(f32((t >> 7u) & 3u) / 3.0, 0.0); }
  let kind = (t >> 6u) & 7u; var s = f32(t & 63u) / 63.0;
  if (kind >= 3u) { return vec2f(0.0); }
  if (kind == 1u) { s *= 0.6; } else if (kind == 0u && cu.b.z < 0.5) { s = s * 1.9 / (1.0 + s * 0.9); }
  let left = 1.0 - s; let e = max(left - 0.2, 0.0);
  s += 0.09 * e * e / (e * e + 0.01) * (1.0 - smoothstep(0.35, 0.8, left));
  return vec2f(s, select(select(0.0, 0.5, kind == 2u), 1.0, kind == 1u));
}
fn castMover(p: vec2i) -> bool {
  let f = u32(round(textureLoad(castGbuf, p, 0).a * 255.0)) - 1u;
  return f == 6u || f == 7u || (f >= 80u && f <= 95u);
}
/** The darkening seen at one sunlight share, carried to another. */
fn castCarry(d: f32, s0: f32, s: f32) -> f32 { return min(d * (s + cu.c.y) / (s0 + cu.c.y), CAST_MOST); }

// Per cell of the tile and its rim. Seen: x darkening, y sunlight share (< 0 under a mover), z foliage, w change in
// light. Was: x darkening, y share, z recent change. Hue: darkening of each channel over that of luma.
var<workgroup> castSeen: array<vec4f, ${SPAN * SPAN}>;
var<workgroup> castWas: array<vec4f, ${SPAN * SPAN}>;
var<workgroup> castHue: array<vec4f, ${SPAN * SPAN}>;

fn castLook(k: u32, at: u32, cell: vec2i, L: vec4f) -> vec4f {
  let hi = vec2i(textureDimensions(castSrc)) - 1; let o = cell * ${CELL};
  let P = castPre[at]; let was = castUnpack(P.xy);
  ${load}
  let inv = 1.0 / max(dot(was, vec4f(1.0)), 1e-4);
  var d = clamp(1.0 - dot(${LUMS}, vec4f(1.0)) * inv, 0.0, CAST_MOST);
  if (d < CAST_NONE) { d = 0.0; }
  let fresh = cu.a.x > 0.5 || L.y < 0.0;
  castHue[k] = vec4f(1.0);
  if (d == 0.0 && (fresh || L.x == 0.0)) { return vec4f(0.0); }
  if (${TAPS.map((t) => `castMover(${tap(t)})`).join(' || ')}) { return vec4f(0.0, -1.0, 0.0, 0.0); }
  ${TAPS.map((t, i) => `let s${i} = castShare(${tap(t)});`).join(' ')}
  let s = saturate(dot(was, vec4f(s0.x, s1.x, s2.x, s3.x)) * inv);
  let leaf = max(max(s0.y, s1.y), max(s2.y, s3.y));
  if (d > 0.02) {
    let r = clamp((1.0 - ${MEAN} / max(castUnpack(P.zw).rgb, vec3f(1e-5))) / d, vec3f(0.7), vec3f(1.3));
    castHue[k] = vec4f(mix(vec3f(1.0), r, cu.c.z), 1.0);
  }
  var change = 0.0;
  if (!fresh) {
    // Cast shadows scale with sunlight and contact shadows do not; only what neither explains is change.
    let p = castCarry(L.x, L.y, s);
    change = clamp(d, min(p, L.x), max(p, L.x)) - d;
  }
  return vec4f(d, s, leaf, change);
}
fn castGoal(d: f32, hue: vec3f) -> vec3f { return log2(max(1.0 - d * hue, vec3f(0.04))); }
fn castPut(at: u32, c: vec2i, st: vec3f, held: vec3f, g: vec3f) {
  castNext[at] = vec4u(castPack(vec4f(st, held.x)), castPack(vec4f(held.yz, 0.0, 0.0)));
  textureStore(castFix, c, vec4f(g, abs(st.z)));
}

@compute @workgroup_size(${TILE}, ${TILE}) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u, @builtin(local_invocation_index) lx: u32) {
  let n = vec2i(textureDimensions(castFix));
  let base = vec2i(wg.xy) * ${TILE} - 1;
  for (var k = lx; k < ${SPAN * SPAN}u; k += ${TILE * TILE}u) {
    let c = clamp(base + vec2i(i32(k) % ${SPAN}, i32(k) / ${SPAN}), vec2i(0), n - 1);
    let at = u32(c.y * n.x + c.x);
    let L = castUnpack(castLast[at].xy);
    castWas[k] = L; castSeen[k] = castLook(k, at, c, L);
  }
  workgroupBarrier();
  let c = vec2i(wg.xy) * ${TILE} + vec2i(li.xy);
  if (any(c >= n)) { return; }
  let me = (i32(li.y) + 1) * ${SPAN} + i32(li.x) + 1; let at = u32(c.y * n.x + c.x);
  let b = castSeen[me]; let L = castWas[me]; let hue = castHue[me].rgb;
  if (b.y < 0.0) { castPut(at, c, vec3f(0.0, -1.0, 0.0), vec3f(0.0), vec3f(0.0)); return; }
  if (cu.a.x > 0.5 || L.y < 0.0) { castPut(at, c, vec3f(b.xy, 0.0), castGoal(b.x, hue), vec3f(0.0)); return; }

  // Jitter shifts single cells on a still edge; a moving shadow shifts the cells around it the same way.
  var sum = 0.0; var cnt = 0.0; var dark = 0.0; var up = 0.0; var down = 0.0; var leaf = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let j = me + y * ${SPAN} + x; let v = castSeen[j]; let w = castWas[j];
    if (v.y >= 0.0 && w.y >= 0.0) { sum += v.w; cnt += 1.0; }
    dark += v.x; up = max(up, w.z); down = max(down, -w.z); leaf = max(leaf, v.z);
  } }
  let wide = sum / max(cnt, 1.0);
  let along = select(down, up, wide > 0.0);
  let th = mix(cu.a.y, cu.a.z, saturate(along * 3.0)) * select(select(1.0, cu.c.x, leaf > 0.25), cu.b.w, leaf > 0.75);
  var st = vec3f(L.xy, select(L.z * cu.a.w, 0.0, abs(L.z) < 0.02));
  var held = vec3f(L.w, unpack2x16float(castLast[at].z));
  var g = vec3f(0.0);
  if (dark == 0.0 && (L.x > 0.0 || any(held != vec3f(0.0)))) {
    // Nothing is left around: take back exactly what was applied.
    g = -held; held = vec3f(0.0);
    let m = abs(castLum(g));
    st = vec3f(0.0, 0.0, select(st.z, max(abs(st.z), saturate(m / cu.b.x)), m > 0.01));
  } else if (abs(wide) > th && b.w * wide > 0.0) {
    let s = select(mix(L.y, b.y, 0.5), b.y, L.x == 0.0);
    g = clamp(castGoal(castCarry(b.x, b.y, s), hue) - held, vec3f(-cu.b.y), vec3f(cu.b.y));
    // Kept at the precision stored, so that what is taken back matches what was applied.
    let next = castUnpack(castPack(vec4f(held + g, 0.0))).xyz;
    g = next - held; held = next;
    st = vec3f(b.xy, sign(wide) * max(abs(st.z), max(saturate(abs(castLum(g)) / cu.b.x), 0.05)));
  }
  castPut(at, c, st, held, g);
}`;

/** Builds the passes; `own` is a Gpu whose ready() compiles them. */
export function caster(own) {
  const d = own.d, pre = own.compute('up2-cast-pre', BEFORE), post = own.compute('up2-cast', AFTER);
  const U = new Float32Array(12), ubuf = own.uniform(U.byteLength);
  const desc = { label: 'shade.up2-cast' };
  let G = null, live = false, side = 0;

  const api = {
    get fix() { return G?.fix ?? null; },
    get bytes() { return G ? G.bufs.reduce((s, b) => s + b.size, 0) : 0; },
    resize(w, h, T) {
      api.drop();
      const cw = Math.ceil(w / CELL), ch = Math.ceil(h / CELL);
      const bufs = [0, 1, 2].map((i) => d.createBuffer({ label: 'shade.up2-cast' + i, size: cw * ch * 16, usage: 0x80 }));
      const fix = own.tex('up2-cast-fix', cw, ch, 'rgba16float', { usage: 12 });
      G = { x: Math.ceil(cw / TILE), y: Math.ceil(ch / TILE), fix, bufs, pre: own.bind(pre, [T.out, bufs[0]]),
        post: [0, 1].map((i) => own.bind(post, [ubuf, bufs[0], T.out, T.color, T.gbuf[0], bufs[2 - i], bufs[1 + i], fix])) };
    },
    drop() { if (G) for (const b of G.bufs) b.destroy(); G = null; live = false; },
    /** Forgets what was followed; the next frame starts afresh. */
    rest() { live = false; },
    before(enc) {
      const p = enc.beginComputePass(desc);
      p.setPipeline(pre.pipe); p.setBindGroup(0, G.pre); p.dispatchWorkgroups(G.x, G.y); p.end();
    },
    /** Returns whether this frame's gains are valid. */
    after(enc, t, whole, reset) {
      const fresh = reset || !live;
      U[0] = fresh ? 1 : 0; U[1] = t.castStep; U[2] = t.castFollow; U[3] = Math.exp(-1 / Math.max(t.castLinger, 0.1));
      U[4] = 0.3; U[5] = Math.max(t.castMost, 0.1); U[6] = whole ? 1 : 0; U[7] = t.castLeaf; U[8] = t.castTurf; U[9] = 0.15; U[10] = t.castTint;
      d.queue.writeBuffer(ubuf, 0, U);
      const p = enc.beginComputePass(desc);
      p.setPipeline(post.pipe); p.setBindGroup(0, G.post[side]); p.dispatchWorkgroups(G.x, G.y); p.end();
      side ^= 1; live = true;
      return !fresh;
    },
  };
  return api;
}
