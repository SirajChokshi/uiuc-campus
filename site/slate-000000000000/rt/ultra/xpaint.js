// Fading and wear of road markings, following the age of the road they lie on. Replaces the body of matRoadPaint
// after wwear.js. Runs on plans already generated; `?xpaint=0` keeps wwear's paint.
//
// Age mostly thins and fades the coat in stretches a metre or two long. Chips stay a few centimetres across and
// few enough that lines never break into chunks.
// The pattern lies in world space. Lines along the traffic never read the measure across the stripe, which drifts
// where the game cut a piece askew, so they keep their full width.
import { fl } from '../shade-gpu.js';

const TUNE = {
  tile: 1.5,                 // metres per repeat of the chip noise: features of about 38, 12 and 3 cm
  line: [0.04, 0.15],        // share of paint lost on lines along the traffic, fresh and old
  cross: [0.05, 0.16],       // the same on crossings, stop bars and symbols
  scrub: [0.05, 0.16],       // added where wheels cross
  most: 0.15,                // ceiling on that share for lines along the traffic
  coat: 0.3,                 // share of that wear broad coats take
  gather: 0.045,             // how strongly wear gathers in stretches
  film: 0.15,                // paint left where it has chipped off
  thin: [0.02, 0.16],        // cover lost as the coat wears thin
  fade: [0.02, 0.16],        // colour lost to sun
  dim: [0.0, 0.06],          // brightness lost to grime
};
/** Slope of the logistic curve fitted to the spread of the chip field below. */
const SLOPE = 5.8;

const span = ([a, b], t = 'old') => `(${fl(a)} + ${fl(b - a)} * ${t})`;

const HEAD = 'fn matRoadPaint(F: matRoadF, r0: matRoadS, uv: vec2f, ux: vec2f, uy: vec2f, shape: u32, ex: u32, tint: vec3f) -> matRoadS {';

const HELP = /* wgsl */`
/** How old this marking is, 0 fresh to 1 old. The game halves the wear it stores on lines along the traffic. */
fn xpaintAge(F: matRoadF, ex: u32, shape: u32) -> f32 {
  let a = f32((ex >> 3u) & 7u) / 7.0;
  let road = saturate((F.age - 0.12) / 0.62);
  if (shape == 0u) { return saturate(mix(road, saturate((a * 2.0 - 0.25) / 0.65), 0.45)); }
  return saturate(mix(road, saturate((a - 0.15) / 0.6), 0.6));
}
`;

