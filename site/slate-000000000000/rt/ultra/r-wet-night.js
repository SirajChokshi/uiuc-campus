// Weather after dark: how wet ground takes lamp light, and lamps mirrored in it. Lane `night`.
// ?rwet= tunes: glint (streak strength), night (share of light soaked ground keeps), nightLen, nightWide, nightBreak,
// nightFilm (streaks outside puddles), nightVary (difference between lamps), nightWalk (gloss left on sidewalks),
// nightHalo, nightHaloSize (lamp glow in rain), nightFogHalo, nightFogSize (lamp glow in fog), nightWin (lit windows mirrored), nightSheen (sky mirrored in dim places),
// nightDim (light kept by dim ground), nightDrops (lamp light in falling rain), nightCars, nightWalls, nightLamps, nightOn.
import { fl } from '../shade-gpu.js';
import { smooth, lum } from './r-wet-core.js';
import { GLINTS, COLS, SPARE_ROW, ROWS, LAMP_ROW, CAR_ROW, RING_ROW, WIDE, loadLamps } from './r-wet-lamps.js';
import { streakNoise } from './r-wet-night-noise.js';
import { RING } from './r-wet-lamps-format.js';

export const TUNE = { glint: 0.8, night: 0.3, nightLen: 1, nightWide: 1, nightBreak: 1, nightFilm: 0.42, nightVary: 1, nightWalk: 0.7, nightHalo: 0.2, nightFogHalo: 0.1, nightFogSize: 0.85, nightHaloSize: 0.85, nightWin: 1.0, nightSheen: 1, nightDim: 0.42, nightDrops: 1.4, nightCars: 1, nightWalls: 1, nightLamps: 10, nightOn: 1 };

// u_night[0]: streak length, width, breakup, share on film
// u_night[1]: window gain, sheen gain, dim soak, luminance of the night sky
// u_night[2]: walls on, cars on, crowding of lamps, strength of the whole night look
// u_night[3]: rgb of the sky glow mirrored by dim wet ground, variation between lamps
// rwnT[0] and the spare rows after it are described in r-wet-lamps.js.

/** Seen by every pass. */
export const COMMON = /* wgsl */`
// After dark wet ground sends lamp light on ahead and little back to the eye.
fn rwSoak() -> f32 { return mix(rw.k.z, rw.y.z, rw.x.x); }
fn rwNightFilm(day: f32, nz: vec4f) -> f32 { return mix(day, 0.6 + 0.3 * smoothstep(0.3, 0.8, nz.g), rw.x.x); }
fn rwNightSpec(spec: f32) -> f32 { return spec * (1.0 + 0.5 * rw.x.x); }
fn rwNightFar(rad: vec3f) -> vec3f { return rad * (1.0 - 0.6 * rw.x.x); }
fn rwNightSpread() -> f32 { return 1.0 + 0.6 * rw.x.x; }
`;

