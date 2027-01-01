// Shaders of the weather pass, composed from the lanes: r-wet-air, r-wet-land, r-wet-night and r-wet-pool.
import { decl } from '../shade-gpu.js';
import { SCREEN } from '../shade-screen.js';
import { GLINTS } from './r-wet-lamps.js';
import * as air from './r-wet-air.js';
import * as land from './r-wet-land.js';
import * as night from './r-wet-night.js';
import * as pool from './r-wet-pool.js';

const FS = '@fragment fn fs(i: FsIn)';
/** Lanes in order. Each owns four vec4 rows, `rw.u_<lane>[0..3]`, and bindings from 20 + 4 × its index. */
export const LANES = { air, land, night, pool };
export const ROWS = 4, HEAD = 48, LAMP_AT = HEAD + 16 * Object.keys(LANES).length;
export const bindAt = (i) => 20 + 4 * i;

export const U = /* wgsl */`
struct RwU {
  a: vec4f,     // overcast, wet, rain, snow cover
  b: vec4f,     // fog density, fog height, ground, time
  light: vec4f, // sky radiance, flash
  air: vec4f,   // haze radiance, haze share
  zen: vec4f,   // zenith radiance, stand-in sky share
  gnd: vec4f,   // ground radiance, debug
  flash: vec4f, // direction, noise phase
  k: vec4f,     // fill gain, reflection gain, darkening, share of the original light kept
  m: vec4f,     // lean x, lean z, puddle bias, night
  f: vec4f,     // fog onset, mist density, mist height, share of relighting
  x: vec4f,     // night, thick fog, lamp count, lamp gain
  y: vec4f,     // leaf gain in rain, leaf colour kept, darkening at night, fog onset start
  u_air: array<vec4f, 4>,
  u_land: array<vec4f, 4>,
  u_night: array<vec4f, 4>,
  u_pool: array<vec4f, 4>,
  lamp: array<vec4f, ${GLINTS * 2}>, // position and strength, colour
};
`;

/** What a surface is. */
const KIND = /* wgsl */`
fn rwFam(a: vec4f) -> u32 { return u32(round(a.w * 255.0)) - 1u; }
fn rwMover(f: u32) -> bool { return f == 6u || f == 7u || (f >= 80u && f <= 95u); }
fn rwLeaf(f: u32) -> bool { return f == 3u || (f >= 128u && f <= 143u); }
fn rwPaved(f: u32) -> bool { return (f >= 16u && f <= 19u) || f == 174u || f == 175u; }
fn rwGlass(f: u32, g: UGbuf) -> bool { return f == 4u || (f >= 32u && f <= 35u) || (f >= 97u && f <= 99u) || (f == 1u && g.metal > 0.5); }
fn rwGreen(c: vec3f) -> f32 { let g = 1.0 / max(c.g, 0.004); return smoothstep(0.0, 0.2, (c.g - c.r) * g) * smoothstep(0.15, 0.45, (c.g - c.b) * g); }
fn rwHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

const light = (gi) => gi ? /* wgsl */`
/** x sky visibility toward n, y toward up. */
fn rwSeen(p: vec3f, n: vec3f) -> vec2f {
  if (!giLive()) { return vec2f(0.45 + 0.35 * n.y, 0.8); }
  giLocate(p, n, false);
  let a = giRead(n, 0.25).a;
  let u = select(giOne(vec3f(0.0, 1.0, 0.0)).a, a, n.y > 0.95);
  return vec2f(a, u);
}
fn rwToward(p: vec3f, R: vec3f) -> f32 { return giSkyToward(p, R); }
` : /* wgsl */`
fn rwSeen(p: vec3f, n: vec3f) -> vec2f { return vec2f(0.45 + 0.35 * n.y, 0.8); }
fn rwToward(p: vec3f, R: vec3f) -> f32 { return 0.6; }
`;

const IN = /* wgsl */`
struct RwS { col: vec3f, spec: f32, rough: f32, n: vec3f, seen: f32 };
/** One pixel. p world position, V toward the eye, d view depth, seen sky visibility (toward n, up), cv rwCover,
 *  climb metres over ground, open share of rain arriving, nz broad and fine noise, skyL and irr overcast light. */
struct RwIn { px: vec2i, d: f32, p: vec3f, V: vec3f, n: vec3f, alb: vec3f, src: vec3f, g: UGbuf, f: u32,
  leaf: bool, glass: bool, paved: bool, turf: f32, seen: vec2f, cv: vec4f, climb: f32, open: f32,
  nz: vec4f, fine: f32, skyL: vec3f, irr: vec3f };
