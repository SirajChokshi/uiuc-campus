import { bodyLeaf, bodyWGSL } from './r-daygrade-look.js';
// The chain r-post runs when `gi` lights the scene: a camera-like response. Global exposure, white balance from
// near-neutral surfaces, broad local adaptation, light glare and a baked display transform (r-post-cam.js).
import * as YW from './ywood.js';
import { gladeWGSL, gladeHoldWGSL } from './ycover-lawn.js';
import { fl } from '../shade-gpu.js';
import { GREY } from './r-post-look.js';
import { camTable, tableLookup } from './r-post-cam.js';
import { dayChain, dayTable, dayWGSL } from './r-daygrade-look.js';

/**
 * Strengths to retune live: `slate.shade.ultra.shared.rPost.tune({ colour, warmth, contrast })`, or
 * `?rpost=colour:1.2,warmth:0.5,contrast:1`. Each scales its part; 1 is the tuned look, 0 removes it.
 */
export const RPOST_TUNE = { colour: 0.56, warmth: 1, contrast: 0.8, leaf: 0.9, calm: 1, sun: 1, dim: 1.2 };

/** Levels are stops. Pairs hold the value [in sunlit frames, in shaded frames]. */
export const RPOST_GI = {
  /** Exposure = base + adapt * (prior - metered level), within `limits`, plus `extra` in shaded frames. */
  meter: { prior: -2.8, base: 0.2, adapt: 0.7, limits: [-1.5, 3], extra: 0.1, shade: [0.8, 2.4] },
  /**
   * White balance from near-neutral surfaces only, mostly along the blue-yellow axis. `share` taken out,
   * `most` stops of correction, `warm` stops added toward yellow, `sky` share applied to the sky.
   * `local` is the share of the remaining cool cast taken out of near-neutral surfaces in shaded regions,
   * which then lean `localWarm` stops toward yellow.
   * Surfaces whose own colour would pass for a cast stop counting: `leafy` is the green or magenta cast in stops over
   * which foliage drops out, `tan` the warmth beyond daylight's over which sand and buff stone do, and `yellow` the
   * green over red and blue that tells those from red brick.
   */
  balance: { share: 0.85, most: 0.8, warm: [0.0, 0.12], spread: 1.2, tint: 0.45, leafy: [0.3, 0.6], tan: [0.6, 1.0], yellow: [-0.1, 0.1],
    sky: 0.2, local: [0.4, 0.6], localMost: 0.8, localWarm: 0.06, rate: 0.6 },
  local: {
    /** Cells along the long side, sigma of the surroundings as a share of that side, and taps. */
    cells: 64, reach: 0.1, taps: 32,
    /** Four reference levels; surroundings within `spread` stops count. `broad` mixes in the plain average. */
    from: -3.5, step: 1.75, spread: 2.5, broad: 0.6, own: 0.2,
    /** Weight of sky among the surroundings. */
    sky: 0.1,
    /** Below `open` regions open up. */
    open: -0.4, openShare: [0.3, 0.3], openMost: [0.6, 1.1],
    /** Stops added to every surface. */
    lift: [0, 0],
    /** Stops above the frame's black point over which any opening sets in, so blacks stay black. */
    anchor: [-3, 1.5], black: [-7, -3.5],
    /** Contrast added inside an opened region, per stop of opening. */
    keep: 0.1,
    /** Above `hold` regions are held back. */
    hold: 1.2, holdShare: 0.5, holdMost: 0.9,
    /** Extra separation of sun and shade in sunlit frames. */
    split: 0.05,
    /** Sky: stops added, and the share held back above `skyFrom`. */
    skyLift: [-0.1, -0.15], skyFrom: 1.5, skyHold: 0.2,
  },
  /**
   * Frames that mix deep shade with sunlit surfaces, as when the sun is behind the camera in a shaded street. `gap`
   * is how many stops the bright surfaces stand over the frame's mean where this sets in and where it is full.
   * There shade opens from `openFrom` stops higher, `open` more per stop and `most` stops further, and highlights
   * are held from `holdFrom` stops lower, `hold` more per stop and `holdMost` further. `sun` restores the hold on
   * sunlit surfaces that shaded frames give up, and `peak` counts the brightest channel in it.
   */
  mixed: { gap: [1.3, 2.6], openFrom: 0.4, open: 0.3, most: 0.8, holdFrom: 0.4, hold: 0.3, holdMost: 0.6, sun: 1, peak: 0.7 },
  /**
   * With the sun behind the camera, sunlit paving, walls and roofs bleach where shade in the foreground has opened
   * exposure. `turn` is the cosine between the sun and the way back to the camera over which this sets in. Above
   * `from` stops over grey, surfaces are held at `share` per stop, up to `most`, counting `peak` of their brightest
   * channel. Foliage is spared: the leaf shader holds its own highlights. `key` is the share of the 15:45 sunlight
   * over which it comes in, so that moonlight and heavy cloud leave lamps and bright surfaces alone.
   */
  behind: { turn: [0, 0.8], from: 0.3, share: 0.6, most: 0.9, peak: 0.5, key: [0.25, 0.6] },
  /** Punch in every frame. */
  form: {
    /**
     * Local contrast: gain on the difference from an edge-aware blur, the most it moves, and the blur's sigma
     * as a share of the width. `own` is the share of the pixel itself against its lightly blurred cell.
     */
    gain: [0.55, 0.5], most: 0.6, reach: 0.03, spread: 1.6, taps: 16, own: 0.6, soft: 1.0, faint: 0.12,
    /** Share of that gain on the bright side, and the share left on grey foreground paving. */
    bright: 0.8, grey: 0.6,
    /** Contrast about `pivot` stops from grey, which follows the region's level by `follow`, and the most it raises and lowers. */
    slope: [0.15, 0.22], pivot: -0.6, follow: 0.4, slopeMost: 0.6, sink: 0.2,
    /** Stops above the black point over which opening sets in, in shaded frames. */
    anchor: [-2.0, 2.0],
  },
  /** Extra chroma in linear light on coloured surfaces, on top of the baked table. */
  rich: [0.15, 0.8],
  /** Compression of vivid greens and blues: where it starts and the chroma it approaches, as (max - min) / max. */
  calm: { from: 0.45, most: 0.72 },
  /** Sunlit surfaces: stops taken off above `from` stops over grey, at `share` per stop, and off every surface in sunlit frames. */
  sun: { from: 0.3, share: 0.45, most: 0.9, dim: 0.15 },
  /**
   * Sunlit grass seen from a shaded frame, where raised exposure and the warmer balance turn it glaring yellow-green.
   * Above `from` stops over grey it is held back at `share` per stop, up to `most`, and loses `calm` of its chroma
   * and `cool` of its red. Only below the horizon, so sunlit crowns keep their light.
   */
  turf: { from: 0.3, share: 0.6, most: 1.1, calm: 0.12, cool: 0.1 },
  /**
   * Sunlit lawn keeps nearer its own level than exposure would put it, in frames that town streets seldom show.
   * With the sun behind, bright walls and sky close exposure: lawn gets back `give` per stop closed beyond `shut`,
   * up to `giveMost`.
   * In open country and woods, where less than `paved` of the ground is grey and more than `green` of the surfaces
   * are foliage (`slack` eases both in deep shade), dark crowns open exposure: lawn gives up `take` per stop opened
   * beyond `open`, up to `takeMost`, or more above `from` stops over grey (`share`, `most`). Held lawn there loses
   * `calm` of its chroma, drier patches lose `dry` of their red, and lawn is spared `spare` of any warming or loss
   * of green in the balance.
   * `glow` holds lawn brighter than turf usually is in sun, as when seen against the sun.
   * `mirror` is the absolute level over which a cool cast on the ground counts as mirrored sky and warms nothing.
   */
  lawn: { shut: 0.2, give: 1.1, giveMost: 0.6, paved: [0.08, 0.2], green: [0.7, 0.85], slack: 0.1,
    open: 0.5, take: 0.55, takeMost: 1.4, from: 0.1, share: 0.9, most: 2.4,
    calm: 0.22, dry: 0.1, spare: 0.8, glow: { from: 0.1, share: 0.7, most: 0.7 }, mirror: [-1.2, -0.2] },
  /**
   * The hold above, carried over to an earthen woodland floor, which those tests miss. It acts only near such a
   * floor (wwoods.js). A frame there counts as woods when more than `natural` of the ground is turf or earth, more
   * than `earth` of it is earth and more than `green` of all surfaces is foliage. Sunlit ground of either colour then
   * gives up `take` per stop opened beyond `open`, up to `takeMost`, or more above `from` stops over grey (`share`,
   * `most`). `lit` is the absolute level over which ground counts as sunlit. Held earth loses `calm` of its chroma and `cool`
   * of its red, which keeps it from turning ruddy as it darkens. Shaded ground sinks by up to `sink` stops, so that
   * sun and shade under the canopy stay apart (xtrail.js).
   */
  woods: { open: 1.0, natural: [0.6, 0.8], earth: [0.06, 0.14], green: [0.3, 0.45], lit: [-3.6, -2.2],
    take: 0.7, takeMost: 1.8, from: 0.0, share: 0.8, most: 2.4, calm: 0.3, cool: 0.08, sink: 0.45 },
  /** Live colour control: chroma change in linear light per unit of `RPOST_TUNE.colour` away from 1. */
  colourSpan: 0.6,
  /** Glare from light above `from` (exposed luminance, soft over `knee`), and how much of each octave comes from the wider ones. */
  glare: { share: 0.06, from: 1.2, knee: 0.8, clamp: 30, wide: [0.6, 0.8, 0.6, 0.7] },
  vignette: 0.12,
};

