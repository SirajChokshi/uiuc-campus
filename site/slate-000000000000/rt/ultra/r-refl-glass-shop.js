// Balance of mirrored street and interior on shop glass. shops calls these through preview.diff.
// The balance follows the g400-walk photo, where the mirrored street dominates a nearly black interior,
// and goes past the reflectance of ordinary storefront glass so that it reads from the driving camera.

import { dayGlass } from './r-daygrade-glass.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const SHOP = {
  /** Face-on reflectance of storefronts, upper windows and clear panes, and how much of the rise toward grazing is kept. */
  f: 0.34, fUp: 0.26, fClear: 0.3, rise: 0.6,
  /** Slight cool cast and saturation of the mirrored street. */
  tint: [0.9, 1.0, 1.08], colour: 0.9,
  /** Dim reflections are lifted and bright ones held, around this radiance. */
  pivot: 0.1, slope: 0.6, lift: [0.65, 4.0], top: 0.09, topUp: 0.16,
  /** Share of the interior's light let through face-on, and the radiance it rolls off toward. */
  pass: 0.22, passUp: 0.3, knee: 0.012, kneeUp: 0.02,
  /** The brightest parts of an interior, such as lamps, keep a little more. */
  lamp: [0.04, 0.08, 0.3],
  /** Share let through clear panes for the clearest and the densest. */
  clear: [0.4, 0.3],
  /**
   * Local light (irradiance / pi before the window). From the upper value on, the values above hold. Below it
   * the pivot and caps follow the light down, the reflection gains and more of the interior shows.
   */
  ref: [0.055, 0.088], least: 0.45, boost: 1.6, cap: 0.5, more: 2.0,
};

export function shopWGSL({ on, gi = false, K = SHOP }) {
  return dayGlass(/* wgsl */`
/** Whether shop glass takes this balance. Callers keep their own while it is off. */
fn reflShopOn() -> bool { return ${on('glass')}; }

var<private> reflShopLevel: f32 = 1.0;
/** Tells reflShop and reflShopClear where the pane stands, so that they follow the light there. Optional. */
fn reflShopAt(p: vec3f, n: vec3f) {
  ${gi ? `reflShopLevel = mix(${fl(K.least)}, 1.0, smoothstep(${fl(K.ref[0])}, ${fl(K.ref[1])}, shLum(giIrradiance(p + n * 1.5, n)) / SH_PI));` : 'reflShopLevel = 1.0;'}
}

fn reflShopEase(c: vec3f, knee: f32) -> vec3f {
  let x = max(shLum(c), max(c.r, max(c.g, c.b)) * 0.6) / knee;
  return c * inverseSqrt(1.0 + x * x);
}
fn reflShopRise(cosv: f32) -> f32 { let u = 1.0 - saturate(cosv); let u2 = u * u; return u2 * u2; }

fn reflShopMirror(rad: vec3f, f0: f32, rise: f32, top: f32) -> vec3f {
  let l = max(shLum(rad), 1e-4);
  let k = reflShopLevel;
  let g = clamp(pow(l / (${fl(K.pivot)} * k), ${fl(K.slope - 1)}), ${fl(K.lift[0])}, ${fl(K.lift[1])}) * pow(k, ${fl(-K.boost)});
  let c = max(mix(vec3f(l), rad, ${fl(K.colour)}), vec3f(0.0)) * vec3f(${K.tint.map(fl).join(', ')});
  return reflShopEase(c * ((f0 + (1.0 - f0) * rise * ${fl(K.rise)}) * g), top * pow(k, ${fl(K.cap)}));
}

/** Outgoing light of shop glass. rad: radiance mirrored. inside: radiance of the room. kind: 0 shop, 1 upper window. */
fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {
  let up = kind == 1u; let r = reflShopRise(cosv);
  let lamp = smoothstep(${fl(K.lamp[0])}, ${fl(K.lamp[1])}, shLum(inside)) * ${fl(K.lamp[2])};
  let more = 1.0 + ${fl(K.more)} * (1.0 - reflShopLevel);
  let c = reflShopEase(inside * ((1.0 - r) * more * select(${fl(K.pass)}, ${fl(K.passUp)}, up)), more * select(${fl(K.knee)}, ${fl(K.kneeUp)}, up)) + inside * (lamp * (1.0 - r));
  return c + reflShopMirror(rad, select(${fl(K.f)}, ${fl(K.fUp)}, up), r, select(${fl(K.top)}, ${fl(K.topUp)}, up));
}

/** Clear glass over modelled rooms: premultiplied light and alpha. body: 0.2 clearest to 0.5 densest. */
fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {
  let r = reflShopRise(cosv);
  let t = min((1.0 - r) * (1.0 + ${fl(K.more)} * (1.0 - reflShopLevel)) * mix(${fl(K.clear[0])}, ${fl(K.clear[1])}, saturate((body - 0.2) / 0.3)), 0.8);
  return vec4f(reflShopMirror(rad, ${fl(K.fClear)}, r, ${fl(K.top)}), saturate(1.0 - t));
}
`, K);
}
