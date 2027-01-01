// Quieter building surfaces for the restrained daylight look.
// - Satin paint and metal on storefronts keep only a faint, muted trace of the traced street, which otherwise
//   reads as rust-like blotches on dark fascias.
// - Weathering and grain added to storefronts and landmarks are eased, and the contrast of scanned brick is drawn in.
// - Generated brick varies less from unit to unit and loses most of its broad patches.
// Each function rewrites the WGSL of one host and leaves it alone when `wear` is off or the code is unfamiliar.
import { fl } from '../shade-gpu.js';
import { daygrade } from './r-daygrade-look.js';
import { landmarkMirror } from './r-glass-landmark.js';

export const SURF = {
  /** Share of the traced street kept on storefront finishes, on bright bare metal, and its saturation. */
  mirror: 0.3, mirrorMetal: 0.6, mirrorSat: 0.5,
  /** How far the traced reflection may rise over the broad one, as a ratio. */
  mirrorTop: 1.6,
  /** Storefronts and landmarks: share kept of weathering, fine grain, broad grain and grain relief. */
  wear: 0.4, grain: 0.6, broad: 0.3, relief: 0.5,
  /** Contrast kept in scanned brick, in other scanned masonry and in painted or panelled surfaces. */
  scan: 0.6, stone: 0.6, paint: 0.65,
  /** Generated walls: contrast kept of the scan, and shares kept of unit, cluster and patch variation. */
  wallScan: 1, unit: 0.65, cluster: 0.35, patch: 0.3, shadow: 0.8, lip: 0.7,
};

const knob = (k) => fl(SURF[k]);

function editor(code, what) {
  const e = {
    code,
    sub(a, b) {
      const hit = typeof a === 'string' ? e.code.includes(a) : a.test(e.code);
      if (hit) e.code = e.code.replace(a, () => b); else console.warn(`r-daygrade: ${what} not found: ${a}`);
      return e;
    },
  };
  return e;
}

/** r-refl's reflect hook. `full` is the expression of the traced radiance, which r-refl looks for. */
export function daySurfReflect(ctx, hook, full) {
  const at = `return mix(base, ${full}, k);`;
  if (!daygrade(ctx, 'wear') || !hook.includes(at)) return hook;
  return hook.replace(at, () => `return rDaySurfMirror(s, fam, rough, base, ${full}, k);`);
}
export function daySurfReflectWGSL(ctx) {
  if (!daygrade(ctx, 'wear')) return '';
  const K = knob;
  return landmarkMirror(ctx, /* wgsl */`
fn rDaySurfMirror(s: Surf, fam: u32, rough: f32, base: vec3f, traced: vec3f, k: f32) -> vec3f {
  // Storefront finishes always; other opaque surfaces only where they are satin, so that plain glazing stays clear.
  var w = select(0.0, 1.0, fam == 96u);
  if (fam == 0u || fam == 150u || (fam >= 160u && fam <= 165u)) { w = smoothstep(0.12, 0.25, rough); }
  if (w <= 0.0) { return mix(base, traced, k); }
  let lb = max(shLum(base), 1e-4); let lt = max(shLum(traced), 1e-4);
  let bright = saturate(s.metal) * smoothstep(0.3, 0.55, shLum(s.albedo));
  var c = mix(vec3f(lt), traced, mix(1.0, ${K('mirrorSat')}, w));
  let r = lt / lb; let top = ${K('mirrorTop')};
  let held = select(r, top + (r - top) / (1.0 + (r - top) / top), r > top);
  c *= mix(1.0, held / r, w);
  return mix(base, c, k * mix(1.0, mix(${K('mirror')}, ${K('mirrorMetal')}, bright), w));
}
`);
}