/** Surface passes. */
export const SURF = /* wgsl */`
/** Lamps and lit signs keep their brightness. Lamp-lit ground does not count as one. */
fn rwGlow(s: RwIn) -> f32 {
  return select(smoothstep(20.0, 60.0, shLum(s.src) / max(shLum(s.skyL) * max(shLum(s.alb), 0.05), 1e-4)) * rw.m.w, 0.0, s.paved || s.f == 2u || s.leaf);
}
/** Last say on a wet surface after dark. Ground away from lamps keeps more of its light, and open land takes a faint wet sheen. */
fn rwNightEnd(s: RwIn, l: RwLand, o0: RwS) -> RwS {
  var o = o0; let k = rw.u_night[2].w;
  if (k <= 0.0 || s.leaf || s.n.y < 0.7) { return o; }
  let up = smoothstep(0.7, 0.92, s.n.y) * k * l.wet;
  let sky = max(rw.u_night[1].w, 1e-4);
  // How much lamp light falls here, against what the sky alone gives.
  let lit = smoothstep(1.5, 6.0, shLum(s.src) / max(sky * max(shLum(s.alb), 0.04), 1e-5));
  let keep = saturate((rw.u_night[1].z - l.soak) / max(1.0 - l.soak, 0.05)) * (1.0 - 0.7 * rw.u_night[2].z);
  o.col = mix(o.col, max(o.col, s.src), keep * (1.0 - lit) * up * l.porous * select(0.0, 1.0, s.paved || s.f == 2u));
  if (s.climb > 2.0) { return o; }
  // Paving families say for themselves what they are; other ground asks the map.
  var gr = RwGround(RW_UNKNOWN, 0.5, 0.0);
  if (!s.paved) { gr = rwGround(s.p); }
  if (o.spec > 0.004) {
    // Concrete walks and slabs stay rougher than the carriageway.
    let road = s.f == 16u || s.f == 19u || s.f == 174u;
    var walk = select(1.0, 0.0, road);
    if (!s.paved) {
      walk *= smoothstep(0.15, 0.3, s.g.rough);
      walk = mix(walk, select(walk, select(0.0, 1.0, gr.kind == RW_PAVED), gr.kind == RW_ROAD || gr.kind == RW_PAVED || gr.kind == RW_WATER), gr.known);
    }
    let w = walk * k * (1.0 - rwnT[${SPARE_ROW}].x);
    // Walks move into a band of roughness of their own, which the streak pass reads back.
    o.rough = mix(o.rough, 0.5 + 0.6 * clamp(o.rough - 0.1, 0.0, 0.4), saturate(w * 3.4));
    o.spec *= 1.0 - w;
    // Grain of the paving itself tilts the film a little.
    o.n = normalize(mix(o.n, s.n, 0.25 * k * smoothstep(0.15, 0.3, o.rough)));
    return o;
  }
  // Grass, crops, soil and gravel hold water in patches that catch the sky at a low angle.
  var amt = mix(0.55, 1.0, l.hard);
  if (gr.known > 0.0) {
    var a = amt;
    switch gr.kind { case RW_GRAVEL: { a = 1.0; } case RW_SOIL: { a = 0.9; } case RW_CROP: { a = 0.5; } case RW_GRASS: { a = 0.5; } case RW_WOODS: { a = 0.35; } case RW_WATER: { a = 0.0; } default: {} }
    amt = mix(amt, a * (0.5 + gr.low), gr.known);
  }
  let graze = pow(1.0 - saturate(s.V.y), 4.0);
  let patchy = smoothstep(0.35, 0.8, s.nz.r * 0.6 + s.nz.g * 0.4) * (0.7 + 0.6 * s.fine);
  o.col += rw.u_night[3].rgb * (0.22 * amt * graze * patchy * up * saturate(s.seen.y * 1.3) * rw.u_night[1].y * (1.0 - smoothstep(1.2, 2.0, s.climb)));
  return o;
}
`;

