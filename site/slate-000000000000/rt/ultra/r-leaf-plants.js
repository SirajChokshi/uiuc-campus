// Light on shrubs, planter plants, grass blades and lawn. Loads after `trees`.
//
// Takes family 3 surfaces that are unmarked plants (kind 2) or grass (kind 3), marked surfaces of mode 5 (shrub)
// and 6 (grass), and lawn of family 2 (class 1). Marked tree leaves and unmarked crowns and impostors are left alone.
// Plants leave shEval early with their own shadow and ambient lookups. Turf leaves it after the stock shadow lookup.
//
// Own materials (bake/r-leaf-plants.mjs): param as in the leaf interface, s.ao sky visibility, s.metal transmittance
// weight, low byte of s.extra openness. Variation is baked into vertex colour. Mode 6 with radius 0 is mown lawn,
// where s.ao is height along the blade; with a radius it is an ornamental clump.
//
// Cost switches: c-r-leaf-plants-all, -high, -shadow, -lawn. ?plants=sun:1,trans:1 sets constants;
// ?plantstune=1 keeps them live through ctx.shared.plantsTune.

import { cost } from './r-cost.js';
import { NC } from '../shade-csm.js';
import { TURF2, turf2On, turf2Turf, turf2Seat, seatReady } from './wturf2.js';
import { CROP, MARK, markCrops, cropWGSL, soilWGSL, SOIL_HOOK } from './wcrop.js';
import { CROP2, crop2WGSL } from './wcrop2.js';
import { CROP3, cropFit } from './wcrop3.js';
import { GLOW, glowOn, glowTurf } from './xglow.js';

const K = {
  sun: 0.85,      // direct light on plants
  trans: 0.8,     // transmittance relative to reflectance
  ext: 2.8,       // extinction across one plant radius
  deep: 0.4,      // least sky inside a shrub
  fill: 0.6,      // sky through the leaves from behind
  lift: 1.6,      // opening of deep shade under crowns and by walls
  sheen: 1.0,
  vary: 1.0,      // drift of colour on plants whose vertices carry none
  lawnSun: 0.62,  // direct light on lawn
  lawnSky: 0.8,
  lawnSat: 0.92,  // saturation kept in the light off lawn and blades
  lawnWarm: 0.42, // share of the gap between red and green closed
  lawnLift: 0.2,  // opening of deep shade on lawn
  lawnVeil: 0.4,  // sky sheen on lawn seen at a grazing angle
  patch: 1.0,     // patches and clumps across the lawn
  lawnGloss: 0.5, // a fraction of the stock sheen
  blade: 0.35,    // root to tip shading of lawn blades
  mottle: 0.24,   // swing of brightness across clumps
  dry: 0.7,       // strength of the yellower, drier patches
  even: 0.6,      // share of per-blade contrast taken out
  calm: 0.6,      // share of contact shadowing kept on blades
  dbg: 0,
};
const KEYS = Object.keys({ ...K, ...CROP, ...CROP2, ...CROP3, ...TURF2, ...GLOW });
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

const ownShadow = /* wgsl */`
fn leafPlHolds(c: i32, p: vec3f) -> bool {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2];
  let e = abs(vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) - 0.5); let z = dot(C.xyz, p) + C.w;
  return max(e.x, e.y) < 0.496 && z > 0.0 && z < shU.csm[c * 4 + 3].w;
}
fn leafPlKernel(c: i32, pos: vec3f, depth: f32, four: bool) -> f32 {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let texel = D.z;
  let p = pos - C.xyz * (texel * 1.2 + 0.1);
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); let z = (dot(C.xyz, p) + C.w) / D.w;
  if (!four) { return textureSampleCompareLevel(shCsm, shCmp, st, c, z); }
  let q = clamp(depth * shU.eye.w * 0.6, max(texel * 2.0, min(0.03, texel * 4.0)), texel * 3.5) * vec2f(length(A.xyz), length(B.xyz));
  let o = vec2f(0.66, -0.27) * q; let o2 = vec2f(0.27, 0.66) * q;
  return (textureSampleCompareLevel(shCsm, shCmp, st + o, c, z) + textureSampleCompareLevel(shCsm, shCmp, st - o, c, z)
    + textureSampleCompareLevel(shCsm, shCmp, st + o2, c, z) + textureSampleCompareLevel(shCsm, shCmp, st - o2, c, z)) * 0.25;
}
fn leafPlShadow(pos: vec3f, depth: f32, four: bool) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  var c = shCascade(depth);
  while (c < ${NC} && !leafPlHolds(c, pos)) { c++; }
  if (c >= ${NC}) { return 1.0; }
  let head = shU.csm[c * 4 + 3];
  let blend = smoothstep(head.y, head.x, depth);
  let s = leafPlKernel(c, pos, depth, four);
  if (blend <= 0.0) { return s; }
  if (c == ${NC - 1}) { return mix(s, 1.0, blend); }
  if (!four || !leafPlHolds(c + 1, pos)) { return s; }
  return mix(s, leafPlKernel(c + 1, pos, depth, true), blend);
}
`;
const shadeShadow = `fn leafPlShadow(pos: vec3f, depth: f32, four: bool) -> f32 { if (four) { return shadeLeaf(pos, depth); } return shadeLeafQuick(pos, depth); }\n`;
const sharedShadow = `fn leafPlShadow(pos: vec3f, depth: f32, four: bool) -> f32 { if (four) { return shShadow(pos, shU.sun.xyz, depth, vec2f(0.0), true); } return shVis(pos + shU.sun.xyz * 0.1, depth); }\n`;

