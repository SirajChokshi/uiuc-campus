// wpond: calmer, clearer still water closer to the game's Ultra surface (world/realism/water-leap.ts,
// water-leap-optics.ts, water-bodyb-leap.ts, water-light-leap-look.ts). It takes the place of wland's response
// for ponds, lakes, garden ponds and ditches, through the same hook points, so creeks and canals are untouched.
//   ?wpond=0 keeps wland's and wflow's response.
import { fl, v3 } from '../shade-gpu.js';
import { READ_WGSL } from './wpond2-ssr.js';

export const POND = {
  wave: 1.4,      // strength of wind ripples against the game's
  blur: 0.1,      // metres; finer ripples are smoothed away
  side: 0.45,     // share of the sideways tilt the trace follows, so ripples draw out across the view
  ease: 0.45,     // how far the traced ray leans back to level up close, as in the game
  easeFar: 0.7,   // and from 80 m
  near: 1.3,      // gain on Fresnel up close
  far: 2.0,       // and from 60 m
  sun: 1.0,       // sunlight returned by the body
  fill: 1.5,      // sky light returned by the body
  rich: 1.35,     // saturation of mirrored scenery
  gain: 1.15,     // gain on mirrored scenery
  sky: 2.5,       // gain on mirrored sky low over the horizon
  skyHigh: 1.0,   // and high up
  skyRich: 0.8,   // saturation of mirrored sky, over each kind's own
  soft: 0.07,     // roughness handed to the trace; gpu's wading rings (spray-1) find water at 0.2 or less
  glint: 0.12,
  reach: 24,      // cells of 8 m a ray from water walks through the reflection grid
  line: 0.02,     // height of the far tree line, as the sine of its elevation
};

/**
 * By kind index of the game's water: body under sky light and under sun, rms slope of ripples, saturation and
 * gain of mirrored sky, and 1 for running water.
 */
export const KINDS = {
  0: { shade: [0.040, 0.043, 0.012], sun: [0.058, 0.064, 0.026], slope: 0.026, sky: [0.95, 1.12], run: 0 },
  1: { shade: [0.050, 0.047, 0.004], sun: [0.140, 0.130, 0.006], slope: 0.022, sky: [0.5, 1.0], run: 0 },
  4: { shade: [0.044, 0.044, 0.010], sun: [0.070, 0.068, 0.028], slope: 0.035, sky: [1.0, 1.15], run: 1 },
  6: { shade: [0.040, 0.044, 0.009], sun: [0.062, 0.066, 0.018], slope: 0.02, sky: [0.65, 1.03], run: 0 },
};

/** rms slope of the baker's ripple map (d-ground-mats.mjs), and the game's usual breeze. */
const BAKED = 0.04, BREEZE = (0.35 + Math.hypot(1.8, 1.8) / 5) * 1.1;
const WIND = [Math.SQRT1_2, -Math.SQRT1_2], PERIOD = 3.6 * 256; // as wflow's clock
/** The game's cascades: metres across, turn from the wind, weight. */
const CASCADES = [[23, -0.25, 0.55], [6.7, 0.2, 0.75], [2.3, -0.7, 0.6]];

const pick = (kinds, f) => {
  const [a, ...rest] = kinds;
  return rest.reduce((e, k) => `select(${e}, ${f(KINDS[k])}, k == ${k + 1}u)`, f(KINDS[a]));
};

function cascade([size, turn, w], gain = '1.0') {
  const c = Math.cos(turn), s = Math.sin(turn), h = [WIND[0] * c - WIND[1] * s, WIND[0] * s + WIND[1] * c];
  const v = Math.sqrt((9.81 * size) / 6 / (2 * Math.PI)) * 0.6, rate = Math.max(1, Math.round((v * PERIOD) / size)) / PERIOD;
  return `wpondLayer(p, gx, gy, vec2f(${fl(h[0])}, ${fl(h[1])}), ${fl(1 / size)}, fract(time * ${rate.toPrecision(9)})) * (${fl(w)} * ${gain})`;
}

