// Shared surface model of the `mat` area: material classes, calibration and the direct BRDF of opaque scenery.
// See mat/api.md. Pure data and WGSL; usable from bakers in Node and from plugins in the browser.

/**
 * Material classes. Index = class id. Ids never change; append only.
 *   alb    [lo, typical, hi] linear luminance of the mean albedo (for metals, of F0)
 *   tint   typical linear rgb
 *   rough  [lo, typical, hi] perceptual roughness
 *   metal  metalness of the class; -1 keeps what the source says (mixed atlases)
 *   f0     face-on reflectance of the dielectric
 *   sat    largest (max-min)/max of the mean colour
 *   diff   0..1 how far diffuse light follows a rough (Oren-Nayar) surface
 *   coat   weight of a clear lacquer lobe; sheen: weight of a cloth lobe
 *   micro  weight of micro-shadowing from cavity occlusion
 */
const C = (name, alb, tint, rough, o = {}) => ({ name, alb, tint, rough, metal: 0, f0: 0.04, sat: 0.9, diff: 0.5, coat: 0, sheen: 0, micro: 0.5, ...o });
export const CLASSES = [
  C('generic', [0.03, 0.25, 0.85], [0.25, 0.25, 0.25], [0.12, 0.6, 1.0], { metal: -1, sat: 0.95, diff: 0.5, micro: 0 }),
  C('brick', [0.06, 0.13, 0.40], [0.24, 0.105, 0.07], [0.62, 0.80, 0.95], { sat: 0.82, diff: 0.9, micro: 0.8 }),
  C('mortar', [0.15, 0.28, 0.45], [0.30, 0.28, 0.25], [0.80, 0.90, 1.0], { sat: 0.3, diff: 1, f0: 0.035, micro: 0.8 }),
  C('limestone', [0.28, 0.46, 0.62], [0.53, 0.46, 0.36], [0.65, 0.80, 0.95], { sat: 0.45, diff: 0.9, micro: 0.7 }),
  C('stone', [0.08, 0.25, 0.50], [0.28, 0.25, 0.21], [0.55, 0.78, 0.95], { sat: 0.6, diff: 0.9, micro: 0.8 }),
  C('polished', [0.03, 0.12, 0.60], [0.13, 0.12, 0.11], [0.08, 0.20, 0.40], { f0: 0.045, sat: 0.6, diff: 0.1, micro: 0 }),
  C('concrete', [0.14, 0.30, 0.50], [0.315, 0.30, 0.275], [0.60, 0.82, 0.95], { sat: 0.25, diff: 0.9, micro: 0.6 }),
  C('stucco', [0.12, 0.45, 0.75], [0.50, 0.45, 0.37], [0.72, 0.88, 1.0], { sat: 0.7, diff: 1, f0: 0.035, micro: 0.6 }),
  C('paint', [0.03, 0.35, 0.82], [0.36, 0.35, 0.33], [0.40, 0.62, 0.85], { sat: 0.9, diff: 0.4, micro: 0.3 }),
  C('enamel', [0.025, 0.10, 0.80], [0.10, 0.10, 0.10], [0.22, 0.38, 0.60], { sat: 0.92, diff: 0.15, coat: 0.35, micro: 0 }),
  C('steel', [0.40, 0.56, 0.75], [0.56, 0.57, 0.58], [0.18, 0.38, 0.65], { metal: 1, sat: 0.2, diff: 0, micro: 0 }),
  C('aluminium', [0.55, 0.80, 0.92], [0.80, 0.81, 0.82], [0.18, 0.38, 0.60], { metal: 1, sat: 0.2, diff: 0, micro: 0 }),
  C('anodised', [0.08, 0.20, 0.60], [0.21, 0.20, 0.19], [0.25, 0.40, 0.60], { metal: 1, sat: 0.6, diff: 0, micro: 0 }),
  C('brass', [0.40, 0.65, 0.85], [0.85, 0.62, 0.32], [0.18, 0.35, 0.60], { metal: 1, sat: 0.75, diff: 0, micro: 0 }),
  C('iron', [0.04, 0.10, 0.30], [0.105, 0.10, 0.095], [0.40, 0.60, 0.85], { metal: 0.6, sat: 0.6, diff: 0.5, micro: 0.5 }),
  C('wood', [0.05, 0.18, 0.45], [0.27, 0.165, 0.09], [0.40, 0.68, 0.92], { sat: 0.8, diff: 0.6, micro: 0.5 }),
  C('plastic', [0.03, 0.20, 0.80], [0.20, 0.20, 0.20], [0.25, 0.45, 0.75], { f0: 0.045, sat: 0.95, diff: 0.2, micro: 0 }),
  C('rubber', [0.02, 0.035, 0.10], [0.035, 0.035, 0.035], [0.60, 0.80, 0.95], { sat: 0.5, diff: 0.6, micro: 0 }),
  C('cloth', [0.03, 0.15, 0.70], [0.15, 0.15, 0.15], [0.70, 0.88, 1.0], { f0: 0.03, sat: 0.92, diff: 1, sheen: 0.35, micro: 0 }),
  C('tile', [0.04, 0.30, 0.80], [0.30, 0.30, 0.30], [0.08, 0.25, 0.50], { f0: 0.045, sat: 0.9, diff: 0.1, micro: 0.2 }),
  C('asphalt', [0.04, 0.11, 0.20], [0.112, 0.11, 0.106], [0.50, 0.78, 0.95], { sat: 0.2, diff: 0.8, micro: 0.6 }),
  C('roadconcrete', [0.14, 0.20, 0.35], [0.218, 0.198, 0.172], [0.50, 0.75, 0.95], { sat: 0.28, diff: 0.8, micro: 0.5 }),
  C('sidewalk', [0.20, 0.30, 0.45], [0.312, 0.30, 0.28], [0.60, 0.82, 0.95], { sat: 0.22, diff: 0.9, micro: 0.5 }),
  C('roadpaint', [0.15, 0.40, 0.60], [0.41, 0.40, 0.38], [0.50, 0.65, 0.85], { sat: 0.9, diff: 0.7, micro: 0.3 }),
  C('roof', [0.04, 0.10, 0.60], [0.105, 0.10, 0.095], [0.50, 0.85, 1.0], { sat: 0.8, diff: 0.9, micro: 0.6 }),
  C('soil', [0.04, 0.10, 0.35], [0.13, 0.095, 0.065], [0.80, 0.92, 1.0], { f0: 0.03, sat: 0.7, diff: 1, micro: 0.8 }),
  C('siding', [0.08, 0.45, 0.80], [0.46, 0.45, 0.43], [0.40, 0.55, 0.80], { sat: 0.7, diff: 0.4, micro: 0.4 }),
  C('panel', [0.05, 0.30, 0.75], [0.30, 0.30, 0.30], [0.25, 0.42, 0.65], { sat: 0.85, diff: 0.2, coat: 0.25, micro: 0 }),
  C('rust', [0.04, 0.09, 0.20], [0.16, 0.075, 0.035], [0.70, 0.88, 1.0], { sat: 0.85, diff: 1, f0: 0.035, micro: 0.6 }),
  C('sign', [0.04, 0.40, 0.85], [0.40, 0.40, 0.40], [0.20, 0.40, 0.70], { sat: 0.95, diff: 0.2, coat: 0.2, micro: 0 }),
];
export const CLASS = Object.fromEntries(CLASSES.map((c, i) => [c.name, i]));
export const classOf = (c) => CLASSES[typeof c === 'number' ? c : CLASS[c]] ?? CLASSES[0];