/** Irradiance lookups for leaves and for lawn. */
function ambient(gi, code) {
  let c = 'fn leafPlBase(p: vec3f, n: vec3f, alb: vec3f) -> vec3f { return max(shAmbient(p, n, shIrr(n), alb, 1.0, false).irr, vec3f(0.0)); }\n';
  if (!gi) return c + `fn leafPlAmb(p: vec3f, n: vec3f, alb: vec3f, quick: bool) -> vec3f { return leafPlBase(p, n, alb); }
fn leafPlGround(p: vec3f, n: vec3f, g: vec3f, alb: vec3f, quick: bool) -> vec3f { return leafPlBase(p, n, alb); }\n`;
  const fns = gi.functions ?? {};
  const has = (n) => (Array.isArray(fns) ? fns.includes(n) : !!fns[n]) && new RegExp(`fn ${n}\\(`).test(code);
  const live = /fn giLive\(\) -> bool/.test(code) ? 'giLive()' : 'true';
  const full = has('giLeafLight') ? 'giLeafLight(p, n).rgb' : has('giAmbientCube') ? 'giAmbientCube(p, n).rgb' : 'giIrradiance(p, n)';
  const quick = has('giLeafQuick') ? 'giLeafQuick(p, n).rgb' : full;
  const ground = has('giSurface') ? 'giSurface(p, n, g)' : 'giIrradiance(p, n)';
  return c + `fn leafPlAmb(p: vec3f, n: vec3f, alb: vec3f, quick: bool) -> vec3f {
  if (!(${live})) { return leafPlBase(p, n, alb); }
  if (quick) { return max(${quick}, vec3f(0.0)); }
  return max(${full}, vec3f(0.0));
}
fn leafPlGround(p: vec3f, n: vec3f, g: vec3f, alb: vec3f, quick: bool) -> vec3f {
  if (!(${live})) { return leafPlBase(p, n, alb); }
  if (quick) { return max(giIrradiance(p, n), vec3f(0.0)); }
  return max(${ground}, vec3f(0.0));
}\n`;
}

const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