/** The `blur` pass: trT, specT, depthT and the cover lookups are bound. */
export const GLINT = /* wgsl */`
fn rwnRing(k: u32, i: i32) -> f32 { let j = u32((i + ${RING}) % ${RING}); return rwnT[${RING_ROW}u + k * ${RING / 4}u + (j >> 2u)][j & 3u]; }
/** Share of lamp k's light that passes walls to reach the offset d from it. */
fn rwnWalls(k: u32, d: vec2f) -> f32 {
  let a = fract(atan2(d.y, d.x) / 6.2831853 + 1.0) * ${fl(RING)} - 0.5;
  let i = i32(floor(a)); let f = fract(a); let r = length(d);
  let v0 = rwnRing(k, i); let v1 = rwnRing(k, i + 1);
  return mix(1.0 - smoothstep(v0 + 0.3, v0 + 2.0, r), 1.0 - smoothstep(v1 + 0.3, v1 + 2.0, r), f);
}
/** The same for lamps without a baked ring, from the shelter map. */
fn rwnCover(p: vec3f, to: vec3f) -> f32 {
  var v = 1.0;
  for (var i = 1; i <= 4; i++) {
    let q = p + to * (f32(i) / 5.0); let c = rwCover(q);
    // Trees let some rain through; only solid cover blocks.
    v = min(v, 1.0 - (1.0 - smoothstep(0.05, 0.3, c.x)) * smoothstep(0.5, 1.5, c.z - q.y) * c.w);
  }
  return v;
}
/** Vehicles between p and the lamp at p + to. */
fn rwnCars(p: vec3f, to: vec3f, own: i32) -> f32 {
  var v = 1.0; let n = i32(rwnT[0].w);
  for (var i = 0; i < n; i++) {
    if (i == own) { continue; }
    let A = rwnT[${CAR_ROW} + i * 2]; let B = rwnT[${CAR_ROW} + i * 2 + 1];
    let r = p - A.xyz;
    let o = vec2f(dot(r.xz, B.xy), dot(r.xz, vec2f(-B.y, B.x)));
    let d = vec2f(dot(to.xz, B.xy), dot(to.xz, vec2f(-B.y, B.x)));
    let t = clamp(-dot(o, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
    let c = abs(o + d * t) / vec2f(A.w, B.z);
    let y = r.y + to.y * t;
    v = min(v, max(smoothstep(0.85, 1.25, max(c.x, c.y)), smoothstep(B.w - 0.2, B.w + 0.3, y)));
  }
  return v;
}
/** Whatever stands in the depth buffer low over the ground between p and the lamp. */
fn rwnDepth(p: vec3f, to: vec3f, steps: i32) -> f32 {
  let run = length(to.xz);
  // Only the low stretch of the ray, short of the lamp's own post.
  let end = min(min(2.4 / max(to.y, 0.1), 1.0 - 1.5 / max(run, 2.0)), 24.0 / max(run, 1.0));
  let start = min(0.25 / max(to.y, 0.1), end);
  if (end <= start + 0.01) { return 1.0; }
  var hit = 0.0;
  for (var i = 0; i < steps; i++) {
    let q = p + to * mix(start, end, (f32(i) + 0.5) / f32(steps));
    let vp = (shU.view * vec4f(q, 1.0)).xyz; let z = -vp.z;
    if (z < 0.5) { continue; }
    let st = toUV(vp);
    if (any(st < vec2f(0.0)) || any(st > vec2f(1.0))) { continue; }
    let zs = zUV(st); let gap = z - zs;
    if (gap > 0.1 && gap < 3.5) {
      let w = toW(vpos(st, zs));
      hit = max(hit, smoothstep(0.35, 0.7, w.y - p.y) * (1.0 - smoothstep(2.5, 3.5, gap)) * smoothstep(0.1, 0.4, gap));
    }
  }
  return 1.0 - hit;
}

/** Lamps mirrored in wet ground at p. Rough water draws each into a streak toward the eye. nz breaks streaks up. */
fn rwGlints(p: vec3f, n: vec3f, rough: f32) -> vec3f { return rwnGlints(p, n, rough, vec4f(0.5), 0.0); }
fn rwnGlints(p: vec3f, n: vec3f, rough: f32, nz: vec4f, foot: f32) -> vec3f {
  let head = rwnT[0];
  let rel = p.xz - shU.eye.xz; let dist0 = length(rel);
  var a = atan2(rel.y, rel.x) - head.x; a -= round(a / 6.2831853) * 6.2831853;
  let col = clamp(i32(floor((a + head.y) / (2.0 * head.y) * ${fl(COLS)})), 0, ${COLS - 1});
  var mask = bitcast<u32>(rwnT[1 + (col >> 2)][col & 3]);
  if (mask == 0u) { return vec3f(0.0); }
  let V = normalize(shU.eye.xyz - p);
  let along = -rel / max(dist0, 1e-3); let across = vec2f(-along.y, along.x);
  let T = rw.u_night[0];
  let walk = smoothstep(0.44, 0.5, rough);
  let q0 = saturate((mix(rough, 0.1 + (rough - 0.5) / 0.6, walk) - 0.12) * 5.0);
  let brk = saturate(T.z) * mix(0.45, 1.0, q0);
  // nz: x wetter and drier patches, yz unevenness, w grain of the asphalt.
  let tilt = vec2f(dot(n.xz, across), dot(n.xz, along)) + (nz.gb - 0.5) * vec2f(0.014, 0.04) * brk + (nz.w - 0.5) * vec2f(0.01, 0.05) * brk * q0;
  let patchy = smoothstep(0.3, 0.75, nz.r);
  let grain = smoothstep(0.25, 0.8, nz.w);
  // Never narrower than a pixel, or distant streaks crawl.
  let least = foot / max(dist0, 1.0) * 0.8;
  let sa0 = mix(0.012, 0.028, q0) * T.y * (1.0 + 0.5 * walk);
  let sl0 = mix(0.03, 0.08, q0) * T.x * mix(1.0, 0.65 + 0.6 * patchy, brk) * (1.0 - 0.3 * walk);
  let body = mix(1.0, (0.45 + 1.1 * patchy) * (0.5 + 1.0 * grain), brk);
  let gain = mix(0.85, T.w, q0) * body * (1.0 - 0.35 * walk);
  // Damp asphalt around the streak carries a broad, faint sheen.
  let soft = 0.3 * q0 * gain;
  let vary = rw.u_night[3].w;
  let steps = i32(rwnT[${SPARE_ROW}].y);
  var sum = vec3f(0.0);
  while (mask != 0u) {
    let k = firstTrailingBit(mask); mask &= mask - 1u;
    let row = ${LAMP_ROW}u + k * ${ROWS}u;
    let L4 = rwnT[row]; let to = L4.xyz - p;
    let ahead = -dot(to.xz, along);
    if (ahead < 0.0 || to.y < 0.1) { continue; }
    let dist = length(to); let H = normalize(to / dist + V);
    let t = vec2f(dot(H.xz, across), dot(H.xz, along)) / max(H.y, 0.2) - tilt;
    let X4 = rwnT[row + 2u];
    // Each lamp's streak has its own length, width and strength.
    let r1 = X4.y; let r2 = fract(X4.y * 7.31 + 0.17); let r3 = fract(X4.y * 13.7 + 0.61);
    let sa1 = sa0 * mix(1.0, 0.75 + 0.6 * r3, vary); let sa = max(sa1, least);
    let sl = sl0 * mix(1.0, 0.55 + 0.85 * r1, vary);
    let q = t / vec2f(sa, sl); let qq = dot(q, q);
    let wq = t / vec2f(sa * 2.6, sl * 1.4); let ww = dot(wq, wq);
    if (ww > 5.0 || (soft <= 0.0 && qq > 6.0)) { continue; }
    let lb = to.xz + rel;
    let off = abs(lb.x * rel.y - lb.y * rel.x) / max(length(lb) * dist0, 1e-3);
    let own = mix(1.0, 0.6 + 0.8 * r2, vary) * (sa1 / sa);
    var g = (max(exp(-qq) - 0.003, 0.0) * gain + max(exp(-ww) - 0.007, 0.0) * soft) * own * L4.w * (1.0 - smoothstep(${fl(WIDE * 0.6)}, ${fl(WIDE)}, off)) / (1.0 + dist * 0.015) * smoothstep(0.0, 1.5, ahead);
    if (g < 0.002) { continue; }
    let C4 = rwnT[row + 1u];
    if (rw.u_night[2].x > 0.0) {
      if (C4.w == 1.0) { g *= rwnWalls(k, -to.xz); } else if (C4.w == 2.0 && g > 0.01) { g *= rwnCover(p, to); }
    }
    if (rw.u_night[2].y > 0.0 && g > 0.004) {
      g *= rwnCars(p, to, i32(X4.x));
      if (steps > 0 && g > 0.01 && X4.x < 0.0) { g *= rwnDepth(p, to, steps); }
    }
    sum += C4.rgb * g;
  }
  return sum;
}
/** Adds mirrored lamps to the reflection col of half-resolution pixel c. sp is its specT texel. */
fn rwNightRefl(col: vec3f, c: vec2i, sp: vec4f, d: f32) -> vec3f {
  let K = rw.u_night[2].w;
  if (K <= 0.0) { return col; }
  let px = min(c * 2, vec2i(shU.size.xy) - 1);
  let p = toW(vpos(uvOf(px), d));
  let n = vec3f(sp.x, sqrt(max(1.0 - dot(sp.xy, sp.xy), 0.05)), sp.y);
  let V = normalize(shU.eye.xyz - p);
  let foot = d * shU.eye.w * 2.0;
  // Mip for the stretched footprint on the ground.
  let fp = foot / sqrt(max(V.y, 0.04));
  let broad = textureSampleLevel(rwnN, rwnS, p.xz * 0.07, max(log2(fp * 128.0 * 0.07), 0.0));
  let fine = textureSampleLevel(rwnN, rwnS, p.xz * 0.4 + 0.37, max(log2(fp * 128.0 * 0.4), 0.0));
  // Grain is filtered mostly across the view, as the eye resolves it, and calms with distance.
  let grit = textureSampleLevel(rwnN, rwnS, p.xz * 0.8 + 0.71, max(log2(foot * 128.0 * 0.8 * 1.6), 0.0)).a;
  let nz = vec4f(broad.r * 0.55 + fine.r * 0.45, fine.g, fine.b, mix(grit, 0.5, smoothstep(30.0, 70.0, d)));
  let q0 = saturate((sp.z - 0.1) * 4.0);
  let inv = 1.0 / max(sp.w, 0.08); let edge = smoothstep(0.004, 0.06, sp.w);
  let U1 = rw.u_night[1];

  // Lit windows and shopfronts that the traced rays caught, drawn out toward the eye.
  var o = col;
  if (U1.x > 0.0) {
    let hi = vec2i(textureDimensions(trT)) - 1;
    let reach = max(f32(hi.y) * mix(0.006, 0.022, q0), 1.0);
    let top = U1.w * 8.0;
    var acc = vec3f(0.0); var ws = 0.0;
    for (var j = -2; j <= 3; j++) {
      let v = textureLoad(trT, clamp(c + vec2i((j & 1) * 2 - 1, i32(round((f32(j) + 0.5) * reach))), vec2i(0), hi), 0);
      let w = step(0.001, v.a) * saturate(1.0 - abs(v.a - d) / (d * 0.2 + 0.4)) * (1.0 - abs(f32(j) - 0.5) * 0.25);
      // Single bright texels are held down, so that small lights don't sparkle.
      acc += v.rgb / (1.0 + shLum(v.rgb) / top) * w; ws += w;
    }
    let m = mix(col / (1.0 + shLum(col) / top), acc / max(ws, 1e-3), 0.35 + 0.4 * q0);
    let l = shLum(m);
    let hot = m * (max(l - U1.w * 0.5, 0.0) / max(l, 1e-4));
    let lift = hot * U1.x * mix(0.5, 1.0, q0) * mix(1.0, 0.7 + 0.6 * nz.x, q0);
    o = col + lift * K * edge * mix(1.0, inv * 0.3, q0);
  }
  // Away from lamps wet ground still mirrors the glow of the sky, more toward the horizon and in wetter patches.
  let graze = pow(1.0 - saturate(V.y), 5.0);
  let sheen = rw.u_night[3].rgb * U1.y * graze * mix(1.0, 0.1 + 1.2 * smoothstep(0.4, 0.85, nz.x), q0) * mix(1.0, 0.3, rw.u_night[2].z);
  o += sheen * K * edge * mix(1.0, inv * 0.15, q0);

  if (rw.x.z < 0.5) { return o; }
  // The composite scales by the water's share; lamps keep more of their strength than that.
  let g = rwnGlints(p, n, sp.z, nz, foot) * rw.x.w;
  return o + g / (1.0 + shLum(g) * 0.8) * inv * edge;
}
`;

