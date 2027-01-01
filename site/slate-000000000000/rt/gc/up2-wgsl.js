// Shaders of gc-up2, derived at load from r-taa's resolve and r-post's passes.
import { CELL } from './up2-cast.js';

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`up2: missing ${a.slice(0, 50)}`); return s.replace(a, () => b); };
const between = (s, a, b) => {
  const i = s.indexOf(a), j = i < 0 ? -1 : s.indexOf(b, i + a.length);
  if (j < 0) throw new Error(`up2: missing ${a.slice(0, 40)}`);
  return s.slice(i, j);
};

/** vec4s of the up2 uniform block. */
export const ROWS = 17;

const BLOCK = /* wgsl */`
struct Up2U {
  inp: vec4f,   // input w, h, 1/w, 1/h
  ratio: vec4f, // xy output pixels per input pixel, z mean sample weight at rest, w in slow motion
  k: vec4f,     // x falloff of the wide kernel (input px), y of the narrow one (output px), z sharpening of the wide one, w weight floor at rest
  m: vec4f,     // x history length in motion, y clamp width in motion, z margin of the clamp at rest, w history length at rest
  b: vec4f,     // x boost, y fresh detail, z history length on movers, w where rejection starts
  e: vec4f,     // x sharpness of the history filter, y falloff of the weights of the statistics, z overshoot kept, w fixed margin at rest
  r: vec4f,     // x weight of the first frame at rest, y share of the wide kernel at rest, z motion (px) ignored as noise, w share of the narrow falloff at first
  s: vec4f,     // x falloff and y sharpening of the kernel without history, z overshoot kept there, w margin at rest on movers
  t: vec4f,     // x history kept when the clamp at rest bites, y speed (px) over which rest fades, z strength on blades, w on lawn
  u: vec4f,     // in slow motion: x history length, y clamp width, z sharpening of the wide kernel, w fresh detail
  v: vec4f,     // x history boost in slow motion, y speed (px) where slow motion ends, z sharpness of the history filter there, w narrow kernel mixed in
  g: vec4f,     // turf: x share of the wide kernel, y share of the margin, z history length, w sway (px) ignored as motion
  w: vec4f,     // in slow motion: x confidence weighting, y falloff of the wide kernel, z falloff of the statistics, w overshoot kept
  q: vec4f,     // change at rest: x threshold, y threshold per deviation, z history kept, w reach of the outer check in input px
  o: vec4f,     // x share of the wide kernel where changed, y share of the margin kept there, z weight of agreement among quarters, w history length on turf in motion
  x: vec4f,     // movers' shadows: x strength of relighting, y history length while one passes, z share of the margin kept, w most gain in stops
};
@group(0) @binding(9) var<uniform> up2: Up2U;
fn up2At(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(up2.inp.xy) - 1); }
@group(0) @binding(10) var up2Raw: texture_2d<f32>;
/** Whether the engine tagged this pixel as turf: lawn or the blades on it. */
// Reads the tag the engine leaves in the low bits of its raw colour (TAG in shade-common.js): matte kind 2.
fn up2Turf(p: vec2i) -> bool {
  let q = up2At(p); let c = textureLoad(up2Raw, q, 0).rgb;
  let a = pack2x16float(c.rg); let b = pack2x16float(vec2f(c.b, 0.0));
  let h = vec3u(a & 0xffffu, a >> 16u, b & 0xffffu);
  let w = (h.x & 15u) | ((h.y & 15u) << 4u) | ((h.z & 15u) << 8u); let t = w & 1023u;
  if ((t >> 6u) != 2u) { return false; }
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (u32(q.x) * 0x27d4eb2fu + u32(q.y) * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return (w >> 10u) == (x & 3u);
}
@group(0) @binding(11) var up2Cast: texture_2d<f32>;
var<private> up2Gain: f32 = 1.0;
fn up2Y(uv: vec2f, g: f32) -> f32 { let y = rtaaLum(rtaaH(uv)) * g * up2Gain; return y / (1.0 + y); }
fn up2Yc(uv: vec2f, g: f32) -> f32 { let y = rtaaLum(rtaaSafe(textureSampleLevel(rtaaCur, rtaaLin, uv, 0.0).rgb)) * g; return y / (1.0 + y); }
`;

