// Light under cloud, fog and haze. Lane `air`.
// Densities, onsets and ground mist follow the game's features/volumetric/medium.ts and weatherlook/air.ts.
import { smooth, mix, lum, clamp01 } from './r-wet-core.js';

/**
 * fill, keep: overcast relighting. fog: gain on all haze. thick, mist: density and brightness of thick fog.
 * clear: metres kept clear in thick fog. airSoft: softening of fogged distance. airGlow: glow toward the veiled sun.
 * airNight, airNightLift: brightness of thick fog at night and the lift of what stands near the eye in it. airLeaf, airTurf, airShape: crowns, lawns and the lift of open
 * ground in storms. airFlash: lightning. airRain: haze in rain. airStorm: density of the rain haze in daytime storms. airStormLift, airStormSky: least brightness of that haze and of the mirrored sky against the sky's light. airLift: fill near the eye in fog.
 * airVeil: the light veil thick fog lays over everything near the eye.
 */
export const TUNE = { fill: 1.3, keep: 0.7, fog: 1.0, sky: 1, clear: 0, thick: 0.7, mist: 0.55,
  airSoft: 0.6, airGlow: 1, airNight: 0.6, airNightLift: 0.15, airLeaf: 0.85, airTurf: 0.85, airShape: 1, airFlash: 1, airRain: 1, airStorm: 1.5, airStormLift: 0.6, airStormSky: 0.8, airLift: 0.3, airVeil: 0.4 };

/** Seen by every pass. rw.u_air: [0] veiled sun direction, glow; [1] lift near the eye in night fog, lift of the mirrored sky, storm haze over the low sky, softening; [2] share of cover taken, leaf, turf, shape; [3] near veil, night, lift, indoors. */
export const COMMON = /* wgsl */`
/** Radiance of the sky toward d, for reflections and as a stand-in dome. */
fn rwDome(d: vec3f) -> vec3f {
  let up = mix(rw.air.rgb, rw.zen.rgb, smoothstep(0.0, 0.6, d.y));
  let bolt = rw.light.w * (0.6 + 2.5 * pow(saturate(dot(d, rw.flash.xyz)), 6.0));
  return mix(rw.gnd.rgb, up * (1.0 + rw.u_air[1].y), smoothstep(-0.08, 0.04, d.y)) + vec3f(0.8, 0.88, 1.0) * bolt * shLum(rw.air.rgb) * 2.0;
}
`;

