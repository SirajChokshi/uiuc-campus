// WGSL for the shops plugin: scanned close-up detail and weathering, glass and street reflections.
// What lies behind the glass is in shops-inside.js.
import { fl } from '../shade-gpu.js';
import { insideWGSL } from './shops-inside.js';
import { facadeGlassWGSL } from './shops-facade.js';
import { shopsMade } from './r-glass-shops.js';

const SHARED = `if (shopsShared()) {
    if (dist > 120.0) { return ShopsRefl(reflFast(P, R, 0.0), 1.0); }
    return ShopsRefl(reflTrace(P, R, 0.0, shU.eye.w).rad, 1.0);
  }`;
// The same through one call site, where r-refl offers it.
const SHARED_ONE = 'if (shopsShared()) { return ShopsRefl(reflEither(P, R, 0.0, shU.eye.w, dist > 120.0).rad, 1.0); }';

const v4 = (a) => `vec4f(${a.map(fl).join(', ')})`;
const common = /* wgsl */`
fn shopsH(p: vec2f) -> vec3f { return shHash(p); }
fn shopsTex(uv: vec2f, l: i32, lod: f32) -> vec3f { return textureSampleLevel(shopsT, shRep, uv, l, lod).rgb; }
fn shopsTex4(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(shopsT, shRep, uv, l, lod); }
fn shopsLin(c: vec3f) -> vec3f { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
fn shopsTab(i: u32) -> vec4f { return textureLoad(shopsRT, vec2u(i & 255u, i >> 8u), 0); }
fn shopsLod(x: f32) -> f32 { return log2(max(x, 1.0)); }
`;

/**
 * Q: layout of the tables and layers. on(part): WGSL condition of a cost switch.
 * K: gains on interior light, mirrored street and reflectance.
 */
