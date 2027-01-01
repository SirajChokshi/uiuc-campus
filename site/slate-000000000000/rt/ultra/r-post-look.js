// The display transform of r-post.
// It is the game's filmic curve and Oklab grade (features/grade/transform.ts, tone.ts) with the firmer mid-tone
// contrast and lighter brick deepening of grade/daywalls.ts.

import { fl } from '../shade-gpu.js';

export const GREY = Math.log2(0.18);

export const LOOK = {
  /** Curve of the game's daylight grade, then the offsets of daywalls.ts. */
  curve: [1.92, 1.0681, 0.16544],
  contrast: 0.35, pivot: 0.15, highAt: 2.5, high: 0.01,
  lift: 0.37 + 0.12, liftFrom: -2.2 + 0.5, liftMost: 2,
  sat: 1.18,
  /** Lightness taken from sunlit brick and chroma added to brick. */
  brickDeep: 0.21 - 0.07, brickChroma: 0.06 - 0.03,
  leafDeep: 0.04, leafChroma: -0.08, leafTurn: 2,
  /** Chroma taken from the brightest, most vivid greens, and the lightness over which that sets in. */
  leafCalm: 0.18, leafCalmFrom: [0.55, 0.8],
  skyChroma: 0.3, skyTurn: -8,
  neutral: -0.2, navy: 0.4,
  /** Stops above grey over which chroma fades to white. */
  fade: [1.6, 6.5], fadeCurve: 1.3,
  /** Faint warmth in the highlights and coolness in the shade, as Oklab (a, b) at mid lightness. */
  warmHigh: [0.001, 0.004], coolLow: [0, -0.002],
  /** Share of the gamut left untouched before chroma is compressed. */
  knee: 0.75,
};

export const toneCurve = ([a, b, c], x) => Math.min(1, x ** a / (b * x ** (a * 0.99) + c));

/** The steeper curve through the old value at the pivot and near the old value in the highlights. */
export function solveCurve(L = LOOK) {
  const a = L.curve[0] + L.contrast, x1 = 0.18 * 2 ** L.pivot, x2 = 0.18 * 2 ** L.highAt;
  const y1 = toneCurve(L.curve, x1), y2 = toneCurve(L.curve, x2) + L.high;
  const r1 = x1 ** a / y1, q1 = x1 ** (a * 0.99), b = (x2 ** a / y2 - r1) / (x2 ** (a * 0.99) - q1);
  return [a, b, r1 - b * q1];
}

const dir = (d) => `vec2f(${fl(Math.cos((d * Math.PI) / 180))}, ${fl(Math.sin((d * Math.PI) / 180))})`;

