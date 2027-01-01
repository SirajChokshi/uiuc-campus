// Standing water on paving and what it mirrors. Lane `pool`.
// rw.u_pool: [0] share of ground under water, film gain, tilt of film, 1 in the low tier
//            [1] fill of the puddles, storm, share of the environment cube, its last mip
//            [2] gain on what stands off screen, reach of the blur, grain in the composite, debug view
//            [3] gain on the sky cube, strength of ripples, softness of shores, roughness added on walks
import { fl } from '../shade-gpu.js';
import { smooth } from './r-wet-core.js';
import { uploadMap, SIDE } from './r-wet-pool-map.js';
import { TRACE, FILTER } from './r-wet-pool-refl.js';

export const TUNE = { refl: 1.0, pool: 0.0, poolCover: 0.07, poolFilm: 1.0, poolTilt: 0.012, poolFar: 1.3, poolBlur: 1.0, poolGrain: 0.3, poolSky: 1.0, poolRipple: 1.0, poolSoft: 0.8, poolWalk: 0.07, poolDebug: 0, poolStorm: 1 };

export const COMMON = /* wgsl */`
/** Schlick-like environment response for water. */
fn rwFresnel(ndv: f32, rough: f32) -> f32 {
  let f = pow(1.0 - saturate(ndv), 5.0);
  return 0.02 + (max(1.0 - rough, 0.02) - 0.02) * f;
}
fn rwpTap(q: vec2f, span: f32, per: f32) -> vec4f { return textureSampleLevel(rwpMap, rwpRep, q * per, max(log2(span * per * ${fl(SIDE)}), 0.0)); }
`;