/** Surface passes. `s` is the RwIn of the pixel. Returns the light arriving there. */
export const SURF = /* wgsl */`
fn rwVis(s: RwIn) -> f32 { let hemi = mix(0.35, 1.0, s.n.y * 0.5 + 0.5); return mix(0.22, 1.0, saturate(s.seen.x / max(hemi * 0.95, 0.3) * 0.85)); }
fn rwIrr(s: RwIn) -> vec3f {
  let n = s.n; let side = 1.0 - abs(n.y); let hemi = mix(0.35, 1.0, n.y * 0.5 + 0.5);
  let lean = 1.0 + 0.18 * dot(n.xz, rw.m.xy);
  let foot = 1.0 - 0.2 * side * (1.0 - smoothstep(0.0, 6.0, s.climb));
  return s.skyL * (mix(0.4, 1.0, hemi) * rwVis(s) * lean * foot);
}
/** The lit colour of s under this weather, before wetness. */
fn rwLight(s: RwIn) -> vec3f {
  let src = s.src; let n = s.n; let alb = s.alb; let V = s.V; let seen = s.seen; let g = s.g; let skyL = s.skyL; let irr = s.irr;
  let leaf = s.leaf; let glass = s.glass; let turf = s.turf; let d = s.d; let vis = rwVis(s);
  var col = src;
  // Light under a closed deck: even, from above, shaped by how much sky each face sees.
  let over = rw.a.x;
  if (over > 0.0) {
    // The environment has already dimmed the sun. What is left is baked sun bounce and pre-lit reflections:
    // pull stray brightness toward what an even dome gives and take the cast out of the light.
    var want: vec3f; var hold = rw.k.w;
    let l0 = max(shLum(src), 1e-5);
    if (leaf) {
      let l = max(shLum(alb), 0.01);
      want = alb * clamp(0.09 / l, 0.6, 1.6) * skyL * (1.6 * (0.8 + 0.3 * n.y) * mix(0.6, 1.0, seen.y));
    } else if (glass) {
      // Glass keeps what it shows, with sunlit pre-lit reflections held down.
      let cap = shLum(rw.air.rgb) * 0.8;
      want = mix(vec3f(l0), src, 0.6) / l0 * (l0 / (1.0 + l0 / max(cap, 1e-3)));
      hold = 0.0;
    } else {
      let ndv = saturate(dot(n, V));
      let sheen = (0.03 + 0.2 * pow(1.0 - ndv, 5.0) * (1.0 - g.rough * 0.8)) * vis;
      want = alb * (1.0 - g.metal) * irr + irr * sheen * mix(vec3f(1.0), alb * 3.0, g.metal);
    }
    let lw = max(shLum(want), 1e-5);
    let ratio = clamp(l0 / lw, 0.3, 3.0);
    let level = lw * pow(ratio, hold);
    let calm = mix(want / lw, src / l0, select(select(mix(0.45, 0.85, max(turf, rw.x.y)), 0.6, leaf), 0.0, glass));
    col = mix(src, calm * level, over * rw.f.w);
    // Under storm cloud open ground keeps more light and foliage less. Neutral in overcast and rain.
    let shape = rw.u_air[2].w;
    if (shape > 0.0) {
      if (leaf) { col *= mix(1.0, rw.u_air[2].y, over); }
      else if (!glass) {
        let form = 1.0 + shape * (0.4 * smoothstep(0.5, 1.0, n.y) - 0.2 * smoothstep(0.0, -0.8, n.y));
        col *= mix(1.0, form * mix(1.0, rw.u_air[2].z, turf), over);
      }
    }
  }
  // Thick fog fills the shade near the eye.
  if (rw.x.y > 0.0 && !glass) {
    let near = rw.x.y * (1.0 - rw.x.x) * (1.0 - smoothstep(10.0, 60.0, d));
    col *= 1.0 + near * rw.u_air[3].z * select(1.0, 0.4, leaf);
    // At night lamp light spread through the fog fills what stands near.
    if (rw.u_air[1].x > 0.0) { col *= 1.0 + rw.u_air[1].x * (1.0 - smoothstep(10.0, 80.0, d)) * (1.0 - smoothstep(0.3, 1.5, shLum(col))); }
    // Fog mutes colour, most of all in grass and leaves.
    col = mix(col, vec3f(shLum(col)), rw.x.y * (1.0 - rw.x.x) * select(mix(0.08, 0.15, turf), 0.15, leaf));
  }
  if (rw.light.w > 0.0) {
    let facing = 0.3 + 0.7 * saturate(dot(n, rw.flash.xyz) * 0.6 + 0.4);
    col += alb * vec3f(0.8, 0.88, 1.0) * (rw.light.w * facing * mix(0.3, 1.0, seen.y) * (shLum(skyL) * 3.0 + 0.3));
  }
  return col;
}
`;

