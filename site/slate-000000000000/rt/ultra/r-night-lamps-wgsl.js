// Shaders of r-night-lamps: deferred lamp light over the G-buffer and the sprites of lamp heads.
// Falloff as render/lamps.ts and nearfalloff.ts of the game, response as lamp-response.ts, features/lampfield and
// nightgreen, halos after features/volumetric and nightglow. Gains are set for r-env's night exposure and bloom.
import { fl } from '../shade-gpu.js';
import { CELL, N, RING, HEADS, POOL, WALK, POOLS, KEEP, MID, FAR, FAINT, CURVES, DOWN } from './r-night-lamps-format.js';
import { BINS, BIN, MASKS } from './r-night-lamps-moving.js';
import { beamWGSL } from './r-night-lamps-beam.js';

export const LOOK = {
  light: 1.8,      // gain on direct lamp light over the game's units
  pool: 1.0,       // 0..1 how far pole lamps gather their light into pools
  bounce: 1.0,     // gain on bounced light handed to r-tod
  iron: 0.45,      // share of surrounding light dark painted iron keeps at night
  bulb: 6.0,       // radiance of a string light bulb
  road: 1.5,       // irradiance over which lamp light on carriageways rolls off, so bright stretches stay in check
  head: 16,        // radiance of a lamp head
  bloom: 1.1,      // soft spread around a head
  halo: 1.2,       // gain on the game's halo in the air
  leaf: 1.3,       // gain on light returned by leaves
  turf: 0.6,       // gain on light returned by grass
  mute: 0.6,       // share of colour greenery gives up at night
  dusk: 1.0,       // share of moon and sky light greenery keeps at night
};

/** Marks foliage in the G-buffer's alpha while lamps burn, and restores the true colour of baked crowns.
 * Fast shaders match its opening lines and its call by text. */
export const MARK = (mat) => /* wgsl */`
fn rnLampMark(s: Surf, g: vec4f) -> vec4f {
  let fam = s.family & 255u;
  if (fam != 3u) { return g; }
  var k = s.param & 255u;
  if (k == 0u && s.rough > 0.995 && s.ao > 0.995 && s.n.y > 0.99) { k = 3u; }
  var a = max(s.albedo, vec3f(0.0));
  if (k == 3u) { return vec4f(g.rgb, 0.0); }
  var open = saturate(s.ao);
  ${mat ? `if (((s.param >> 20u) & 15u) == 10u && (s.param & 16u) != 0u) {
    let m = uMat();
    if (m.ok) { let c = max(m.tint, vec4f(0.02, 0.02, 0.02, 0.0)); a = a / c.rgb * (c.r * 2.0); open = saturate(c.a); }
  }` : ''}
  return vec4f(sqrt(saturate(a)), 0.25 + 0.75 * open);
}
`;

/** The game mutes greenery under all light at night (features/nightgreen), so the light beneath the lamps' is muted too.
 * Keep the opening guard as written: fast shaders for other families drop the hook by it. */
export const DUSK = (K) => `let fam = s.family & 255u; if (fam != 3u && fam != 2u && fam != 112u) { return base; }
if (fam == 112u) {
  // The lacquer of dark painted iron, such as lamp posts, mirrors too much of the surroundings after dark.
  let iron = (1.0 - smoothstep(0.06, 0.2, shLum(s.albedo))) * smoothstep(0.3, 1.0, rnNight());
  return base * mix(1.0, ${fl(K.iron)}, iron);
}
let y = shLum(base); let ik = 1.0 / max(base.g, 1e-4);
var w = smoothstep(-0.1, 0.15, (base.g - base.r) * ik) * smoothstep(0.05, 0.3, (base.g - base.b) * ik);
if (fam == 3u) { w = max(w, 0.7); }
w *= smoothstep(0.3, 1.0, rnNight());
return mix(base, mix(base, vec3f(y), ${fl(K.mute)}), w) * mix(1.0, select(${fl(K.dusk * 0.85)}, ${fl(K.dusk)}, fam == 3u), w);`;

// rnL[0] origin and first tile; [1] reach, moving count, marked, light gain; [2] head, bloom, halo, leaf gains;
// [3] turf gain, mute, pool, whether lenses are lit; [4] roll-off of light on roads, bulb gain; then tile fades. Per lamp: pos, range | colour, knee | seed, ring, head size,
// slot * 16 + lens * 8 + look | cover, switch, packed head offset, unused.
const common = (L) => /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var<storage, read> rnL: array<vec4f>;
@group(0) @binding(3) var rnDep: texture_depth_2d;
const RN_W = ${L.W}u; const RN_HEAD = ${L.head}u; const RN_PER = ${L.per}u;
const RN_LIST = ${L.list}u; const RN_RINGS = ${L.rings}u;