/** Surface and lighting of still water, in place of wland's waterWGSL. */
export function pondWGSL(kinds, { K = (n) => fl(POND[n]), low = false, flow = true, screen = false } = {}) {
  // With the screen trace the grid's share needs less detail.
  const layers = low ? [CASCADES[1]] : screen ? CASCADES.slice(0, 2) : CASCADES;
  // The low tier keeps the strength of all three in one.
  const norm = Math.hypot(...CASCADES.map((c) => c[2])) / Math.hypot(...layers.map((c) => c[2]));
  return /* wgsl */`
var<private> wlandGust: vec2f;
var<private> wpondTilt: vec2f;
var<private> wpondLost: f32;
fn wlandIsWater(s: Surf) -> bool {
  if ((s.family & 255u) != 2u) { return false; }
  if ((s.param & 255u) != 7u) { return false; }
  let k = (s.param >> 8u) & 255u;
  return wlandOn() && (${kinds.map((k) => `k == ${k + 1}u`).join(' || ')});
}
fn wpondLayer(p: vec2f, gx: vec2f, gy: vec2f, h: vec2f, inv: f32, shift: f32) -> vec2f {
  let m = mat2x2f(h.x, -h.y, h.y, h.x) * inv;
  let g = uBump(U_NORMAL, m * p - vec2f(shift, 0.0), m * gx, m * gy).xy;
  return vec2f(g.x * h.x - g.y * h.y, g.x * h.y + g.y * h.x);
}
fn wlandWater(s: Surf) -> Surf {
  var o = s;
  let k = (s.param >> 8u) & 255u;
  wpondArm(k); wpond2Arm(s.pos);
  let rel = shU.eye.xyz - s.pos; let dist = length(rel); let V = rel / max(dist, 1e-3);
  let p = s.pos.xz;
  let m = uMat();
  let time = ${flow ? 'shU.sh[8].w' : '0.0'};
  // Broad drifts, and patches of ruffled water travelling over calmer water.
  let q = vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  let broad = shNoise(q / 143.0, 1.0).rg;
  let gust = shNoise((q - vec2f(time * ${fl(1 / PERIOD)} * 21.0, 0.0)) / 53.0 + 0.37, 1.0).rg;
  wlandGust = vec2f(broad.x, broad.y);
  let paws = mix(0.35, 1.5, smoothstep(0.3, 0.75, gust.x + (broad.y - 0.5) * 0.6));
  let sigma = ${pick(kinds, (c) => fl(c.slope))} * paws * ${fl(BREEZE)} * ${K('wave')};
  let foot = max(length(m.px), length(m.py));
  let soft = max(1.0, ${K('blur')} / max(foot, 1e-3));
  let gx = m.px.xz * soft; let gy = m.py.xz * soft;
  var t = vec2f(0.0);
  if (m.ok && uHas(U_NORMAL)) {
    t = ${layers.map((c) => cascade(c)).join(' + ')};
    t *= sigma * ${fl(norm / BAKED)};
  } else { t = s.n.xz / max(s.n.y, 0.5) * (sigma / ${fl(BAKED)}); }
  wpondTilt = t;
  wpondLost = sigma * sigma * smoothstep(0.17, 1.1, foot) + 0.0002;
  // The trace follows the ripples part of the way, so that single pixels do not scatter.
  let along = V.xz / max(length(V.xz), 1e-3);
  let ta = along * dot(t, along);
  var e = (ta + (t - ta) * ${K('side')}) * (1.0 - mix(${K('ease')}, ${K('easeFar')}, smoothstep(6.0, 80.0, dist)));
  e /= 1.0 + length(e) / (max(V.y, 0.02) * 0.6);
  o.n = normalize(vec3f(e.x, 1.0, e.y));
  o.rough = wpondSoft();
  return o;
}
/** Unpolarised Fresnel reflectance from air into water. */
fn wlandFresnel(c: f32) -> f32 {
  let g = sqrt(c * c + 0.7769); let a = (g - c) / (g + c); let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
struct WlandOut { dd: vec3f, id: vec3f, is: vec3f, w: f32 };
fn wlandLight(s: Surf, n: vec3f, V: vec3f, R: vec3f, dist: f32, E: vec3f, irr: vec3f, rad: vec3f) -> WlandOut {
  let k = (s.param >> 8u) & 255u;
  let L = shU.sun.xyz;
  let day = wlandDay();
  let t = wpondTilt;
  let full = normalize(vec3f(t.x, 1.0, t.y));
  let cv = max(dot(full, V), 0.02);
  // Slopes too fine to resolve turn their near faces to the eye.
  let seen = min(cv + sqrt(wpondLost) * 1.2 * (1.0 - cv), 1.0);
  let F = min(wlandFresnel(seen) * mix(${K('near')}, ${K('far')}, smoothstep(10.0, 60.0, dist)), 1.0);
  let open = 1.0 - F;
  let hue = mix(vec3f(1.06, 0.98, 0.96), vec3f(0.94, 1.03, 1.03), smoothstep(0.25, 0.75, wlandGust.y));
  let facet = 1.0 + clamp(dot(t, V.xz) * 2.5, -0.15, 0.15) * (1.0 - smoothstep(50.0, 140.0, dist));
  let body = hue * (mix(0.9, 1.12, wlandGust.x) * facet);
  let vis = E / max(dot(n, L), 0.05);
  let nl = saturate(L.y);
  let run = ${pick(kinds, (c) => fl(c.run))};
  // Toward grazing angles the sunlit body eases off, so the mirror stays clear.
  let ease = mix(mix(0.45, 0.7, run), 1.0, smoothstep(0.12, mix(0.46, 0.5, run), V.y)) * mix(mix(1.0, 0.78, smoothstep(0.45, 0.7, V.y)), 1.0, run);
  let lit = mix(s.albedo, ${pick(kinds, (c) => v3(c.sun))} * body * (ease * ${K('sun')}), day);
  let dim = mix(s.albedo, ${pick(kinds, (c) => v3(c.shade))} * body, day);
  let fill = wlandSat(irr, 0.6) * mix(0.8, ${K('fill')}, day);
  var o: WlandOut;
  let H = normalize(L + V); let nh = max(dot(full, H), 0.1); let c2 = nh * nh;
  let a2 = min(wpondLost * 0.4, 0.001) + 0.0003;
  let gl = exp((c2 - 1.0) / (c2 * a2)) / (c2 * c2 * a2 * SH_PI) * wlandFresnel(saturate(dot(V, H))) * 0.25 / max(cv, 0.1);
  o.dd = vis * (nl / SH_PI) * lit * (open * min((1.0 - wlandFresnel(nl)) * 1.02, 1.0)) + min(vis * gl * ${K('glint')}, vec3f(1.5));
  o.id = fill * dim * (open / SH_PI);
  o.is = wlandMirror(R, rad) * F; o.w = F;
  return o;
}
`;
}