/** wet 0..1, porous 0..1, hard 0..1, pools 0..1 where water may stand, soak gain on colour when soaked, green 0..1 foliage response. */
struct RwLand { wet: f32, porous: f32, hard: f32, pools: f32, soak: f32, green: f32 };
`;

const SURF = /* wgsl */`
fn rwSurface(px: vec2i, d: f32, vp: vec3f, src: vec3f) -> RwS {
  var o = RwS(src, 0.0, 1.0, vec3f(0.0, 1.0, 0.0), 1.0);
  let ga = textureLoad(g0, px, 0);
  if (ga.w <= 0.0) { return o; }
  let g = uGbuf(ga, textureLoad(g1, px, 0), vec4f(0.0)); let f = g.family;
  if (rwMover(f) || f == 100u) { return o; }
  var s: RwIn;
  s.px = px; s.d = d; s.src = src; s.g = g; s.f = f; s.n = g.n; s.alb = g.albedo;
  s.p = toW(vp); s.V = normalize(shU.eye.xyz - s.p);
  s.leaf = rwLeaf(f); s.glass = rwGlass(f, g); s.paved = rwPaved(f);
  s.seen = rwSeen(s.p + s.n * 0.3, s.n); o.seen = s.seen.y;
  s.cv = rwCover(s.p + vec3f(s.n.x, 0.0, s.n.z) * 0.8);
  s.climb = mix(s.p.y - rw.b.z, s.p.y - max(s.cv.y, -1000.0), s.cv.w);
  s.turf = select(rwTurf(f, s.alb, s.n), 0.0, s.glass);
  s.skyL = rw.light.rgb * rw.k.x;
  s.irr = rwIrr(s);
  o.col = rwLight(s);
  if (rw.a.y > 0.0 && !s.glass) {
    s.open = s.cv.x * select(mix(smoothstep(0.05, 0.3, s.seen.y), 1.0, s.cv.w), 1.0, s.leaf);
    let foot = d * shU.eye.w;
    s.nz = textureSampleLevel(noiseT, rep, s.p.xz * 0.05, max(log2(foot * 256.0 * 0.045), 0.0));
    s.fine = textureSampleLevel(noiseT, rep, (s.p.xz + s.p.y * 0.7) * 0.31, max(log2(foot * 256.0 * 0.31), 0.0)).g;
    let l = rwLand(s); let glow = rwGlow(s);
    o.col = rwSoakCol(s, l, o.col, glow);
    o = rwNightEnd(s, l, rwLandEnd(s, l, rwPool(s, l, glow, o)));
  }
  return o;
}
`;

/** `extra[i]` is the WGSL declaring lane i's own bindings. */
export function shaders(ctx, gi, cov, steps, extra = []) {
  const all = Object.values(LANES), cat = (k) => all.map((l) => l[k] ?? '').join('\n');
  const head = (list) => ctx.COMMON + ctx.GBUF_WGSL + U + decl(['u:shU:ShU', 'u:rw:RwU', 'd:depthT', ...list]) + SCREEN + KIND + cov.wgsl + extra.join('\n') + cat('COMMON');
  const G = (gi ? gi.wgsl : '') + light(!!gi);
  const world = G + IN + cat('SURF') + SURF;
  const full = head(['t:colT', 't:g0', 't:g1', 't:noiseT', 's:rep']);

  // Half resolution: the change each surface takes, what it mirrors, and the relit image rays look into.
  const surf = full + world + /* wgsl */`
struct RwOut { @location(0) c: vec4f, @location(1) s: vec4f, @location(2) k: vec4f };
${FS} -> RwOut {
  let px = min(vec2i(i.pos.xy) * 2, vec2i(shU.size.xy) - 1); let raw = textureLoad(depthT, px, 0);
  let src = max(textureLoad(colT, px, 0).rgb, vec3f(0.0));
  if (raw >= 1.0) { return RwOut(vec4f(mix(src, rwDome(normalize(dirW(vpos(uvOf(px), 1.0)))), rw.zen.w), 6000.0), vec4f(0.0), vec4f(1.0, 1.0, 1.0, -1.0)); }
  let d = linZ(raw);
  let s = rwSurface(px, d, vpos(uvOf(px), d), src);
  return RwOut(vec4f(s.col, d), vec4f(s.n.x, s.n.z, s.rough, s.spec), vec4f(min((s.col + 0.002) / (src + 0.002), vec3f(40.0)), d));
}`;
  const trace = head(['t:srcT', 't:specT', 's:lin']) + G + pool.trace(steps);
  const blur = head(['t:trT', 't:specT']) + night.GLINT + pool.BLUR;

  // Dry weather: one pass.
  const dry = full + world + air.FOG + /* wgsl */`${FS} -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let raw = textureLoad(depthT, px, 0); let src4 = textureLoad(colT, px, 0);
  let src = max(src4.rgb, vec3f(0.0));
  if (raw >= 1.0) { return vec4f(rwSky(src, i.uv), src4.a); }
  let d = linZ(raw); let vp = vpos(i.uv, d);
  let s = rwSurface(px, d, vp, src);
  if (rw.gnd.w > 0.5) {
    let p = toW(vp);
    if (rw.gnd.w < 1.5) { return vec4f(vec3f(s.seen) * 0.3, 1.0); }
    if (rw.gnd.w < 2.5) { let cv = rwCover(p + vec3f(0.0, 0.1, 0.0)); return vec4f(vec3f(cv.x, cv.w * 0.5, saturate((p.y - cv.y) / 10.0)) * 0.3, 1.0); }
    if (rw.gnd.w < 3.5) { return vec4f(vec3f(s.spec * 3.0, s.rough, 0.0) * 0.3, 1.0); }
    let b = textureLoad(g1, px, 0).rgb; return vec4f(b * b * 0.5, 1.0);
  }
  return vec4f(rwFog(s.col, vp), src4.a);
}`;

  // Wet weather: the half-resolution result laid over the full image.
  const comp = head(['t:colT', 't:noiseT', 's:rep', 't:kT', 't:specT', 't:trT']) + air.FOG + pool.COMP + /* wgsl */`
${FS} -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let raw = textureLoad(depthT, px, 0); let src4 = textureLoad(colT, px, 0);
  let src = max(src4.rgb, vec3f(0.0));
  if (raw >= 1.0) { return vec4f(rwSky(src, i.uv), src4.a); }
  let d = linZ(raw);
  return vec4f(rwFog(rwComp(px, d, src), vpos(i.uv, d)), src4.a);
}`;
  return { surf, trace, blur, comp, dry };
}