const HEAD = /* wgsl */`
struct RpostU { a: vec4f, b: vec4f, curve: vec4f, lift: vec4f, m0: vec4f, m1: vec4f, l0: vec4f, l1: vec4f, sw: vec4f, tune: vec4f, more: vec4f };
// a: dt, snap, exposure offset, w row of the horizon in the gi chain. curve: x sun behind, y nearness of earthen woodland floor, z hold on sunlit lawn (ycover-lawn.js), w share of clear daylight missing. sw: local adaptation, glare, white balance, punch on. tune: colour, warmth, contrast, leaf chroma. more: calm, sun, dim, depth beyond which lies sky.
fn rpostLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rpostSafe(c: vec3f) -> vec3f { return clamp(select(c, vec3f(0.0), (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u)), vec3f(0.0), vec3f(6e4)); }
fn rlookLim(v: f32, most: f32) -> f32 { return v * inverseSqrt(v * v / (most * most) + 1.0); }
struct RlookState { wb: vec4f, k: vec4f };
// k: shade, black point, mixed light, open country. wb.w: 1, plus how far the frame is woods over an earthen floor.
// Lawn and foliage by colour; wide takes in turf that glare has washed toward yellow.
fn rlookTurf(c: vec3f, wide: f32) -> f32 {
  let hi = max(max(c.r, max(c.g, c.b)), 1e-5);
  return smoothstep(-0.12 - 0.1 * wide, 0.02 - 0.08 * wide, (c.g - c.r) / hi) * smoothstep(0.3 - 0.08 * wide, 0.45 - 0.05 * wide, (c.g - c.b) / hi);
}
// Bare earth and litter by colour: red near or over green, both over blue. wide takes in ground washed out by glare.
fn rlookEarth(c: vec3f, wide: f32) -> f32 {
  let hi = max(max(c.r, max(c.g, c.b)), 1e-5);
  return smoothstep(-0.65, -0.5, (c.g - c.r) / hi) * smoothstep(0.35 - 0.2 * wide, 0.5 - 0.2 * wide, (hi - c.b) / hi)
    * smoothstep(0.1 - 0.1 * wide, 0.25 - 0.1 * wide, (c.g - c.b) / hi);
}
// Gains in stops that warm by w stops of red over blue, keeping luminance.
fn rlookWarm(w: f32) -> vec3f { return w * vec3f(0.4, 0.05, -0.6) - w * 0.0775; }
`;
const B = (n, s) => `@group(0) @binding(${n}) ${s};\n`;
const T = (n, s) => B(n, `var ${s}: texture_2d<f32>`);
const O = (n, s) => B(n, `var ${s}: texture_storage_2d<rgba16float, write>`);
const S = (n) => B(n, 'var rpostLin: sampler');
const U = (n) => B(n, 'var<uniform> rpostU: RpostU');
const EX = (n) => B(n, 'var<storage, read> rpostEx: vec4f');
const ST = (n) => B(n, 'var<storage, read> rlook: RlookState');
const CS = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u)';
// Sky is whatever lies beyond this many metres, whatever the camera's near and far planes. rpostU.more.w carries it as depth.
export const SKY_FROM = 2700;
/** How far the sun stands behind a camera with view matrix `v`, 0..1. */
export function behindSun(v, sun, [a, b] = RPOST_GI.behind.turn) {
  const l = Math.hypot(v[2], v[10]) * Math.hypot(sun[0], sun[2]);
  const t = l > 1e-4 ? Math.min(1, Math.max(0, ((v[2] * sun[0] + v[10] * sun[2]) / l - a) / (b - a))) : 0;
  return t * t * (3 - 2 * t);
}
/** How much of that hold the light of the moment calls for: 1 at 15:45 clear, 0 under the moon or heavy cloud. */
export function behindLight(env, [a, b] = RPOST_GI.behind.key) {
  if (!env?.live) return 1;
  if (env.moon) return 0;
  const l = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const t = Math.min(1, Math.max(0, (l(env.keyColor) / Math.max(l(env.home.key), 1e-3) - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const SKY = 'rpostU.more.w';
/** Share of clear daylight missing for `RPOST_GI.lawn`: 0 at 15:45 clear, 1 from golden hour to night and under cloud. */
export function lawnOff(env) {
  if (!env?.live) return 0;
  if (env.moon) return 1;
  const n = (x, d = 0) => (Number.isFinite(x) ? x : d);
  const on = (1 - n(env.golden)) * (1 - n(env.night)) * (1 - n(env.deck)) * n(env.direct, 1) * (1 - n(env.fog)) * (1 - n(env.snowCover));
  return 1 - Math.min(1, Math.max(0, on));
}

const gather = (C, n) => { const K = C.balance; return HEAD + T(0, 'src') + B(1, 'var depthT: texture_depth_2d') + S(2) + O(3, 'small') + O(4, 'info') + U(5) + /* wgsl */`
${CS} {
  let size = textureDimensions(small);
  if (any(id.xy >= size)) { return; }
  let cell = 1.0 / vec2f(size); let at = vec2f(id.xy) * cell; let full = vec2f(textureDimensions(depthT));
  var col = vec3f(0.0); var lv = 0.0;
  for (var k = 0; k < ${n * n}; k++) {
    let st = at + (vec2f(f32(k % ${n}), f32(k / ${n})) + 0.5) / ${fl(n)} * cell;
    let c = rpostSafe(textureSampleLevel(src, rpostLin, st, 0.0).rgb);
    col += min(c, vec3f(${fl(C.glare.clamp)}));
    lv += clamp(log2(max(rpostLum(c), 1.0 / 2048.0)), -11.0, 5.0);
  }
  var sky = 0.0;
  for (var k = 0; k < 4; k++) {
    sky += step(${SKY}, textureLoad(depthT, vec2i((at + (vec2f(f32(k & 1), f32(k >> 1u)) + 0.5) * 0.5 * cell) * full), 0)) * 0.25;
  }
  col /= ${fl(n * n)};
  // Cast of near-neutral surfaces: blue over red, and green over both.
  let q = log2(max(col, vec3f(1e-4)));
  let t = q.b - q.r; let m = q.g - 0.5 * (q.r + q.b);
  // In a park few grey surfaces are in view, and the tails of these weights would let grass and sand turn the frame pink.
  let own = max(smoothstep(${K.leafy.map(fl).join(', ')}, abs(m)), smoothstep(${K.tan.map(fl).join(', ')}, -t) * smoothstep(${K.yellow.map(fl).join(', ')}, m));
  let w = exp(-0.5 * (t * t / ${fl(K.spread ** 2)} + m * m / ${fl(K.tint ** 2)})) * (1.0 - own) * (1.0 - sky) * step(1e-3, rpostLum(col));
  textureStore(small, id.xy, vec4f(col, lv / ${fl(n * n)}));
  textureStore(info, id.xy, vec4f(t * w, m * w, w, sky));
}`; };

const meter = (C, A) => { const M = C.meter, K = C.balance, N = C.lawn, W = C.woods, span = (p) => p.map(fl).join(', '); return HEAD + (YW.on() ? YW.headWGSL : '') + U(0) + T(1, 'small') + T(2, 'info')
  + B(3, 'var<storage, read_write> ex: vec4f') + B(4, 'var<storage, read_write> state: RlookState') + /* wgsl */`
var<workgroup> part: array<vec4f, 128>;
fn rpostSum(k: u32, v: vec4f) -> vec4f {
  workgroupBarrier(); part[k] = v; workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (k < s) { part[k] += part[k + s]; } workgroupBarrier(); }
  return part[0];
}
@compute @workgroup_size(128) fn main(@builtin(local_invocation_index) k: u32) {
  let cell = vec2f(f32(k % 16u), f32(k / 16u)); let sz = vec2f(1.0 / 16.0, 1.0 / 8.0);
  let dim = vec2f(textureDimensions(small));
  var lv = 0.0; var tint = vec4f(0.0); var dark = 5.0; var land = vec4f(0.0); var mirrored = 0.0; var soil = vec2f(0.0);
  let row = rpostU.a.w * dim.y;
  for (var j = 0; j < 8; j++) { for (var i = 0; i < 8; i++) {
    let p = vec2i((cell + (vec2f(f32(i), f32(j)) + 0.5) / 8.0) * sz * dim);
    let px = textureLoad(small, p, 0); let x = px.a; lv += x / 64.0; dark = min(dark, x);
    let inf = textureLoad(info, p, 0); tint += inf;
    // What fills the frame: grey ground, ground, foliage and surfaces, and the cool cast on bright ground.
    let on = 1.0 - inf.a; let low = on * step(row, f32(p.y));
    let turf = rlookTurf(px.rgb, 0.0);
    land += vec4f(inf.z * low, low, turf * on, on);
    // Near woods: ground of natural colour, and the earth among it.
    ${YW.on() ? YW.gatherWGSL : 'if (rpostU.curve.y > 0.0) { let e = rlookEarth(px.rgb, 0.0); soil += vec2f(max(e, turf), e * (1.0 - turf)) * low; }'}
    mirrored += max(inf.x, 0.0) * low * smoothstep(${N.mirror.map(fl).join(', ')}, x - ${fl(GREY)});
  } }
  let dc = (cell + 0.5) * sz - vec2f(0.5, 0.56);
  let w = mix(0.3, 1.0, exp(-dot(dc, dc) / 0.14)) * mix(1.0, 0.6, tint.a / 64.0);
  let s = rpostSum(k, vec4f(lv, lv * lv, 1.0, 0.0) * w);
  let mean = s.x / s.z; let dev = clamp(sqrt(max(s.y / s.z - mean * mean, 0.0)), 0.75, 2.5);
  let d = lv - mean; let c = clamp(d, -dev * 1.3, dev * 1.5); let stray = abs(d - c) / dev;
  let kw = w * exp2(clamp(c, -2.5, 2.5) * 0.25) / (stray * stray * 2.0 + 1.0);
  // The mean of each tile's darkest sample stands for the frame's black point.
  let kept = rpostSum(k, vec4f(c * kw, kw, max(dark, -11.0), soil.x));
  let hue = rpostSum(k, tint);
  let ground = rpostSum(k, land);
  // A soft maximum of how far surfaces stand over the mean.
  let over = clamp(d, 0.0, 6.0); let bw = w * (1.0 - tint.a / 64.0) * exp2(over * 2.0);
  let high = rpostSum(k, vec4f(over * bw, bw, mirrored, soil.y));
  let cover = vec2f(kept.w, high.w) / max(ground.y, 1.0);
  if (k != 0u) { return; }
  let now = mean + kept.x / max(kept.y, 1e-4);
  let rule = clamp(${fl(M.base)} + ${fl(M.adapt)} * (${fl(M.prior)} - now), ${fl(M.limits[0])}, ${fl(M.limits[1])});
  let goal = rule + ${fl(M.extra)} * smoothstep(${fl(M.shade[0])}, ${fl(M.shade[1])}, rule) - ${fl(M.base)};
  let old = ex; let gap = goal - old.z; let dt = clamp(rpostU.a.x, 0.0, 0.25);
  let snap = rpostU.a.y > 0.5 || old.w < 0.5;
  let ease = 1.0 - exp(-dt * select(${fl(A.toDark)}, ${fl(A.toLight)}, gap < 0.0));
  let hold = gap * gap / (gap * gap + ${fl(A.steady ** 2)});
  let stride = max(min(abs(gap) * ease * hold, dt * ${fl(A.fastest)}), select(0.0, 1.0 / 1024.0, dt > 0.0));
  let fix = select(old.z + sign(gap) * min(stride, abs(gap)), goal, snap);
  ex = vec4f(clamp(${fl(M.base)} + rpostU.a.z + fix, -3.0, 4.0), now, fix, 1.0);

  // Few neutral surfaces leave the balance near its default.
  let avg = hue.xy / (hue.z + 400.0);
  // How shaded the frame is follows the adapted exposure, so everything driven by it moves as smoothly.
  let shade = smoothstep(${fl(M.shade[0])}, ${fl(M.shade[1])}, ${fl(M.base)} + fix);
  let clear = 1.0 - rpostU.curve.w;
  // Under a closed canopy trunks and gaps count against foliage, so deep shade asks for less of it.
  let slack = ${fl(N.slack)} * shade;
  let wild = (1.0 - smoothstep(${fl(N.paved[0])} + slack, ${fl(N.paved[1])} + slack, ground.x / max(ground.y, 1.0)))
    * smoothstep(${fl(N.green[0])} - slack, ${fl(N.green[1])} - slack, ground.z / max(ground.w, 1.0))
    * smoothstep(200.0, 800.0, ground.y) * clear;
  // Sunlit ground is warm; a cool cast there is sky in water. It may offset warmth but not warm the frame.
  let cast0 = avg.x - min(max(avg.x, 0.0), high.z / (hue.z + 400.0)) * clear * (1.0 - shade);
  let t = clamp(-cast0 * ${fl(K.share)}, ${fl(-K.most)}, ${fl(K.most)});
  let m = clamp(-avg.y * ${fl(K.share * 0.8)}, -0.25, 0.25);
  var g = exp2(vec3f(-0.5 * t, m, 0.5 * t) + rlookWarm(mix(${fl(K.warm[0])}, ${fl(K.warm[1])}, shade) * rpostU.tune.y)); g /= rpostLum(g);
  let was = state.wb;
  state.wb = vec4f(select(mix(was.rgb, g, 1.0 - exp(-dt * ${fl(K.rate)})), g, snap || was.w < 0.5), 1.0);
  let black = clamp(kept.z / 128.0 + ${fl(M.base)} + goal - ${fl(GREY)}, ${fl(C.local.black[0])}, ${fl(C.local.black[1])});
  let mixed = smoothstep(${fl(C.mixed.gap[0])}, ${fl(C.mixed.gap[1])}, high.x / max(high.y, 1e-4));
  let slow = select(mix(state.k.yz, vec2f(black, mixed), 1.0 - exp(-dt * 1.5)), vec2f(black, mixed), snap || was.w < 0.5);
  ${YW.on() ? YW.groveWGSL(YW.YWOOD) : `let grove = smoothstep(${span(W.natural)}, cover.x) * smoothstep(${span(W.earth)}, cover.y)
    * smoothstep(${span(W.green)}, ground.z / max(ground.w, 1.0)) * smoothstep(200.0, 800.0, ground.y) * clear * rpostU.curve.y;`}
  let woods = select(mix(max(was.w - 1.0, 0.0), grove, 1.0 - exp(-dt * 1.5)), grove, snap || was.w < 0.5);
  state.wb.w = 1.0 + select(woods, 0.0, woods < 0.002);
  let country = select(mix(state.k.w, wild, 1.0 - exp(-dt * 1.5)), wild, snap || was.w < 0.5);
  state.k = vec4f(shade, slow, select(country, 0.0, country < 0.002));
}`; };

/** Coarse cells: x exposed level, y weight. */
const cells = (C) => HEAD + T(0, 'small') + T(1, 'info') + EX(2) + O(3, 'dst') + /* wgsl */`
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let dim = vec2f(textureDimensions(small)); let e = rpostEx.x - ${fl(GREY)};
  var s = vec2f(0.0);
  for (var k = 0; k < 16; k++) {
    let p = vec2i((vec2f(id.xy) + (vec2f(f32(k & 3), f32(k >> 2u)) + 0.5) / 4.0) / vec2f(size) * dim);
    let w = mix(1.0, ${fl(C.local.sky)}, textureLoad(info, p, 0).a);
    s += vec2f(clamp(textureLoad(small, p, 0).a + e, -7.0, 5.0) * w, w);
  }
  textureStore(dst, id.xy, vec4f(s.x / s.y, s.y / 16.0, 0.0, 1.0));
}`;

/** For each cell and reference level, the level of the surroundings. */
const grid = (C, aspect, taps) => { const L = C.local; return HEAD + T(0, 'src') + S(1) + O(2, 'dst') + /* wgsl */`
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size);
  let lv = vec4f(0.0, 1.0, 2.0, 3.0) * ${fl(L.step)} + ${fl(L.from)};
  var sum = lv * 0.05; var wt = vec4f(0.05); var all = vec2f(0.0);
  for (var k = 0; k < ${taps}; k++) {
    let f = (f32(k) + 0.5) / ${fl(taps)}; let r = sqrt(-2.0 * log(1.0 - f * 0.95)) * ${fl(L.reach)}; let a = f32(k) * 2.39996;
    let v = textureSampleLevel(src, rpostLin, st + vec2f(cos(a), sin(a) * ${fl(aspect)}) * r, 0.0).xy;
    let d = (lv - v.x) / ${fl(L.spread)}; let w = exp(-0.5 * d * d) * v.y;
    sum += w * v.x; wt += w; all += vec2f(v.x * v.y, v.y);
  }
  textureStore(dst, id.xy, mix(sum / wt, vec4f(all.x / all.y), ${fl(L.broad)}));
}`; };

/** Medium scale: x lightly blurred level, y edge-aware level of the wider surroundings. */
const form = (C, aspect) => { const F = C.form; return HEAD + T(0, 'small') + T(1, 'info') + S(2) + EX(3) + O(4, 'dst') + /* wgsl */`
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size); let px = ${fl(F.soft)} / vec2f(size); let e = rpostEx.x - ${fl(GREY)};
  let here = clamp(textureSampleLevel(small, rpostLin, st, 0.0).a + e, -7.0, 5.0);
  var f = vec2f(here, 1.0);
  for (var k = 0; k < 4; k++) {
    let o = (vec2f(f32(k & 1), f32(k >> 1u)) * 2.0 - 1.0) * px;
    let v = clamp(textureSampleLevel(small, rpostLin, st + o, 0.0).a + e, -7.0, 5.0);
    let d = (v - here) / ${fl(F.spread)}; let w = exp(-0.5 * d * d);
    f += vec2f(v * w, w);
  }
  let near = f.x / f.y;
  var b = vec2f(near * 0.2, 0.2);
  for (var k = 0; k < ${F.taps}; k++) {
    let q = (f32(k) + 0.5) / ${fl(F.taps)}; let r = sqrt(-2.0 * log(1.0 - q * 0.95)) * ${fl(F.reach)}; let a = f32(k) * 2.39996;
    let at = st + vec2f(cos(a), sin(a) * ${fl(aspect)}) * r;
    let v = clamp(textureSampleLevel(small, rpostLin, at, 0.0).a + e, -7.0, 5.0);
    let d = (v - near) / ${fl(F.spread)}; let w = exp(-0.5 * d * d) * (1.0 - textureSampleLevel(info, rpostLin, at, 0.0).a);
    b += vec2f(v * w, w);
  }
  textureStore(dst, id.xy, vec4f(near, b.x / b.y, 0.0, 1.0));
}`; };

/** Undoes the foliage band on people and vehicles in the grade passes. */
function bodyPass(G) {
  const W = Object.create(G);
  W.pass = (l, c, ...r) => G.pass(l, l === 'rpost-gi-grade' || l === 'rpost-gi-direct' ? bodyLeaf(c, dayChain(RPOST_GI)) : c, ...r);
  return W;
}

const down = (C, first) => { const B_ = C.glare; return HEAD + T(0, 'src') + S(1) + O(2, 'dst') + (first ? EX(3) : '') + /* wgsl */`
fn rpostTap(st: vec2f) -> vec3f {
  let c = textureSampleLevel(src, rpostLin, st, 0.0).rgb;
${first ? `  let y = max(rpostLum(c) * exp2(rpostEx.x), 1e-5);
  let k = clamp(y - ${fl(B_.from - B_.knee)}, 0.0, ${fl(2 * B_.knee)});
  return c * (max(k * k / ${fl(4 * B_.knee)}, y - ${fl(B_.from)}) / y);` : '  return c;'}
}
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size); let px = 1.0 / vec2f(textureDimensions(src));
  let c = rpostTap(st) * 0.5 + (rpostTap(st + px) + rpostTap(st - px) + rpostTap(st + vec2f(px.x, -px.y)) + rpostTap(st + vec2f(-px.x, px.y))) * 0.125;
  textureStore(dst, id.xy, vec4f(c, 1.0));
}`; };

const up = (wide) => HEAD + T(0, 'here') + T(1, 'below') + S(2) + O(3, 'dst') + /* wgsl */`
${CS} {
  let size = textureDimensions(dst);
  if (any(id.xy >= size)) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size); let px = 1.0 / vec2f(textureDimensions(below));
  let b = (textureSampleLevel(below, rpostLin, st + vec2f(px.x, 0.0), 0.0).rgb + textureSampleLevel(below, rpostLin, st - vec2f(px.x, 0.0), 0.0).rgb
    + textureSampleLevel(below, rpostLin, st + vec2f(0.0, px.y), 0.0).rgb + textureSampleLevel(below, rpostLin, st - vec2f(0.0, px.y), 0.0).rgb) * 0.25;
  textureStore(dst, id.xy, vec4f(mix(textureLoad(here, id.xy, 0).rgb, b, ${fl(wide)}), 1.0));
}`;

const grade = (C, direct) => { const L = C.local, F = C.form, X = C.mixed, N = C.lawn, W = C.woods, pair = (p) => `mix(${fl(p[0])}, ${fl(p[1])}, shade)`; return HEAD + tableLookup + U(0) + T(1, 'src') + S(2) + EX(3) + ST(4) + T(5, 'glow') + T(6, 'gridT')
  + B(7, 'var depthT: texture_depth_2d') + B(8, 'var table: texture_3d<f32>') + T(9, 'formT') + /* wgsl */`
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let body = rlookBody(p);
  let sky = step(${SKY}, textureLoad(depthT, p, 0));
  let wb = mix(vec3f(1.0), rlook.wb.rgb, rpostU.sw.z * mix(1.0, ${fl(C.balance.sky)}, sky));
  var c = rpostSafe(textureLoad(src, p, 0).rgb);
  if (rpostU.sw.y > 0.0) { c += textureSampleLevel(glow, rpostLin, i.uv, 0.0).rgb * ${fl(C.glare.share)}; }
  c *= wb * exp2(rpostEx.x);
  let v = (i.uv - 0.5) * vec2f(1.6, 1.2);
  var shift = -dot(v, v) * ${fl(C.vignette)};
${YW.on() ? `  ${YW.gateWGSL(C, YW.YWOOD)}\n` : ''}  if (rpostU.sw.x > 0.0) {
    let l = log2(max(rpostLum(c), 1e-5)) - ${fl(GREY)}; let shade = rlook.k.x; let mixed = rlook.k.z; let bold = shade * rpostU.sw.w; let punch = rpostU.sw.w * rpostU.tune.z;
    let g = textureSampleLevel(gridT, rpostLin, i.uv, 0.0); let t = (l - ${fl(L.from)}) / ${fl(L.step)};
    let a = mix(mix(mix(g.x, g.y, saturate(t)), g.z, saturate(t - 1.0)), g.w, saturate(t - 2.0));
    let m = mix(a, l, ${fl(L.own)});
    // Opening ends before the levels sky and sunlit edges share, so the two sides of an edge agree.
    let up = (rlookLim(max(${fl(L.open)} + ${fl(X.openFrom)} * mixed - m, 0.0) * (${pair(L.openShare)} + ${fl(X.open)} * mixed), ${pair(L.openMost)} + ${fl(X.most)} * mixed) + ${pair(L.lift)})
      * smoothstep(rlook.k.y + mix(${fl(L.anchor[0])}, ${fl(F.anchor[0])}, bold), rlook.k.y + mix(${fl(L.anchor[1])}, ${fl(F.anchor[1])}, bold), l) * (1.0 - smoothstep(0.0, 1.2, l));
    let down = rlookLim(max(m + ${fl(X.holdFrom)} * mixed - ${fl(L.hold)}, 0.0) * (${fl(L.holdShare)} + ${fl(X.hold)} * mixed), ${fl(L.holdMost)} + ${fl(X.holdMost)} * mixed);
    let split = (1.0 - shade) * ${fl(L.split)} * clamp(m, -1.5, 1.5);
    let top = max(max(c.r, max(c.g, c.b)), 1e-5); let viv = (top - min(c.r, min(c.g, c.b))) / top;
    // Grey paving in the foreground carries faint stripes; spare it some of the added contrast. The foreground is
    // found from the horizon, so it holds however the camera is pitched.
    let calm = mix(${fl(F.grey)}, 1.0, max(smoothstep(0.2, 0.5, viv), 1.0 - smoothstep(rpostU.a.w + 0.07, rpostU.a.w + 0.27, i.uv.y)));
    var surf = up - down + split + clamp(l - a, -2.0, 2.0) * up * ${fl(L.keep)};
    if (punch > 0.0) {
      let f = textureSampleLevel(formT, rpostLin, i.uv, 0.0).xy;
      // Where the pixel disagrees with its cell it lies across an edge; leave it be.
      let off = (l - f.x) / ${fl(F.spread * 1.5)}; let trust = exp(-0.5 * off * off);
      let d = mix(f.x, l, ${fl(F.own)}) - f.y;
      let mid = rlookLim(d * d * d / (d * d + ${fl(F.faint ** 2)}) * ${pair(F.gain)} * punch * select(1.0, ${fl(F.bright)}, d > 0.0), ${fl(F.most)}) * trust * calm;
      let r = (mix(l, f.x, 0.5 * trust) + surf - mix(${fl(F.pivot)}, a + up, ${fl(F.follow)})) * ${pair(F.slope)} * punch * mix(calm, 1.0, 0.3);
      let firm = rlookLim(r, select(${fl(F.sink)}, ${fl(F.slopeMost)}, r > 0.0));
      surf += (mid + firm) * (1.0 - smoothstep(1.5, 3.0, l));
    }
    // Sunlit concrete and walls are held below the shoulder.
    let sunny = 1.0 - 0.6 * shade * (1.0 - ${fl(X.sun)} * mixed);
    let hot = mix(l, a, 0.3) + log2(max(top / max(rpostLum(c), 1e-5), 1.0)) * ${fl(X.peak)} * mixed;
    surf -= rlookLim(max(hot + surf - ${fl(C.sun.from)}, 0.0) * ${fl(C.sun.share)}, ${fl(C.sun.most)}) * sunny * rpostU.more.y + ${fl(C.sun.dim)} * (1.0 - shade) * rpostU.more.z;
    if (rpostU.curve.x > 0.0) {
      let green = smoothstep(-0.02, 0.1, (c.g - c.r) / top) * smoothstep(0.2, 0.45, (c.g - c.b) / top);
      let over = mix(l, a, 0.3) + surf + log2(max(top / max(rpostLum(c), 1e-5), 1.0)) * ${fl(C.behind.peak)};
      // By day only: at night and under cloud the brightest surfaces lie far below this absolute level.
      let byDay = smoothstep(-3.5, -2.0, l - rpostEx.x);
      surf -= rlookLim(max(over - ${fl(C.behind.from)}, 0.0) * ${fl(C.behind.share)}, ${fl(C.behind.most)}) * rpostU.curve.x * byDay * (1.0 - green)${YW.on() ? YW.spareWGSL(YW.YWOOD) : ''};
    }
    let dome = ${pair(L.skyLift)} - rlookLim(max(l - ${fl(L.skyFrom)}, 0.0) * ${fl(L.skyHold)}, 0.8);
    // Sky pixels dim enough to be blended edges keep the treatment of their surroundings.
    let air = sky * smoothstep(-1.0, 0.8, l);
    shift += mix(surf, dome, air);
    // Skylit shade is cool; take part of that cast out of near-neutral surfaces there.
    let q = log2(max(c, vec3f(1e-5))); let cool = q.b - q.r; let gm = q.g - 0.5 * (q.r + q.b);
    // Denim and blue paint pass for that cast. Skin and grey cloth keep the removal.
    let plain = exp(-gm * gm / 0.2) * (1.0 - smoothstep(1.0, 1.8, cool)) * (1.0 - smoothstep(0.0, 1.5, a)) * (1.0 - air) * rpostU.sw.z * ${pair(C.balance.local)} * (1.0 - body * smoothstep(0.4, 0.7, cool));
    let w = clamp(cool, -0.5, ${fl(C.balance.localMost)}) * plain;
    c *= exp2(vec3f(0.5 * w, -gm * 0.7 * plain, -0.5 * w) - 0.07 * w + 0.2 * gm * plain + rlookWarm(${fl(C.balance.localWarm)} * plain * rpostU.tune.y));
  }
  let y = rpostLum(c); let hi = max(max(c.r, max(c.g, c.b)), 1e-5); let vv = (hi - min(c.r, min(c.g, c.b))) / hi;
  let rich = mix(${fl(C.rich[0])}, ${fl(C.rich[1])}, rlook.k.x) * (1.0 - sky) * smoothstep(0.06, 0.25, vv) * (1.0 - 0.7 * smoothstep(0.55, 0.9, vv));
  // Foliage arrives vivid already, so it takes less of the added chroma.
  let leafy = smoothstep(0.0, 0.12, (c.g - c.r) / hi) * smoothstep(0.25, 0.5, (c.g - c.b) / hi) * (1.0 - sky) * (1.0 - body);
  let turfL = log2(max(y, 1e-5)) - ${fl(GREY)};
  let turf = smoothstep(-0.12, 0.02, (c.g - c.r) / hi) * smoothstep(0.3, 0.55, (c.g - c.b) / hi) * (1.0 - sky)
    * smoothstep(rpostU.a.w - 0.04, rpostU.a.w + 0.04, i.uv.y) * smoothstep(0.0, 0.7, rlook.k.x) * rpostU.sw.x;
  let glare = turf * smoothstep(${fl(C.turf.from - 0.5)}, ${fl(C.turf.from + 1)}, turfL);
  c = max(mix(vec3f(y), c, rpostU.tune.x * mix(1.0 + rich, rpostU.tune.w, leafy) * (1.0 - ${fl(C.turf.calm)} * glare)), vec3f(0.0));
  let eased = c * vec3f(1.0 - ${fl(C.turf.cool)} * glare, 1.0, 1.0);
  c = eased * (rpostLum(c) / max(rpostLum(eased), 1e-6));
  shift -= turf * rlookLim(max(turfL - ${fl(C.turf.from)}, 0.0) * ${fl(C.turf.share)}, ${fl(C.turf.most)});
  let ev = ${fl(C.meter.base)} + rpostEx.z; let seen = turfL - rpostEx.x;
  let country = rlook.k.w * smoothstep(${fl(N.open)}, ${fl(N.open + 0.4)}, ev)${YW.on() ? ' * (1.0 - yw)' : ''};
  let give = min(max(-ev - ${fl(N.shut)}, 0.0) * ${fl(N.give)}, ${fl(N.giveMost)}) * rpostU.curve.x * (1.0 - rpostU.curve.w);
  let grove = ${YW.on() ? '0.0' : `max(rlook.wb.w - 1.0, 0.0) * smoothstep(${fl(W.open)}, ${fl(W.open + 0.6)}, ev)`};
  ${gladeWGSL(YW.on() ? 'yw' : 'grove')}
  if ((country + give + grove + glade > 0.0 || seen > ${fl(N.glow.from)}) && i.uv.y > rpostU.a.w - 0.04) {
    let raw = c / wb; let rh = max(max(raw.r, max(raw.g, raw.b)), 1e-5); let lean = (raw.g - raw.r) / rh;
    let lit = smoothstep(-3.0, -1.5, seen);
    // Crops are a deeper green than turf and already dim; in open frames they keep their light.
    let lawn = rlookTurf(raw, rlook.k.x) * (1.0 - sky) * smoothstep(rpostU.a.w - 0.04, rpostU.a.w + 0.04, i.uv.y) * rpostU.sw.x
      * (1.0 - smoothstep(0.35, 0.5, lean) * (1.0 - rlook.k.x));
    let at = turfL + shift;
    let held = rlookLim(max(at - ${fl(N.from)}, 0.0) * ${fl(N.share)}, ${fl(N.most)}) * country;
    let sheen = rlookLim(max(min(seen, at - ${fl(C.meter.base)}) - ${fl(N.glow.from)}, 0.0) * ${fl(N.glow.share)}, ${fl(N.glow.most)}) * (1.0 - rlook.k.x) * (1.0 - rpostU.curve.w);
    let kept = max(rlookLim(max(ev - ${fl(N.open)}, 0.0) * ${fl(N.take)}, ${fl(N.takeMost)}) * country * lit, held);
    shift += lawn * (give * lit - max(kept, sheen));
    ${gladeHoldWGSL()}
    if (grove > 0.0) {
      let ground = max(rlookEarth(raw, 1.0), rlookTurf(raw, rlook.k.x)) * (1.0 - sky) * smoothstep(rpostU.a.w - 0.04, rpostU.a.w + 0.04, i.uv.y) * rpostU.sw.x * grove;
      let back = max(rlookLim(max(ev - ${fl(W.open)}, 0.0) * ${fl(W.take)}, ${fl(W.takeMost)}) * smoothstep(${W.lit.map(fl).join(', ')}, seen),
        rlookLim(max(at - ${fl(W.from)}, 0.0) * ${fl(W.share)}, ${fl(W.most)}));
      // What lawn already gave up counts toward it.
      shift -= max(ground * back - (lawn * max(kept, sheen) + gladeOn * gladeMore), 0.0);
      ${globalThis.xtrailSink !== false ? `shift -= ${fl(W.sink)} * grove * (1.0 - sky) * rpostU.sw.x * smoothstep(rpostU.a.w, rpostU.a.w + 0.08, i.uv.y) * (1.0 - smoothstep(${W.lit.map(fl).join(', ')}, seen));` : ''}
      let ease = saturate(back) * ground * (1.0 - lawn); let y0 = rpostLum(c);
      let e = mix(vec3f(y0), c, 1.0 - ${fl(W.calm)} * ease) * vec3f(1.0 - ${fl(W.cool)} * ease, 1.0, 1.0);
      c = e * (y0 / max(rpostLum(e), 1e-6));
    }
    if (country > 0.0) {
      let ease = lawn * lit * country; let deep = saturate(kept);
      let b = log2(max(wb, vec3f(0.05)));
      let undo = max(b.r - b.b, 0.0) * vec3f(-0.5, 0.0, 0.5) - vec3f(0.0, min(b.g - 0.5 * (b.r + b.b), 0.0), 0.0);
      let y0 = rpostLum(c); var e = c * exp2(undo * ${fl(N.spare)} * ease);
      e = mix(vec3f(rpostLum(e)), e, 1.0 - ${fl(N.calm)} * deep * ease);
      e.r *= 1.0 - ${fl(N.dry)} * (1.0 - smoothstep(0.06, 0.17, lean)) * ease;
      c = e * (y0 / max(rpostLum(e), 1e-6));
    }
  }
${YW.on() ? YW.gradeWGSL(W, YW.YWOOD) : ''}  // Vivid colours are compressed toward a ceiling, greens and blues most. The sky is spared.
  let hi2 = max(max(c.r, max(c.g, c.b)), 1e-5); let v2 = (hi2 - min(c.r, min(c.g, c.b))) / hi2;
  let cool2 = mix(0.5, 1.0, smoothstep(0.0, 0.15, (max(c.g, c.b) - c.r) / hi2)) * (1.0 - sky);
  let over = max(v2 - ${fl(C.calm.from)}, 0.0); let room = ${fl(C.calm.most - C.calm.from)};
  let kept = ${fl(C.calm.from)} + over / (1.0 + over / room);
  // Scaling chroma k scales v roughly as k / (1 - v + k v); solve for the scale that lands on kept.
  let lo2 = (hi2 - min(c.r, min(c.g, c.b))); let y2 = rpostLum(c);
  let k2 = select(1.0, kept * y2 / max(lo2 - kept * (hi2 - y2), 1e-5), over > 0.0);
  c = mix(vec3f(y2), c, mix(1.0, saturate(k2), cool2 * saturate(rpostU.more.x)));
${dayWGSL(C)}  let o = textureSampleLevel(table, rpostLin, rlookAt(c * exp2(shift)), 0.0).rgb;
${direct ? `  let n = fract(52.9829189 * fract(dot(i.pos.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(o + n / 255.0, 1.0);` : '  return vec4f(o, rpostLum(o));'}
}
${bodyWGSL}`; };

/**
 * Builds the chain. `shared` holds the working textures and uniform buffer of the plain chain and its
 * adaptation rates. Returns (T, ldr, ex) => ({ jobs, grade, direct }). Jobs may carry the `part` and `tier` they belong to;
 * `direct` writes straight to the canvas.
 */
export function buildGi(G, { ubuf, small, info, sw, sh, rates, format }) {
  G = bodyPass(G);
  const C = dayChain(RPOST_GI), keep = (n, w, h) => G.tex('rpost.gi-' + n, w, h, 'rgba16float', { usage: 12, keep: true });
  const state = G.d.createBuffer({ size: 32, usage: 0x80 });
  const aspect = sw / sh, long = C.local.cells, cw = aspect >= 1 ? long : Math.round(long * aspect), ch = aspect >= 1 ? Math.round(long / aspect) : long;
  const cellT = keep('cells', cw, ch), gridT = keep('grid', cw, ch), formT = keep('form', sw >> 1, sh >> 1);
  const wide = C.glare.wide;
  const levels = [small, ...wide.map((_, i) => keep('down' + i, sw >> (i + 1), sh >> (i + 1))), keep('last', sw >> (wide.length + 1), sh >> (wide.length + 1))];
  const ups = wide.map((_, i) => keep('up' + i, levels[i + 1].w, levels[i + 1].h));
  const bake = C.day ? dayTable(G, C.day) : camTable(G);
  const P = {
    gather: G.compute('rpost-gi-gather', gather(C, 3)), gatherLow: G.compute('rpost-gi-gather-low', gather(C, 2)), meter: G.compute('rpost-gi-meter', meter(C, rates)),
    cells: G.compute('rpost-gi-cells', cells(C)), grid: G.compute('rpost-gi-grid', grid(C, aspect, C.local.taps)),
    gridLow: G.compute('rpost-gi-grid-low', grid(C, aspect, C.local.taps / 2)),
    form: G.compute('rpost-gi-form', form(C, aspect)),
    first: G.compute('rpost-gi-bright', down(C, true)), down: G.compute('rpost-gi-down', down(C, false)), up: wide.map((w, i) => G.compute('rpost-gi-up' + i, up(w))),
    grade: G.pass('rpost-gi-grade', grade(C, false), ['rgba8unorm']),
    direct: G.pass('rpost-gi-direct', grade(C, true), [format]),
  };
  const job = (p, out, list, part = null, tier = 0) => ({ pipe: p.pipe, group: G.bind(p, list), x: Math.ceil(out.w / 8), y: Math.ceil(out.h / 8), part, tier });
  let fixed = null, table = null;
  return (T, ldr, ex) => {
    if (!fixed) {
      table = bake();
      fixed = [{ pipe: P.meter.pipe, group: G.bind(P.meter, [ubuf, small, info, ex, state]), x: 1, y: 1, part: null, tier: 0 },
        job(P.cells, cellT, [small, info, ex, cellT], 'local'),
        job(P.grid, gridT, [cellT, G.lin, gridT], 'local', 1), job(P.gridLow, gridT, [cellT, G.lin, gridT], 'local', 2)];
      fixed.push(job(P.form, formT, [small, info, G.lin, ex, formT], 'form'));
      fixed.push(job(P.first, levels[1], [small, G.lin, levels[1], ex], 'glare'));
      for (let i = 2; i < levels.length; i++) fixed.push(job(P.down, levels[i], [levels[i - 1], G.lin, levels[i]], 'glare'));
      for (let i = ups.length - 1; i >= 0; i--) fixed.push(job(P.up[i], ups[i], [levels[i + 1], ups[i + 1] ?? levels[i + 2], G.lin, ups[i]], 'glare'));
    }
    const src = [T.out, T.depth, G.lin, small, info, ubuf];
    const list = [ubuf, T.out, G.lin, ex, state, ups[0], gridT, T.depth, table, formT];
    return { jobs: [job(P.gather, small, src, null, 1), job(P.gatherLow, small, src, null, 2), ...fixed], grade: G.draw(P.grade, ldr, list), direct: G.draw(P.direct, ldr, list) };
  };
}