const wgsl = (K_, on, low, mean) => /* wgsl */`
var<private> leafPlShare: f32;
fn leafPlHigh() -> bool { return ${low ? 'false' : on('high')}; }
fn leafPlOwn(s: Surf) -> bool { return ((s.param >> 20u) & 15u) == 10u; }
/** 0 not ours, 1 shrub, 2 ornamental clump, 3 lawn blades. */
fn leafPlKind(s: Surf, kind: u32) -> u32 {
  if (leafPlOwn(s)) {
    let mode = (s.param >> 8u) & 15u;
    if (mode == 5u) { return 1u; }
    if (mode == 6u) { return select(2u, 3u, (s.param >> 24u) == 0u); }
    return 0u;
  }
  return select(select(0u, 3u, kind == 3u), 1u, kind == 2u);
}
/** Slow drift in -1..1, fixed in the world. */
fn leafPlDrift(p: vec2f) -> f32 { return sin(p.x + 1.6 * sin(p.y * 0.71 + 1.3)) * 0.55 + sin(p.y * 1.23 - p.x * 0.37 + 1.4 * sin(p.x * 0.53 + 4.1)) * 0.45; }
fn leafPlHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn leafPlNoise(p: vec2f) -> f32 {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return mix(mix(leafPlHash(i), leafPlHash(i + vec2f(1.0, 0.0)), t.x), mix(leafPlHash(i + vec2f(0.0, 1.0)), leafPlHash(i + vec2f(1.0)), t.x), t.y);
}
fn leafPlDone(D: vec3f, I: vec3f) -> vec3f { leafPlShare = D.g / max(D.g + I.g, 1e-5); return D + I; }
/** Small plants in tree pits and under crowns gather more stray light than the coarse volume holds. */
fn leafPlOpen(E: vec3f, k: f32) -> vec3f {
  let l = shLum(E); let w = 1.0 / (1.0 + l * l * 8.0);
  return mix(E, vec3f(l), 0.3 * w) * (1.0 + k * ${K_('lift')} * w);
}

fn leafPlShrub(s: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, clump: bool) -> vec3f {
  let own = leafPlOwn(s); let high = leafPlHigh();
  let L = shU.sun.xyz;
  var alb = max(s.albedo, vec3f(0.0));
  let green = shGreen(alb);
  var sky: f32; var thin: f32; var tk = 1.0; var gloss = 0.45; var radius = 0.35;
  if (own) {
    sky = saturate(s.ao); thin = f32(s.extra & 255u) / 255.0;
    tk = f32((s.param >> 12u) & 15u) * 0.1 * saturate(s.metal);
    gloss = f32((s.param >> 16u) & 15u) / 15.0;
    radius = clamp(f32(s.param >> 24u) * 0.1, 0.15, 1.2);
  } else {
    // The detail layer (kind given) keeps occlusion within 0.6..1 and half again the reflectance.
    let modelled = (s.param & 255u) == 2u;
    sky = select(saturate((s.ao - 0.2) * 1.25), saturate((s.ao - 0.58) * 2.4), modelled);
    thin = sky;
    let l0 = max(shLum(alb), 1e-3);
    alb *= mix(1.0, clamp(sqrt(0.11 / l0), 0.7, 1.25), green);
    alb = mix(vec3f(shLum(alb)), alb, mix(0.85, 1.0, green));
    if (high) { let w = leafPlDrift(s.pos.xz * 1.1 + s.pos.y) * green * ${K_('vary')}; alb *= vec3f(1.0 + 0.14 * w, 1.0 + 0.05 * w, 1.0 - 0.1 * w); }
  }
  // Petals pass their own colour, leaves a yellower green.
  let T = alb * mix(vec3f(1.0), vec3f(1.3, 1.12, 0.55), green) * (${K_('trans')} * tk);

  // Path out of the plant toward the sun, in radii.
  let o = n * (0.4 + 0.55 * thin); let b = dot(o, L);
  let path = max(sqrt(max(b * b - dot(o, o) + 1.0, 0.0)) - b, 0.0);
  let pass_ = exp(-path * ${K_('ext')} * (1.2 - 0.5 * thin) * select(1.0, 0.6, clump));
  // One lookup partway out, so that the plant's own caster does not shade it twice. In shade a second, outside
  // the plant, finds sun that crosses it.
  let fine = high && ${on('shadow')} && dist < 40.0;
  // Both extra lookups ease out over the last metres.
  let ease = 1.0 - smoothstep(32.0, 40.0, dist);
  let at = s.pos + L * (0.1 + path * radius * 0.5);
  var vis = leafPlShadow(at, depth, fine);
  if (fine && ease < 1.0) { vis = mix(leafPlShadow(at, depth, false), vis, ease); }
  var outer = vis;
  if (fine && vis < 0.98) { outer = mix(vis, max(vis, leafPlShadow(s.pos + L * (path * radius + 0.3), depth, false)), ease); }

  var D = vec3f(0.0);
  if (outer > 0.0) {
    let cvl = clamp(dot(V, L), -1.0, 1.0);
    let same = 0.5 + 0.4 * cvl;                       // share of leaves seen on their lit side
    let nl = dot(n, L);
    let body = 0.25 + 0.6 * saturate(nl * 0.6 + 0.4);
    let back = saturate(-cvl);
    let direct = mix(1.0, pass_, 0.85) * (0.55 + 0.6 * sky);
    let refl = alb * (same * body * direct * 1.25 * vis);
    let thru = T * ((1.0 - same) * (0.45 + 0.9 * back * back) * mix(0.25, 1.0, pass_) * (0.6 + 0.6 * thin) * outer);
    let multi = (alb + T) * (alb + T) * ((0.5 * pass_ + 0.1) * outer);
    // Broad sheen of the cuticle, on the body's normal so that it does not sparkle.
    let nh = saturate(dot(n, normalize(L + V)));
    let nh2 = nh * nh; let nh4 = nh2 * nh2;
    D = ((refl + thru + multi) / SH_PI + nh4 * nh4 * (0.012 * gloss * sky * direct * vis * ${K_('sheen')})) * shU.light.rgb * ${K_('sun')};
  }

  let na = normalize(n + vec3f(0.0, 0.6, 0.0));
  let E = leafPlOpen(leafPlAmb(s.pos + vec3f(0.0, 0.3, 0.0), na, alb, !high || dist > 40.0), 0.9);
  let occ = mix(${K_('deep')}, 1.1, sky);
  let under = saturate(0.7 - n.y * 0.6);
  let u = 1.0 - saturate(dot(n, V));
  let I = E * (alb * occ + T * (occ * (0.5 + 0.5 * under) * ${K_('fill')}) + (0.02 + 0.05 * u * u) * gloss * sky * sky * ${K_('sheen')}) / SH_PI;
  if (${K_('dbg')} > 0.5) { return select(vec3f(sky * 0.3), E * 0.1, ${K_('dbg')} > 1.5); }
  return leafPlDone(D, I);
}

/** Lawn and the blades on it share one response, so blades vanish into the lawn with distance. */
fn leafPlTurf(s: Surf, n0: vec3f, V: vec3f, dist: f32, depth: f32, blade: bool, vis: f32) -> vec3f {
  let up = vec3f(0.0, 1.0, 0.0); let L = shU.sun.xyz; let high = leafPlHigh();
  var alb = max(s.albedo, vec3f(0.0));
  let foot = depth * shU.eye.w;
  ${mean ? `if (blade && !leafPlOwn(s)) {
    // Blades thinner than a few pixels shimmer; draw their colours together, keeping broad differences.
    let mean = ${v3(mean)}; let d = alb - mean;
    alb = mean + clamp(d, -mean * 0.5, mean * 0.6) * (1.0 - ${K_('even')} * mix(0.6, 1.0, smoothstep(0.004, 0.015, foot)));
  }` : ''}
  let green = max(shGreen(alb), select(0.0, 0.5, blade));
  // Close the gap between red and green toward the olive of real turf, as the stock lawn does.
  let gap = max(alb.g - alb.r, 0.0);
  alb.r += mix(gap, min(max(alb.g - alb.b, 0.0) * 0.55, gap * 1.6), 0.5) * ${K_('lawnWarm')} * green;
  var n = up; var geo = up; var kd = 1.0; var ki = 1.0;
  if (blade) {
    let h = select(saturate((s.ao - 0.85) * 6.67), saturate(s.ao), leafPlOwn(s));
    let k = ${K_('blade')} * (1.0 - smoothstep(0.005, 0.016, foot));
    kd = 1.0 + (h - 0.6) * k; ki = 1.0 + (h - 0.6) * k * 0.6;
  } else {
    n = normalize(mix(up, n0, 0.6)); geo = select(n0, shGeo, shHasGeo);
    ki = mix(1.0, saturate(s.ao), 0.8);
  }
  // Patches of lusher and drier turf, and softer clumps a hand or two across. Both fade before they reach pixel size.
  let broad = leafPlNoise(s.pos.xz * 0.45) - 0.5;
  var clumpK = 0.0;
  if (high) {
    let fadeK = 1.0 - smoothstep(0.02, 0.08, foot);
    if (fadeK > 0.0) {
      let q = vec2f(s.pos.x * 0.8 - s.pos.z * 0.6, s.pos.x * 0.6 + s.pos.z * 0.8);
      clumpK = ((leafPlNoise(q * 2.2) - 0.5) + (leafPlNoise(q.yx * 5.3 + 7.0) - 0.5) * 0.6 * (1.0 - smoothstep(0.01, 0.035, foot))) * fadeK;
    }
  }
  // Kept gentle and centred on the usual share of dry turf, so a mown lawn reads even and keeps its colour.
  let dry = 0.2 + (smoothstep(0.05, 0.4, broad + clumpK * 0.4) - 0.2) * ${K_('dry')};
  let patchy = mix(vec3f(0.97, 1.04, 0.95), vec3f(1.22, 1.06, 0.95), dry) * (1.0 + ${K_('mottle')} * clumpK - 0.15 * broad);
  alb *= mix(vec3f(1.0), patchy, green * ${K_('patch')});
  let turfSat = mix(1.0, ${K_('lawnSat')}, green);
  let nl = saturate(dot(n, L));
  var D = vec3f(0.0);
  if (nl > 0.0) {
    if (vis > 0.0) {
      let d = -V.xz; let az = dot(d, normalize(L.xz + vec2f(1e-5, 0.0))) / max(length(d), 0.05);
      let fw = saturate(az); let f3 = fw * fw * fw;
      // Glow through the blades toward the sun, a brighter look with the sun behind, less far off.
      let dirK = mix(vec3f(1.0), vec3f(1.25, 1.1, 0.55) * (f3 * 0.3) + (0.95 + 0.18 * saturate(-az)), green);
      let far = 1.0 - 0.18 * smoothstep(8.0, 60.0, dist) * green;
      // Broad sheen of waxy blades seen against the sun.
      let vh = saturate(dot(V, normalize(L + V))); let w = 1.0 - vh; let w2 = w * w;
      let gloss = (0.02 + 0.98 * w2 * w2 * w) * ${K_('lawnGloss')} / max(saturate(V.y) + nl, 0.4);
      let lit = shU.light.rgb * alb * dirK;
      D = (mix(vec3f(shLum(lit)), lit, turfSat) * (kd * far * mix(0.95, ${K_('lawnSun')}, green)) + shU.light.rgb * gloss) * (nl * vis / SH_PI);
    }
  }
  let E = leafPlOpen(leafPlGround(s.pos, n, geo, alb, !high), ${K_('lawnLift')});
  let u = 1.0 - saturate(V.y);
  let sky = E * alb;
  // Blades hide and colour most of the sky they mirror; untinted, it greys the lawn.
  let veil = E * mix(vec3f(1.0), alb / max(shLum(alb), 1e-3), 0.5 * green) * ((0.02 + 0.06 * u * u * u) * mix(1.0, ${K_('lawnVeil')}, green));
  let I = (mix(vec3f(shLum(sky)), sky, turfSat) * (ki * ${K_('lawnSky')}) + veil) / SH_PI;
  return leafPlDone(D, I);
}
`;