fn rnTile(slot: u32) -> f32 { return rnL[5u + slot / 4u][slot % 4u]; }
fn rnLampOn(c: vec4f, d: vec4f) -> f32 { return rnStagger(rnLamps(), c.x) * d.y * rnTile(u32(c.w) / 16u); }
/** Share of light that crosses the air. */
fn rnAir(dist: f32) -> f32 { let len = dist * dist / (dist + 60.0); return exp(-len * max(rEnvFogDensity(), 0.0003)); }
fn rnFall(d2: f32, range: f32, k2: f32) -> f32 {
  let q = d2 / (range * range); let w = saturate(1.0 - q * q); let u = max(k2 - d2, 0.0);
  return w * w / max(d2 + u * u / max(2.0 * k2, 0.01), 0.6);
}
`;
const rings = /* wgsl */`
@group(0) @binding(2) var<storage, read> rnC: array<u32>;
fn rnRingAt(r: u32, i: u32) -> f32 { let j = i % ${RING}u; return f32((rnC[RN_RINGS + r * ${RING / 4}u + j / 4u] >> ((j % 4u) * 8u)) & 255u) / 255.0; }
fn rnRingTap(r: u32, i: u32, d: f32, range: f32) -> f32 {
  let v = rnRingAt(r, i);
  if (v > 0.999) { return 1.0; }
  let e = v * range + 0.5;
  return 1.0 - smoothstep(e, e + 0.9, d);
}
/** 1 where no wall stands between the lamp and offset o. */
fn rnSeen(r: u32, o: vec2f, range: f32) -> f32 {
  let d = length(o);
  if (d < 0.6) { return 1.0; }
  let a = fract(atan2(o.y, o.x) / 6.2831853 + 1.0) * ${RING}.0 - 0.5 + ${RING}.0;
  let i = u32(a);
  return mix(rnRingTap(r, i, d, range), rnRingTap(r, i + 1u, d, range), fract(a));
}
/** Turns from +x toward +z, 0..1, within about a quarter of a ring step. */
fn rnTurn(o: vec2f) -> f32 {
  let a = abs(o); let t = min(a.x, a.y) / max(max(a.x, a.y), 1e-6); let s = t * t;
  var r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * t + t;
  r = select(r, 1.5707963 - r, a.y > a.x); r = select(r, 3.1415927 - r, o.x < 0.0); r = select(r, -r, o.y < 0.0);
  return fract(r / 6.2831853 + 1.0);
}
fn rnSeenFast(r: u32, o: vec2f, range: f32, one: bool) -> f32 {
  let d = length(o);
  let a = rnTurn(o) * ${RING}.0 - 0.5 + ${RING}.0; let i = u32(a);
  if (one) { return rnRingTap(r, i + u32(step(0.5, fract(a))), d, range); }
  return mix(rnRingTap(r, i, d, range), rnRingTap(r, i + 1u, d, range), fract(a));
}
`;

const POOLW = POOLS.reduce((acc, w, i) => (w ? `select(${acc}, ${fl(w)}, look == ${i}u)` : acc), '0.0');
const prof = (P) => `vec4f(${[P.spill, P.core, P.from, P.to].map(fl).join(', ')})`;

const surf = /* wgsl */`
@group(0) @binding(4) var rnG0: texture_2d<f32>;
@group(0) @binding(5) var rnG1: texture_2d<f32>;
struct RnM { n: vec3f, alb: vec3f, metal: f32, rough: f32, turf: f32, leaf: bool };
/** What lamp light sees of a G-buffer pixel. */
fn rnSurface(G: UGbuf) -> RnM {
  var M: RnM; M.n = G.n; M.alb = G.albedo; M.metal = G.metal; M.rough = G.rough;
  let fam = G.family;
  let foliage = fam == 3u || (fam >= 128u && fam < 144u);
  let marked = rnL[1].z > 0.5 && fam == 3u;
  M.leaf = foliage && (!marked || G.metal > 0.1);
  var open = 1.0;
  if (foliage) { if (marked && M.leaf) { open = mix(0.6, 1.1, saturate((G.metal - 0.25) / 0.75)); } M.metal = 0.0; }
  if (foliage && !M.leaf) { M.n = vec3f(0.0, 1.0, 0.0); }
  // Glazing that other plugins draw as metal is plain glass to a lamp.
  if ((fam == 4u || (fam >= 32u && fam <= 35u) || fam == 97u || fam == 98u) && M.metal > 0.5) { M.alb = vec3f(0.0); M.metal = 0.0; M.rough = 0.12; }
  let ik = 1.0 / max(M.alb.g, 0.01);
  let green = smoothstep(-0.15, 0.1, (M.alb.g - M.alb.r) * ik) * smoothstep(0.1, 0.35, (M.alb.g - M.alb.b) * ik);
  M.turf = select(select(0.0, green, fam == 2u && M.n.y > 0.6), 1.0, foliage && !M.leaf);
  let grown = select(M.turf, 1.0, M.leaf);
  if (grown > 0.0) {
    // Greenery gives up its colour after dark, and blades and leaves shade one another.
    let dark = smoothstep(0.3, 1.0, rnNight());
    M.alb = mix(M.alb, vec3f(shLum(M.alb)), rnL[3].y * dark * max(green, 0.6) * grown);
    M.alb *= mix(1.0, select(rnL[3].x, rnL[2].w * open, M.leaf), grown * mix(0.5, 1.0, dark));
  }
  return M;
}
/** Strong lamp light on carriageways rolls off; dim light is left nearly alone. */
fn rnRoad(fam: u32, E: vec3f) -> vec3f {
  if (fam != 16u && fam != 19u && fam != 174u && fam != 175u) { return E; }
  return E / (1.0 + shLum(E) / max(rnL[4].x, 1e-3));
}
fn rnSkips(fam: u32) -> bool { return fam == 100u || fam == 120u; }
`;

/** Distances over which weaker lamps of a cell fade out. */
export const LOD = [12, 28, 40, 70];

const downWGSL = /* wgsl */`
/** Falloff of a recessed downlight: softened, and nothing above the lamp. */
fn rnDown(d2: f32, c: f32, soft: f32) -> f32 { return smoothstep(${fl(DOWN.cut)}, ${fl(DOWN.full)}, c) / (max(d2, 0.6) + soft); }
/** Panels across a ceiling reach upright faces from the side. */
fn rnLean(v: vec3f) -> vec3f { let l = v * vec3f(1.0, ${fl(1 - DOWN.lean)}, 1.0); return l / max(length(l), 1e-3); }
`;

/** The cheaper loop over a cell's lamps. Reads two rows per lamp; switch-on and fades are folded into the colour. */
const fastLoop = (L) => /* wgsl */`
  let at = slot * ${L.perList}u + (cell >> 18u); let base = ${L.shade}u + slot * RN_PER * 3u;
  let edge = 1.0 - smoothstep(reach * 0.75, reach, away);
  let pools = rnL[3].z;
  // What the faded lamps gave is handed to those that stay.
  let g0 = 1.0 + f32((cell >> 15u) & 7u) / 20.0;
  let g1 = 1.0 + f32((cell >> 3u) & 63u) / 63.0; let g2 = 1.0 + f32((cell >> 9u) & 63u) / 63.0;
  let lead = mix(mix(g0, g1, t1), g2, t2); let second = mix(g0, g1, t1) * (1.0 - t2);
  for (var k = 0u; k < count; k++) {
    rnSeenN.x += 1.0;
    let e = at + k; let code = (rnC[RN_LIST + e / 2u] >> ((e & 1u) * 16u)) & 0xffffu;
    let id = base + (code & 511u) * 3u;
    let A = rnL[id]; let v = A.xyz - p; let d2 = dot(v, v);
    let q = d2 * A.w;
    if (q >= 1.0) { continue; }
    let inv = inverseSqrt(max(d2, 1e-4)); ${L.down ? 'var' : 'let'} dir = v * inv;
    let look = code >> 11u;
    ${L.down ? 'if (look == 5u) { if (v.y <= 0.0) { continue; } dir = rnLean(v); }' : ''}
    if (!S.leaf && dot(S.n, dir) <= 0.0) { continue; }
    let B = rnL[id + 1u];
    let fall = 1.0 - q * q; let u = max(B.w - d2, 0.0);
    let sh = select(${prof(POOL)}, ${prof(WALK)}, look == 1u);
    let pw = select(select(select(0.0, ${fl(POOLS[6])}, look == 3u), ${fl(POOLS[2])}, look == 2u), 1.0, look < 2u);
    let pool = mix(1.0, mix(sh.x, sh.y, smoothstep(sh.z, sh.w, dir.y)), pw * pools);
    ${L.down ? 'var' : 'let'} att = pool / max(d2 + u * u / max(2.0 * B.w, 0.01), 0.6);
    ${L.down ? 'if (look == 5u) { att = rnDown(d2, v.y * inv, B.w); }' : ''}
    let E = B.rgb * (fall * fall * att);
    var w = smoothstep(${fl(FAINT[0])}, ${fl(FAINT[1])}, shLum(E) + 0.1 * max(max(E.r, E.g), E.b));
    w *= select(select(lead, second, k >= ${FAR}u), g0 * (1.0 - t1), k >= ${MID}u);
    if (w <= 0.0) { continue; }
    if (look < 2u && !S.leaf && dot(v.xz, v.xz) < 0.64) { w *= rnOwnPole(v, S.n); }
    if ((code & 1536u) != 0u) {
      let X = rnL[id + 2u];
      if ((code & 1024u) != 0u) { w *= 1.0 - 0.9 * smoothstep(X.y + 0.1, X.y + 0.8, -v.y); }
      // Inside the nearest wall nothing is shaded. Leaves, lit softly, and distant surfaces take one tap.
      let o = p.xz + S.n.xz * 0.4 - A.xz;
      if ((code & 512u) != 0u && dot(o, o) > X.w) { rnOccN += 1.0; w *= rnSeenFast(u32(X.x), o, X.z, S.leaf || t1 >= 1.0); }
    }
    rnAdd(S, E * (w * edge), dir);
  }`;

/** Octaves of depth kept in the alpha of gathered light. */
const LOGS = 14;
/** Alpha of gathered light: log depth in the mantissa, one of six coarse facings in the exponent and sign. */
const faceWGSL = /* wgsl */`
fn rnFace(G: UGbuf) -> f32 {
  let n = G.n;
  if (G.family == 3u || n.y > 0.6) { return 0.0; }
  if (n.y < -0.6) { return 5.0; }
  // Turned off the axes, along which most walls run.
  let r = vec2f(n.x * 0.92 - n.z * 0.39, n.x * 0.39 + n.z * 0.92);
  if (abs(r.x) > abs(r.y)) { return select(2.0, 1.0, r.x > 0.0); }
  return select(4.0, 3.0, r.y > 0.0);
}
fn rnLog(depth: f32) -> f32 { return saturate((log2(max(depth, 0.25)) + 2.0) / ${fl(LOGS)}) * 0.95; }
fn rnPack(depth: f32, face: f32) -> f32 {
  let t = rnLog(depth);
  let band = floor(face * 0.5);
  let v = exp2(band) * (1.0 + t);
  return select(v, -v, face - band * 2.0 > 0.5);
}
const RN_SKY = -15.9;
`;
/** For passes that gather on fewer texels and fill the rest from neighbours (rt/instreet-lamps.js). They read the
 * alpha of gathered light only through these, so its layout can change here alone. */
const fillWGSL = /* wgsl */`
struct RnKey { a: f32, t: f32, itol: f32, any: bool };
/** What the texel of pixel px would hold in its alpha. */
fn rnKey(px: vec2i, depth: f32) -> RnKey {
  let G = uGbuf(textureLoad(rnG0, px, 0), vec4f(0.0), vec4f(0.0)); let leaf = G.family == 3u;
  return RnKey(rnPack(depth, rnFace(G)), rnLog(depth), 1.0 / (${fl(0.95 / (LOGS * Math.LN2))} * (select(0.04, 0.12, leaf) + 0.05 / depth)), leaf);
}
fn rnBand(a: f32) -> f32 { let m = abs(a); return sign(a) * select(select(1.0, 2.0, m >= 2.0), select(4.0, 8.0, m >= 8.0), m >= 4.0); }
/** How well a neighbour with alpha a stands in for that texel; 0 when it lies on another surface. */
fn rnNear(a: f32, k: RnKey) -> f32 {
  let band = rnBand(a);
  if (select(band != rnBand(k.a), abs(band) > 4.0, k.any)) { return 0.0; }
  let e = abs(a / band - 1.0 - k.t) * k.itol;
  return select(0.0, 1.0 / (1.0 + e * e * 4.0), e < 2.0);
}
`;

/**
 * mode 'full': every lamp at full resolution. 'half': irradiance and highlights at half resolution.
 * `count` writes how many lamps and moving lights each pixel visited.
 */
export const lightWGSL = (L, low, mode = 'half', count = false) => { const full = mode === 'full', DYN = L.dyn + 2, MASK = L.dyn + MASKS / 4; return common(L) + rings + surf + (L.down ? downWGSL : '') + (full ? '' : faceWGSL + (count ? '' : fillWGSL)) + /* wgsl */`
struct RnS { n: vec3f, V: vec3f, a2: f32, m0: f32, m1: f32, f0: vec3f, span: vec3f, front: f32, taken: f32, leaf: bool, shine: f32 };
var<private> rnSide: f32;
var<private> rnDiff: vec3f; var<private> rnSpec: vec3f; var<private> rnSeenN: vec2f; var<private> rnOccN: f32;