// r-taa's packing of the frame count ends at 18, where half floats run out. This one holds 0.25 to 64 in 60
// even steps of ratio, taking one bit from the boost.
const PACK = /* wgsl */`
fn rtaaPack(cls: u32, n: f32, q: f32) -> f32 {
  if (cls == RTAA_LOST) { return RTAA_GONE; }
  let l = u32(clamp(round((log2(max(n, 0.25)) + 2.0) * 7.375), 0.0, 59.0));
  let b = u32(clamp(round(q * 0.5), -255.0, 255.0) + 256.0);
  return bitcast<f32>((cls << 31u) | (((l >> 1u) + 113u) << 23u) | ((l & 1u) << 22u) | (b << 13u));
}
fn rtaaAge(b: vec4u) -> vec4f {
  let l = (vec4f((b >> vec4u(23u)) & vec4u(255u)) - 113.0) * 2.0 + vec4f((b >> vec4u(22u)) & vec4u(1u));
  return exp2(clamp(l, vec4f(0.0), vec4f(59.0)) / 7.375 - 2.0);
}
fn rtaaLift(b: vec4u) -> vec4f { return (vec4f((b >> vec4u(13u)) & vec4u(511u)) - 256.0) * (2.0 * RTAA_STEP); }

`;

/**
 * r-taa's resolve moved to the output grid. `rtaaU.size` is the output size and `rtaaU.jit.xy` the jitter in
 * input pixels. Motion, rejection, per-surface tuning and the detail boost are r-taa's own.
 */