async function sourceOf(file) {
  try { const r = await fetch(new URL(file, import.meta.url)); return r.ok ? await r.text() : ''; } catch { return ''; }
}

export default async (ctx) => {
  const crops = ctx.Q.get('wcrop') === '0' ? null : markCrops(ctx.app);
  const fit = crops ? cropFit(ctx.app, ctx.Q) : {};
  const k = { ...K, ...CROP, ...CROP2, ...CROP3, ...TURF2, ...GLOW, ...fit };
  for (const kv of (ctx.Q.get('plants') ?? '').split(',')) { const [a, b] = kv.split(':'); if (a in k && b !== undefined) k[a] = +b; }
  const C = cost(ctx, ['shadow', 'lawn']);
  let bindings, K_ = (n) => f(k[n]);
  if (ctx.Q.has('plantstune')) {
    const buf = ctx.device.createBuffer({ size: Math.ceil(KEYS.length / 4) * 16, usage: 0x48 }), u = new Float32Array(buf.size / 4);
    const set = (o) => { Object.assign(k, o); KEYS.forEach((n, i) => (u[i] = k[n])); ctx.device.queue.writeBuffer(buf, 0, u); };
    set({}); ctx.shared.plantsTune = set;
    bindings = [[`var<uniform> leafPlU: array<vec4f, ${buf.size / 16}>`, { buffer: {} }, buf]];
    K_ = (n) => { const i = KEYS.indexOf(n); return `leafPlU[${i >> 2}][${i & 3}]`; };
  }
  const filter = ctx.Q.has('plugins') && !/r-shadow/.test(ctx.Q.get('plugins')) ? '' : await sourceOf('./r-shadow-filter.js');
  const shade = /fn shadeLeaf\(/.test(filter) && /fn shadeLeafQuick\(/.test(filter);
  const state = { path: 'none', shadow: 'own', turf: false };
  // The detail layer gives its blades 2.6 times the mean lawn colour; tints bring them back to that mean.
  let mean = null;
  for (const L of ctx.app.layers ?? []) for (const m of L.materials ?? []) if (m.name === 'detail.blade' && m.color) mean = m.color.slice(0, 3).map((v) => v / 2.6);
  const plain = wgsl(K_, C.on, C.low, mean); let base = mean && turf2On(ctx.Q) ? turf2Turf(plain, K_) : plain; const soil = !!crops?.soil; let ground = soil ? soilWGSL(K_, C.on('all'), crops.reach) : '';
  const seat = base !== plain && await seatReady(ctx.app);
  if (glowOn(ctx.Q)) base = glowTurf(base, K_);
  let lit = crops && (ctx.Q.get('wcrop2') === '0' ? cropWGSL(base, K_) : crop2WGSL(cropWGSL(base, K_), K_, MARK));
  return C.wrap({
    bindings, scenery: true,
    wgsl: crops ? lit + ground : base,
    ...(soil && { hooks: { surface: SOIL_HOOK } }),
    patch(code) {
      const site = /let kind = shLeafKind\(s\);/, head = /var blades = false;/;
      const inner = /fn shLeaves(Base|Was)?\(([^)]*)\) -> vec3f \{/;
      if (!site.test(code) && !inner.test(code)) return code;
      // A shadow hook of another plugin (dappled light) must reach plants too.
      const hooked = code.includes('fn shShadowBase(') || !/fn shCascade\(/.test(code);
      const useShade = !hooked && shade && ctx.shared.rShadow;
      state.shadow = hooked ? 'shared' : useShade ? 'shade' : 'own';
      const all = C.on('all');
      code += '\n' + (hooked ? sharedShadow : useShade ? shadeShadow : ownShadow) + ambient(ctx.shared.gi, code);
      if (!site.test(code)) {
        // Another plugin reshaped shEval: take plants at the top of the leaf response instead.
        state.path = 'inner';
        return code.replace(inner, (m, b) => `${m}
  { let leafPl = leafPlKind(s, kind); if ((leafPl == 1u || leafPl == 2u) && ${all}) { ${b === 'Base' ? 'uLeafVis = 1.0; ' : ''}return leafPlShrub(s, n, V, dist, depth, leafPl == 2u); } }`);
      }
      state.path = 'direct';
      // Ahead of the trees' branch, so that modes 5 and 6 never reach it.
      code = code.replace(site, (m) => `${m}
    let leafPl = leafPlKind(s, kind);
    if (leafPl == 1u || leafPl == 2u) {
      if (${all}) { let lc = leafPlShrub(s, n, V, dist, depth, leafPl == 2u); return ShOut(shAir(lc + s.emis, rel, dist, tr), shMatte(SH_LEAF, leafPlShare * 0.8)); }
    }`);
      // Turf leaves the stock path after its shadow lookup, so that it keeps whatever shadows other plugins put there.
      const decl = 'var dd = vec3f(0.0); var ds = vec3f(0.0); var E = vec3f(0.0);', lit = 'E = shU.light.rgb * (nl * vis);', fam6 = '  // Families 6';
      if (head.test(code) && [decl, lit, fam6].every((x) => code.includes(x))) {
        state.turf = true;
        code = code.replace(decl, (m) => `let leafPlT = (blades || (s.family == 2u && (s.param & 255u) == 1u && ${C.on('lawn')})) && ${all};
  var leafPlVis = 0.0;
  ${m}`).replace(lit, (m) => `leafPlVis = vis; ${m}`)
          .replace(fam6, (m) => `  if (leafPlT) { let lc = leafPlTurf(s, n, V, dist, depth, blades, leafPlVis); return ShOut(shAir(lc + s.emis, rel, dist, tr), shMatte(SH_TURF, leafPlShare * select(1.0, ${K_('calm')}, blades))); }
${m}`);
        if (seat) code = turf2Seat(code);
      }
      return code;
    },
    stats: () => ({ ...state, low: !C.is('high'), ...(crops && { crops: crops.count, fit }) }),
  });
};