fn rnAdd(S: RnS, E: vec3f, dir: vec3f) {
  let nl = saturate(dot(S.n, dir));
  if (S.leaf) {
    // Fixtures throw most of their light downward, so less reaches crowns from below.
    let back = saturate(-dot(S.V, dir)); let spill = mix(1.0, 0.6, smoothstep(0.1, 0.9, -dir.y));
    rnDiff += E * (spill * (0.32 + 0.48 * nl + 0.55 * back * back * back) / (max(max(E.r, E.g), E.b) / 4.0 + 1.0));
    return;
  }
  if (nl <= 0.0) { return; }
  ${full || low ? '' : `// Faint light casts no highlight worth its cost.
  let sw = S.shine * smoothstep(0.1, 0.35, max(max(E.r, E.g), E.b));
  if (sw <= 0.0) { rnDiff += E * (nl * S.front * 0.97); return; }`}
  let H = normalize(dir + S.V);
  let o1 = 1.0 - saturate(dot(S.V, H)); let o2 = o1 * o1; let fr = o2 * o2 * o1;
  rnDiff += E * (nl * (S.front - S.taken * fr));
  ${low ? '' : `${full ? 'let sw = 1.0;' : ''}
  {
    let nh = saturate(dot(S.n, H)); let den = 1.0 - nh * nh * (1.0 - S.a2);
    rnSpec += E * (S.f0 + S.span * fr) * (sw * nl * S.a2 * ${fl((1.06 * 0.5) / Math.PI)} / max(den * den * (nl * S.m1 + S.m0), 1e-6));
  }`}
}