/** Surface passes. */
export const SURF = /* wgsl */`
/** Expanding rings where drops land: xy tilt, z strength. */
fn rwRipple(q: vec2f, t: f32) -> vec3f {
  var o = vec3f(0.0);
  for (var l = 0; l < 2; l++) {
    let g = q * 2.2 + f32(l) * 17.3; let c = floor(g); let h = rwHash(c);
    let ph = fract(t * 0.9 + h);
    let d = fract(g) - 0.5 - (vec2f(h, fract(h * 7.1)) - 0.5) * 0.3; let r = length(d) + 1e-4;
    let x = (r - ph * 0.36) * 16.0;
    let w = exp(-x * x) * (1.0 - ph) * smoothstep(0.0, 0.1, ph);
    o += vec3f(d / r * clamp(x, -1.5, 1.5) * w, w);
  }
  return o;
}
fn rwpRoad(f: u32) -> bool { return f == 16u || f == 19u || f == 174u; }
fn rwpEdge(f: u32) -> bool { return f == 17u || f == 18u || f == 175u; }

/** Ground seen at offset o from p. x rise over p, y 1 where it is an edge of the road, z 1 when found. */
fn rwpNear(p: vec3f, o: vec2f) -> vec3f {
  let v = (shU.view * vec4f(p.x + o.x, p.y, p.z + o.y, 1.0)).xyz;
  if (v.z > -0.3) { return vec3f(0.0); }
  let st = toUV(v);
  if (any(st < vec2f(0.0)) || any(st > vec2f(1.0))) { return vec3f(0.0); }
  let px = min(vec2i(st * shU.size.xy), vec2i(shU.size.xy) - 1);
  let a = textureLoad(g0, px, 0);
  if (a.w <= 0.0) { return vec3f(0.0); }
  let f = rwFam(a);
  if (!(rwPaved(f) || f == 2u)) { return vec3f(0.0); }
  let q = toW(vpos(uvOf(px), zAt(px)));
  let off = length(q.xz - p.xz - o);
  let ok = 1.0 - smoothstep(0.3, 0.8, off);
  return vec3f(clamp(q.y - p.y, -0.5, 0.5), select(0.0, 1.0, rwpEdge(f)), select(ok, 0.0, abs(q.y - p.y) > 0.5));
}

fn rwpSide(k: i32) -> vec2f { return vec2f(f32((k & 1) * (1 - (k & 2))), f32(((k + 1) & 1) * (1 - (k & 2)))); }

/** Share of puddles a family holds. */
fn rwpFamHold(s: RwIn) -> f32 {
  if (s.f == 17u || s.f == 175u) { return 0.8; }
  return 1.0;
}

/** Finer cues than a map of the ground holds: x added to low. Gutters and curb tops. */
fn rwpFine(s: RwIn, near: f32) -> f32 {
  let f = s.f;
  if (f == 18u && near > 0.0) {
    // Gutters lie below the curb beside them; curb tops stand above the road.
    var lift = 0.0; var sink = 0.0;
    for (var k = 0; k < 4; k++) {
      let n = rwpNear(s.p, rwpSide(k) * 0.6);
      lift = max(lift, smoothstep(0.05, 0.1, -n.x) * n.z); sink = max(sink, smoothstep(0.04, 0.09, n.x) * n.z);
    }
    return (0.3 * sink * (1.0 - lift) - 0.5 * lift) * near;
  }
  return 0.0;
}

/** How readily water gathers at s, 0..1 with 0.5 ordinary, guessed from geometry and family. */
fn rwpGuess(s: RwIn, near: f32) -> f32 {
  let p = s.p;
  var low = 0.5;
  // Slope and hollows of the land over several metres.
  if (s.cv.w > 0.0 && s.cv.y > -5000.0) {
    let r = 6.0;
    let a = rwCover(p + vec3f(r, 0.0, 0.0)); let b = rwCover(p - vec3f(r, 0.0, 0.0));
    let c = rwCover(p + vec3f(0.0, 0.0, r)); let e = rwCover(p - vec3f(0.0, 0.0, r));
    if (min(min(a.y, b.y), min(c.y, e.y)) > -5000.0) {
      let slope = length(vec2f(a.y - b.y, c.y - e.y)) / (2.0 * r);
      let dip = (a.y + b.y + c.y + e.y) * 0.25 - s.cv.y;
      low += (clamp(dip * 4.0, -0.15, 0.15) - 0.3 * smoothstep(0.03, 0.08, slope)) * s.cv.w;
    }
  }
  if (rwpRoad(s.f) && near > 0.0) {
    // Beside a curb water runs along the edge.
    var edge = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = rwpSide(k);
      let n = rwpNear(p, o * 1.0); let m = rwpNear(p, o * 2.4);
      edge = max(edge, max(n.y * n.z, 0.5 * m.y * m.z));
    }
    low += 0.25 * edge * near;
  }
  return saturate(low);
}

/** Share of puddles a known kind of ground holds. */
fn rwpHold(kind: u32, low: f32, guess: f32) -> f32 {
  switch kind {
    case 1u: { return 1.0; }
    case 2u: { return 0.8; }
    case 5u: { return 0.9; }
    case 6u: { return 0.8; }
    case 3u, 4u, 7u: { return 0.8 * smoothstep(0.65, 0.9, low); }
    case 8u: { return 0.0; }
    default: { return guess; }
  }
}

/** Water held for a value of low, 1 on ordinary ground. */
fn rwpGather(low: f32) -> f32 {
  return select(1.0 + (low - 0.5) * 5.0, max(1.0 + (low - 0.5) * 4.0, 0.0), low < 0.5);
}

/** Lays film and puddles over s. o.col holds the wetted colour. */
fn rwPool(s: RwIn, l: RwLand, glow: f32, o0: RwS) -> RwS {
  var o = o0; let nz = s.nz; let wet0 = rw.a.y; let n = s.n; let V = s.V; let p = s.p; let d = s.d;
  let K = rw.u_pool[0]; let F = rw.u_pool[1]; let M = rw.u_pool[3];
  // Gutter pans fall toward the curb.
  let up = select(smoothstep(0.9, 0.98, n.y), smoothstep(0.8, 0.92, n.y), s.f == 18u);
  var c = o.col;
  let can = l.pools * up;
  var gloss = 0.0;
  if (can > 0.01) {
    // Metres of ground under one traced texel, foreshortened toward the horizon.
    let foot = d * shU.eye.w * 2.0;
    let span = foot / sqrt(max(V.y, 0.04));
    let deep = foot / max(V.y, 0.04);
    let A = rwpTap(p.xz, span, 1.0 / 22.0);
    let B = rwpTap(vec2f(p.x * 0.8 - p.z * 0.6, p.x * 0.6 + p.z * 0.8) + 7.3, span, 1.0 / 9.0);

    var gr = RwGround(RW_UNKNOWN, 0.5, 0.0);
    if (F.x > 0.0) { gr = rwGround(p); }
    // The map speaks only for the ground itself, not for roofs or decks above it.
    let known = gr.known * (1.0 - smoothstep(1.0, 2.0, abs(s.climb)));
    let ease = smoothstep(0.0, 0.3, F.x);
    let near = (1.0 - smoothstep(20.0, 35.0, d)) * (1.0 - K.w) * ease;
    var low = 0.5;
    if (known < 1.0 && F.x > 0.0) { low = rwpGuess(s, near); }
    low = saturate(mix(0.5, mix(low, gr.low, known), ease) + rwpFine(s, near));
    var hold = rwpFamHold(s);
    // Paving families say what they are more finely than the map.
    if (!s.paved) { hold = mix(hold, rwpHold(gr.kind, gr.low, hold), known * ease); }

    // Water stands in the deepest part of each dip. As the ground dries the level falls and puddles shrink.
    // A downpour by day floods more of the paving and leaves a heavier film on it.
    let pour = F.y * (1.0 - rw.x.x);
    let bed = min(K.x * rwpGather(low) * hold * (1.0 + 0.2 * F.y + 0.6 * pour), 0.45) + rw.m.z;
    let level = bed * F.x * smoothstep(0.3, 0.8, s.open);
    let h = A.r + (B.a - 0.5) * 0.08;
    let soft = (0.025 + min(deep * 0.12, 0.12)) * M.z;
    let far = 1.0 - smoothstep(90.0, 160.0, d);
    let puddle = (1.0 - smoothstep(level - soft, level + soft, h)) * smoothstep(0.0, 0.03, level) * can * far;
    // Shallow water near the shore lets the paving through.
    let deepW = smoothstep(0.0, 0.08, level - h);
    // A soaked margin around the water, and the bed of a puddle that has dried.
    let damp = (1.0 - smoothstep(level, max(level, bed * 0.8) + 0.14, h)) * smoothstep(0.0, 0.05, bed) * can * smoothstep(0.3, 0.8, s.open) * smoothstep(0.35, 0.9, wet0);

    // An even film, a little thicker where water gathers. Worn wheel tracks are smoother than the paving around
    // them and carry slightly more sheen.
    let worn = select(0.0, (1.0 - smoothstep(0.72, 0.9, s.g.rough)) * (1.0 - smoothstep(40.0, 90.0, d)), s.f == 16u || s.f == 174u);
    let thickF = saturate(A.a * 0.75 + B.a * 0.25 + (low - 0.5) * 0.4 + worn * 0.1);
    let day = (0.47 + 0.26 * smoothstep(0.1, 0.9, thickF) + 0.15 * pour) * K.y;
    // Brushed concrete of walks is a little rougher than asphalt and, after dark, a little less glossy.
    let walk = select(select(0.0, 1.0, gr.kind == RW_PAVED) * known * ease, 1.0, s.f == 17u || s.f == 175u);
    let film = max(l.wet * can * rwNightFilm(day, nz) * (1.0 - 0.15 * walk * rw.x.x), damp * 0.75 * l.wet);
    gloss = max(film, puddle);
    c *= mix(mix(1.0, 0.8, puddle) * mix(1.0, 0.95, damp * (1.0 - puddle)), 1.0, glow);

    if (gloss > 0.01) {
      let still = saturate(puddle * 2.0);
      var rough = mix(0.41, 0.31, thickF) + M.w * walk - 0.06 * pour;
      rough = mix(rough, rough - 0.04, damp);
      rough = mix(rough, mix(0.16, 0.1, deepW) + 0.02 * rw.a.z, puddle);
      var tilt = (A.gb - 0.5 + (B.gb - 0.5) * 0.5) * K.z * (1.0 - still) + n.xz * 0.1 * (1.0 - still);
      // Rings smaller than a few texels would only shimmer.
      let rings = (1.0 - smoothstep(0.015, 0.05, span)) * rw.a.z * puddle * M.y;
      if (rings > 0.01) { let r = rwRipple(p.xz, rw.b.w) * rings; tilt += r.xy * 0.06; rough += r.z * 0.08; }
      let nn = normalize(vec3f(tilt.x, 1.0, tilt.y));
      o.n = nn; o.rough = rough;
      // Rough walks keep their share of sheen; only its spread grows.
      let fr = rwFresnel(dot(nn, V), rough - M.w * walk * (1.0 - puddle));
      o.spec = min(max(film, puddle * mix(0.8, 1.0, deepW)) * fr * rw.k.y, 0.6);
      c *= 1.0 - saturate(o.spec) * 0.7 * (1.0 - glow);
      o.spec = rwNightSpec(o.spec);
    }
    if (rw.u_pool[2].w > 0.5) { o.col = vec3f(puddle, low, thickF * 0.5) * 0.3; o.spec = 0.0; return o; }
  }
  if (gloss <= 0.01 && !s.leaf) {
    // A faint sheen on other wet faces.
    c += s.irr * (0.04 * l.wet * l.hard * pow(1.0 - saturate(dot(n, V)), 3.0));
  }
  o.col = c;
  return o;
}
`;