export async function make(ctx, W, C) {
  const lamps = await loadLamps(ctx);
  const buf = ctx.device.createBuffer({ label: 'r-wet.lamps', size: lamps.table.byteLength, usage: 0x88 });
  const E0 = ctx.shared.rEnv, at = ctx.app?.frame?.eye, p0 = ctx.app?.world?.path?.[0];
  // Booting into wet night: have the lamps at hand for the first frame.
  if (E0?.live && E0.night > 0.1 && (E0.wet > 0 || E0.rain > 0 || E0.fogDensity > 0.004)) await lamps.preload(at && (at[0] || at[2]) ? at[0] : p0?.[1] ?? 0, at && (at[0] || at[2]) ? at[2] : p0?.[3] ?? 0);
  W.halos = lamps.halos; lamps.table[SPARE_ROW * 4] = TUNE.nightWalk; ctx.device.queue.writeBuffer(buf, 0, lamps.table);
  let sw = null, crowd = -1, outside = 1, idle = true;
  return {
    wgsl: (g, b) => `@group(${g}) @binding(${b}) var<storage, read> rwnT: array<vec4f>;\n@group(${g}) @binding(${b + 1}) var rwnN: texture_2d<f32>;\n@group(${g}) @binding(${b + 2}) var rwnS: sampler;\n`,
    resources: [{ buffer: buf }, streakNoise(ctx.G), ctx.G.rep],
    fill(u, own, f, { tune, E, shared, wet, glossy, lampAt }) {
      const N = shared.rNight, lit = N ? (N.on ? N.lamps * (N.gain ?? 1) : 0) : 0;
      u[35] = Math.max(W.night, E.lamps * 0.5);
      const k = (u[40] = smooth(0.2, 0.9, W.night));
      sw ??= ctx.app.switch?.('u-r-night') ?? { on: true };
      const high = C.is('high'), fog = C.is('fog') ? smooth(0.005, 0.02, W.fog) : 0;
      // Lamps are chosen for their glow in rain and fog also while the ground is dry.
      const on = !!N && sw.on && W.night > 0.1 && (glossy || W.rain > 0.004 || fog > 0);
      let n = 0;
      const out = W.indoors ? 0 : 1;
      outside = W.snap || idle ? out : outside + (out - outside) * (1 - Math.exp(-Math.max(0, f.dt || 0) * 3));
      if (on) {
        idle = false;
        const most = glossy && k > 0 ? Math.min(GLINTS - 4, high ? Math.round(tune.nightLamps) : 8) : 0;
        n = lamps.fill(u, lampAt, f, N.lampsLit === false ? 0 : lit, most, W.link?.lamps, W.snap, { night: N, env: E.lights, ground: W.cover?.ground, blocked: W.cover?.blocked, drops: tune.nightDrops, low: !high,
          halo: k * tune.nightHalo * smooth(0, 0.6, W.rain) * (1 - fog), fog, ext: W.fog, size: tune.nightHaloSize,
          mist: k * fog * outside * tune.nightFogHalo, mistSize: tune.nightFogSize });
        lamps.table[SPARE_ROW * 4] = tune.nightWalk; lamps.table[SPARE_ROW * 4 + 1] = high ? 5 : 0;
        W.lights = lamps.lights;
        if (glossy || wet > 0) ctx.device.queue.writeBuffer(buf, 0, lamps.table, 0, glossy ? lamps.table.length : (SPARE_ROW + 1) * 4);
        const want = N.busyAt ? Math.max(N.busyAt(f.eye[0], f.eye[2]), lamps.crowd * 0.5) : lamps.crowd;
        crowd = W.snap || crowd < 0 ? want : crowd + (want - crowd) * (1 - Math.exp(-Math.max(0, f.dt || 0)));
      } else if (!idle) { lamps.idle(); idle = true; W.lights = undefined; crowd = -1; }
      u[42] = n;
      const w = smooth(0.2, 0.4, wet);
      u[43] = tune.glint * w * k;
      u[46] = tune.night;
      own[0] = tune.nightLen; own[1] = tune.nightWide; own[2] = tune.nightBreak; own[3] = tune.nightFilm;
      const sky = lum(W.light);
      own[4] = tune.nightWin; own[5] = tune.nightSheen; own[6] = tune.nightDim; own[7] = sky;
      own[8] = tune.nightWalls; own[9] = tune.nightCars; own[10] = Math.max(crowd, 0); own[11] = k * tune.nightOn;
      // The glow low clouds hold over a town: cool where few lamps stand, warmer among them.
      const warm = Math.max(crowd, 0), glow = sky * 0.5 * (0.4 + 0.6 * W.deck);
      own[12] = glow * (0.78 + 0.4 * warm); own[13] = glow * (0.95 - 0.02 * warm); own[14] = glow * (1.35 - 0.5 * warm);
      own[15] = tune.nightVary;
    },
  };
}