${beamWGSL()}
// Moving lamps: pos, range | colour, decay | dir, cone | mode, inner cone, nearest distance, knee.
// Modes: 1 own beam, 2 other beam, 3 tail patch (half width, half depth), 4 coloured wash.
fn rnMoving(S: RnS, id: u32, p: vec3f) {
  rnSeenN.y += 1.0;
  let A = rnL[id]; let v = A.xyz - p; let d2 = dot(v, v);
  if (d2 >= A.w * A.w) { return; }
  let d = sqrt(max(d2, 1e-4)); let L = v / d; let B = rnL[id + 1u]; let D = rnL[id + 2u]; let K = rnL[id + 3u];
  if (K.x > 2.5 && K.x < 3.5) {
    // Tail light: a faint patch on the ground only, with no highlight for wet roads to stretch.
    let o = -v.xz; let a = dot(o, D.xz) / K.w; let c = dot(o, vec2f(-D.z, D.x)) / K.z;
    let q = saturate(1.0 - a * a - c * c);
    rnDiff += B.rgb * (q * q * smoothstep(0.6, 0.9, S.n.y) * (1.0 - smoothstep(1.4, 2.0, v.y)) * step(0.2, v.y));
    return;
  }
  if (K.x > 1.5 && K.x < 2.5) {
    if (!S.leaf) { rnPool += B.rgb * rnTraffic(v, D.xyz, S.n); }
    return;
  }
  if (K.x > 0.5 && K.x < 2.5) {
    // The game's headlamp beam (render/headlamps.ts): wide and soft sideways, cut off above the horizon.
    let along = -dot(v, D.xyz);
    if (along < 0.6) { return; }
    let up = normalize(vec3f(0.0, 1.0, 0.0) - D.xyz * D.y);
    let rise = -dot(v, up); let a2 = along * along;
    let side2 = max(d2 - a2 - rise * rise, 0.0) / a2; let y = rise / along;
    let w = 1.0 - d2 / (A.w * A.w);
    let other = K.x > 1.5;
    let shape = (1.0 - smoothstep(0.03, select(1.0, 0.5, other), side2)) * (1.0 - smoothstep(0.1, 0.24, y)) * (smoothstep(-1.2, -0.15, y) * 0.5 + 0.5) * w * w;
    if (shape <= 0.0) { return; }
    // Upright faces just past the bumper take the beam at once.
    let upright = 1.0 - smoothstep(0.55, 0.85, abs(S.n.y));
    let come = max(smoothstep(1.3, 3.5, along), upright * smoothstep(1.0, 2.0, along));
    rnAdd(S, B.rgb * (shape * come * 9500.0 / (d2 + 2200.0)), normalize(L + up * 0.5));
    return;
  }
  var k = 1.0;
  if (D.w > -1.0) { k = smoothstep(D.w, max(K.y, D.w + 1e-4), -dot(L, D.xyz)); if (k <= 0.0) { return; } }
  if (K.w > 0.0) { rnAdd(S, B.rgb * (k * rnFall(d2, A.w, K.w)), L); return; }
  let q = d2 / (A.w * A.w); let w = saturate(1.0 - q * q);
  let E = B.rgb * (k * w * w / (d2 + K.z * K.z));
  if (K.x > 3.5 && !S.leaf) { rnDiff += E * saturate(dot(S.n, L)); return; }
  rnAdd(S, E, L);
}

/** Keeps a pole lamp off its own fixture and the shaft beneath it. v runs from the surface to the lamp. */
fn rnOwnPole(v: vec3f, n: vec3f) -> f32 {
  let h = length(v.xz);
  let shaft = (1.0 - smoothstep(0.3, 0.55, h)) * (1.0 - smoothstep(0.6, 0.85, n.y));
  let fixture = 1.0 - smoothstep(0.45, 0.8, length(v));
  return 1.0 - max(shaft, fixture);
}

