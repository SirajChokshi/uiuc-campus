// Still water of open land: ponds, lakes, garden ponds and ditches.
// The ground baker leaves water as one glossy surface (family 2, class 7, kind + 1 in bits 8-15 of param), which
// r-refl's shared hook already mirrors. This calms its ripples, gives it the mirror and the olive body of the
// game's Ultra water (world/realism/water-leap*.ts), and composes the one trace that hook makes.
// Creeks, canals and pools, the water of the reviewed district, keep the stock response.
import { fl, v3 } from '../shade-gpu.js';

export const WATER = {
  ripple: 0.7,     // share of the baked ripple slope kept up close
  rippleFar: 0.35, // and far off
  gust: 0.55,      // swing of ripple strength between calm and ruffled patches
  near: 1.3,       // gain on Fresnel up close
  far: 2.0,        // and from 60 m
  sun: 0.75,       // sunlight returned by the body
  sky: 0.8,        // sky light returned by the body
  rich: 1.3,       // saturation of mirrored scenery
  deep: 0.8,       // gain on mirrored scenery
  skyRich: 1.1,    // saturation of mirrored sky
  skyGain: 1.3,
  soft: 0.1,       // roughness handed to the trace; above 0.08 so that it is not leaned up as for glass
  glint: 0.15,
  line: 0.02,      // height of the far tree line, as the sine of its elevation
};

/** By kind index of the game's water: body under sky light and under sun, and ripple strength. */
export const KINDS = {
  0: { name: 'pond', shade: [0.040, 0.043, 0.012], sun: [0.058, 0.064, 0.026], wave: 1.0 },
  1: { name: 'lake', shade: [0.050, 0.047, 0.010], sun: [0.100, 0.096, 0.022], wave: 1.0 },
  4: { name: 'ditch', shade: [0.044, 0.044, 0.012], sun: [0.070, 0.068, 0.028], wave: 1.2 },
  6: { name: 'garden', shade: [0.040, 0.044, 0.012], sun: [0.060, 0.066, 0.022], wave: 0.85 },
};

export const kindOf = (m) => {
  const p = (m.param ?? 0) >>> 0;
  return (m.family === 'ground' || m.family === 2) && (p & 255) === 7 ? ((p >> 8) & 255) - 1 : -1;
};

const pick = (kinds, f) => {
  const [a, ...rest] = kinds;
  return rest.reduce((e, k) => `select(${e}, ${f(KINDS[k])}, k == ${k + 1}u)`, f(KINDS[a]));
};

export function waterWGSL(kinds, K = (n) => fl(WATER[n])) {
  return /* wgsl */`
var<private> wlandGust: vec2f;
fn wlandIsWater(s: Surf) -> bool {
  if ((s.family & 255u) != 2u) { return false; }
  if ((s.param & 255u) != 7u) { return false; }
  let k = (s.param >> 8u) & 255u;
  return wlandOn() && (${kinds.map((k) => `k == ${k + 1}u`).join(' || ')});
}
fn wlandWater(s: Surf) -> Surf {
  var o = s;
  // Armed here, so that shEval keeps the shape gc-lean looks for.
  wlandArm();
  let k = (s.param >> 8u) & 255u;
  let rel = shU.eye.xyz - s.pos; let dist = length(rel); let V = rel / max(dist, 1e-3);
  let p = s.pos.xz;
  let g = shNoise(vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / 110.0, 1.0);
  wlandGust = g.rg;
  var t = s.n.xz / max(s.n.y, 0.5);
  t *= mix(${K('ripple')}, ${K('rippleFar')}, smoothstep(8.0, 80.0, dist)) * (1.0 + ${K('gust')} * (smoothstep(0.25, 0.75, g.r) * 2.0 - 1.0)) * ${pick(kinds, (q) => fl(q.wave))};
  // No facet turns away from the eye.
  t /= 1.0 + length(t) / (max(V.y, 0.02) * 0.6);
  o.n = normalize(vec3f(t.x, 1.0, t.y));
  o.rough = ${K('soft')};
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
  let cv = max(dot(n, V), 0.02);
  let day = wlandDay();
  let F = min(wlandFresnel(cv) * mix(${K('near')}, ${K('far')}, smoothstep(10.0, 60.0, dist)), 1.0);
  let open = 1.0 - F;
  // Facets turned toward the eye let more of the body's light out.
  let drift = mix(vec3f(1.06, 0.98, 0.96), vec3f(0.94, 1.03, 1.03), wlandGust.y) * (mix(0.88, 1.12, wlandGust.x) * (1.0 + clamp(dot(n.xz, V.xz) * 6.0, -0.15, 0.15)));
  let vis = E / max(dot(n, L), 0.05);
  let nl = saturate(L.y);
  // Toward grazing angles the sunlit body eases off, so the mirror stays clear.
  let lit = mix(s.albedo, ${pick(kinds, (q) => v3(q.sun))}, 0.6) * drift * (mix(0.45, 1.0, smoothstep(0.12, 0.46, V.y)) * ${K('sun')});
  let dim = mix(s.albedo, ${pick(kinds, (q) => v3(q.shade))}, 0.6 * day) * drift;
  let fill = wlandSat(irr, 0.6) * mix(0.8, 1.5 * ${K('sky')}, day);
  var o: WlandOut;
  let H = normalize(L + V); let nh = max(dot(n, H), 0.1); let c2 = nh * nh;
  let a2 = 0.001 + 0.003 * smoothstep(10.0, 150.0, dist);
  let gl = exp((c2 - 1.0) / (c2 * a2)) / (c2 * c2 * a2 * SH_PI) * wlandFresnel(saturate(dot(V, H))) * 0.25 / max(cv, 0.1);
  o.dd = vis * (nl / SH_PI) * lit * (open * (1.0 - wlandFresnel(nl))) + min(vis * gl * ${K('glint')}, vec3f(2.0));
  o.id = fill * dim * (open / SH_PI);
  o.is = wlandMirror(R, rad) * F; o.w = F;
  return o;
}
`;
}