/** What the trace and the lighting share, in place of wland's. */
export function pondShared(kinds, K = (n) => fl(POND[n])) {
  return /* wgsl */`
var<private> wpondSky: vec2f;
fn wlandSat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(shLum(c)), c, k), vec3f(0.0)); }
fn wlandDay() -> f32 { return smoothstep(0.06, 0.22, shU.sun.y) * smoothstep(0.3, 1.5, shLum(shU.light.rgb)); }
fn wpondKind(k: u32) { wpondSky = ${pick(kinds, (c) => `vec2f(${fl(c.sky[0])}, ${fl(c.sky[1])})`)}; }
/** Premultiplied scenery seen in water, over sky and a low, broken line of far trees. */
fn wlandCompose(R: vec3f, seen: vec4f) -> vec3f {
  let day = wlandDay();
  var r = seen.rgb;
  if (seen.a > 0.001) {
    let c = seen.rgb / seen.a;
    r = mix(c, wlandSat(c, ${K('rich')}) * ${K('gain')}, day) * seen.a;
  }
  if (seen.a < 0.99) {
    let up = normalize(vec3f(R.x, max(R.y, 0.01), R.z));
    let c = textureSampleLevel(shEnv, shLin, vec3f(up.x, max(up.y, 0.03), up.z), 1.0).rgb;
    // The lighting cube is dimmer than the dome near the horizon.
    let lift = 1.0 + 0.6 * (1.0 - smoothstep(0.03, 0.18, up.y));
    let shown = wlandSat(c, wpondSky.x * ${K('skyRich')}) * (wpondSky.y * mix(${K('sky')}, ${K('skyHigh')}, smoothstep(0.2, 0.7, up.y)) * lift);
    let az = atan2(up.z, up.x + 1e-6) * 0.15915494;
    let top = ${K('line')} * (0.3 + 1.4 * shNoise(vec2f(az * 6.0, 0.37), 1.0).g);
    let trees = shU.amb.rgb * vec3f(0.16, 0.2, 0.1) + shU.light.rgb * vec3f(0.006, 0.008, 0.003) * saturate(shU.sun.y);
    r += mix(mix(c, shown, day), trees, 1.0 - smoothstep(top * 0.6, top * 1.2 + 1e-4, up.y)) * (1.0 - seen.a);
  }
  return r;
}
`;
}