/** Families of the `mat` area. 144 is the shared tagged family: param bits 0-7 hold the class. */
export const FAM = { shared: 144, wall: [145, 159], hero: [160, 167], furn: [168, 173], road: [174, 175] };

/** Whether r-mat will load, for plugins created before it. `list` is PLUGINS from ./list.js. */
export function matLoads(Q, list = []) {
  const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
  const on = Q.has('plugins') ? names(Q.get('plugins')) : list, off = [...names(Q.get('off')), ...names(Q.get('without'))];
  return on.includes('r-mat') && !off.includes('r-mat') && !off.includes('u-r-mat');
}

export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Brings a mean linear albedo into the class's range, keeping hue. */
export function fitAlbedo(rgb, cls) {
  const K = classOf(cls), l = Math.max(lum(rgb), 1e-4);
  const k = clamp(l, K.alb[0], K.alb[2]) / l;
  let c = rgb.map((v) => Math.max(0, v * k));
  const hi = Math.max(...c), lo = Math.min(...c), s = (hi - lo) / Math.max(hi, 1e-4);
  if (s > K.sat) {
    const g = lum(c);
    // Scaling chroma about the luminance: find the share that lands on K.sat.
    let a = 0, b = 1;
    for (let i = 0; i < 16; i++) { const t = (a + b) / 2, H = g + (hi - g) * t, L = g + (lo - g) * t; if ((H - L) / H > K.sat) b = t; else a = t; }
    c = c.map((v) => g + (v - g) * a);
  }
  const top = Math.max(...c);
  return top > 1 ? c.map((v) => v / top) : c;
}
/** Moves a source roughness so that the source mean lands on the class's typical value, held inside its range. */
export function fitRough(r, mean, cls, spread = 1) {
  const [lo, mid, hi] = classOf(cls).rough;
  return clamp(mid + (r - mean) * spread, lo, hi);
}