/** shops' surface shading. */
export function daySurfShops(ctx, code) {
  if (!daygrade(ctx, 'wear')) return code;
  const K = knob;
  const e = editor(code, 'shops');
  e.sub('let tone = f32((s.param >> 4u) & 15u) / 15.0; let relief = f32((s.param >> 8u) & 15u) / 15.0;',
    `let tone = f32((s.param >> 4u) & 15u) / 15.0 * ${K('grain')}; let relief = f32((s.param >> 8u) & 15u) / 15.0 * ${K('relief')};`);
  e.sub('let wear = f32((s.param >> 12u) & 15u) / 15.0;', `let wear = f32((s.param >> 12u) & 15u) / 15.0 * ${K('wear')};`);
  e.sub('let rv = f32((s.param >> 20u) & 15u) / 15.0;', `let rv = f32((s.param >> 20u) & 15u) / 15.0 * ${K('relief')};`);
  e.sub('(a.z * 0.3 + m * 0.28)', `(a.z * 0.3 + m * 0.28 * ${K('broad')})`);
  e.sub('fn shopsSurface(s0: Surf) -> Surf {\n  var s = s0;', 'fn shopsSurface(s0: Surf) -> Surf {\n  var s = rDaySurfScan(s0);');
  return /* wgsl */`
/** Draws the contrast of scanned masonry toward the mean of its surroundings. */
fn rDaySurfScan(s0: Surf) -> Surf {
  var s = s0;
  let cls = s.param & 7u;
  if (cls == 5u || cls == 6u) { return s; }
  let m = uMat();
  if (!m.ok || !uHas(U_COLOR) || s.metal > 0.5) { return s; }
  // About 1.2 m across and at least a sixteenth of the texture.
  let perM = length(m.dx) / max(length(m.px), 1e-5);
  let g = max(max(perM * 1.2, 1.0 / 16.0), 4.0 * max(length(m.dx), length(m.dy)));
  let mean = uTex(U_COLOR, m.uv, vec2f(g, 0.0), vec2f(0.0, g)).rgb * m.color.rgb * m.tint.rgb;
  let d = log2(max(s.albedo, vec3f(1e-3)) / max(mean, vec3f(1e-3)));
  let gap = max(abs(d.r), max(abs(d.g), abs(d.b)));
  // Strong differences are other materials or lettering in the same atlas. Paint keeps more and guards edges sooner.
  let paint = cls == 3u || cls == 4u;
  let most = select(select(${K('stone')}, ${K('scan')}, cls == 7u), ${K('paint')}, paint);
  let keep = mix(most, 1.0, select(smoothstep(1.4, 2.4, gap), smoothstep(0.6, 1.3, gap), paint));
  s.albedo = mean * exp2(d * keep);
  return s;
}
` + e.code;
}

/** r-mat's generated walls. */
export function daySurfWall(ctx, code) {
  if (!daygrade(ctx, 'wear')) return code;
  const K = knob;
  const e = editor(code, 'wall');
  // Scans average to the vertex tint.
  e.sub('  let tint = m.tint.rgb;\n', `  let tint = m.tint.rgb;\n  if (kind <= 3u) { alb = mix(tint, alb, ${K('wallScan')}); }\n`);
  e.sub('t = t * fade * (1.0 + dark * 0.5) + cl * 1.8 * (1.0 + dark * 0.5) + band * 0.5 + patch_ * (0.6 + dark * 0.8);',
    `t = t * fade * (1.0 + dark * 0.3) * ${K('unit')} + (cl * 1.8 * (1.0 + dark * 0.3) + band * 0.5) * ${K('cluster')} + patch_ * (0.6 + dark * 0.5) * ${K('patch')};`);
  e.sub('(cn.r - 0.5) * 0.2) * vary', `(cn.r - 0.5) * 0.2) * vary * ${K('unit')}`);
  e.sub('saturate(1.0 - (1.0 - lit) * 1.3)', `saturate(1.0 - (1.0 - lit) * 1.3 * ${K('shadow')})`);
  e.sub('keep * (0.38 + 0.05 * dark)', `keep * (0.38 + 0.05 * dark) * ${K('lip')}`);
  return e.code;
}