/** Passes that lay fog: `dry` and `comp`. noiseT and rep are bound. */
export const FOG = /* wgsl */`
fn rwPath(h: f32, dh: f32, len: f32, H: f32) -> f32 {
  let a = max(h, 0.0); let k = clamp((max(h + dh, 0.0) - a) / H, -20.0, 40.0);
  return len * exp(-a / H) * select(1.0, (1.0 - exp(-k)) / k, abs(k) > 1e-3);
}
fn rwAir(dir: vec3f) -> vec3f {
  let bolt = rw.light.w * (0.5 + 1.5 * pow(saturate(dot(dir, rw.flash.xyz)), 4.0));
  let thick = rw.x.y;
  // Fog is a little dimmer looking down, where the ground gives back less.
  let low = mix(1.0, mix(0.85, 1.0, smoothstep(-0.5, 0.0, dir.y)) * (1.0 + 0.08 * smoothstep(0.0, 0.7, dir.y)), thick);
  // The veiled sun glows broadly through the fog.
  let toward = saturate(dot(dir, rw.u_air[0].xyz));
  let glow = 1.0 + rw.u_air[0].w * (toward * toward - 0.1);
  let l = shLum(rw.air.rgb);
  let rise = 1.0 + 0.15 * saturate(dir.y * 3.0) * (1.0 - max(thick, rw.u_air[2].w));
  return rw.air.rgb * (low * glow * rise) + vec3f(0.8, 0.88, 1.0) * bolt * max(l, 0.04) * 1.5;
}
/** 1 under a solid roof. Tree crowns hold back at most 0.6 of the rain. */
fn rwRoofed(p: vec3f) -> f32 { let c = rwCover(p); return (1.0 - smoothstep(0.15, 0.35, c.x)) * saturate(c.w); }
/** Metres of covered air from the eye along dir, up to dist. */
fn rwCovered(dir: vec3f, dist: f32) -> f32 {
  let reach = min(dist, mix(20.0, 30.0, rw.u_air[3].w));
  var t = 0.8; var was = 0.0;
  for (var i = 0; i < 10; i++) {
    let at = min(t, reach);
    if (rwRoofed(shU.eye.xyz + dir * at) < 0.5) { return 0.5 * (was + at); }
    if (at >= reach) { return reach; }
    was = at; t *= 1.5;
  }
  return reach;
}
/** Optical depth of the air along rel, skipping its first \`skip\` metres. */
fn rwTau(rel: vec3f, dist: f32, skip: f32) -> f32 {
  let h = shU.eye.y - rw.b.z + rel.y * skip / max(dist, 1e-3);
  let dh = rel.y * (1.0 - skip / max(dist, 1e-3));
  let gone = max(dist - skip - rw.y.w, 0.0);
  let len = gone * gone / (gone + rw.f.x);
  var tau = rw.b.x * rwPath(h, dh, len, rw.b.y);
  if (rw.f.y > 0.0) { tau += rw.f.y * rwPath(h, dh, len, rw.f.z); }
  return tau;
}
/** Light spread sideways by fog: a few taps around the pixel, leaving out what stands in front. */
fn rwSoften(col: vec3f, vp: vec3f, amount: f32) -> vec3f {
  let d = -vp.z; let c = toUV(vp) * shU.size.xy; let px = vec2i(c);
  let r = max(1.5, shU.size.y * 0.006 * amount);
  let here = max(textureLoad(colT, clamp(px, vec2i(0), vec2i(shU.size.xy) - 1), 0).rgb, vec3f(0.0));
  var sum = here; var wsum = 1.0;
  var taps = array<vec2f, 4>(vec2f(0.92, 0.38), vec2f(-0.38, 0.92), vec2f(-0.92, -0.38), vec2f(0.38, -0.92));
  for (var i = 0; i < 4; i++) {
    let q = clamp(vec2i(c + taps[i] * r), vec2i(0), vec2i(shU.size.xy) - 1);
    let z = zAt(q);
    // Only what lies at a like depth, so sky does not bleed into crowns.
    let w = 1.0 - smoothstep(0.1, 0.3, abs(z / d - 1.0));
    sum += min(max(textureLoad(colT, q, 0).rgb, vec3f(0.0)), here * 4.0 + rw.air.rgb) * w; wsum += w;
  }
  let gain = clamp((col + 0.002) / (here + 0.002), vec3f(0.3), vec3f(3.0));
  return max(col + (sum / wsum - here) * gain * saturate(amount), vec3f(0.0));
}
fn rwFog(col: vec3f, vp: vec3f) -> vec3f {
  if (rw.air.w <= 0.0) { return col; }
  let rel = dirW(vp); let dist = max(length(rel), 1e-3); let dir = rel / dist;
  var skip = 0.0;
  if (rw.u_air[2].x > 0.0) {
    let tip = max(dist - 0.6, 0.0);
    skip = rwCovered(dir, tip);
    // A surface inside the same covered space keeps a little haze outdoors and none indoors.
    skip = select(skip, dist, skip >= tip) * mix(0.85, 1.0, rw.u_air[3].w) * rw.u_air[2].x;
  }
  let open = max(dist - skip, 0.0);
  var f = 1.0 - exp(-rwTau(rel, dist, skip));
  // Standing inside thick fog, even the nearest things wear a light veil.
  f = 1.0 - (1.0 - f) * (1.0 - rw.u_air[3].x * smoothstep(0.0, 8.0, open));
  f *= rw.air.w;
  var c = col;
  let soft = rw.u_air[1].w * smoothstep(0.15, 0.7, f);
  if (soft > 0.02) { c = rwSoften(col, vp, soft); }
  let air = rwAir(dir);
  // Lamps and their halos were dimmed by the air once already.
  let lit = rw.u_air[3].y * smoothstep(1.5, 6.0, shLum(c) / max(shLum(air), 1e-3));
  return mix(c, air, f * (1.0 - 0.6 * lit));
}
fn rwSky(src: vec3f, st: vec2f) -> vec3f {
  let dir = normalize(dirW(vpos(st, 1.0))); let h = shU.eye.y - rw.b.z;
  var sky = src;
  if (rw.zen.w > 0.0) {
    let q = dir.xz / (max(dir.y, 0.0) + 0.12);
    let cl = textureSampleLevel(noiseT, rep, q * 0.35 + rw.b.w * 0.002, 0.0).r * 0.65 + textureSampleLevel(noiseT, rep, q * 0.9, 0.0).g * 0.35;
    sky = mix(src, rwDome(dir) * mix(1.0, 0.75 + 0.5 * cl, smoothstep(0.0, 0.3, dir.y)), rw.zen.w);
  }
  if (rw.light.w > 0.0 && rw.zen.w <= 0.0) {
    // The environment lights the deck with a fixed strength that whites it out. Hold the flash in proportion to the deck.
    let deck = max(shLum(rw.air.rgb), 0.02);
    let toward = pow(saturate(dot(dir, rw.flash.xyz)), 6.0);
    let l = max(shLum(sky), 1e-4);
    let fl = saturate(rw.light.w * 2.5);
    let most = deck * (2.0 + fl * (1.5 + 4.0 * toward));
    let held = select(l, most + (l - most) / (1.0 + (l - most) / most * 4.0), l > most);
    sky *= mix(1.0, held / l, saturate(rw.light.w * 10.0));
  }
  let air = rwAir(dir);
  // Haze meets the sky at the horizon. Higher up the environment's sky carries its own veil.
  let len = min(rw.b.y, 120.0) / (max(dir.y, 0.0) + 0.03);
  let f = (1.0 - exp(-rw.b.x * len * exp(-max(h, 0.0) / rw.b.y))) * rw.air.w;
  let reach = mix(1.0 - smoothstep(0.0, 0.25, dir.y), 1.0, rw.zen.w);
  var k = f * reach * mix(0.5, 1.0, smoothstep(0.001, 0.008, rw.b.x));
  // Thick fog closes over the whole sky, so far shapes dissolve into it without an edge.
  k = max(k, rw.x.y * rw.air.w * mix(1.0, 0.8, smoothstep(0.05, 0.7, dir.y)));
  // Storm haze climbs over the low sky too, so far towers fade into it.
  k = max(k, rw.u_air[1].z * rw.air.w * (1.0 - smoothstep(0.05, 0.45, dir.y)));
  let lit = rw.u_air[3].y * smoothstep(1.5, 6.0, shLum(sky) / max(shLum(air), 1e-3));
  return mix(sky, air, k * (1.0 - 0.6 * lit));
}
`;