/** Gathers the light at pixel px. Returns the diffuse albedo times gain, or a negative value where nothing is lit. */
fn rnShade(px: vec2i, depth: f32) -> vec4f {
  let p = rnWorld((vec2f(px) + 0.5) * shU.size.zw, depth);
  let rel = p - shU.eye.xyz; let away = length(rel.xz); let reach = rnL[1].x;
  let org = rnL[0];
  let g = vec2i(floor((p.xz - org.xy) / ${fl(CELL)}));
  let t = g >> vec2u(5u); let t0 = vec2i(org.zw);
  let slot = u32(t.y & i32(RN_W - 1u)) * RN_W + u32(t.x & i32(RN_W - 1u));
  let ci = slot * ${N * N}u + u32((g.y & ${N - 1}) * ${N} + (g.x & ${N - 1}));
  var cell = 0u;
  if (away < reach && all(t >= t0) && all(t < t0 + i32(RN_W))) { cell = rnC[ci]; }
  ${full ? `let count = min(cell & 31u, ${low ? 5 : 31}u);
  var dyn = u32(rnL[1].y);
  if (dyn > 0u) { let bx = rnL[${L.dyn}u]; if (any(p.xz < bx.xy) || any(p.xz > bx.zw)) { dyn = 0u; } }` : `let t1 = smoothstep(${fl(LOD[0])}, ${fl(LOD[1])}, away); let t2 = smoothstep(${fl(LOD[2])}, ${fl(LOD[3])}, away);
  let count = min(cell & 7u, select(select(${low ? 3 : KEEP}u, ${MID}u, t1 >= 1.0), ${FAR}u, t2 >= 1.0));
  var dyn = 0u;
  if (rnL[1].y > 0.0) {
    let b = vec2i(floor((p.xz - rnL[${L.dyn + 1}u].xy) / ${fl(BIN)}));
    if (all(b >= vec2i(0)) && all(b < vec2i(${BINS}))) { let m = u32(b.y * ${BINS} + b.x); dyn = u32(rnL[${MASK}u + m / 4u][m % 4u]); }
  }`}
  ${full ? 'if (count == 0u && dyn == 0u) { return vec4f(-1.0); }' : ''}
  let ga = textureLoad(rnG0, px, 0);
  if (ga.w <= 0.0) { return vec4f(-1.0); }
  ${full ? '' : 'rnSide = rnFace(uGbuf(ga, vec4f(0.0), vec4f(0.0))); if (count == 0u && dyn == 0u) { return vec4f(-1.0); }'}
  let G = uGbuf(ga, textureLoad(rnG1, px, 0), vec4f(0.0));
  if (rnSkips(G.family)) { return vec4f(-1.0); }
  let M = rnSurface(G);

  let dist = length(rel);
  var S: RnS; S.V = -rel / max(dist, 1e-4); S.n = M.n; S.leaf = M.leaf;
  let d0 = mix(0.04, 0.012, M.turf); let f90 = mix(1.0, 0.15, M.turf);
  S.f0 = mix(vec3f(d0), M.alb, M.metal); S.span = vec3f(f90) - S.f0; S.front = 1.0 - d0; S.taken = f90 - d0;
  // Highlights widen with distance, where nothing else filters them.
  let r = max(M.rough, mix(0.12, 0.3, saturate(dist / 150.0))); let a = r * r;
  let nv = saturate(dot(S.n, S.V));
  S.a2 = a * a; S.m0 = nv * a; S.m1 = nv * (1.0 - a) * 2.0 + a;
  S.shine = 1.0 - smoothstep(60.0, 100.0, away);

  ${full ? `  let at = cell >> 5u; let base = RN_HEAD + slot * RN_PER * 4u;
  let probe = p.xz + S.n.xz * 0.4;
  let edge = 1.0 - smoothstep(reach * 0.75, reach, away);
  let pools = rnL[3].z;
  for (var k = 0u; k < count; k++) {
    rnSeenN.x += 1.0;
    let e = at + k; let id = base + ((rnC[RN_LIST + e / 2u] >> ((e & 1u) * 16u)) & 0xffffu) * 4u;
    let A = rnL[id]; let v = A.xyz - p; let d2 = dot(v, v);
    if (d2 >= A.w * A.w) { continue; }
    var dir = v * inverseSqrt(max(d2, 1e-4));
    let C = rnL[id + 2u]; let X = rnL[id + 3u]; let B = rnL[id + 1u];
    let look = u32(C.w) & 7u;
    ${L.down ? 'let down = B.w < 0.0; if (down) { dir = rnLean(v); }' : ''}
    if (!S.leaf && dot(S.n, dir) <= 0.0) { continue; }
    // Pole lamps gather their light into a pool below, about one and a half mounting heights across the radius.
    let sh = select(${prof(POOL)}, ${prof(WALK)}, (u32(C.w) & 7u) == 1u);
    let pool = mix(sh.x, sh.y, smoothstep(sh.z, sh.w, dir.y));
    let pw = ${POOLW};
    var E = B.rgb * (rnFall(d2, A.w, B.w) * mix(1.0, pool, pw * pools));
    ${L.down ? 'if (down) { let q = d2 / (A.w * A.w); let fw = 1.0 - q * q; E = B.rgb * (fw * fw * rnDown(d2, v.y * inverseSqrt(max(d2, 1e-4)), -B.w)); }' : ''}
    var w = rnLampOn(C, X) * edge * smoothstep(${fl(FAINT[0])}, ${fl(FAINT[1])}, shLum(E) + 0.1 * max(max(E.r, E.g), E.b));
    if ((u32(C.w) & 7u) < 2u && !S.leaf) { w *= rnOwnPole(v, S.n); }
    if (w <= 0.0) { continue; }
    // Under a canopy or porch little light climbs past the cover.
    if (X.x > 0.0) { w *= 1.0 - 0.9 * smoothstep(X.x + 0.1, X.x + 0.8, -v.y); }
    if (C.y >= 0.0) { w *= rnSeen(u32(C.y), probe - A.xz, A.w); if (w <= 0.0) { continue; } }
    rnAdd(S, E * w, dir);
  }
` : fastLoop(L)}
  ${full ? `for (var k = 0u; k < dyn; k++) { rnMoving(S, ${DYN}u + k * 4u, p); }`
    : `while (dyn != 0u) { let k = firstTrailingBit(dyn); dyn &= dyn - 1u; rnMoving(S, ${DYN}u + k * 4u, p); }`}
  rnDiff = rnRoad(G.family, rnDiff);
  if (rnPool.r + rnPool.g + rnPool.b > 0.0) { rnDiff += rnPoolOn(M.alb); }
  return vec4f(M.alb * ((1.0 - M.metal) / SH_PI), rnL[1].w * rnAir(dist));
}
${full ? `@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { ${count ? 'return vec4f(0.0);' : 'discard;'} }
  let m = rnShade(px, rnDepth(z));
  ${count ? 'return vec4f(rnSeenN, 1.0, 1.0);' : `if (m.w < 0.0) { discard; }
  return vec4f((rnDiff * m.rgb + min(rnSpec, vec3f(16.0))) * m.w, 0.0);`}
}` : count ? `@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let px = min(vec2i(i.pos.xy) * 2, vec2i(shU.size.xy) - 1);
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { return vec4f(0.0); }
  let m = rnShade(px, rnDepth(z));
  let fam = u32(round(textureLoad(rnG0, px, 0).w * 255.0)) - 1u;
  return vec4f(rnSeenN, select(1.0, 2.0, fam == 3u) + 0.0 * m.w, rnOccN);
}` : `struct RnHalf { @location(0) d: vec4f${low ? '' : ', @location(1) s: vec4f'} };
@fragment fn fs(i: FsIn) -> RnHalf {
  let px = min(vec2i(i.pos.xy) * 2, vec2i(shU.size.xy) - 1);
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { return RnHalf(vec4f(0.0, 0.0, 0.0, RN_SKY)${low ? '' : ', vec4f(0.0)'}); }
  let depth = rnDepth(z);
  let m = rnShade(px, depth);
  let k = max(m.w, 0.0);
  return RnHalf(vec4f(rnDiff * (k / SH_PI), rnPack(depth, rnSide))${low ? '' : ', vec4f(min(rnSpec, vec3f(16.0)) * k, 0.0)'});
}`}
`; };

/** Brings gathered light up to full resolution over full-resolution albedo. One filtered tap serves smooth
 * surfaces; only across edges in depth or facing are the four neighbours weighed. */
export const upWGSL = (L, low = false) => common(L) + surf + faceWGSL + /* wgsl */`
@group(0) @binding(6) var rnD: texture_2d<f32>;
${low ? '' : '@group(0) @binding(7) var rnSp: texture_2d<f32>;'}
@group(0) @binding(8) var rnS: sampler;
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let dim = vec2f(textureDimensions(rnD));
  let f = vec2f(px) * 0.5; let uv = (f + 0.5) / dim;
  let D = textureSampleLevel(rnD, rnS, uv, 0.0); var c = D.rgb;
  var sp = ${low ? 'vec3f(0.0)' : 'textureSampleLevel(rnSp, rnS, uv, 0.0).rgb'};
  let any3 = c + sp;
  // Light too faint to show is left out.
  if (max(max(any3.r, any3.g), any3.b) < 1e-4) { discard; }
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { discard; }
  let ga = textureLoad(rnG0, px, 0);
  if (ga.w <= 0.0) { discard; }
  let G = uGbuf(ga, textureLoad(rnG1, px, 0), vec4f(0.0));
  if (rnSkips(G.family)) { discard; }
  let depth = rnDepth(z);
  let leaf = G.family == 3u;
  let me = rnFace(G); let mine = rnLog(depth);
  let scale = exp2(floor(me * 0.5)); let sgn = select(1.0, -1.0, fract(me * 0.5) > 0.25);
  let tol = ${fl(0.95 / (LOGS * Math.LN2))} * (select(0.04, 0.12, leaf) + 0.05 / depth);
  // The filtered alpha leaves this range wherever the taps differ in facing or depth.
  if (abs(D.a * sgn / scale - 1.0 - mine) > tol) {
    let fl2 = floor(f); let w = f - fl2;
    // Depth and facing of the four taps in one fetch, in the order (0,0) (1,0) (0,1) (1,1).
    let A = textureGather(3, rnD, rnS, (fl2 + 1.0) / dim).wzxy;
    let m = abs(A);
    let band = select(select(vec4f(0.0), vec4f(1.0), m >= vec4f(2.0)), select(vec4f(2.0), vec4f(3.0), m >= vec4f(8.0)), m >= vec4f(4.0));
    let t = m / exp2(band) - 1.0;
    let cls = band * 2.0 + select(vec4f(0.0), vec4f(1.0), A < vec4f(0.0));
    let b = vec4f((1.0 - w.x) * (1.0 - w.y), w.x * (1.0 - w.y), (1.0 - w.x) * w.y, w.x * w.y);
    // Difference in depth, in units of the tolerance.
    let dz = min(abs(t - mine) / tol, vec4f(300.0));
    let same = select(cls == vec4f(me), vec4<bool>(true), leaf);
    let miss = select(vec4f(1.0), vec4f(0.0), same);
    let off = select(vec4f(0.0), dz + miss * 4.0, b > vec4f(0.001));
    if (max(max(off.x, off.y), max(off.z, off.w)) > 1.5) {
      let h = min(vec2i(fl2), vec2i(dim) - 1); let q = min(h + 1, vec2i(dim) - 1);
      let q1 = vec2i(q.x, h.y); let q2 = vec2i(h.x, q.y);
      var k = (b + 0.02) / (1.0 + dz * dz * 4.0) * (1.0 - miss * 0.98);
      // A thin pole or leaf edge that no neighbour matches takes the tap nearest in depth and facing.
      if (dot(k, vec4f(1.0)) < 1e-3) {
        let e = dz + miss * 8.0;
        k = select(vec4f(0.0), vec4f(1.0), e == vec4f(min(min(e.x, e.y), min(e.z, e.w))));
      }
      k /= dot(k, vec4f(1.0));
      c = textureLoad(rnD, h, 0).rgb * k.x + textureLoad(rnD, q1, 0).rgb * k.y + textureLoad(rnD, q2, 0).rgb * k.z + textureLoad(rnD, q, 0).rgb * k.w;
      ${low ? '' : 'sp = textureLoad(rnSp, h, 0).rgb * k.x + textureLoad(rnSp, q1, 0).rgb * k.y + textureLoad(rnSp, q2, 0).rgb * k.z + textureLoad(rnSp, q, 0).rgb * k.w;'}
    }
  }
  let M = rnSurface(G);
  return vec4f(c * M.alb * (1.0 - M.metal) + sp, 0.0);
}
`;

export const headWGSL = (L, low, full = false) => common(L) + /* wgsl */`
const RN_SKIRT = ${full ? '2.5' : '1.8'};
const RN_LOOKS = array<vec3f, ${HEADS.length}>(${HEADS.map((h) => `vec3f(${h.map(fl).join(', ')})`).join(', ')});
struct RnH {
  @builtin(position) pos: vec4f,
  @location(0) o: vec2f,
  @location(1) @interpolate(flat) col: vec4f,   // head radiance, radius in metres
  @location(2) @interpolate(flat) halo: vec4f,  // halo colour, radius in metres
  @location(3) @interpolate(flat) at: vec4f,    // centre in view space, spread radius
  @location(4) @interpolate(flat) spread: vec4f,
};
fn rnBehind(px: vec2f) -> f32 {
  let q = clamp(vec2i(px), vec2i(0), vec2i(shU.size.xy) - 1);
  let z = textureLoad(rnDep, q, 0);
  return select(rnDepth(z), 1e6, z >= 0.99999);
}