/** Puts that response into shEval and r-refl's grid, at the points wland uses. Same contract as waterPatch. */
export function pondPatch(code, grid, on, kinds, K = (n) => fl(POND[n]), screen = false) {
  const col = '  let col = dd + ds + id + is + s.emis;';
  const site = /(reflWeak = [^;]+;)/;
  const fill = /if \(acc\.a < 0\.99\) \{\s*let open = reflOpen\(\);/;
  const i = code.indexOf('fn shEval(');
  if (i < 0 || !code.includes(col, i)) return null;
  const gate = `wlandIsWater(s) && ${on('water')}`;
  let more = pondShared(kinds, K);
  if (grid && grid.includes('fn reflLook(') && site.test(code) && fill.test(grid)) {
    grid = grid.replace(fill, (m) => `if (wlandRay) { wlandCover = cover; return ReflHit(wlandCompose(R, acc), acc.a, dist); }\n    ${m}`);
    // Where the screen already showed what lies in the mirror, the grid is not walked.
    if (screen) grid = grid.replace('  let cover = reflCover(p);\n  let fast = mode == 2u;', '  if (wlandRay && wpond2Got.a > 0.9) { wlandCover = 1.0; return ReflHit(vec3f(0.0), 1.0, 0.0); }\n  let cover = reflCover(p);\n  let fast = mode == 2u;');
    // Water looks straight along its ray, which folds up where a facet throws it below the horizon.
    grid = grid.replace('var acc = vec4f(0.0); var dist = 1000.0; var R = R0;', 'var acc = vec4f(0.0); var dist = 1000.0; var R = R0;\n  if (wlandRay) { R = normalize(vec3f(R0.x, max(abs(R0.y), 0.01), R0.z)); }');
    const lean = 'if (full) { R = normalize(R0 + vec3f(0.0, ', straight = grid.includes(lean);
    grid = grid.replace(lean, 'if (full && !wlandRay) { R = normalize(R0 + vec3f(0.0, ');
    // Across open water the far shore stands further off than the far side of a street. Steeper rays pass over it.
    if (!screen) grid = grid.replace(/let steps = select\(select\(10, (\d+), full\), 6, fast\);/, (_, n) => `let steps = select(select(10, select(${n}, ${POND.reach}, wlandRay && R.y < 0.25), full), 6, fast);`);
    grid = `var<private> wlandRay: bool;\nvar<private> wlandCover: f32;\n${screen ? 'var<private> wpond2Got: vec4f;\n' : ''}${more}\n${grid}`;
    // Where the lean meant for glass can't be turned off, a roughness above 0.08 avoids it.
    more = `${screen ? `${READ_WGSL}fn wpond2Arm(p: vec3f) { wpond2Got = wpond2Seen(p); if (wpond2Got.a > 0.9) { wpond2Got /= wpond2Got.a; } }
fn wpond2Over(c: vec3f) -> vec3f { return wpond2Got.rgb + c * (1.0 - wpond2Got.a); }
` : ''}fn wpondArm(k: u32) { wlandRay = true; wpondKind(k); }
fn wpondSoft() -> f32 { return ${straight ? K('soft') : '0.1'}; }
fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return ${screen ? 'wpond2Over(wpondGrid(R, rad))' : 'wpondGrid(R, rad)'}; }
fn wpondGrid(R: vec3f, rad: vec3f) -> vec3f {
  wlandRay = false;
  if (wlandCover >= 1.0) { return rad; }
  return mix(mix(rad, wlandCompose(R, vec4f(0.0)), 0.6), rad, wlandCover);
}`;
  } else more += `fn wpondSoft() -> f32 { return ${K('soft')}; }\nfn wpondArm(k: u32) { wpondKind(k); }\n` + (screen ? `var<private> wpond2Got: vec4f;\n${READ_WGSL}fn wpond2Arm(p: vec3f) { wpond2Got = wpond2Seen(p); }\nfn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpond2Got.rgb + rad * (1.0 - wpond2Got.a); }` : 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return rad; }');
  code = code.replace(col, `  if (${gate}) {
    let wl = wlandLight(s, n, V, R, dist, E, amb.irr, rad);
    dd = wl.dd; ds = vec3f(0.0); id = wl.id; is = wl.is; w = vec3f(wl.w);
  }
${col}`);
  if (!screen) more += '\nfn wpond2Arm(p: vec3f) {}';
  return { code: `${code}\nfn wlandOn() -> bool { return true; }\n${more}\n`, grid };
}

export const POND_OFF = 'fn wpond2Arm(p: vec3f) {}\nfn wpondArm(k: u32) {}\nfn wpondSoft() -> f32 { return 0.1; }\n';