const COOL = [0.89, 1, 1.16], NIGHTFOG = [1.08, 1, 0.92];

/** Whether the eye stands under a roof, as far as the CPU can tell. */
function roofed(W, x, y, z) {
  const S = W.link?.shelter;
  if (S?.live && typeof S.covers === 'function' && S.covers(x, y, z)) return true;
  return !!W.cover?.blocked?.(x, z);
}

export async function make(ctx, W, C) {
  const air = [0, 0, 0], zen = [0, 0, 0];
  let under = 0, inside = 0;
  return {
    fill(u, own, f, k) {
      const { tune, E, shared, put } = k;
      const damp = smooth(0.0014, 0.0032, W.fog), thick = smooth(0.006, 0.02, W.fog), storm = clamp01(W.storm);
      const night = smooth(0.2, 0.9, W.night), day = smooth(-0.04, 0.08, E.sunDir[1]);
      const ease = W.snap ? 1 : 1 - Math.exp(-Math.max(0, f.dt || 0) * 4);
      // Dry overcast keeps the air clear, as in the game's weatherlook.
      const squall = storm * (1 - thick) * day;
      const gain = mix(mix(0.5, 1.2 * tune.airRain * mix(1, tune.airStorm, squall), damp), tune.thick, thick);
      // Thick fog is one deep, even layer.
      u[4] = W.fog * tune.fog * gain; u[5] = mix(W.fogHeight, Math.max(W.fogHeight, 100), thick);
      // r-tod already lifts the baked light with rEnv.flash.
      put(8, W.light, (shared.rTod ? W.flash * 0.4 : W.flash) * tune.airFlash);

      // Thick fog by day sits nearer the light on the ground than the raw horizon colour does. Fog and storm air
      // are neutral to faintly cool, like the sky at the horizon.
      const A = Math.max(lum(W.air), 1e-5), L = Math.max(lum(W.light), 1e-5);
      const level = mix(A, Math.min(A, L * 1.8) * tune.mist / 0.62, day);
      const calm = Math.max(thick, storm) * day;
      // The storm deck's mean lies far under the light it sheds; haze and mirrored sky keep nearer that light.
      const lift = mix(1, Math.max(1, (L * tune.airStormLift) / A), squall), seen = mix(1, Math.max(1, (L * tune.airStormSky) / A), squall);
      own[5] = seen / lift - 1; own[6] = 0.85 * squall;
      for (let i = 0; i < 3; i++) {
        const chroma = mix(W.air[i] / A, COOL[i], 0.8 * calm);
        // Night fog is dimmer and a touch warmer; lamps light it in r-wet-night-fog.js.
        air[i] = chroma * mix(A, level, thick) * mix(1, tune.airNight * NIGHTFOG[i], thick * night) * lift;
        zen[i] = mix(E.zenithColor[i], W.air[i] * 1.3 * lift, W.deck) * tune.sky;
      }
      put(12, air, C.is('fog') ? W.haze : 0);
      put(16, zen, k.standIn() * smooth(0.2, 0.9, W.deck));
      u[28] = tune.fill; u[31] = tune.keep;
      const az = Math.atan2(E.keyDir[2], E.keyDir[0]) + 0.6; u[32] = Math.cos(az); u[33] = Math.sin(az);
      u[36] = mix(mix(40, 12, damp), 4, thick);
      u[37] = 0.004 * W.rain * (1 - 0.3 * storm) * (1 - thick); u[38] = 3;
      // Once tod relights the baked volume, less is left to correct here. Fog closes the sky as a deck does.
      u[39] = shared.rTod ? 0.6 : 1;
      if (k.over > 0) u[0] = Math.max(k.over, thick * (1 - smooth(0.2, 0.8, W.night)));
      u[41] = thick; u[47] = tune.clear * thick;

      const high = C.is('high');
      own[0] = E.sunDir[0]; own[1] = Math.max(E.sunDir[1], 0.1); own[2] = E.sunDir[2];
      own[3] = 0.2 * tune.airGlow * day * thick;
      own[4] = tune.airNightLift * night * thick;
      own[7] = high ? tune.airSoft * thick : 0;
      const e = f.eye, to = W.cover && (W.indoors || roofed(W, e[0], e[1], e[2])) ? 1 : 0;
      under += (to - under) * ease; if (under < 0.01 && !to) under = 0;
      inside += ((W.indoors ? 1 : 0) - inside) * ease;
      E.rwFog = C.is('fog') ? thick * (1 - inside) : 0;
      E.rwVeil = C.is('fog') ? Math.max(thick * night, squall) * (1 - inside) : 0;
      const shape = storm * (1 - thick);
      own[8] = under;
      own[9] = mix(1, tune.airLeaf, shape); own[10] = mix(1, tune.airTurf, shape); own[11] = tune.airShape * shape;
      own[12] = 0.08 * tune.airVeil * thick; own[13] = night; own[14] = tune.airLift; own[15] = inside;
    },
  };
}
