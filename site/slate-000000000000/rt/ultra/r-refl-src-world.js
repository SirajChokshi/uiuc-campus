// r-refl-src-world: a pre-lit grid of elevations over any district, baked by bake/drefl-gen.mjs (layout in r-refl-src-grid.js).
// A lookup walks the cells along the ray and taps the elevation each occupied cell holds for that direction and
// the cards of the trees standing there.
// The tiles nearest the eye stay resident. Outside them reflCover is 0 and lookups return sky over lit ground.
// While shU.sun, shU.light and shU.amb hold the baked light the atlas is read as it is. Otherwise each tap is relit
// from the relight map, with shadows traced through the grid and windows lit after dark.
// ?refldebug=1 shows every surface as a full mirror, 2 the grid seen straight from the eye, 3 distance, 4 reflFast.
// tune({ gain, debug, night }) changes them live. night: 0..1 strength of lit windows, or -1 to follow r-env or the sky's level.

import { canEncode } from '../load-tex.js';
import { SHADE, shadeWGSL, shadeField, SHADE_WORDS } from './wenv2-shade.js';
import { leanReady, leanWGSL, isOld } from './wlean-relit.js';
import { chunks, reachOf, work, rangeOf, wrap } from './plug.js';
import { openEmit, emitLayers, emitWGSL, emitCall, lampsCall, emitStream, spareWords } from './r-refl-src-emit.js';
import { GRID, N, CW, CPX, LOW, MID, TOPQ, TURN, GN, WORDS, AUX, AUXA, KW, KEDGE, CARD, SLOT } from './r-refl-src-grid.js';