/** `rpostShow(c, curve, lift)`: exposed linear RGB to sRGB. `lift` is share, start and most. Needs `rpostLum`. */
export const showWGSL = (L = LOOK) => /* wgsl */`
fn rpostRamp(x: f32, a: f32, b: f32) -> f32 { return saturate((x - a) / (b - a)); }
fn rpostPeak(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }
fn rpostLow(v: vec3f) -> f32 { return min(v.x, min(v.y, v.z)); }
fn rpostRGB(k: vec3f) -> vec3f {
  let c = k * k * k;
  return vec3f(dot(c, vec3f(4.0767416621, -3.3077115913, 0.2309699292)), dot(c, vec3f(-1.2684380046, 2.6097574011, -0.3413193965)), dot(c, vec3f(-0.0041960863, -0.7034186147, 1.707614701)));
}
fn rpostReach(o: vec3f, l: f32) -> f32 { let d = o - l; return max(max(rpostPeak(d) / max(1.0 - l, 1e-5), -rpostLow(d) / max(l, 1e-5)), 1e-5); }
fn rpostShow(rgb: vec3f, curve: vec3f, lift: vec3f) -> vec3f {
  let y = rpostLum(rgb); let top = rpostPeak(rgb) - y;
  let t = saturate((log2(max(y + top * 0.12, 1e-6)) - ${fl(GREY + L.fade[0])}) / ${fl(L.fade[1] - L.fade[0])});
  let fade = pow(max(1.0 - t * t * (3.0 - 2.0 * t), 1e-6), ${fl(L.fadeCurve)});
  let n = max(y + top * fade * 0.12, 1e-6);
  let deep = ${fl(GREY)} + lift.y - log2(n); let knee = clamp(deep + 1.2, 0.0, 2.4);
  let m = n * exp2(min((knee * knee * (0.25 / 1.2) + max(deep - 1.2, 0.0)) * lift.x, lift.z));
  let toe = pow(min(m, 21.6), curve.x);
  let c = rgb * (min(toe / (pow(toe, 0.99) * curve.y + curve.z), 1.0) / n);
  let lms = pow(max(vec3f(dot(c, vec3f(0.4122214708, 0.5363325363, 0.0514459929)), dot(c, vec3f(0.2119034982, 0.6806995451, 0.1073969566)), dot(c, vec3f(0.0883024619, 0.2817188376, 0.6299787005))), vec3f(1e-12)), vec3f(1.0 / 3.0));
  var grey = dot(lms, vec3f(0.2104542553, 0.793617785, -0.0040720468));
  let off = lms - grey;
  let vivid = saturate((rpostPeak(off) - rpostLow(off)) / max(grey, 1e-3) * 2.5);
  let rich = off * ((${fl(L.sat - 1)} * (1.0 - vivid * 0.5) + 1.0) * fade);
  let ab = vec2f(dot(rich, vec3f(1.9779984951, -2.428592205, 0.4505937099)), dot(rich, vec3f(0.0259040371, 0.7827717662, -0.808675766)));
  let len = sqrt(dot(ab, ab) + 1e-8); let dir = ab / len; let rel = len / max(grey, 0.05);
  let coloured = smoothstep(0.04, 0.095, rel);
  let brick = rpostRamp(dot(dir, ${dir(42)}), 0.8, 0.96) * coloured; let leaf = rpostRamp(dot(dir, ${dir(128)}), 0.82, 0.95) * coloured;
  let blue = dot(dir, ${dir(258)});
  let sky = smoothstep(0.8, 1.0, blue) * smoothstep(0.55, 0.75, grey) * smoothstep(0.018, 0.048, rel);
  let u = rpostRamp(grey, 0.36, 1.26); let taken = u * (2.0 - u) * (brick * ${fl(L.brickDeep)} + leaf * ${fl(L.leafDeep)});
  let navy = rpostRamp(blue, 0.5, 0.9) * rpostRamp(grey, 0.5, 0.25);
  let calm = leaf * smoothstep(${fl(L.leafCalmFrom[0])}, ${fl(L.leafCalmFrom[1])}, grey) * smoothstep(0.07, 0.13, len);
  let cg = 1.0 + brick * ${fl(L.brickChroma)} + leaf * ${fl(L.leafChroma)} - calm * ${fl(L.leafCalm)} + sky * ${fl(L.skyChroma)} + (1.0 - coloured) * (1.0 - sky) * ${fl(L.neutral)} - navy * ${fl(L.navy)} - taken;
  let cast2 = mix(vec2f(${L.coolLow.map(fl).join(', ')}), vec2f(${L.warmHigh.map(fl).join(', ')}), smoothstep(0.3, 0.8, grey)) * (2.0 * grey * fade);
  let o2 = (ab + vec2f(-ab.y, ab.x) * radians(leaf * ${fl(L.leafTurn)} + sky * ${fl(L.skyTurn)})) * cg + cast2;
  let tinted = vec3f(0.3963377774, -0.1055613458, -0.0894841775) * o2.x + vec3f(0.2158037573, -0.0638541728, -1.291485548) * o2.y;
  grey *= 1.0 - taken;
  let L = min(grey, 1.0);
  let r = rpostReach(rpostRGB(tinted + L), L * L * L); let e = max(r - ${fl(L.knee)}, 0.0) / ${fl(1 - L.knee)};
  let o = rpostRGB(tinted * ((min(r, ${fl(L.knee)}) + e / (e + 1.0) * ${fl(1 - L.knee)}) / r) + L);
  let l = saturate(rpostLum(o));
  let f = saturate((o - l) / max(rpostReach(o, l), 1.0) + l);
  return select(1.055 * pow(f, vec3f(1.0 / 2.4)) - 0.055, f * 12.92, f <= vec3f(0.0031308));
}
`;