@vertex fn rnVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RnH {
  var o: RnH; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let id = RN_HEAD + ii * 4u;
  let C = rnL[id + 2u];
  if (C.z <= 0.0) { return o; }
  let A = rnL[id]; let X = rnL[id + 3u];
  let pk = u32(X.z);
  let P = A.xyz + (vec3f(f32(pk & 255u), f32((pk >> 8u) & 255u), f32(pk >> 16u)) - 128.0) * 0.04;
  let rel = P - shU.eye.xyz; let away = length(rel); let reach = rnL[1].x;
  let v = (shU.view * vec4f(P, 1.0)).xyz; let z = -v.z;
  if (z < 0.5 || away >= reach) { return o; }
  let on = rnLampOn(C, X) * (1.0 - smoothstep(reach * 0.75, reach, length(rel.xz)));
  if (on <= 0.0) { return o; }
  let B = rnL[id + 1u]; let code = u32(C.w); let kind = code % 8u; let lens = (code & 8u) != 0u && rnL[3].w > 0.5;
  var looks = RN_LOOKS; let look = looks[kind];
  let big = kind <= 2u || kind == 7u;

  // Haze widens halos, as in the game's weather.
  let haze = max(max(smoothstep(0.001, 0.006, rEnvFogDensity()), smoothstep(0.05, 0.5, rEnvRain())), smoothstep(0.05, 0.6, rEnvSnow()));
  let wide = clamp(min(A.w, 40.0) * 0.28, 2.5, 7.5);
  var R = mix(min(wide, max(max(wide * 0.45, 1.4), away * 0.03)), wide, haze * 0.6);
  // Sizes in shares of the screen height, so glow looks alike at any resolution and stays visible far off.
  let px = z * shU.eye.w; let scr = px * shU.size.y;
  let r0 = C.z; let r = max(max(min(r0, scr * 0.012), px * 1.25), scr * select(0.002, 0.0028, big));
  // Up close the glow stays close around the head; far off it keeps a few pixels.
  let spread = clamp(r0 * 6.0, scr * select(0.008, 0.015, big), scr * select(0.02, 0.036, big)) * (1.0 + 0.3 * haze);
  let close = mix(0.7, 1.0, smoothstep(8.0, 40.0, away));
  ${full ? '' : 'R = min(R, spread * mix(1.8, 4.0, haze)); // In clear air the halo is faint beyond the glow.'}
  let ext = max(select(R, 0.0, ${low ? 'true' : 'false'}), spread * RN_SKIRT);
  let c = v.xy / z * shU.proj.xy; let m = ext / z * shU.proj.xy;
  if (any(abs(c) > 1.0 + m)) { return o; }

  // Several taps, so a head slips behind an edge instead of blinking. The fixture around the lamp never hides it.
  let sp = (c * vec2f(0.5, -0.5) + 0.5) * shU.size.xy;
  let bias = look.y + z * 0.012; let tap = max(r0 / px, 1.5);
  var vis = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let q = vec2f(cos(a), sin(a)) * tap * sqrt((f32(i) + 0.5) / 8.0);
    vis += smoothstep(z - bias * 1.6, z - bias, rnBehind(sp + q));
  }
  vis /= 8.0;
  if (vis <= 0.001) { return o; }

  let top = max(max(B.r, B.g), max(B.b, 1e-4)); let hue = B.rgb / top;
  let work = max(1.0, min(A.w, 40.0) / 3.0); let ref2 = work * work;
  let gain = on * rnAir(away) * vis;
  let small = saturate(r0 / r);
  let strength = clamp(sqrt(top / ref2), 0.7, 1.3) * look.x;
  // Where the scenery lights the lens itself, the core only stands in once that lens is about a pixel wide.
  let core = select(1.0, 1.0 - smoothstep(1.5, 4.0, r0 / px), lens);
  o.col = vec4f(mix(hue, vec3f(1.0), look.z) * (rnL[2].x * core * strength * pow(small, 1.1) * gain), r);
  // Far halos overlap down a street, so each gives a little less.
  let far = 1.0 / (1.0 + (away / 130.0) * (away / 130.0));
  o.spread = vec4f(hue * (rnL[2].y * strength * gain * far * close * mix(0.45, 1.0, small) * mix(0.6, 1.0, core)), 0.0);
  let glow = mix(0.17 * 0.4, 0.3, haze) * rnL[2].z / (1.0 + (away / 120.0) * (away / 120.0));
  o.halo = vec4f(B.rgb * (glow / ref2 * min(1.0, 1.6 * ref2 / top) * on * vis * 0.3 * close * look.x), R);
  o.at = vec4f(v, spread);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  o.o = q * ext;
  o.pos = vec4f((v.xy + o.o) * shU.proj.xy, 0.5 * z, z);
  return o;
}