// Whether the irradiance volume is bound in the trace pass. `make` runs before the shaders are put together.
let hasGi = false;

/** The `trace` pass. Bound: srcT (relit colour, depth), specT (normal xz, roughness, share), lin, depthT, gi, cover. */
export const trace = (steps) => TRACE(steps, hasGi);

/** The `blur` pass. Bound: trT, specT, depthT, cover. Must end by calling rwNightRefl. */
export const BLUR = FILTER;

/** The `comp` pass. Bound: colT, kT (gain, depth), specT, trT, depthT, noiseT, rep, cover. */
export const COMP = /* wgsl */`
/** The full-resolution pixel px with the half-resolution result laid over it. */
fn rwComp(px: vec2i, d: f32, src: vec3f) -> vec3f {
  let h0 = px / 2; let fr = vec2f(px & vec2i(1)) * 0.5; let hi = vec2i(textureDimensions(kT)) - 1;
  var gain = vec4f(0.0); var refl = vec4f(0.0); var spec = 0.0; var rough = 0.0; var base = 0.0;
  let grain = rw.u_pool[2].z;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1u); let b = select(1.0 - fr, fr, o == vec2i(1));
    if (b.x * b.y <= 0.0) { continue; }
    let c = min(h0 + o, hi); let v = textureLoad(kT, c, 0);
    let e = (v.a - d) / (d * 0.03 + 0.05);
    let w = select(0.0, b.x * b.y / (1.0 + e * e * 8.0) + 1e-4, v.a > 0.0);
    gain += vec4f(v.rgb * w, w);
    let sp = textureLoad(specT, c, 0); spec += sp.w * w;
    if (sp.w > 0.004) {
      let ww = w * sp.w;
      refl += vec4f(textureLoad(trT, c, 0).rgb * ww, ww); rough += sp.z * ww;
      if (grain > 0.0) { base += shLum(max(textureLoad(colT, min(c * 2, vec2i(shU.size.xy) - 1), 0).rgb, vec3f(0.0))) * ww; }
    }
  }
  var col = src;
  if (gain.w > 0.0) {
    col = max((src + 0.002) * (gain.rgb / gain.w) - 0.002, vec3f(0.0));
    if (refl.w > 0.0) {
      var r = refl.rgb / refl.w * (spec / gain.w);
      let thin = grain * smoothstep(0.18, 0.32, rough / refl.w) * (1.0 - smoothstep(30.0, 60.0, d));
      if (thin > 0.0) {
        // The grain of the paving and fine unevenness of the film break up its sheen.
        let g = clamp((shLum(src) + 0.004) / (base / refl.w + 0.004), 0.6, 1.5);
        let w = toW(vpos(uvOf(px), d));
        let span = d * shU.eye.w / sqrt(max(normalize(shU.eye.xyz - w).y, 0.05));
        let m = rwpTap(w.xz, span, 1.0 / 2.3).a;
        r *= mix(1.0, g * (0.8 + 0.4 * m), thin);
      }
      col += r;
    }
  }
  return col;
}
`;