/** What the trace and the lighting share. */
const shared = (K) => /* wgsl */`
fn wlandSat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(shLum(c)), c, k), vec3f(0.0)); }
fn wlandDay() -> f32 { return smoothstep(0.06, 0.22, shU.sun.y) * smoothstep(0.3, 1.5, shLum(shU.light.rgb)); }
/** Premultiplied scenery seen in water, over sky and a low, broken line of far trees. */
fn wlandCompose(R: vec3f, seen: vec4f) -> vec3f {
  let day = wlandDay();
  var r = wlandSat(seen.rgb, mix(1.0, ${K('rich')}, day)) * mix(1.0, ${K('deep')}, day);
  if (seen.a < 0.99) {
    let up = normalize(vec3f(R.x, max(R.y, 0.01), R.z));
    // The sky as the dome shows it: lifted and with less contrast than the light it casts.
    let c = textureSampleLevel(shEnv, shLin, vec3f(up.x, max(up.y, 0.03), up.z), 0.5).rgb;
    let shown = wlandSat(c, ${K('skyRich')}) * (${K('skyGain')} * pow(clamp(shLum(c) / 0.2, 0.3, 8.0), -0.3));
    let az = atan2(up.z, up.x + 1e-6) * 0.15915494;
    let top = ${K('line')} * (0.3 + 1.4 * shNoise(vec2f(az * 6.0, 0.37), 1.0).g);
    let trees = shU.amb.rgb * vec3f(0.16, 0.2, 0.1) + shU.light.rgb * vec3f(0.006, 0.008, 0.003) * saturate(shU.sun.y);
    r += mix(mix(c, shown, day), trees, 1.0 - smoothstep(top * 0.6, top * 1.2 + 1e-4, up.y)) * (1.0 - seen.a);
  }
  return r;
}
`;

/**
 * Puts the water response into shEval. `grid` is r-refl's WGSL, which the host appends after patching.
 * Returns { code, grid } or null when shEval has an unknown shape.
 */
export function waterPatch(code, grid, on, K = (n) => fl(WATER[n])) {
  const col = '  let col = dd + ds + id + is + s.emis;';
  const site = /(reflWeak = [^;]+;)/;
  const fill = /if \(acc\.a < 0\.99\) \{\s*let open = reflOpen\(\);/;
  const i = code.indexOf('fn shEval(');
  if (i < 0 || !code.includes(col, i)) return null;
  const gate = `wlandIsWater(s) && ${on('water')}`;
  let more = shared(K);
  if (grid && grid.includes('fn reflLook(') && site.test(code) && fill.test(grid)) {
    // Water composes scenery and sky itself and has no use for the distant city that glass mirrors.
    grid = grid.replace(fill, (m) => `if (wlandRay) { wlandCover = cover; return ReflHit(wlandCompose(R, acc), acc.a, dist); }\n    ${m}`);
    grid = `var<private> wlandRay: bool;\nvar<private> wlandCover: f32;\n${more}\n${grid}`;
    more = `fn wlandArm() { wlandRay = true; }
fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f {
  wlandRay = false;
  if (wlandCover >= 1.0) { return rad; }
  // Outside the grid the stock term, which knows what hides the sky, keeps a share.
  return mix(mix(rad, wlandCompose(R, vec4f(0.0)), 0.6), rad, wlandCover);
}`;
  } else more += 'fn wlandArm() {}\nfn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return rad; }';
  code = code.replace(col, `  if (${gate}) {
    let wl = wlandLight(s, n, V, R, dist, E, amb.irr, rad);
    dd = wl.dd; ds = vec3f(0.0); id = wl.id; is = wl.is; w = vec3f(wl.w);
  }
${col}`);
  return { code: `${code}\nfn wlandOn() -> bool { return true; }\n${more}\n`, grid };
}

/** Stand-ins when shEval has an unknown shape. */
export const WATER_OFF = `fn wlandOn() -> bool { return false; }
fn wlandArm() {}
fn wlandSat(c: vec3f, k: f32) -> vec3f { return c; }
fn wlandDay() -> f32 { return 0.0; }
fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return rad; }
`;