export function resolve(src, lean = false) {
  // heroes-10 names moving water rtaaFlow and caps its history inside the tuning copied below.
  src = src.replace(/\brtaaFlow\b/g, 'rtaaWet').replace(/\bRTAA_FLOW\b/g, 'RTAA_WET');
  const at = src.indexOf('@fragment');
  if (at < 0 || !src.includes('fn rtaaPast(')) throw new Error('up2: unknown resolve');
  const move = between(src, lean ? '  let lin = rtaaLinZ(' : '  // Across a silhouette', '  let uv = i.uv + vel;').replaceAll('rtaaU.size.zw', 'up2.inp.zw').replaceAll('rtaaAt(', 'up2At(');
  const past = between(src, '  var keep = cls', '  let c = rtaaTap(p, g);');
  // The cap on water's history is applied below.
  const tune = between(src, '  if (rtaaU.opt.z > 0.5 && cls == RTAA_WORLD) {', '  let ext = dev * gam;').replace(/ *if \(rtaaWet\) \{ age = min\(age, RTAA_WET - 1\.0\); \}\n/, '');
  const boost = lean ? '  let q = 0.0;\n' : swap(swap(between(src, '  // Mostly from the history', '  return vec4f(rtaaOut(vec3f(res.x'), '* RTAA_BOOST *', '* RTAA_BOOST * up2.b.x * mix(1.0, up2.v.x, slow) *'), '* RTAA_FRESH *', '* RTAA_FRESH * up2.b.y * mix(1.0, up2.u.w, slow) *');
  let head = swap(swap(src.slice(0, at), 'textureLoad(rtaaGbuf, rtaaAt(p), 0)', 'textureLoad(rtaaGbuf, up2At(p), 0)'), 'let c = 0.85;', 'let c = up2Cubic;');
  head = head.replace(between(head, 'fn rtaaPack(', 'fn rtaaLum('), PACK);
  // r-taa with moving water (wflow) marks water pixels and caps their history.
  const wet = /var<private> rtaaWet: bool;/.test(head) && /const RTAA_WET\b/.test(head);
  const W = (s) => (wet ? s : '');
  const block = wet ? swap(BLOCK, '\n};', '\n  y: vec4f,     // moving water: x history length, y share of the wide kernel, z share of the tight clamp, w sharpening\n};') : BLOCK;

  // The 3x3 around the nearest sample; the low tier keeps the cross and the diagonal toward this pixel.
  const offs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], ...(lean ? [] : [[-1, -1], [1, -1], [-1, 1]])];
  const all = offs.map((_, i) => `t${i}`), ax = (v) => 'xyz'[v + 1];
  const taps = offs.map(([x, y], i) => `  let t${i} = rtaaIn(rtaaSafe(textureLoad(rtaaCur, up2At(p + vec2i(${x}, ${y}) * q2), 0).rgb), g);
  wide += vec4f(t${i}, 1.0) * (kx.${ax(x)} * ky.${ax(y)}); near += vec4f(t${i}, 1.0) * (nx.${ax(x)} * ny.${ax(y)});
  solo += vec4f(t${i}, 1.0) * (fx.${ax(x)} * fy.${ax(y)});
  { let w = sx.${ax(x)} * sy.${ax(y)}; m1 += vec4f(t${i}, 1.0) * w; m2 += t${i} * t${i} * w; }`).join('\n');
  // Mean luma of each quarter of the 3x3, in the frame of q2: (+,+), (-,+), (+,-), (-,-).
  const idx = (x, y) => { const i = offs.findIndex(([a, b]) => a === x && b === y); return i < 0 ? [] : [`t${i}.x`]; };
  const quarter = (x, y) => { const l = [...idx(0, 0), ...idx(x, 0), ...idx(0, y), ...idx(x, y)]; return `(${l.join(' + ')}) / ${l.length}.0`; };
  const quarters = `vec4f(${quarter(1, 1)}, ${quarter(-1, 1)}, ${quarter(1, -1)}, ${quarter(-1, -1)})`;
  const fold = (fn) => all.slice(1).reduce((a, t) => `${fn}(${a}, ${t})`, all[0]);

  return 'var<private> up2Cubic: f32;\n' + head + block + /* wgsl */`
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let g = exp2(select(0.5, clamp(rtaaEx.x, -3.0, 4.0), rtaaEx.w > 0.5));
  let jit = rtaaU.jit.xy;
  // Input sample k shows the point k + 0.5 - jit.
  let sp = i.uv * up2.inp.xy + jit - 0.5;
  let p = up2At(vec2i(floor(sp + 0.5)));
  let off0 = sp - vec2f(p);
${move}  let uv = i.uv + vel;

${past}  let q2 = select(vec2i(-1), vec2i(1), off0 >= vec2f(0.0));
  // Both kernels separate into one weight per column and per row.
  let dx = vec3f(-1.0, 0.0, 1.0) - abs(off0.x); let dy = vec3f(-1.0, 0.0, 1.0) - abs(off0.y);
  let px = vel * rtaaU.size.xy;
  let speed = length(px);
  // Slow motion hides little shimmer and leaves time to gather history.
  let slow = select(0.0, (1.0 - smoothstep(up2.v.y * 0.35, up2.v.y, speed)) * saturate(speed / up2.t.y), cls == RTAA_WORLD && !rtaaLeafy(fam) && !rtaaPaved(fam));
  let kw = up2.k.x * mix(1.0, up2.w.y, slow); let ks = up2.e.y * mix(1.0, up2.w.z, slow);
  let kx = exp2(-kw * dx * dx); let ky = exp2(-kw * dy * dy);
  // The kernel starts wider and narrows as history gathers.
  let rx = up2.ratio.xy * up2.ratio.xy * up2.k.y * mix(up2.r.w, 1.0, saturate(age / 6.0));
  let nx = exp2(-rx.x * dx * dx); let ny = exp2(-rx.y * dy * dy);
  let sx = exp2(-ks * dx * dx); let sy = exp2(-ks * dy * dy);
  let conf = nx.y * ny.y;
  let fx = exp2(-up2.s.x * dx * dx); let fy = exp2(-up2.s.x * dy * dy);
  var solo = vec4f(0.0);
  var wide = vec4f(0.0); var near = vec4f(0.0); var m1 = vec4f(0.0); var m2 = vec3f(0.0);
${taps}
  let mean = m1.xyz / m1.w;
  let dev = sqrt(max(m2 / m1.w - mean * mean, vec3f(0.0)));
  let lo = ${fold('min')}; let hi = ${fold('max')};
  // A little overshoot gives back contrast the coarser grid lost; bounded so that edges do not halo.
  // Paving keeps its texture best and takes less; walls and signs take more.
  let kind = select(select(1.4, 1.0, rtaaLeafy(fam) || cls != RTAA_WORLD), 0.5, rtaaPaved(fam));
  // Lawn and its blades carry the engine's turf tag; trees and shrubs do not.
  var turf = 0.0;
  if (cls == RTAA_WORLD && (fam == 2u || fam == 3u) && (up2.t.z > 0.0 || up2.t.w > 0.0)) {
    if (up2Turf(zp)) { turf = select(up2.t.w, up2.t.z, fam == 3u); }
  }
${W('  let wet = select(0.0, 1.0, rtaaWet && rtaaU.opt.z > 0.5 && up2.y.x > 0.0);\n  let wetC = select(0.0, 1.0, wet > 0.0 && up2.y.w > 0.0);\n')}  let ck = up2.k.z * kind * mix(1.0, up2.u.z, slow);
  let raw = wide.xyz / wide.w * (1.0 + ck) - mean * ck;
  let held = clamp(raw, lo, hi); let room = (hi - lo) * 0.5 + 0.002;
  let soft = held + clamp((raw - held) * up2.e.z * mix(1.0, up2.w.w, slow), -room, room);
${W(`  // Water's short history gathers little detail, so its wide kernel is sharpened more and kept inside the 3x3.
  let wk = ck * up2.y.w;
  let wetK = clamp(wide.xyz / wide.w * (1.0 + wk) - mean * wk, lo, hi);