export async function make(ctx, W, C) {
  const { G } = ctx, map = uploadMap(G);
  hasGi = !!ctx.shared.gi?.bind;
  // r-sky puts its own cube in place of this one after we load.
  const cube = { get view() { const c = ctx.shared.rSky?.cube ?? ctx.env?.cube; return c?.view ?? c; } };
  return {
    resources: [map.view, G.rep, cube, G.lin],
    wgsl: (g, b) => `@group(${g}) @binding(${b}) var rwpMap: texture_2d<f32>;
@group(${g}) @binding(${b + 1}) var rwpRep: sampler;
@group(${g}) @binding(${b + 2}) var rwpCube: texture_cube<f32>;
@group(${g}) @binding(${b + 3}) var rwpLin: sampler;
`,
    fill(u, own, f, { tune, wet, glossy, shared }) {
      // Reflections ease in from where tracing starts.
      u[29] = glossy ? tune.refl * smooth(0.2, 0.4, wet) : 0; u[34] = tune.pool;
      const live = shared.rEnvSky && shared.rSky?.cube ? shared.rEnvSky.share ?? 0 : 0;
      own[0] = tune.poolCover; own[1] = tune.poolFilm; own[2] = tune.poolTilt; own[3] = C.is('high') && !C.low ? 0 : 1;
      own[4] = smooth(0.3, 1, wet); own[5] = W.storm * tune.poolStorm; own[6] = live; own[7] = (shared.rSky?.source?.meta?.mips ?? 6) - 1;
      own[8] = tune.poolFar; own[9] = tune.poolBlur; own[10] = C.low ? 0 : tune.poolGrain; own[11] = tune.poolDebug;
      own[12] = tune.poolSky; own[13] = tune.poolRipple; own[14] = tune.poolSoft; own[15] = tune.poolWalk;
    },
  };
}