/** Rows of the class table, three vec4 per class: albedo and roughness ranges; F0, metal, diffuse, saturation; coat, sheen, micro, typical roughness. */
export const tableRows = () => Float32Array.from(CLASSES.flatMap((c) => [c.alb[0], c.alb[2], c.rough[0], c.rough[2], c.f0, c.metal, c.diff, c.sat, c.coat, c.sheen, c.micro, c.rough[1]]));

/** Per-fragment inputs to the shared response. Set them in a surface hook. */
export const STATE_WGSL = /* wgsl */`
// Class of this fragment (MAT_*), 0 when unknown.
var<private> matClass: u32 = 0u;
// Dielectric face-on reflectance; below 0 takes the class's.
var<private> matF0: f32 = -1.0;
// Weight of a clear lacquer lobe and its roughness; below 0 takes the class's.
var<private> matCoat: f32 = -1.0;
var<private> matCoatRough: f32 = 0.2;
// Weight of a cloth sheen lobe; below 0 takes the class's.
var<private> matSheen: f32 = -1.0;
// Fine cavity visibility 0..1 for micro-shadowing of sunlight. Not for broad vertex occlusion.
var<private> matCavity: f32 = 1.0;
// Set to keep the stock response for this fragment.
var<private> matSkip: bool = false;
`;

export const constName = (n) => 'MAT_' + n.toUpperCase();

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Tables, calibration and BRDF. Needs COMMON, shU and shDfgT. `row(i)` is WGSL reading vec4 `i` of `tableRows()`
 * from a buffer that holds them; without one they are compiled in. */