`)}
  if (!keep) {
    // Nothing to blend with: a kernel of its own for this one frame.
    let fk = up2.s.y * kind;
    let one = solo.xyz / solo.w * (1.0 + fk) - mean * fk;
    let in1 = clamp(one, lo, hi);
    return vec4f(rtaaOut(in1 + clamp((one - in1) * up2.s.z, -room, room), g), rtaaPack(cls, up2.r.x, 0.0));
  }

  let off = abs(fract(px + 0.5) - 0.5);
  // Rounding in the matrices leaves a hundredth of a pixel of motion on a still camera. Blades sway a little.
  let calm = speed < mix(up2.r.z, max(up2.r.z, up2.g.w), turf);
  let moving = select(max(saturate(speed / 1.5), saturate(max(off.x, off.y) * 4.0)), 0.0, calm);
  // How far this pixel has left rest, for the accumulation.
  let go = select(saturate(speed / up2.t.y), 0.0, calm);
  var past: RtaaPast;
  up2Cubic = mix(up2.e.x, up2.v.z, slow);
  if (moving > 0.0) { past = rtaaPast(uv); } else { let v = rtaaH(uv); past = RtaaPast(v, v, 1.0); }
  var h = rtaaIn(past.c, g);
  h.x -= back * past.gain;

  // A mover's shadow came or went here: scale the history by the measured change, which keeps its detail.
  var passing = 0.0;
  if (rtaaU.opt.w > 0.5 && go < 1.0 && cls == RTAA_WORLD) {
    let cs = textureSampleLevel(up2Cast, rtaaLin, i.uv * up2.inp.xy / (${CELL}.0 * vec2f(textureDimensions(up2Cast))), 0.0);
    if (any(cs.rgb != vec3f(0.0))) {
      let k = exp2(cs.rgb * up2.x.x);
      up2Gain = rtaaLum(k);
      h = rtaaIn(rtaaOut(h, g) * k, g);
    }
    passing = cs.a * (1.0 - go);
  }

  // At rest only samples that fell near this pixel count, so detail finer than the input builds up. In motion
  // the wider reconstruction is blended evenly: history there is too short to fill gaps, and this stays steady.
  let narrowC = near.xyz / max(near.w, 1e-12);
  let plain = ${W('mix(')}wide.xyz / wide.w${W(', wetK, wetC)')};

  // A shadow crossing a still view shifts the whole neighbourhood one way; a thin line missed this frame shifts
  // only part of it. Compare each quarter of the history with the same quarter of this frame.
  var moved = 0.0;
  if (go < 1.0 && up2.q.x < 1.0) {
    let now4 = ${quarters};
    // Where each quarter's samples lie, in input pixels from the nearest one.
    let mid = (vec2f(p) + 0.5 - jit) * up2.inp.zw + vel;
    let d = vec2f(q2) * 0.5 * up2.inp.zw;
    let was = vec4f(up2Y(mid + d, g), up2Y(mid + vec2f(-d.x, d.y), g), up2Y(mid + vec2f(d.x, -d.y), g), up2Y(mid - d, g));
    let diff = now4 - was;
    let all = dot(diff, vec4f(0.25));
    let same = select(max(max(diff.x, diff.y), max(diff.z, diff.w)), min(min(diff.x, diff.y), min(diff.z, diff.w)), all > 0.0) * sign(all);
    var shift = mix(abs(all), max(same, 0.0), up2.o.z);
    let th = up2.q.x + up2.q.y * dev.x;
    if (shift > th && up2.q.w > 0.0) {
      // Look further out before believing it: a real change reaches there too.
      let e = up2.q.w * up2.inp.zw;
      var outer = 0.0;
      for (var k = 0; k < 4; k++) {
        let o = vec2f(select(-1.0, 1.0, (k & 1) == 1), select(-1.0, 1.0, k > 1)) * e;
        outer += up2Yc(mid + jit * up2.inp.zw + o, g) - up2Y(mid + vel + o, g);
      }
      outer *= 0.25;
      shift = min(shift, max(outer * sign(all), 0.0) * 1.5);
    }
    moved = smoothstep(th, th * 2.0, shift) * (1.0 - go) * (1.0 - turf);
  }

  let even = ${W('max(wet * up2.y.y, ')}max(turf * up2.g.x, moved * up2.o.x)${W(')')};
  let c = mix(mix(mix(narrowC, soft, up2.r.y), plain, even), mix(soft, narrowC, slow * up2.v.w), go);
  let o2 = off0 * up2.ratio.xy; let near1 = exp2(-3.0 * dot(o2, o2));
  let trust = mix(mix(max(conf, up2.k.w) / up2.ratio.z, 1.0, even), mix(1.0, 0.25 + 0.75 * near1 / up2.ratio.w, slow * up2.w.x), go);

  let edge = saturate(dev.x * 9.0);
  var gam = mix(RTAA_WIDE, RTAA_TIGHT, moving);
  var most = mix(RTAA_FINE, RTAA_EDGE, edge);
${tune}  most *= up2.m.x * select(1.0, up2.b.z, cls != RTAA_WORLD);
  most *= mix(1.0, up2.u.x, slow) * mix(1.0, up2.o.w, turf);
  gam *= up2.m.y * mix(1.0, up2.u.y, slow);
  let ext = dev * gam;
  // At rest a thin line that this frame's samples missed must survive, so the box reaches past the 3x3.
  let pad = ((hi - lo) * select(up2.m.z, up2.s.w, cls != RTAA_WORLD) + select(up2.e.w, up2.e.w * 0.25, cls != RTAA_WORLD)) * mix(1.0, up2.g.y, turf) * mix(1.0, up2.o.y, moved) * mix(1.0, up2.x.z, passing);
  ${W('let box = max(go, wet * up2.y.z);\n  ')}let blo = mix(lo - pad, max(lo, mean - ext), ${W('box') || 'go'}); let bhi = mix(hi + pad, min(hi, mean + ext), ${W('box') || 'go'});
  var hc = clamp(h, blo, bhi);
  // Wet paving mirrors headlights and lamps that sweep over it. The wide margin at rest would hold them in patches,
  // so there history keeps close to this frame, as in r-taa. rtaaU.jit.w carries how wet the paving is.
  if (rtaaU.jit.w > 0.0 && go < 1.0 && fam != 2u && rtaaPaved(fam)) {
    let slack = vec3f(0.05 * mean.x);
    hc = mix(hc, clamp(h, max(lo, mean - ext) - slack, min(hi, mean + ext) + slack), rtaaU.jit.w * (1.0 - go));
  }
  let stray = abs(h.x - hc.x) / (dev.x + 0.01);
  // History counts the weight gathered, so early frames that missed this pixel do not hold it back.
  let had = age * mix(mix(1.0, up2.t.x, saturate(stray)), 1.0, go) * mix(1.0, up2.q.z, moved);
  let still = up2.m.w * mix(1.0, up2.g.z, turf);
  let n = min(had + trust, min(mix(mix(still, min(up2.x.y, still), passing), most, go), ${W('select(60.0, min(RTAA_WET * up2.y.x, 60.0), wet > 0.0)') || '60.0'}));
  // History far outside what is here now belongs to something that moved without a vector, such as a shadow.
  let a = saturate(max(trust / max(n, 1e-3), moving * saturate((stray - up2.b.w) * 0.5)));
  let res = mix(hc, c, a);
${boost}  // Add only the boost that rtaaPack records. Any remainder would stay in the history and build up into speckle
  // where leaves sway slowly.
  let kept = clamp(round(q * 0.5), -255.0, 255.0) * 2.0;
  return vec4f(rtaaOut(vec3f(res.x + kept * RTAA_STEP, res.yz), g), rtaaPack(cls, n, kept));
}
`;
}