export const wgsl = (Q, on, K) => { shopsMade(Q, on, K); return build(Q, on, K); };
const build = (Q, on, K) => common + /* wgsl */`
const SHOPS_W = ${Q.weather}; const SHOPS_N = ${fl(Q.size)};
fn shopsHigh() -> bool { return ${on('high')}; }
fn shopsGround(p: vec3f) -> f32 {
  let st = (p.xz - shU.gi.xy) * shU.gi.zw;
  if (shU.giSize.z < 0.5 || any(st < vec2f(0.0)) || any(st > vec2f(1.0))) { return shU.sun.w; }
  return shGiAt(1, st).x;
}
/** Slow variation over tens of metres, in about -0.5..0.5. */
fn shopsDrift(p: vec2f) -> f32 {
  let q = p * 0.9;
  return (sin(q.x + sin(q.y * 0.71 + 1.3) * 1.6) * 0.55 + sin(q.y * 1.23 - q.x * 0.37 + sin(q.x * 0.53 + 4.1) * 1.4) * 0.45) * 0.45;
}

// ---------------- surfaces
// param: bits 0-3 class, 4-7 tone strength, 8-11 relief strength, 12-15 weathering, 16-19 scale, 20-23 roughness variation.
const SHOPS_TILE = array<f32, 8>(${Q.tiles.map(fl).join(', ')});
const SHOPS_FIT = array<vec4f, 8>(${Q.fits.map(v4).join(', ')});

fn shopsFrame(N: vec3f) -> mat2x3f {
  if (abs(N.y) > 0.7) { return mat2x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, -sign(N.y))); }
  let T = shTangent(N);
  return mat2x3f(T, normalize(cross(N, T)));
}

fn shopsSurface(s0: Surf) -> Surf {
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel);
  let high = shopsHigh();
  let far = select(70.0, 120.0, high);
  if (dist > far || !${on('grain')}) { return s; }
  let N = shGeo; let V = rel / max(dist, 1e-3);
  let F = shopsFrame(N); let T = F[0]; let B = F[1];
  let p = vec2f(dot(s.pos, T), -dot(s.pos, B));
  let px = shFoot(V, dist, N);
  let cls = s.param & 7u;
  let tone = f32((s.param >> 4u) & 15u) / 15.0; let relief = f32((s.param >> 8u) & 15u) / 15.0;
  let wear = f32((s.param >> 12u) & 15u) / 15.0; let sc = exp2((f32((s.param >> 16u) & 15u) - 8.0) / 4.0);
  let rv = f32((s.param >> 20u) & 15u) / 15.0;
  let tile = SHOPS_TILE[cls] * sc;
  let reach = select(22.0, 45.0, high);
  let near = 1.0 - smoothstep(reach * 0.45, reach, dist);

  // One read holds uneven tone, a second field, runoff streaks and a third field.
  var w = vec4f(0.0);
  if (wear > 0.0 || near > 0.0) {
    w = shopsTex4(p / vec2f(${Q.tile.map(fl).join(', ')}), SHOPS_W, shopsLod(px * SHOPS_N / ${fl(Q.tile[0])})) - 0.5;
  }
  if (wear > 0.0) {
    let fade = (1.0 - smoothstep(far * 0.667, far, dist)) * wear;
    let k = 1.0 + (w.x * 0.22 + shopsDrift(p.yx) * 0.25) * fade;
    var c = s.albedo * k * (1.0 + vec3f(0.05, 0.0, -0.06) * w.w * 2.6 * fade);
    let wall = 1.0 - smoothstep(0.5, 0.8, abs(N.y));
    let lim = select(45.0, 80.0, high);
    if (wall > 0.0 && dist < lim) {
      var dirt = smoothstep(0.08, 0.4, w.z) * 0.16;
      if (s.pos.y < ${fl(Q.top)} && s.pos.y > ${fl(Q.bottom)}) {
        let h = s.pos.y - shopsGround(s.pos + N);
        dirt += (1.0 - smoothstep(0.0, 0.7 + w.y * 0.8, h)) * step(-0.5, h) * 0.28;
      }
      c *= mix(vec3f(1.0), vec3f(0.62, 0.58, 0.53), saturate(dirt * wear * wall * (1.0 - smoothstep(lim * 0.625, lim, dist)) * 1.6));
    }
    s.albedo = c;
    s.rough = clamp(s.rough + w.y * 0.18 * wear, 0.05, 1.0);
  }
  // Close-up grain: normal, tone and one channel shared by roughness and cavity.
  if (near > 0.0) {
    let uv = p / tile; let lod = shopsLod(px * SHOPS_N / tile);
    let a = shopsTex4(uv, i32(cls), lod) * 2.0 - 1.0;
    var m = w.w * 0.65;
    if (high) { m = shopsTex(uv * 0.23 + vec2f(0.31, 0.77), i32(cls), max(lod - 2.1, 0.0)).b * 2.0 - 1.0; }
    let fit = SHOPS_FIT[cls]; let b = vec2f(a.z) * fit.xz + vec2f(a.w) * fit.yw;
    s.albedo *= max(1.0 + (a.z * 0.3 + m * 0.28) * tone * near, 0.4);
    s.rough = clamp(s.rough + b.x * 0.22 * rv * near, 0.05, 1.0);
    s.ao *= 1.0 - saturate(-b.y) * 0.35 * relief * near;
    s.n = normalize(s.n + (T * a.x + B * a.y) * (relief * 0.6 * near));
  }
  return s;
}

// ---------------- reflections of the street
struct ShopsRefl { col: vec3f, cover: f32 };
/** Whether the shared reflection source (r-refl) lights this glass. */
fn shopsShared() -> bool { return ${Q.refl ? 'reflOn()' : 'false'}; }
fn shopsStreet(P: vec3f, R: vec3f, N: vec3f, px: f32, dist: f32, ground: f32) -> ShopsRefl {
${Q.refl && Q.wide ? `  if (shopsShared()) {
    let k = reflCover(P);
    var c = vec3f(0.0);
    if (k > 0.0) { ${Q.either ? 'c = reflEither(P, R, 0.0, shU.eye.w, dist > 120.0).rad;' : 'if (dist > 120.0) { c = reflFast(P, R, 0.0); } else { c = reflTrace(P, R, 0.0, shU.eye.w).rad; }'} }
    if (k >= 1.0) { return ShopsRefl(c, 1.0); }
    // The shared optics take the whole reflection, so the sky goes in here.
    let o = shopsOwnStreet(P, R, N, px, dist, ground);
    return ShopsRefl(mix(o.col + textureSampleLevel(shEnv, shLin, R, 0.5).rgb * (1.0 - o.cover), c, k), 1.0);
  }
  return shopsOwnStreet(P, R, N, px, dist, ground);` : `  ${Q.refl ? (Q.either ? SHARED_ONE : SHARED) : ''}
  return shopsOwnStreet(P, R, N, px, dist, ground);`}
}
/** What glass mirrors of radiance c at reflectance F. Bright fronts mirrored at grazing angles roll off. */
fn shopsMirror(c: vec3f, F: f32) -> vec3f {
  let m = c * F;
  let v = shLum(m) / ${fl(0.16 * K.mirror)};
  return m * inverseSqrt(1.0 + v * v);
}

/**
 * Without the shared source: the baseline's generic street over plain ground, standing where the buildings
 * opposite stand whichever way the pane faces. Its albedo is lit here by the live sun and sky.
 */
fn shopsOwnStreet(P: vec3f, R: vec3f, N: vec3f, px: f32, dist: f32, ground: f32) -> ShopsRefl {
  let T = shTangent(N);
  let known = shopsAcross.x > 0.0;
  let away = select(28.0, clamp(shopsAcross.x, 12.0, 120.0), known);
  let tall = select(1.0, clamp(shopsAcross.y / 14.0, 0.7, 2.0), known);
  let run = min(away / max(dot(R, N), 0.25), 200.0);
  let hit = P + R * run;
  let y = hit.y - ground + 1.5;
  // Kept soft, so that the drawn windows of the strip never read as blocks up close.
  let lod = clamp(shopsLod(px * (run / max(dist, 1.0) + 1.0) * 12.0) + 1.5, 2.5, 4.0);
  let q = shStreet(dot(hit, T) + dot(N, vec3f(37.0, 0.0, 91.0)), y, tall, lod);
  let sun = max(-dot(shU.sun.xyz, N), 0.0) * mix(0.5, 1.0, smoothstep(0.0, 12.0, y));
  let g = 1.0 - smoothstep(-2.0, 1.5, y);
  ${Q.refl ? `// The shared optics mirror far more than plain glass, so they take a dimmer, calmer street.
  let sky = shSkyFill() * 0.07;
  let E = sky + min(shU.light.rgb * sun / SH_PI * 0.027, sky);
  let c = mix(mix(vec3f(shLum(q.rgb)), q.rgb, 0.4) * E, vec3f(0.1, 0.098, 0.095) * (sky + shU.light.rgb * 0.0018), g);` : `let sky = shSkyFill() * 1.6;
  let E = sky + min(shU.light.rgb * sun / SH_PI * 0.6, sky);
  let c = mix(mix(vec3f(shLum(q.rgb)), q.rgb, 0.5), vec3f(0.13), g) * E;`}
  return ShopsRefl(c, max(q.a, g));
}

` + insideWGSL(Q, on, K) + /* wgsl */`
// ---------------- glass
/** Metres one pixel covers on a pane, free of the jitter of screen derivatives. */
fn shopsFoot(V: vec3f, dist: f32, N: vec3f) -> f32 { return max(dist * shU.eye.w / max(abs(dot(V, N)), 0.05), 1e-4); }
fn shopsFres(f0: f32, c: f32) -> f32 { let u = 1.0 - saturate(c); let u2 = u * u; return f0 + (1.0 - f0) * u2 * u2 * u; }

// Handed from the surface hook to shopsEval: x sunlight on the pane, y 1 when the hook ran.
var<private> shopsHand: vec2f;

/**
 * Composes one opaque pane: interior behind, reflection in front. R and s.uv describe the window; frame is the
 * share of mullion, ph and pl the pane's randoms and the place in it, f00 its face-on reflectance.
 */
fn shopsPane(s0: Surf, R: ShopsRoom, N: vec3f, V: vec3f, dist: f32, px: f32, frame: f32, frameC: vec3f, ph: vec3f, pl: vec2f, f00: f32, tint: vec3f) -> Surf {
  var s = s0;
  let upper = R.upper;
  let T = shTangent(N);
  let high = shopsHigh();
  let edge = min(min(s.uv.x - R.open.x, R.open.z - s.uv.x), min(s.uv.y - R.open.y, R.open.w - s.uv.y));
  let keep = 1.0 - smoothstep(0.05, 0.25, px);
  let nl = dot(N, shU.sun.xyz);
  var vis = 0.0;
  if (nl > 0.02) { vis = shVis(s.pos + N * 0.3, -(shU.view * vec4f(s.pos, 1.0)).z); }
  shopsHand = vec2f(vis, 1.0);
  if (frame >= 1.0) { s.emis = vec3f(0.0); s.albedo = frameC; s.metal = 0.0; s.rough = 0.5; s.ao = 1.0; s.n = N; return s; }

  // Each pane leans and bows a little.
  let f0 = f00 * (0.9 + 0.2 * ph.x);
  var pn = N; var dirt = 0.0; var refl = ShopsRefl(vec3f(0.0), 0.5);
  if (${on('glass')}) {
    if (keep > 0.0) {
      var nz = vec3f(0.0);
      if (high) { nz = shopsTex4(s.uv / 2.5 + ph.xy, SHOPS_W, shopsLod(px * SHOPS_N / 2.5)).xwy - 0.5; }
      let tilt = ((ph.xy - 0.5) * select(0.016, 0.04, upper) + pl * (ph.z - 0.5) * select(0.012, 0.02, upper) + nz.xy * 0.006) * keep;
      pn = normalize(N + T * tilt.x + vec3f(0.0, tilt.y, 0.0));
      dirt = saturate((1.0 - smoothstep(0.0, 0.25, s.uv.y - R.open.y)) * (0.5 + nz.z * 2.0) * 0.25 + (1.0 - smoothstep(0.0, 0.06, edge)) * 0.2 + max(nz.x, 0.0) * 0.12);
    } else {
      dirt = saturate((1.0 - smoothstep(0.0, 0.25, s.uv.y - R.open.y)) * 0.125 + (1.0 - smoothstep(0.0, 0.06, edge)) * 0.2);
    }
    refl = shopsStreet(s.pos, reflect(V, pn), N, px, dist, R.ground);
  }
  let cosv = max(-dot(V, pn), 0.0);
  // Real panes never turn into full mirrors at the angles seen from the street.
  let F = min(shopsFres(f0, cosv), 0.6);

  let inside = shopsInterior(s, R, V, N, dist, px, vis);
  let face = shopsDaylight(N) + shU.light.rgb * vis / SH_PI * 0.8 * max(nl, 0.0);
  let trans = vec3f(0.86, 0.92, 0.9) * select(1.0, 0.75, upper);
  let dust = vec3f(0.5, 0.47, 0.42) * face * dirt * ${fl(0.5 * K.dust)};
  s.emis = (inside * trans * (1.0 - F) * (1.0 - dirt) + shopsMirror(refl.col, F) * tint + dust) * (1.0 - frame);
  ${Q.refl ? `if (shopsShared() && reflShopOn() && ${on('glass')}) { reflShopAt(s.pos, N); s.emis = reflShop(refl.col * tint, inside, cosv, select(0u, 1u, upper)) * (1.0 - frame); }` : ''}
  // Whatever the source leaves uncovered is sky, added by shopsEval.
  let u5 = shopsFres(0.0, cosv);
  s.albedo = mix(vec3f(max(saturate((F - u5) / max(1.0 - u5, 0.05)), 0.02)), frameC, frame);
  s.metal = 1.0 - frame; s.rough = mix(0.05 + dirt * 0.3, 0.5, frame);
  s.ao = mix(1.0 - refl.cover, 1.0, frame);
  s.n = normalize(mix(pn, N, frame));
  return s;
}

// What shopsGlazing or shopsFacade hands to the one call of shopsPane in shopsGlass.
struct ShopsAsk { on: bool, R: ShopsRoom, N: vec3f, V: vec3f, dist: f32, px: f32, frame: f32, frameC: vec3f, ph: vec3f, pl: vec2f, f00: f32, tint: vec3f };
var<private> shopsAsk: ShopsAsk;
fn shopsLater(s0: Surf, R: ShopsRoom, N: vec3f, V: vec3f, dist: f32, px: f32, frame: f32, frameC: vec3f, ph: vec3f, pl: vec2f, f00: f32, tint: vec3f) -> Surf {
  shopsAsk = ShopsAsk(true, R, N, V, dist, px, frame, frameC, ph, pl, f00, tint);
  return s0;
}
/** Opaque glazing of storefronts and of generated buildings, shaded through a single call. */
fn shopsGlass(s0: Surf) -> Surf {
  var o = s0;
  ${Q.facadeRows ? 'if (s0.family == 33u) { o = shopsFacade(s0); } else { o = shopsGlazing(s0); }' : 'o = shopsGlazing(s0);'}
  if (!shopsAsk.on) { return o; }
  let a = shopsAsk;
  o = shopsPane(o, a.R, a.N, a.V, a.dist, a.px, a.frame, a.frameC, a.ph, a.pl, a.f00, a.tint);
  o.uv = s0.uv;
  return o;
}

/** Opaque glazing over an interior. uv: metres in the room's front plane. */
fn shopsGlazing(s0: Surf) -> Surf {
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-3);
  // The stored normal, which lies in the plane of every pane. One from screen derivatives jitters and speckles the mirror.
  let N = normalize(s.n);
  let upper = s.family == 98u;
  let f00 = select(${fl(0.1 * K.f0)}, 0.16, upper);
  shopsHand = vec2f(0.0, 1.0);
  if (!${on('all')}${Q.rooms === undefined ? '' : ` || s.extra >= ${Q.rooms}u`}) {
    s.emis = shSkyFill() * 0.06; s.albedo = vec3f(f00); s.metal = 1.0; s.rough = 0.05; s.ao = 0.6; s.n = N;
    return s;
  }
  let px = shopsFoot(V, dist, N);
  let R = shopsRoomOf(s.extra, upper);
  let edge = min(min(s.uv.x - R.open.x, R.open.z - s.uv.x), min(s.uv.y - R.open.y, R.open.w - s.uv.y));
  // Mullions where the model has none.
  let bars = f32(s.param & 15u);
  var frame = 0.0;
  if (bars > 0.0) {
    let bw = (R.open.z - R.open.x) / bars; let f = (s.uv.x - R.open.x) / bw;
    let dm = min(abs(fract(f + 0.5) - 0.5) * bw, edge);
    frame = 1.0 - smoothstep(0.025 - px, 0.025 + px, dm);
  }
  let pw = select(1.6, 1.2, upper);
  let ph = shopsH(vec2f(floor(s.uv.x / pw), R.seed));
  let pl = vec2f(fract(s.uv.x / pw) * 2.0 - 1.0, (s.uv.y - (R.open.y + R.open.w) * 0.5) / max(R.open.w - R.open.y, 0.5));
  return shopsLater(s, R, N, V, dist, px, frame, vec3f(0.04), ph, pl, f00, vec3f(1.0));
}
` + (Q.facadeRows ? facadeGlassWGSL(Q, on) : '') + /* wgsl */`

/** See-through glazing in front of modelled rooms. */
fn shopsClear(s0: Surf) -> Surf {
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-3);
  // Some models lean each small pane up or down by a degree or so, which breaks the clouds near the horizon
  // into a checkerboard. Upright glass is levelled; glass that truly slopes keeps its normal.
  let n0 = normalize(s.n);
  let N = normalize(vec3f(n0.x, n0.y * smoothstep(0.05, 0.1, abs(n0.y)), n0.z));
  let strength = f32(s.param & 255u) / 255.0;
  let body = 0.2 + 0.3 * strength;
  var pn = N; var mirror = vec3f(0.0);
  if (${on('glass')}) {
    let T = shTangent(N);
    let p = vec2f(dot(s.pos, T), s.pos.y);
    let px = shopsFoot(V, dist, N);
    let keep = 1.0 - smoothstep(0.05, 0.25, px);
    if (keep > 0.0) {
      let ph = shopsH(floor(p / vec2f(1.8, 3.5)));
      var nz = 0.0;
      if (shopsHigh()) { nz = shopsTex(p / 2.5, SHOPS_W, shopsLod(px * SHOPS_N / 2.5)).x - 0.5; }
      pn = normalize(N + (T * (ph.x - 0.5) + vec3f(0.0, ph.y - 0.5, 0.0)) * 0.012 * keep + T * nz * 0.006 * keep);
    }
    let Rf = reflect(V, pn);
    ${Q.refl && Q.either ? 'reflSoft = REFL_SOFT_CLEAR;' : ''}
    let refl = shopsStreet(s.pos, Rf, N, px, dist, shopsGround(s.pos + N));
    mirror = refl.col;
    if (refl.cover < 0.999) { mirror += textureSampleLevel(shEnv, shLin, Rf, 0.5).rgb * (1.0 - refl.cover); }
  } else { mirror = shSkyFill() * 0.6; }
  let F = min(shopsFres((0.1 + 0.08 * strength) * ${fl(K.f0)}, max(-dot(V, pn), 0.0)), 0.6);
  let a = saturate(1.0 - (1.0 - F) * (1.0 - body));
  s.emis = max(shopsMirror(mirror, F) / max(a, 0.02), vec3f(2e-4));
  s.albedo = vec3f(0.0); s.alpha = a; s.metal = 0.0; s.rough = 0.05;
  ${Q.refl ? `if (shopsShared() && reflShopOn() && ${on('glass')}) { reflShopAt(s.pos, N); let g = reflShopClear(mirror, max(-dot(V, pn), 0.0), body); s.alpha = g.a; s.emis = max(g.rgb / max(g.a, 0.02), vec3f(2e-4)); }` : ''}
  return s;
}

fn shopsAwning(s0: Surf) -> Surf {
  if (!${on('grain')}) { return s0; }
  var s = shopsSurface(s0);
  let rel = s.pos - shU.eye.xyz; let dist = length(rel);
  let F = shopsFrame(shGeo);
  let p = vec2f(dot(s.pos, F[0]), dot(s.pos, F[1]));
  // Slack between the ribs of the frame.
  let near = 1.0 - smoothstep(20.0, 50.0, dist);
  if (near > 0.0) {
    let ph = p.x / 1.1 * 6.2832;
    s.n = normalize(s.n + F[0] * cos(ph) * 0.06 * near);
    s.albedo *= 1.0 - 0.06 * (0.5 + 0.5 * sin(ph)) * near;
  }
  // Sunlight passing through the cloth.
  let through = saturate(-dot(shGeo, shU.sun.xyz));
  if (through > 0.0 && dist < select(40.0, 100.0, shopsHigh())) {
    let vis = shVis(s.pos + shU.sun.xyz * 0.6, -(shU.view * vec4f(s.pos, 1.0)).z);
    s.emis += s.albedo * s.albedo / max(shLum(s.albedo), 0.05) * shU.light.rgb * (through * vis * 0.2 / SH_PI);
  }
  return s;
}
`;