function body(ground) {
  const k = 1 / TUNE.tile;
  return /* wgsl */`${HEAD}
  let reachI = ex & 7u; let conc = ((ex >> 6u) & 1u) != 0u;
  var r = r0;
  let hw = select(array<f32, 4>(0.06, 0.1, 0.15, 0.25)[reachI & 3u], 0.3, reachI == 4u);
  // Only markings across the traffic have a trustworthy measure across the stripe.
  let lined = reachI < 5u;
  let edged = lined && !F.lined;
  let edgeD = hw - abs(uv.y);
  let rim = select(0.0, 1.0 - smoothstep(0.0, 0.03, edgeD), edged) * (1.0 - smoothstep(0.01, 0.05, F.c.px));
  let on = select(0.0, 1.0, F.wear);
  let aged = xpaintAge(F, ex, shape) * on;
  let old = select(aged, sqrt(aged), F.lined);
  let coat = select(1.0, ${fl(TUNE.coat)}, shape == 2u);
  // Broad coats such as bike lanes keep close to their earlier tone.
  let mark = select(1.0, 0.0, shape == 2u);

  // Stretches where the coat has suffered more, from the noise the ground already read.
  let worn = (wwearN.x * 0.5 + wwearN.y * 0.9 + wwearN.z * 0.5) * 3.3;
  let scrub = select(max(r.path, r.rub), r.path * 0.25, F.lined) * on;
  let mean = clamp((select(${span(TUNE.cross)}, ${span(TUNE.line)}, F.lined) * coat + scrub * ${span(TUNE.scrub)} + rim * 0.12) * mix(0.5, 1.0, on), 0.01, select(0.4, ${fl(TUNE.most)}, F.lined));

  // Chips. The footprint is held to what the sampler filters along the view.
  let seen = (1.0 - smoothstep(0.05, 0.14, F.c.px)) * select(0.0, 1.0, F.det && F.hi && F.wear);
  var keep = 1.0 - mean;
  var thin = 0.0; var grit = 0.0; var rub = 0.0;
  if (seen > 0.0) {
    let turn = mat2x2f(0.6, 0.8, -0.8, 0.6) * ${fl(k)};
    let q = turn * F.c.p;
    let n = textureSampleGrad(shNoiseT, roadSmp, q, turn * F.c.dx, turn * F.c.dy).rgb - 0.5;
    // Angular flakes up close, on a skewed lattice the noise bends.
    let close = 1.0 - smoothstep(0.006, 0.02, F.c.px);
    var flake = 0.0;
    if (close > 0.0) {
      let g = F.c.p * 45.0 + n.rg * 2.5;
      let sk = vec2f(g.x - g.y * 0.577, g.y * 1.155);
      let f = fract(sk);
      flake = (roadH(floor(sk) + step(1.0, f.x + f.y) * 0.37).x - 0.5) * close;
    }
    // Hairline cracks along contours of the noise.
    let crack = (1.0 - smoothstep(0.0, 0.025 + F.c.px * 1.5, abs(n.g + n.b * 0.08))) * smoothstep(0.0, 0.25, n.r) * close;
    let e = n.r * 0.3 + n.g * 0.65 + n.b * 0.65 + flake * 0.4 + (0.5 - r.s.h) * 0.12 - crack * 0.2;
    let cut = log(mean / (1.0 - mean)) / ${fl(SLOPE)} + clamp(worn, -1.5, 1.5) * ${fl(TUNE.gather)} * (0.5 + old);
    let soft = clamp(0.03 + F.c.px * 2.5, 0.03, 0.22);
    keep = mix(keep, smoothstep(cut - soft, cut + soft, e), seen);
    thin = (1.0 - saturate((e - cut) * 3.5)) * seen;
    grit = (n.b * 0.5 + flake * 0.4) * seen;
    rub = n.r * seen;
  }
  keep = mix(select(0.12, ${fl(TUNE.film)}, F.lined), 1.0, keep);

  let fpv = max(abs(ux.y) + abs(uy.y), 0.006);
  let cover = select(1.0, mix(saturate((edgeD - 0.004 - (r.s.h - 0.5) * 0.016) / fpv + 0.3), 1.0, smoothstep(0.1, 0.5, fpv / hw)), lined && !F.lined);
  let a = keep * cover * (1.0 - r.joint * 0.6);
  // A thin coat: the ground's tone, grain and relief carry through it.
  let ground = ${ground};
  let stretch = clamp(worn, -1.5, 1.5) * on;
  // The coat wears thin in soft patches before it lets go.
  let rubbed = clamp(${span(TUNE.thin)} * (1.0 + stretch * 0.7 - rub * 1.8), 0.0, 0.35) * on;
  let body = mix(0.86, 1.0 - rubbed, mark) - thin * 0.12 - scrub * 0.08;
  let pc = matRoadPaintCol(tint) * (clamp(mix(1.0, ground, 0.4), 0.8, 1.15) * (1.0 + ((r.s.h - 0.5) * 0.45 + grit * 0.3) * mix(0.5, 1.0, mark) + (r.ero - 0.5) * 0.12) * (1.0 - scrub * 0.14));
  // Sun bleaches the colour and road dust greys and warms it.
  let fade = mix(0.12, ${span(TUNE.fade)} + (stretch - rub * 2.0) * 0.04, mark) * on;
  let dim = mix(0.1, max(${span(TUNE.dim)} + stretch * 0.03, 0.0), mark) * on;
  let dust = mix(pc, vec3f(shLum(pc)), saturate(fade)) * (1.0 - dim) * mix(vec3f(1.0), vec3f(1.0, 0.975, 0.93), old);
  r.s.col = mix(r.s.col, dust, saturate(a * body));
`;
}

/** Swaps in the aged paint. Leaves the code alone when the paint function has another shape. */
export function age(code) {
  const i = code.indexOf(HEAD), j = i < 0 ? -1 : code.indexOf('  r.s.rough = mix(r.s.rough,', i);
  const ground = i < 0 || j < 0 ? null : /let ground = ([^;]*);/.exec(code.slice(i, j))?.[1];
  if (!ground || !code.includes('var<private> wwearN: vec3f;')) { console.warn('xpaint: unfamiliar paint shading'); return code; }
  return code.slice(0, i) + HELP + body(ground) + code.slice(j);
}