/** Plain spatial upscale, for frames r-taa does not resolve. */
export const STRETCH = /* wgsl */`
@group(0) @binding(0) var up2Src: texture_2d<f32>;
@group(0) @binding(1) var up2Lin: sampler;
@fragment fn fs(i: FsIn) -> @location(0) vec4f { return vec4f(textureSampleLevel(up2Src, up2Lin, i.uv, 0.0).rgb, 1.0); }
`;

/** Copies the resolved frame to full size for stages drawn over it, with the nearest depth of the smaller one. */
export const LIFT = /* wgsl */`
@group(0) @binding(0) var up2Src: texture_2d<f32>;
@group(0) @binding(1) var up2Z: texture_depth_2d;
struct Up2Lift { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fs(i: FsIn) -> Up2Lift {
  let n = vec2f(textureDimensions(up2Z));
  return Up2Lift(vec4f(textureLoad(up2Src, vec2i(i.pos.xy), 0).rgb, 1.0), textureLoad(up2Z, vec2i(min(i.uv * n, n - 1.0)), 0));
}
`;

/** The same for the G-buffer and motion, which only outside hooks read after the resolve. */
export const liftSlots = (n) => {
  const k = Array.from({ length: n }, (_, i) => i);
  return k.map((i) => `@group(0) @binding(${i}) var up2S${i}: texture_2d<f32>;\n`).join('') + `struct Up2Slots { ${k.map((i) => `@location(${i}) o${i}: vec4f`).join(', ')} };
@fragment fn fs(i: FsIn) -> Up2Slots {
  let n = vec2f(textureDimensions(up2S0)); let p = vec2i(min(i.uv * n, n - 1.0));
  return Up2Slots(${k.map((i) => `textureLoad(up2S${i}, p, 0)`).join(', ')});
}`;
};