/**
 * Lights glazing without the stock path: no filtered shadow, no ambient lookup, no diffuse term on the pane.
 * Returns the patched lighting code, or null when that code is unfamiliar.
 */
export function patchEval(w) {
  const at = '  let tr = shThrough(rel, dist);\n';
  const amb = /(?:let|var) amb = ((\w+)\((?:s, )?s\.pos, n, [^;]*);/.exec(w);
  if (!w.includes(at) || !amb || !w.includes('let vis = shLit * ')) return null;
  const gi = amb[2] === 'giStock';
  if (!gi && amb[2] !== 'shAmbient') return null;
  const name = (re, d) => re.exec(w)?.[1] ?? d;
  const dfg = name(/let Fd = (\w+)\(f0d, dfg\)/, 'shDfg'), bounce = name(/amb\.irr \* (\w+)\(ao, diff\)/, 'shBounce');
  const occ = name(/\w+\((\w+)\(ndv, ao, rough\), f0\)/, 'shSpecOcc'), air = name(/return ShOut\((\w+)\(s\.emis, rel, dist, tr\)/, 'shAir');
  const matte = name(/var tag = (\w+)\(select\(SH_SOLID/, 'shMatte');
  const mips = name(/textureSampleLevel\(shEnv, shLin, R, rough \* ([\d.]+)\)/, '5.0');
  const has = (h) => w.includes(`uHook_${h}(`);
  // Glazing never moves.
  const stock = amb[1].replace(/,[^,]*\bfam\b[^)]*\)*\)$/, ', false)');
  if (/\bfam\b/.test(stock)) return null;
  const code = /* wgsl */`
/** The hide term of the stock ambient light, without the rest. */
fn shopsHide(p: vec3f, n: vec3f) -> f32 {
  let xz = p.xz + n.xz * 1.2;
  let st = (xz - shU.gi.xy) * shU.gi.zw;
  let fade = shGiFade(xz, st);
  if (fade <= 0.0) { return 0.0; }
  let g = shGiAt(0, st); let r = shGiAt(1, st);
  let fl2 = saturate(dot(n.xz, n.xz));
  let ks = shFall(saturate((p.y - r.x) / max(r.y, 1.0)), r.zw);
  return min(g.x * (1.0 - fl2) * ks.x + max(g.y * fl2 + dot(g.zw, n.xz), 0.0) * ks.y, 0.95) * fade * (1.0 - fl2 * 0.2);
}
fn shopsEval(s: Surf, rel: vec3f, dist: f32, V: vec3f, depth: f32, tr: f32) -> ShOut {
  let n = normalize(s.n); let L = shU.sun.xyz;
  let alb = max(s.albedo, vec3f(0.0));
  let rough = clamp(s.rough, 0.045, 1.0); let metal = saturate(s.metal); let ao = saturate(s.ao);
  let ndv = saturate(dot(n, V)); let nl = saturate(dot(n, L));
  let f0 = mix(vec3f(0.04), alb, metal); let diff = alb * (1.0 - metal);
  let dg = textureSampleLevel(shDfgT, shLin, vec2f(rough, ndv), 0.0).rg;
  var dd = vec3f(0.0); var ds = vec3f(0.0);
  if (nl > 0.0 && shopsHand.x > 0.0) {
    let E = shU.light.rgb * (nl * shopsHand.x * shLit);
    let H = normalize(L + V); let vh = saturate(dot(V, H)); let nh = saturate(dot(n, H));
    let fr = exp2((-5.55473 * vh - 6.98316) * vh);
    let r2 = rough * rough; let a2 = r2 * r2;
    let gv = nl * sqrt(a2 + (1.0 - a2) * ndv * ndv); let gl = ndv * sqrt(a2 + (1.0 - a2) * nl * nl);
    let q = nh * nh * (a2 - 1.0) + 1.0;
    let spec = (f0 * (1.0 - fr) + fr) * (0.5 / max(gv + gl, 1e-6)) * (a2 / (SH_PI * q * q));
    ds = E * spec * (f0 * (1.0 / (dg.x + dg.y) - 1.0) + 1.0);
    if (metal < 1.0) { dd = E * diff / SH_PI * (0.96 * (1.0 - fr)); }
    ${has('direct') ? 'dd = uHook_direct(s, n, V, E, dd + ds); ds = vec3f(0.0);' : ''}
  }
  let r2 = rough * rough;
  let R = normalize(mix(reflect(-V, n), n, r2 * r2));
  var rad = vec3f(0.0); var wt = vec3f(0.0); var id = vec3f(0.0);
  // Glass lit by the shared source carries its whole reflection in s.emis.
  if (ao > 0.0 || metal < 1.0) {
    rad = textureSampleLevel(shEnv, shLin, R, rough * ${mips}).rgb;
    if (metal < 1.0) {
      // Mullions take the stock ambient light.
      var A = ${stock};
      ${has('ambient') ? 'A.irr = uHook_ambient(s, n, A.irr);' : ''}
      rad *= 1.0 - A.hide * 0.6;
      id = A.irr * ${bounce}(ao, diff) * diff / SH_PI * (1.0 - ${dfg}(vec3f(0.04), dg));
    } else {
      ${gi ? 'if (giU.k.w <= 0.0) { rad *= 1.0 - shopsHide(s.pos, n) * 0.6; }' : 'rad *= 1.0 - shopsHide(s.pos, n) * 0.6;'}
    }
    ${has('reflect') ? 'rad = uHook_reflect(s, R, rough, rad);' : ''}
    wt = ${dfg}(f0, dg) * ${bounce}(${occ}(ndv, ao, rough), f0);
  }
  ${w.includes('uWeight = w;') ? 'uWeight = wt;' : ''}
  let col = dd + ds + id + rad * wt + s.emis;
  let share = shLum(dd) / max(shLum(col), 1e-4);
  var tag = ${matte}(SH_SOLID, share);
  if (rough < 0.64 && shU.misc.w > 0.5 && depth < 240.0) {
    let k = shLum(wt) * (1.0 - smoothstep(0.48, 0.64, rough)) * (1.0 - smoothstep(156.0, 240.0, depth)) * tr;
    let q = u32(sqrt(saturate(k)) * 15.0 + 0.5);
    if (q > 0u) { tag = 512u | u32(saturate((rough - 0.05) / 0.57) * 7.0 + 0.5) | (q << 3u) | (u32(saturate(share) * 3.0 + 0.5) << 7u); }
  }
  return ShOut(${air}(col, rel, dist, tr), tag);
}
`;
  return w.replace(at, at + '  if (shopsHand.y > 0.5 && (fam == 97u || fam == 98u || fam == 33u) && any(s.albedo > vec3f(0.0))) { return shopsEval(s, rel, dist, V, depth, tr); }\n') + code;
}