const f = (v) => { const s = String(+(+v).toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const MIPS = 4, WIN = 4, DIR = 'ultra/r-refl/';
/** Words per cell and per tile, and how far slabs reach past their cell. Grids of the first revision hold no cards. */
const layout = (M) => (M.grid?.rev >= 2 ? { cw: CW, slot: SLOT + SHADE_WORDS, reach: GRID.reach, cards: true, fresh: !isOld(M) } : { cw: 13, slot: N * N * 13, reach: 0, cards: false });

// Windows lit at random where no emission was baked.
const WINDOWS = `  if (night > 0.0 && glass > 0.1) {
    let w = vec2f((q.x + q.z) / 2.4, q.y / 3.4); let cell = floor(w); let u = fract(w);
    let hsh = fract(sin(dot(cell, vec2f(12.9898, 78.233))) * 43758.5453);
    let pane = step(0.15, u.x) * step(u.x, 0.85) * step(0.25, u.y) * step(u.y, 0.8);
    let lit = mix(pane * step(0.55, hsh), 0.16, saturate(foot / 8.0));
    r += mix(vec3f(1.0, 0.72, 0.42), vec3f(0.85, 0.9, 1.0), step(0.9, hsh)) * (lit * glass * night * c.a * 0.12);
  }`;
const NIGHT = 'select(1.0 - smoothstep(0.03, 0.25, shLum(shU.amb.rgb) / shLum(reflU.a.rgb)), reflU.n.x, reflU.n.x >= 0.0)';

function wgsl({ on, low, debug, skip, mips, M, reach, X }) {
  const { tile: T, cell: C, m: PX, low: LO, foot: FT, cols: NC, chunk: CH, ground: GM } = GRID;
  const STEPS = low ? 8 : 14, { bounds, relight: K } = M, Y = layout(M), MAP = WIN * WIN * Y.slot;
  const sl = Math.hypot(...M.sun), sun0 = M.sun.map((v) => v / sl);
  // Light on open ground, in the units the relighting uses.
  const open0 = M.amb.map((a, i) => a + (M.light[i] / Math.PI) * Math.max(sun0[1], 0) * 0.5);
  const floorAlb = M.floor.map((v, i) => Math.max(v, 0.04) / open0[i]);
  // Mean light on walls, for what stands beyond the reach of a ray.
  const far0 = M.amb.map((a, i) => 0.22 * (a * K.wall.amb + (M.light[i] / Math.PI) * 0.25 * K.wall.sun));
  const farAlb = far0.map((v, i) => v / open0[i]);
  const AC = CH / AUX;
  return /* wgsl */`
// k: gain, debug. w: lowest and highest resident tile. n: night override. l, a: what shU.light and shU.amb hold in the baked state. s: per window slot, 1 + atlas layer of its ground, or 0.
struct ReflU { k: vec4f, w: vec4f, n: vec4f, l: vec4f, a: vec4f, s: array<vec4f, ${(WIN * WIN + 3) >> 2}> };
const REFL_C = ${f(C)};
const REFL_SUN0 = ${v3(sun0)};
const REFL_FLOOR = ${v3(floorAlb)};
var<private> reflWeak: bool;

fn reflSlot(t: vec2i) -> i32 {
  if (any(t < vec2i(reflU.w.xy)) || any(t > vec2i(reflU.w.zw))) { return -1; }
  let q = ((t % ${WIN}) + ${WIN}) % ${WIN};
  return q.y * ${WIN} + q.x;
}
fn reflGroundAt(s: i32) -> f32 { return reflU.s[s >> 2][s & 3]; }
/** Index of the record of world cell c, or -1 where no tile is resident. */
fn reflCell(c: vec2i) -> i32 {
  let s = reflSlot(c >> vec2u(4u));
  if (s < 0) { return -1; }
  if (reflGroundAt(s) < 0.5) { return -1; }
  let l = c & vec2i(${N - 1});
  return s * ${Y.slot} + (l.y * ${N} + l.x) * ${Y.cw};
}
fn reflCover(p: vec3f) -> f32 {
  let s = reflSlot(vec2i(floor(p.xz / ${f(T)})));
  if (s < 0) { return 0.0; }
  if (reflGroundAt(s) < 0.5) { return 0.0; }
  // Fade toward the edge of the data and of what stays resident.
  let e = min(p.xz - vec2f(${f(bounds[0])}, ${f(bounds[1])}), vec2f(${f(bounds[2])}, ${f(bounds[3])}) - p.xz);
  return saturate(min(e.x, e.y) / 24.0) * saturate((${f(reach)} - distance(p.xz, shU.eye.xz)) / 40.0);
}
fn reflByte(w: u32, i: i32) -> f32 { return f32((w >> (u32(i) * 8u)) & 255u); }
/** Depth of the plane at u metres across a slab, blended between columns of one surface. The plane stays inside
 * its cell, so that every ray crossing it passes through that cell and no slit opens. */
fn reflDepth(w: u32, u: f32) -> f32 {
  let d = clamp(unpack4x8unorm(w) * ${f(C + 2 * Y.reach)} - ${f(Y.reach)}, vec4f(0.2), vec4f(${f(C - 0.2)}));
  let q = clamp(u / ${f(C / NC)}, 0.0, ${f(NC - 0.001)}); let i = i32(q);
  let j = clamp(i + select(-1, 1, fract(q) > 0.5), 0, ${NC - 1});
  let k = select(0.0, abs(fract(q) - 0.5), abs(d[j] - d[i]) < 1.5);
  return mix(d[i], d[j], k);
}
fn reflRow(h: f32) -> f32 {
  let y = max(h + ${f(FT)}, 0.0);
  if (y < ${f(LO)}) { return y * ${f(1 / PX)}; }
  return select(${f(MID)} + (y - ${f(GRID.mid)}) * ${f(0.25 / PX)}, ${f(LOW)} + (y - ${f(LO)}) * ${f(0.5 / PX)}, y < ${f(GRID.mid)});
}

/** Premultiplied radiance and coverage at texel uv inside the rectangle org..org+size of a layer. */
fn reflTap(layer: i32, org: vec2f, uv: vec2f, size: vec2f, foot: f32) -> vec4f {
  let l = clamp(log2(max(foot, 1.0)) - ${f(skip)}, 0.0, ${f(mips - 1)});
  let e = min(vec2f(exp2(ceil(l) + ${f(skip)}) * 0.5), size * 0.5);
  let c = textureSampleLevel(reflT, shLin, (org + clamp(uv, e, size - e)) * ${f(1 / CH)}, layer, l);
  return vec4f(c.rgb * reflU.k.rgb, c.a);
}
fn reflSky(R: vec3f, rough: f32) -> vec3f { return max(textureSampleLevel(shEnv, shLin, vec3f(R.x, max(R.y, 0.02), R.z), max(rough * 5.0, reflSoft)).rgb, shU.amb.rgb * 0.5); }
/** What stands in for scenery nowhere known: lit ground under the light of the moment. */
fn reflOpen() -> vec3f { return shU.amb.rgb + shU.light.rgb * (max(shU.sun.y, 0.0) * ${f(0.5 / Math.PI)}); }
fn reflDim() -> vec3f { return REFL_FLOOR * reflOpen(); }

/** Adds the sky, and outside the data blends into sky over lit ground. */
fn reflClose(c: vec4f, dist: f32, cover: f32, v: f32, R: vec3f, rough: f32) -> ReflHit {
  var h = ReflHit(c.rgb, c.a, dist);
  if (cover < 1.0 || c.a < 0.99) {
    let sky = reflSky(R, rough);
    if (c.a < 0.99) { h.rad += sky * (1.0 - c.a); }
    if (cover < 1.0) {
      let o = mix(reflDim(), sky, v);
      if (cover <= 0.0) { return ReflHit(o, 1.0 - v, select(1000.0, 20.0, v < 0.5)); }
      h.rad = mix(o, h.rad, cover); h.cover = mix(1.0 - v, h.cover, cover);
    }
  }
  h.rad = max(h.rad, shU.amb.rgb * 0.08);
  return h;
}

// ---- relighting, run only away from the baked light
fn reflMoved() -> bool {
  let dl = abs(shU.light.rgb - reflU.l.rgb) / reflU.l.rgb; let da = abs(shU.amb.rgb - reflU.a.rgb) / reflU.a.rgb;
  let dm = max(dl, da);
  return max(dm.x, max(dm.y, dm.z)) > 0.03 || dot(shU.sun.xyz, REFL_SUN0) < 0.9995 || reflU.n.x >= 0.0;
}
/** How much of the sun reaches q, from six probes through the heights of the grid. */
${Y.fresh ? leanWGSL() + shadeWGSL() + 'fn reflSunProbes' : 'fn reflSunVis'}(q: vec3f, L: vec3f) -> f32 {
  let ax = abs(L.x) > abs(L.z);
  let d = select(select(3, 2, L.z > 0.0), select(1, 0, L.x > 0.0), ax);
  let side = normalize(vec3f(-L.z, 0.0, L.x) + vec3f(1e-4, 0.0, 0.0));
  var t = 6.0; var v = 1.0;
  for (var i = 0; i < 6; i++) {
    let m = q + L * t + side * (select(-0.12, 0.12, (i & 1) == 1) * t);
    let c = vec2i(floor(m.xz / REFL_C)); let ci = reflCell(c);
    if (ci < 0) { break; }
    let w2 = unpack4x8unorm(reflB[ci + 3 + d * 3]) * ${f(255 * TOPQ)};
    let top = dot(w2, vec4f(0.25));
    let soft = 2.0 + t * 0.25;
    v *= mix(1.0, smoothstep(-soft, soft, m.y - bitcast<f32>(reflB[ci]) - top), 0.75 * saturate(top / 3.0));
    t *= 1.55;
  }
  return v;
}

${X ? emitWGSL(X, { map: MAP + 256, skip, mips, night: NIGHT }) : ''}/** kind: 0..3 the slab's direction, 4 ground, 5 a tree's card. */
fn reflRelight(c: vec4f, layer: i32, at: vec2f, q: vec3f, kind: i32, w0: u32, foot: f32, fast: bool) -> vec3f {
  let mp = reflB[${MAP} + layer]; let j = mp >> 8u;
  let o = vec2f(f32(j & 3u), f32(j >> 2u)) * ${f(AC)} + clamp(at * ${f(1 / AUX)}, vec2f(0.5), vec2f(${f(AC - 0.5)}));
  let x = pow(textureSampleLevel(reflT, shLin, o * ${f(1 / CH)}, i32(mp & 255u), max(0.0, log2(max(foot, ${f(AUX)})) - ${f(2 + skip)})).rgb, vec3f(1.0 / 2.2));
  let L = shU.sun.xyz; let amb = max(x.b * x.b * ${f(AUXA)}, 0.15);
  let a0 = reflU.a.rgb * amb; let l0 = reflU.l.rgb * ${f(1 / Math.PI)};
  let per = shLum(a0) / shLum(l0);   // sun response that equals the ambient
  var n = vec3f(0.0, 1.0, 0.0); var glass = x.g; var resp = ${f(K.ground.sun)};
  var n0 = max(REFL_SUN0.y, 0.0); var n1 = max(L.y, 0.0);
  var share = x.r;
  let y = shLum(c.rgb) / max(c.a * reflU.k.g / ${f(GRID.range)}, 1e-3);
  if (kind == 5) { resp = ${f(K.leaf.sun)}; n0 = 1.0; n1 = 1.0; glass = 0.0; }
  else if (kind < 4) {
    let sg = select(-1.0, 1.0, (kind & 1) == 1); let a = (f32((w0 >> 27u) & 15u) - 8.0) * ${f(TURN)};
    let h2 = vec2f(sg * cos(a), sin(a));
    n = select(vec3f(h2.y, 0.0, h2.x), vec3f(h2.x, 0.0, h2.y), kind < 2);
    if ((w0 >> 31u) == 1u) { resp = ${f(K.leaf.sun)}; n0 = 1.0; n1 = saturate(1.0 + 0.6 * (dot(n, L) - dot(n, REFL_SUN0))); }
    else { resp = ${f(K.wall.sun)} * (1.0 - 0.7 * glass); n0 = max(dot(n, REFL_SUN0), 0.0); n1 = max(dot(n, L), 0.0); }
  } else {
    // Paving varies less than its shadows do, so each texel's brightness sharpens the coarse map.
    glass = 0.0;
    let full = 1.0 - 1.0 / (1.0 + n0 * 1.3 / per);
    let guess = saturate(1.0 - 0.25 * shLum(a0) / max(y, 1e-3));
    share = clamp(mix(share, min(guess, full), 0.8), share - 0.5, share + 0.5);
  }
  share = clamp(share, 0.0, 0.9);
  let r0 = share / (1.0 - share) * per;          // sun response the texel had
  let e0 = a0 + l0 * r0;
  // A quarter of the baked ambient is bounced sunlight.
  let bounce = shU.light.rgb * max(L.y, 0.0) / (reflU.l.rgb * ${f(Math.max(sun0[1], 0.1))});
  let a1 = amb * (0.75 * shU.amb.rgb + 0.25 * reflU.a.rgb * min(bounce, vec3f(2.0)));
  // Near the baked sun its own shadows hold; further off they give way to shadows traced through the grid.
  let away = smoothstep(0.9995, 0.94, dot(L, REFL_SUN0));
  var r1 = r0 * min(n1 / max(n0, 0.1), 2.0);
  if (away > 0.0) {
    var fresh = n1 * resp;
${Y.fresh ? `    // The mean response mixes shaded and lit ground; the shadow field tells them apart.
    if (fresh > 0.01 && shLum(shU.light.rgb) > 0.05 * shLum(a1)) { fresh = n1 * select(resp * ${f(SHADE.wall)}, ${f(SHADE.ground)}, kind == 4) * reflSunVis(q + n * select(3.0, 0.0, kind == 4), L, kind == 4); }
` : `    if (!fast && fresh > 0.01 && shLum(shU.light.rgb) > 0.05 * shLum(a1)) { fresh = mix(fresh, n1 * max(resp, min(resp * 1.4, 1.0)) * reflSunVis(q + n * 2.0, L), select(0.8, 0.5, kind == 4)); }
`}    r1 = mix(r1, fresh, away);
  }
  // Keep what the sun adds within what ordinary surfaces return.
  let alb = y / max(shLum(e0), 1e-3);
  let held = mix(1.0, clamp(alb, 0.08, 0.45) / max(alb, 1e-3), 0.7 * away);
${Y.fresh ? `  // The bake opens up shaded stretches, so sun and shade lie closer in it than in the light itself.
  let la = max(shLum(a0), 1e-5); let lb = max(shLum(a1), 1e-5); let ls = shLum(shU.light.rgb);
  let k0 = pow(shLum(e0) / la, ${f(SHADE.keep)}); let k1 = pow(1.0 + ls * ${f(1 / Math.PI)} * r1 / lb, ${f(SHADE.keep)});
  let tint = shU.light.rgb / max(ls, 1e-4) / (reflU.l.rgb / shLum(reflU.l.rgb));
  let e1 = mix(a1 + shU.light.rgb * (${f(1 / Math.PI)} * r1 * held), e0 / k0 * (a1 / a0) * k1 * mix(vec3f(1.0), tint, 1.0 - 1.0 / k1), away);
` : `  let e1 = a1 + shU.light.rgb * (${f(1 / Math.PI)} * r1 * held);
`}  var r = c.rgb * (e1 / e0);
  let night = select(1.0 - smoothstep(0.03, 0.25, shLum(shU.amb.rgb) / shLum(reflU.a.rgb)), reflU.n.x, reflU.n.x >= 0.0);
${X ? emitCall(X, WINDOWS) : WINDOWS}
  return r;
}

struct ReflCand { t: f32, ok: bool, layer: i32, org: vec2f, uv: vec2f, size: vec2f, kind: i32, w0: u32, gain: f32 };
/** Where ray o + R t meets slab d of the cell at index ci whose corner is c0, between t0 and t1. */
fn reflMeet(ci: i32, d: i32, c0: vec2f, g: f32, o: vec3f, R: vec3f, t0: f32, t1: f32, tg: f32) -> ReflCand {
  var r: ReflCand; r.ok = false; r.t = 1e6;
  let at = ci + 1 + d * 3;
  let w0 = reflB[at];
  if (w0 == 0u) { return r; }
  let ax = d < 2; let sg = select(1.0, -1.0, (d & 1) == 1);
  let oa = select(o.z, o.x, ax); let da = select(R.z, R.x, ax); let ob = select(o.x, o.z, ax); let db = select(R.x, R.z, ax);
  let ca = select(c0.y, c0.x, ax); let cb = select(c0.x, c0.y, ax);
  let face = ca + select(0.0, REFL_C, sg < 0.0);
  let inv = 1.0 / max(abs(da), 1e-3); let k = sg * inv;
  let w1 = reflB[at + 1]; let w2 = reflB[at + 2];
  // Where the ray meets the plane: from the middle of the cell, then twice at the depth found there.
  let base = (face - oa) * k; let ext = 0.5 * inv;
  var t = clamp(base + REFL_C * 0.5 * inv, t0, t1);
  t = base + reflDepth(w1, ob + db * t - cb) * inv;
  let u = ob + db * clamp(t, t0 - ext, t1 + ext) - cb;
  let col = clamp(i32(floor(u / ${f(C / NC)})), 0, ${NC - 1});
  let top = reflByte(w2, col) * ${f(TOPQ)};
  if (top <= 0.0) { return r; }
  t = base + reflDepth(w1, u) * inv;
  // Glass set back in its own wall does not mirror that wall.
${Y.cards ? `  let ub = ob + db * t - cb;
  if (t < 1.2 * inv || ub < -0.4 || ub > ${f(C + 0.4)} || t > tg) { return r; }` : `  let slack = 0.6 * min(inv, 3.0);
  if (t < 1.2 * inv || t < t0 - slack || t > t1 + slack) { return r; }
  t = clamp(t, t0, t1);`}
  let h = o.y + R.y * t - g;
  if (h > top + 0.5) { return r; }
  let rows = f32(((w0 >> 18u) & 31u) * 8u); let k0 = f32((w0 >> 23u) & 3u); let nk = f32(((w0 >> 25u) & 3u) + 1u);
  r.ok = true; r.t = t; r.layer = i32(w0 & 255u); r.kind = d; r.w0 = w0; r.gain = 1.0;
  r.org = vec2f(f32(((w0 >> 8u) & 31u) * 8u), f32(((w0 >> 13u) & 31u) * 8u));
  r.size = vec2f(nk * ${f(CPX)}, rows);
  r.uv = vec2f((ob + db * t - cb) * ${f(1 / PX)} - k0 * ${f(CPX)}, rows - reflRow(h));
  return r;
}

${Y.cards ? `/** Where the ray meets tree card n of the tile whose records start at base and whose corner is at. */
fn reflCard(base: i32, n: u32, at: vec2f, o: vec3f, R: vec3f, t0: f32, t1: f32) -> ReflCand {
  var r: ReflCand; r.ok = false; r.t = 1e6;
  let i = base + ${WORDS} + i32(n - 1u) * ${KW};
  let c = at + unpack2x16unorm(reflB[i + 1]) * ${f(T + 2 * KEDGE)} - ${f(KEDGE)};
  let hh = max(dot(R.xz, R.xz), 1e-4);
  let t = dot(c - o.xz, R.xz) / hh;
  if (t < max(t0, 1.5) || t >= t1) { return r; }
  let k0 = reflB[i];
  let fw = R.xz * inverseSqrt(hh);
  let px = select(${f(1 / CARD)}, ${f(0.5 / CARD)}, (k0 & ${1 << 26}u) != 0u);
  let size = vec2f(f32(((k0 >> 18u) & 15u) * 8u), f32(((k0 >> 22u) & 15u) * 8u));
  let q = o + R * t;
  let uv = vec2f(dot(q.xz - c, vec2f(-fw.y, fw.x)) * px + size.x * 0.5, size.y - (q.y - bitcast<f32>(reflB[i + 2])) * px);
  if (any(uv < vec2f(0.0)) || any(uv >= size)) { return r; }
  let g = unpack4x8unorm(reflB[i + 3]) * 2.0;
  r.gain = dot(fw * fw, vec2f(select(g.y, g.x, fw.x > 0.0), select(g.w, g.z, fw.y > 0.0)));
  r.ok = true; r.t = t; r.layer = i32(k0 & 255u); r.kind = 5; r.size = size; r.uv = uv;
  r.org = vec2f(f32(((k0 >> 8u) & 31u) * 8u), f32(((k0 >> 13u) & 31u) * 8u));
  return r;
}` : ''}

/**
 * Every lookup shares this body, with one search and one tap site.
 * mode 0 full, 1 lighter, 2 one tap with mean sky (reflFast).
 */
fn reflLook(p: vec3f, R0: vec3f, rough: f32, spread: f32, mode: u32) -> ReflHit {
  let cover = reflCover(p);
  let fast = mode == 2u; let full = mode == 0u;
  var acc = vec4f(0.0); var dist = 1000.0; var R = R0;
  if (cover > 0.0) {
    let blur = max(max(rough * rough * 1.2, select(spread, 0.01, fast)), 0.002);
    let eye = select(distance(p, shU.eye.xyz) * blur, 0.1, fast);
    let moved = reflMoved();
    var c = vec2i(floor(p.xz / REFL_C));
    var ci = reflCell(c);
    let g0 = bitcast<f32>(reflB[ci]);
    // Low glass leans its view up a little, toward the crowns across the street.
    if (full) { R = normalize(R0 + vec3f(0.0, 0.05 * (1.0 - smoothstep(3.0, 5.0, p.y - g0)) * (1.0 - smoothstep(0.1, 0.3, abs(R0.y))) * (1.0 - smoothstep(0.02, 0.08, rough)), 0.0)); }
    let tg = select(1e6, max(p.y - g0, 0.05) / max(-R.y, 1e-3), R.y < -1e-3);
    let dx = select(1, 0, R.x > 0.0); let dz = select(3, 2, R.z > 0.0);
    let st = vec2i(select(-1, 1, R.x > 0.0), select(-1, 1, R.z > 0.0));
    let ad = max(abs(R.xz), vec2f(1e-4));
    let dt = REFL_C / ad;
    var tn = ((vec2f(c) + select(vec2f(0.0), vec2f(1.0), R.xz > vec2f(0.0))) * REFL_C - p.xz) * vec2f(st) / ad;
    let major = select(dz, dx, ad.x >= ad.y); let minor = select(dx, dz, ad.x >= ad.y);
    let both = min(ad.x, ad.y) > select(0.1, 0.2, fast);
    let steps = select(select(10, ${STEPS}, full), 6, fast);
    let most = select(select(2, 4, full), 1, fast);
    var t0 = 0.0; var taps = 0; var second = false; var i = 0;
    var pend: ReflCand; pend.ok = false;
    var ground = false; var missed = false; var after = -1.0; var spare = 2;
    loop {
      var k: ReflCand; k.ok = false; k.t = 1e6; k.gain = 1.0;
      var foot = 0.0;
      if (second) { k = pend; second = false; }
      else {
        if (i >= steps || taps >= most || ci < 0 || t0 >= tg) { ground = true; }
        else {
          let t1 = min(min(tn.x, tn.y), tg);
          let g = bitcast<f32>(reflB[ci]); let c0 = vec2f(c) * REFL_C;
          if (p.y + R.y * t0 - g > ${f(GRID.high)} && R.y > 0.0) { break; }
          k = reflMeet(ci, major, c0, g, p, R, t0, t1, tg);
          pend.ok = false; pend.t = 1e6;
          var more = false;
${Y.cards ? `          let list = reflB[ci + 13];
          let slot = (ci / ${Y.slot}) * ${Y.slot}; let corner = vec2f(c >> vec2u(4u)) * ${f(T)};
          if (k.t <= after) { k.ok = false; k.t = 1e6; }
          // The slab across, then up to three trees; the two nearest hits are kept.
          for (var e = select(1u, 0u, both); e < select(4u, 1u, list == 0u); e++) {
            var k2: ReflCand;
            if (e == 0u) { k2 = reflMeet(ci, minor, c0, g, p, R, t0, t1, tg); }
            else { let n = (list >> ((e - 1u) * 10u)) & 1023u; if (n == 0u) { break; } k2 = reflCard(slot, n, corner, p, R, t0, t1); }
            if (k2.ok && k2.t > after) {
              more = more || pend.ok;
              if (k2.t < k.t) { pend = k; k = k2; } else if (k2.t < pend.t) { pend = k2; }
            }
          }` : `          if (both) {
            let k2 = reflMeet(ci, minor, c0, g, p, R, t0, t1, tg);
            if (k2.ok) { if (!k.ok) { k = k2; } else if (k2.t < k.t) { pend = k; k = k2; } else { pend = k2; } }
          }`}
          second = pend.ok && !fast;
          // Where hits were left over, the cell is searched once more beyond them.
          if (more && second && after < 0.0) { after = pend.t; }
          else {
            after = -1.0;
            if (tn.x < tn.y) { c.x += st.x; tn.x += dt.x; } else { c.y += st.y; tn.y += dt.y; }
            t0 = t1; i++;
            ci = reflCell(c);
          }
          if (!k.ok) { continue; }
        }
      }
      if (ground) {
        if (tg > 400.0) { break; }
        let q = p.xz + R.xz * tg; let gc = vec2i(floor(q / REFL_C)); let s = reflSlot(gc >> vec2u(4u));
        var gl = 0.0; if (s >= 0) { gl = reflGroundAt(s); }
        if (gl < 0.5) { acc += vec4f(reflDim(), 1.0) * (1.0 - acc.a); if (dist > 999.0) { dist = tg; } break; }
        k.ok = true; k.t = tg; k.layer = i32(gl) - 1; k.org = vec2f(0.0); k.size = vec2f(${f(GN)}); k.kind = 4; k.gain = 1.0;
        k.uv = (q - vec2f(gc >> vec2u(4u)) * ${f(T)}) * ${f(1 / GM)};
        foot = (eye + blur * tg * 2.0) * ${f(1 / GM)};
      } else {
        // Slanted views of a slab and near, magnified texels are softened a little.
        let slant = select(inverseSqrt(max(select(ad.y, ad.x, k.kind < 2), 0.2)), 1.0, k.kind == 5);
        foot = max((eye + blur * k.t) * ${f(0.7 / PX)} * slant, 1.25);
      }
      var s4 = reflTap(k.layer, k.org, k.uv, k.size, foot);
      s4 = vec4f(s4.rgb * k.gain, s4.a);
      // A tap that mostly misses does not use up the search, within a small allowance.
      let free = s4.a < 0.3 && select(spare > 0, !missed, fast);
      if (free) { spare--; }
      taps += select(1, 0, free);
      missed = missed || s4.a < 0.3;
      if (moved && s4.a > 0.02) { s4 = vec4f(reflRelight(s4, k.layer, k.org + clamp(k.uv, vec2f(0.0), k.size), p + R * k.t, k.kind, k.w0, foot, fast), s4.a); }
      if (ground) { s4 = vec4f(max(s4.rgb, reflDim() * 0.25), 1.0); }
      else if (s4.a > 0.02) { s4 *= min(1.0 / s4.a, 1.0 + select(0.6, 2.0, fast) * smoothstep(0.2, 0.6, s4.a)); }
      if (dist > 999.0 && s4.a > 0.5) { dist = k.t; }
      acc += s4 * (1.0 - acc.a);
      if (ground || acc.a > 0.97) { acc = vec4f(acc.rgb / max(acc.a, 1e-3), 1.0); break; }
    }
${lampsCall(X)}    // What a ray leaves open near the horizon is distant city, and ground below it.
    if (acc.a < 0.99) {
      let open = reflOpen();
      let back = mix(REFL_FLOOR * open, ${v3(farAlb)} * open, smoothstep(-0.06, 0.0, R.y));
      acc += vec4f(back, 1.0) * ((1.0 - acc.a) * (1.0 - smoothstep(0.02, 0.09 + blur, R.y)));
    }
  }
  let v = smoothstep(-0.05, 0.12, R0.y);
  if (fast) { let sky = shU.amb.rgb * 1.3; return ReflHit(max(select(acc.rgb + sky * (1.0 - acc.a), mix(reflDim(), sky, v), cover <= 0.0), shU.amb.rgb * 0.08), 1.0, dist); }
  return reflClose(acc, dist, cover, v, R, rough);
}
fn reflLite(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit { return reflLook(p, R, rough, spread, select(1u, 2u, fast)); }
/** One tap, with sky folded in as its mean. */
fn reflFast(p: vec3f, R: vec3f, rough: f32) -> vec3f { return reflLite(p, R, rough, 0.0, true).rad; }
/** reflTrace, or reflFast with full cover when fast is set, from a single call site. */
fn reflEither(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit {
  return reflLook(p, R, rough, spread, select(${low ? '1u' : `select(1u, 0u, ${on('high')} && rough < 0.35 && !reflWeak)`}, 2u, fast));
}
fn reflStatic(p: vec3f, R: vec3f, rough: f32, spread: f32) -> ReflHit { return reflEither(p, R, rough, spread, false); }
${debug ? `fn reflDebug(s: Surf, base: vec3f) -> vec3f {
  let m = reflU.k.w; if (m < 0.5) { return base; }
  let V = normalize(s.pos - shU.eye.xyz);
  // Level or upright mirrors, so that bumpy normals do not speckle the view.
  var n = normalize(s.n);
  if (dot(n, V) > 0.0) { n = -n; }
  if ((s.family & 255u) == 3u) { n = normalize(vec3f(-V.x, 0.0, -V.z)); }
  else if (abs(n.y) > 0.7) { n = vec3f(0.0, sign(n.y), 0.0); }
  else {
    let a = round(atan2(n.z, n.x) / 0.3927) * 0.3927; n = vec3f(cos(a), 0.0, sin(a));
    if (abs(n.z) > 0.9) { n = vec3f(0.0, 0.0, sign(n.z)); } else if (abs(n.x) > 0.9) { n = vec3f(sign(n.x), 0.0, 0.0); }
  }
  let thru = m > 1.5 && m < 2.5;
  let r = reflEither(select(s.pos + n * select(0.0, 0.05, m < 1.5), shU.eye.xyz, thru), select(reflect(V, n), V, thru), select(0.0, 0.3, m >= 3.5), shU.eye.w, m >= 3.5);
  if (m > 2.5 && m < 3.5) { return vec3f(fract(r.dist / 10.0), r.dist / 100.0, r.cover) * 0.3; }
  return r.rad;
}` : ''}
`;
}

const layersOf = (n) => n + Math.ceil(n / (AUX * AUX));

export async function world(ctx, M, { on, low }) {
  await leanReady(ctx.app, M);
  const d = ctx.device, app = ctx.app, { tile: T, chunk: CH } = GRID, I = M.tiles, Y = layout(M), MAP = WIN * WIN * Y.slot;
  const keys = Object.keys(I.at);
  if (!keys.length) return null;
  const bc = d.features.has('texture-compression-bc') && canEncode() && ctx.Q.get('reflbc') !== '0';
  const skip = low || !bc ? 1 : 0, S = CH >> skip, mips = MIPS;
  // The nearest tiles: enough for every point within `reach` of the eye to be held.
  const reach = Math.min(reachOf(app, 160), 160), most = Math.min(keys.length, 14);
  const X = Y.cards && !Y.fresh ? null : await openEmit(ctx, M);
  const at = keys.map((k) => k.split('_').map(Number)), need = keys.map((k) => layersOf(M.chunks[k])), more = keys.map((k) => emitLayers(X, k));
  // Room for the fullest window the data holds.
  let cap = 1, spare = 0;
  for (let j = 1 - WIN; j < I.nz; j++) for (let i = 1 - WIN; i < I.nx; i++) {
    let sum = 0, lit = 0;
    at.forEach(([a, b], k) => { if (a >= i && a < i + WIN && b >= j && b < j + WIN) { sum += need[k]; lit += more[k]; } });
    cap = Math.max(cap, sum); spare = Math.max(spare, lit);
  }
  cap = Math.min(cap, d.limits.maxTextureArrayLayers, 256);
  // Night emission takes layers after the grid's own.
  spare = Math.max(0, Math.min(spare, Math.min(d.limits.maxTextureArrayLayers, 255) - cap));
  const words = MAP + (X?.E || X?.hook.tile ? 512 + spareWords(X) : 256);
  const tex = d.createTexture({ label: 'refl-src', size: [S, S, cap + spare], format: bc ? 'bc7-rgba-unorm-srgb' : 'rgba8unorm-srgb', mipLevelCount: mips, usage: 6 });
  let bytes = words * 4; for (let m = 0; m < mips; m++) bytes += ((S >> m) ** 2) * (bc ? 1 : 4) * (cap + spare);
  const table = d.createBuffer({ label: 'refl-src-grid', size: words * 4, usage: 0x88 });
  const upload = (l, levels) => levels.forEach(({ w, data }, m) => d.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, data, bc ? { bytesPerRow: (w >> 2) * 16, rowsPerImage: w >> 2 } : { bytesPerRow: w * 4, rowsPerImage: w }, [w, w]));
  const NU = 20 + Math.ceil((WIN * WIN) / 4) * 4, U = new Float32Array(NU);
  const ubuf = d.createBuffer({ label: 'refl-src-u', size: NU * 4, usage: 0x48 });

  const debug = ctx.Q.has('refldebug');
  const tune = { gain: 1, debug: +(ctx.Q.get('refldebug') ?? 0) || 0, night: -1 };
  const held = new Map(), free = Array.from({ length: cap }, (_, i) => cap - 1 - i);
  const shade = Y.fresh ? shadeField(ctx, table, held, () => stream, WIN, M.sun) : null;
  const write = () => {
    U.fill(GRID.range * tune.gain, 0, 3); U[3] = tune.debug; U[8] = tune.night < 0 && ctx.shared?.rEnv?.live ? ctx.shared.rEnv.night ?? 0 : tune.night;
    const box = [1e6, 1e6, -1e6, -1e6];
    U.fill(0, 20);
    for (const h of held.values()) {
      box[0] = Math.min(box[0], h.i); box[1] = Math.min(box[1], h.j); box[2] = Math.max(box[2], h.i); box[3] = Math.max(box[3], h.j);
      U[20 + h.s] = h.layers[0] + 1;
    }
    U.set(box, 4);
    d.queue.writeBuffer(ubuf, 0, U);
  };
  U.set(M.light, 12); U.set(M.amb, 16);
  write();
  let seen = false;

  const i0 = Math.round(I.x0 / T), j0 = Math.round(I.z0 / T);
  let glow = null;
  const stream = chunks(app, {
    name: 'refl', reach, slots: most,
    boxes: at.map(([i, j]) => [I.x0 + i * T, I.z0 + j * T, I.x0 + (i + 1) * T, I.z0 + (j + 1) * T]),
    load: (k) => work(app, 'refl', { r: rangeOf(app, DIR, I, keys[k]), n: M.chunks[keys[k]], skip, mips, bc }),
    put(k, _, { tab, chunks: list }) {
      const i = i0 + at[k][0], j = j0 + at[k][1], s = wrap(j, WIN) * WIN + wrap(i, WIN), n = M.chunks[keys[k]];
      if (free.length < list.length || [...held.values()].some((h) => h.s === s)) return;
      const layers = list.map((levels) => { const l = free.pop(); upload(l, levels); return l; });
      const move = (a) => { if (tab[a]) tab[a] = ((tab[a] & ~255) | layers[tab[a] & 255]) >>> 0; };
      for (let c = 0; c < N * N; c++) for (let q = 0; q < 4; q++) move(c * Y.cw + 1 + q * 3);
      if (Y.cards) for (let a = WORDS; a < tab.length; a += KW) move(a);
      d.queue.writeBuffer(table, s * Y.slot * 4, tab);
      shade?.put(i, j, s, tab);
      const one = new Uint32Array(1);
      for (let c = 0; c < n; c++) { one[0] = layers[n + (c >> 4)] | ((c & 15) << 8); d.queue.writeBuffer(table, (MAP + layers[c]) * 4, one); }
      held.set(k, { i, j, s, layers }); write(); glow?.put(k, layers, s);
    },
    drop(k) { const h = held.get(k); if (!h) return; glow?.drop(k); free.push(...h.layers); held.delete(k); write(); },
  });

  if (X?.E || X?.hook.tile) glow = emitStream(ctx, X, { dir: DIR, keys, at: at.map(([i, j]) => [i0 + i, j0 + j]), table, map: MAP + 256, first: cap, count: spare, skip, mips, bc, upload, stream, amb: M.amb, night: () => tune.night });

  return {
    bounds: M.bounds,
    bindings: [
      ['var<uniform> reflU: ReflU', { buffer: {} }, ubuf],
      ['var reflT: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, tex.createView({ dimension: '2d-array' })],
      ['var<storage, read> reflB: array<u32>', { buffer: { type: 'read-only-storage' } }, table],
    ],
    wgsl: wgsl({ on, low, debug, skip, mips, M, reach, X }),
    tune(o) { Object.assign(tune, o); write(); glow?.wake(tune.night); return { ...tune }; },
    patch(w) {
      // Faint reflections on matte-ish dielectrics and far surfaces take the single tap.
      const site = '  rad = uHook_reflect(s, R, rough, rad);', coat = /let coat = uHook_reflect\(s, Rc, 0\.05, (.*)\);\n/;
      const weak = 'reflWeak = (metal < 0.5 && rough > 0.12) || depth > 120.0;';
      const c = coat.exec(w);
      if (c && w.includes(site) && /if \(fam == 7u\) \{[^}]*let Rc = reflect\(-V, n\);\s*let coat = /.test(w)) {
        // The lacquer of family 7 looks up through the same call, so that the hook is inlined once.
        w = w.replace(c[0], 'let coat = reflCoat;\n').replace(site, `  var reflCoat = vec3f(0.0);
  ${weak}
  for (var reflI = 0; reflI < select(1, 2, fam == 7u); reflI++) {
    var reflR = R; var reflG = rough; var reflV = rad;
    if (reflI == 1) { let Rc = reflect(-V, n); reflR = Rc; reflG = 0.05; reflV = ${c[1]}; }
    reflV = uHook_reflect(s, reflR, reflG, reflV);
    if (reflI == 0) { rad = reflV; reflWeak = false; } else { reflCoat = reflV; }
  }`);
      } else w = w.replace(site, `  ${weak}\n${site}\n  reflWeak = false;`);
      if (debug) w = w.replace('  let o = shEval(s, px);', '  var o = shEval(s, px); o.col = reflDebug(s, o.col);').replace('o.col = uHook_final(s, px, o.col);', 'o.col = reflDebug(s, uHook_final(s, px, o.col));');
      return w;
    },
    begin() {
      // Other bakes of the same hour may settle on slightly other levels: those count as the baked state.
      const E = ctx.shared?.rEnv;
      glow?.wake(tune.night);
      // Where r-env runs the clock, windows follow its night.
      if (E && tune.night < 0) { const n = E.live ? Math.round(Math.min(1, Math.max(0, E.night ?? 0)) * 50) / 50 : -1; if (Math.abs(n - U[8]) > 0.01) { U[8] = n; d.queue.writeBuffer(ubuf, 32, U, 8, 4); } }
      shade?.follow();
      if (seen || !ctx.U) return;
      seen = true;
      const at = (k) => Array.from(ctx.U.subarray(ctx.AT[k], ctx.AT[k] + 3));
      const l = E?.home?.key ?? at('light'), a = E?.home?.sky ?? at('amb'), d0 = E?.home?.dir ?? at('sun');
      const near = (x, y) => x.every((v, i) => Math.abs(v / y[i] - 1) < 0.25);
      const sl = Math.hypot(...M.sun);
      if (near(l, M.light) && near(a, M.amb) && d0.reduce((t, v, i) => t + (v * M.sun[i]) / sl, 0) > 0.999) { U.set(l, 12); U.set(a, 16); write(); }
    },
    stats: () => ({ srcMB: +(bytes / 1e6).toFixed(1), bc7: bc, tiles: held.size, loaded: stream.stats().loaded, ...glow?.stats() }),
  };
}