export function libWGSL(row) {
  const n = CLASSES.length, R = tableRows();
  const inline = row ? '' : `const matTabK = array<vec4f, ${n * 3}>(${Array.from({ length: n * 3 }, (_, i) => `vec4f(${[...R.subarray(i * 4, i * 4 + 4)].map(fl).join(', ')})`).join(', ')});`;
  const at = row ?? ((i) => `matTabK[${i}]`);
  return /* wgsl */`
${CLASSES.map((c, i) => `const ${constName(c.name)} = ${i}u;`).join(' ')}
${STATE_WGSL}
fn matId(c: u32) -> u32 { return min(c, ${n - 1}u); }
${inline}
fn matRow(i: u32) -> vec4f { return ${at('i')}; }
fn matA(c: u32) -> vec4f { return matRow(matId(c) * 3u); }
fn matB(c: u32) -> vec4f { return matRow(matId(c) * 3u + 1u); }
fn matC(c: u32) -> vec4f { return matRow(matId(c) * 3u + 2u); }

/** Soft limit: passes values inside [lo, hi] and eases those outside toward the given slack. */
fn matSoft(x: f32, lo: f32, hi: f32, slack: f32) -> f32 {
  let c = clamp(x, lo, hi); let d = x - c;
  let r = select(lo * slack * 2.0, hi * slack, d > 0.0);
  return c + d * r / (abs(d) + r);
}
/** Per-texel guard for albedo of class c. Texels may stray past the class range, which holds for means. */
fn matAlbedo(c: u32, rgb: vec3f) -> vec3f {
  let a = matA(c); let b = matB(c);
  var o = max(rgb, vec3f(0.0));
  let l = max(shLum(o), 1e-4);
  let slack = select(0.35, 0.06, c == 0u);
  let t = matSoft(l, a.x, a.y, slack);
  o *= t / l;
  let hi = max(o.r, max(o.g, o.b)); let lo = min(o.r, min(o.g, o.b));
  let most = min(b.w + select(0.12, 0.0, c == 0u), 0.97);
  let s = (hi - lo) / max(hi, 1e-4);
  if (s > most) {
    let k = most * t / max((hi - lo) - most * (hi - t), 1e-4);
    o = mix(vec3f(t), o, saturate(k));
  }
  let top = max(o.r, max(o.g, o.b));
  return o / max(top, 1.0);
}
fn matRough(c: u32, r: f32) -> f32 {
  let a = matA(c);
  let g = select(vec2f(0.08, 0.05), vec2f(0.0), c == 0u);
  return clamp(r, a.z - g.x, min(a.w + g.y, 1.0));
}
fn matMetal(c: u32, m: f32) -> f32 {
  let k = matB(c).y;
  // Half-metal texels are mostly filtering or guesswork; pull them apart.
  return select(k, smoothstep(0.15, 0.85, m), k < 0.0);
}
/** Applies the class guard to a surface and records its class. */
fn matFit(s0: Surf, c: u32) -> Surf {
  var s = s0;
  matClass = c;
  s.metal = matMetal(c, saturate(s.metal));
  s.rough = matRough(c, s.rough);
  var a = matAlbedo(c, s.albedo);
  if (c == 0u && s.metal > 0.0) {
    // Bare metal reflects far more than any dark dielectric.
    let l = max(shLum(s.albedo), 1e-3);
    let m = max(s.albedo, vec3f(0.0)) * (matSoft(l, 0.12, 0.95, 0.3) / l);
    a = mix(a, m / max(max(m.r, max(m.g, m.b)), 1.0), s.metal);
  }
  s.albedo = a;
  return s;
}
/** Widens roughness where the normal turns quickly across the pixel. Call only where derivatives are allowed. */
fn matFilter(r: f32, n: vec3f) -> f32 {
  let du = dpdx(n); let dv = dpdy(n);
  let k = min(0.5 * (dot(du, du) + dot(dv, dv)), 0.18);
  let a = r * r;
  return sqrt(sqrt(min(a * a + k, 1.0)));
}

// ---- response
fn matFres(c: f32) -> f32 { let u = 1.0 - saturate(c); let u2 = u * u; return u2 * u2 * u; }
fn matGGX(nh: f32, a2: f32) -> f32 { let q = nh * nh * (a2 - 1.0) + 1.0; return a2 / (SH_PI * q * q); }
fn matVis(nl: f32, nv: f32, a2: f32) -> f32 {
  let gv = nl * sqrt(a2 + (1.0 - a2) * nv * nv); let gl = nv * sqrt(a2 + (1.0 - a2) * nl * nl);
  return 0.5 / max(gv + gl, 1e-6);
}
/**
 * Rough diffuse after Fujii's Oren-Nayar, times pi, scaled so that its mean over the hemisphere stays at 1.
 * Authored albedo is a mean reflectance, so changing the lobe must not darken the surface.
 */
fn matDiffuse(r: f32, nl: f32, nv: f32, lv: f32) -> f32 {
  let s = lv - nl * nv;
  let st = select(s, s / max(max(nl, nv), 0.08), s > 0.0);
  return (1.0 + r * st) / (1.0 + 0.0725 * r);
}
/** Grazing reflectance: very rough, porous dielectrics lose their mirror edge. */
fn matF90(f0: f32, rough: f32) -> f32 { return (1.0 - 0.4 * saturate((rough - 0.6) * 2.5)) * saturate(f0 * 50.0); }

/** What the response needs of a fragment's class, resolved once. */
struct MatK { f0: f32, f90: f32, diff: f32, coat: f32, sheen: f32, micro: f32 };
fn matResolve(rough: f32) -> MatK {
  let b = matB(matClass); let k = matC(matClass);
  let f0 = select(b.x, matF0, matF0 >= 0.0);
  return MatK(f0, matF90(f0, rough), saturate((rough - 0.3) * 1.667) * b.z * 0.6, min(select(k.x, matCoat, matCoat >= 0.0), 1.0), min(select(k.y, matSheen, matSheen >= 0.0), 1.0), max(k.z, 0.4));
}

struct MatOut { d: vec3f, s: vec3f };
/** Direct response. E = irradiance * N.L * visibility. dfg = split-sum terms at (rough, nv). */
fn matDirectK(K: MatK, alb: vec3f, rough: f32, metal: f32, n: vec3f, V: vec3f, L: vec3f, E: vec3f, dfg: vec2f) -> MatOut {
  let nl = max(dot(n, L), 1e-3); let nv = max(dot(n, V), 1e-3);
  let H = normalize(L + V); let nh = saturate(dot(n, H)); let fr = matFres(dot(V, H));
  let a = rough * rough; let a2 = a * a;
  let f0 = mix(vec3f(K.f0), alb, metal);
  let F = f0 + (mix(K.f90, 1.0, metal) - f0) * fr;
  let comp = f0 * (1.0 / max(dfg.x + dfg.y, 0.05) - 1.0) + 1.0;
  var spec = F * (matGGX(nh, a2) * matVis(nl, nv, a2)) * comp;
  // What the specular layer takes from the diffuse one beneath, averaged over the hemisphere.
  let taken = K.f0 * dfg.x + dfg.y * K.f90;
  let diff = alb * (1.0 - metal);
  var d = diff * (matDiffuse(K.diff, nl, nv, dot(L, V)) * (1.0 - taken) / SH_PI);
  if (K.sheen > 0.0) {
    let u = 1.0 - nh; let lobe = (u * u * u) * 1.2 / (4.0 * (nl + nv - nl * nv) + 0.1);
    spec += sqrt(diff) * (lobe * K.sheen);
    d *= 1.0 - 0.12 * K.sheen;
  }
  if (K.coat > 0.0) {
    let ca = matCoatRough * matCoatRough; let c2 = max(ca * ca, 1e-4);
    let fc = (0.04 + 0.96 * fr) * K.coat;
    spec = spec * (1.0 - fc) + fc * matGGX(nh, c2) * matVis(nl, nv, c2);
    d *= 1.0 - fc;
  }
  let vis = mix(1.0, saturate(nl + 2.0 * matCavity * matCavity - 1.0), K.micro);
  return MatOut(E * d * vis, E * min(spec, vec3f(60.0)) * vis);
}
`;
}