@fragment fn rnFs(i: RnH) -> @location(0) vec4f {
  let m2 = dot(i.o, i.o); let z = -i.at.z;
  let u = m2 / (i.col.w * i.col.w);
  let s2 = m2 / (i.at.w * i.at.w);
  let edge = saturate(1.0 - s2 / (RN_SKIRT * RN_SKIRT));
  // A tight core of glow inside a wider, fainter skirt, like bloom.
  let skirt = (1.0 / (1.0 + s2 * 14.0)) * 0.85 + exp(-s2 * 2.0) * 0.15;
  var c = i.col.rgb * exp(-u * 1.2) + i.spread.rgb * (skirt * edge * edge);
  ${low ? '' : `let R2 = i.halo.w * i.halo.w;
  if (m2 < R2) {
    let len = length(i.at.xyz); let sc = len / z; let tc = len;
    let h = sqrt(R2 - m2); let a = max(tc - h, 0.0); let b = min(tc + h, rnBehind(i.pos.xy) * sc);
    if (b > a) {
      let r = sqrt(m2 + 0.5);
      let I = (atan((b - tc) / r) - atan((a - tc) / r)) / r - (b - a) / (R2 + 0.5);
      let win = 1.0 - m2 / R2;
      let g = i.halo.rgb * (max(I, 0.0) * win * win);
      c += g / (shLum(g) * 2.0 + 1.0);
    }
  }`}
  return vec4f(c, 0.0);
}
`;

/** Bulbs of string lights: one small sprite each, two rows per bulb (pos, radius | colour, curve). */
export const bulbWGSL = (L) => common(L) + /* wgsl */`
const RN_CURVES = array<vec2f, ${Object.keys(CURVES).length}>(${Object.values(CURVES).map((c) => `vec2f(${c.map(fl).join(', ')})`).join(', ')});
struct RnB { @builtin(position) pos: vec4f, @location(0) o: vec2f, @location(1) @interpolate(flat) col: vec4f };
@vertex fn rnVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RnB {
  var o: RnB; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let id = ${L.bulbs}u + ii * 2u;
  let A = rnL[id];
  let v = (shU.view * vec4f(A.xyz, 1.0)).xyz; let z = -v.z;
  let reach = min(rnL[1].x, 220.0);
  if (z < 0.5 || z > reach) { return o; }
  let c = v.xy / z * shU.proj.xy;
  if (any(abs(c) > vec2f(1.05))) { return o; }
  let C = rnL[id + 1u];
  var curves = RN_CURVES; let k = curves[u32(C.w) % 8u];
  let n = rnNight();
  let on = select(smoothstep(k.x, k.y, n), n, k.x == 0.0 && k.y == 1.0) * rnTile(u32(C.w) / 8u) * (1.0 - smoothstep(reach * 0.7, reach, z));
  if (on <= 0.0) { return o; }
  let px = z * shU.eye.w; let scr = px * shU.size.y;
  let sp = (c * vec2f(0.5, -0.5) + 0.5) * shU.size.xy;
  let bias = 0.3 + z * 0.01; let tap = max(A.w / px, 1.0);
  var vis = 0.0;
  for (var i = 0; i < 4; i++) {
    let q = vec2f(f32(i & 1) * 2.0 - 1.0, f32(i >> 1) * 2.0 - 1.0) * tap * 0.7;
    let d = textureLoad(rnDep, clamp(vec2i(sp + q), vec2i(0), vec2i(shU.size.xy) - 1), 0);
    vis += select(smoothstep(z - bias * 2.0, z - bias, rnDepth(d)), 1.0, d >= 0.99999);
  }
  if (vis <= 0.0) { return o; }
  // Sizes follow the view height. A bulb smaller than the least size gives up its light in proportion, and
  // distant strings thin out, so they never pile into a band.
  let r0 = A.w * 0.9; let r = max(r0, max(scr * 0.0013, px * 0.6));
  let keep = pow(r0 / r, 1.5) * (1.0 - 0.6 * smoothstep(50.0, 180.0, z));
  // Filament bulbs read warmer than their glass colour.
  o.col = vec4f(C.rgb * sqrt(C.rgb) * (rnL[4].y * on * vis * 0.25 * keep * rnAir(z)), 0.0);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  o.o = q * 3.0;
  o.pos = vec4f((v.xy + o.o * r) * shU.proj.xy, 0.5 * z, z);
  return o;
}
@fragment fn rnFs(i: RnB) -> @location(0) vec4f {
  let u = dot(i.o, i.o);
  let edge = saturate(1.0 - u / 9.0);
  let core = exp(-u * 1.6);
  let glow = 0.14 / (1.0 + u) * edge * edge;
  return vec4f(mix(i.col.rgb, vec3f(max(max(i.col.r, i.col.g), i.col.b)), 0.3 * core) * core + i.col.rgb * glow, 0.0);
}
`;