/**
 * r-post's final sharpening with a wider reach. r-taa boosts only moving pixels, so resting ones get their detail
 * back here, outside the history. The whole part of `rpostU.b.w` carries the extra strength in 1/64 steps (see
 * `packSharp`); the result stays inside the 3x3 range.
 */
export function sharpen(src) {
  const A = 'return rpostDither(saturate(c.rgb + (y - c.a)), i.pos.xy);';
  if (!src.includes(A) || !src.includes('let k = -amp * rpostU.b.w;')) return src;
  return src.replace('let k = -amp * rpostU.b.w;', 'let more = floor(rpostU.b.w); let k = -amp * (rpostU.b.w - more); let gain = more / 64.0;').replace(A, `var out1 = y;
  if (gain > 0.0) {
    let d1 = rpostAt(p + vec2i(-1, -1)).a; let d2 = rpostAt(p + vec2i(1, -1)).a; let d3 = rpostAt(p + vec2i(-1, 1)).a; let d4 = rpostAt(p + vec2i(1, 1)).a;
    let f1 = rpostAt(p + vec2i(-2, 0)).a; let f2 = rpostAt(p + vec2i(2, 0)).a; let f3 = rpostAt(p + vec2i(0, -2)).a; let f4 = rpostAt(p + vec2i(0, 2)).a;
    let blur = (c.a * 4.0 + (n + s + w + e) * 2.0 + d1 + d2 + d3 + d4 + (f1 + f2 + f3 + f4) * 0.5) / 18.0;
    let l9 = min(lo, min(min(d1, d2), min(d3, d4))); let h9 = max(hi, max(max(d1, d2), max(d3, d4)));
    // Hard edges take less, so that they keep clean outlines.
    let soft = 1.0 - smoothstep(0.25, 0.7, h9 - l9);
    out1 = clamp(y + (c.a - blur) * gain * soft, l9, h9);
  }
  return rpostDither(saturate(c.rgb + (out1 - c.a)), i.pos.xy);`);
}

export const packSharp = (k, more) => Math.min(0.24, Math.max(0, k)) + Math.round(Math.max(0, more) * 64);

/** Lets a full-size post pass read the smaller depth. */
export function postDepth(src) {
  if (!src.includes('depthT')) return src;
  return swap(src, 'textureLoad(depthT, p, 0)', 'textureLoad(depthT, vec2i(i.uv * vec2f(textureDimensions(depthT))), 0)');
}

/**
 * Scales the pixel footprints that materials take from raw derivatives to the output pixel. The factor is read
 * back from `shU.eye.w`, which gc-up2 scales by the same amount.
 */
export function footprints(src) {
  const K = '(shU.eye.w * shU.proj.y * shU.size.y * 0.5)';
  return src
    .replace('shPx = max(length(dx), length(dy));', `shPx = max(length(dx), length(dy)) * ${K};`)
    // This measure cancels resolution out on purpose.
    .replaceAll('shU.eye.w * shU.size.y', `(shU.eye.w / ${K}) * shU.size.y`)
    .replace(/let dx = (dpdx\(s0?\.pos(?:\.xz)?\)); let dy = (dpdy\(s0?\.pos(?:\.xz)?\)); let ux = (dpdx\(s0?\.uv\)); let uy = (dpdy\(s0?\.uv\));/g,
      (_, a, b, c, d) => `let dx = ${a} * ${K}; let dy = ${b} * ${K}; let ux = ${c} * ${K}; let uy = ${d} * ${K};`);
}
