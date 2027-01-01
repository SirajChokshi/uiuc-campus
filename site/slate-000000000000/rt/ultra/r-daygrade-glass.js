// Calmer shop glass by day. Up close the pane behaves like ordinary storefront glass: a visible, muted veil of
// reflection, growing toward grazing angles, over a readable but dimmer and flatter interior. With distance it eases back toward the stronger mirror that reads from
// the street. Hooks in behind reflShop / reflShopClear, which compose both traced reflections and shopsOwnStreet.
// ?daygrade=0, or a list in ?daygrade= that leaves out `glass`, restores the earlier balance.

import { farShopWGSL, farFacade, farLink, farDeck } from './r-daygrade-glass-far.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Each pair is [far, near]. */
export const GLASS = {
  /** Metres over which the near balance gives way to the far one. */
  reach: [10, 45],
  /** Share of the near balance given up at grazing angles. */
  slant: 0.2,
  /** Face-on reflectance of storefronts, upper windows and clear panes. */
  f: [0.29, 0.14], fUp: [0.22, 0.16], fClear: [0.255, 0.14],
  /** How much of the rise toward grazing is kept, how early it sets in up close, and how fast the interior gives way. */
  rise: [0.6, 0.8], early: 0.3, fall: [1, 1.4],
  /** Saturation of the mirrored street; strong warm and green hues lose more. */
  colour: [0.9, 0.7], vivid: [0.85, 0.7], tint: [0.92, 1.0, 1.06],
  top: [0.0765, 0.07], topUp: [0.136, 0.105],
  /** Near: share of the reflection replaced by a smooth sheen of sky over street, and the least of it kept. */
  veil: 0.2, sheen: [0.16, 0.8], floor: [0.17, 1.0],
  /** Interior let through and where it rolls off. */
  pass: [0.33, 0.62], passUp: [0.45, 0.434], knee: [0.0192, 0.038], kneeUp: [0.032, 0.0266],
  more: [2, 0.6], lamp: 0.2,
  /** Near: saturation and tint of the interior, and how far its contrast is drawn in around its usual level. */
  inside: 0.75, through: [0.916, 1.0, 1.0], flatten: 0.1, level: 0.015,
  /** Share let through clear panes. */
  clear: [0.52, 0.6], clearDense: [0.39, 0.51],
};

let query = null;
/** Remembers the engine's options for shopWGSL, which is called without them. */
export function dayGlassQuery(Q) { query = Q ?? null; }

function asked(Q) {
  const own = Q?.get?.('daygrade');
  if (own != null) return own;
  // Inside the game the engine gets only ?eng=..., so the page's own ?daygrade= counts too.
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return page.get('daygrade') ?? new URLSearchParams(page.get('eng') ?? '').get('daygrade');
}

export function dayGlassOn(Q = query) {
  const v = asked(Q);
  if (v == null) return true;
  const list = v.toLowerCase().split(/[+.,\s|]+/).filter(Boolean);
  if (!list.length) return true;
  return list.some((k) => k === '1' || k === 'on' || k === 'all' || k === 'glass');
}

const pair = ([a, b], w = 'w') => `mix(${fl(a)}, ${fl(b)}, ${w})`;
const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;
const pick = (a, b, c = 'up') => `select(${pair(a)}, ${pair(b)}, ${c})`;
const near = (d, G) => `(1.0 - smoothstep(${fl(G.reach[0])}, ${fl(G.reach[1])}, ${d}))`;

/** Glass seen from the street, in facade's code and in the composed shader. */
export const dayGlassFacade = (Q, code) => (dayGlassOn(Q) ? farFacade(code) : code);
export const dayGlassLink = (code) => farLink(code);
export const dayGlassDeck = (Q, code) => (dayGlassOn(Q) ? farDeck(code) : code);

/** Wraps the code of shopWGSL. `K` is its SHOP table. */
export function dayGlass(code, K, G = GLASS) {
  if (!dayGlassOn()) return code;
  const at = /fn reflShopAt\(p: vec3f, n: vec3f\) \{/;
  if (!at.test(code) || !code.includes('fn reflShop(') || !code.includes('fn reflShopClear(')) return code;
  const drop = (c, name) => c.replace(new RegExp(`(/\\*\\*[^\\n]*\\*/\\n)?fn ${name}\\([^]*?\\n}\\n`), '');
  return ['reflShop', 'reflShopClear', 'reflShopMirror'].reduce(drop, code.replace(at, '$& rDayGlassAt(p); rDayGlassN = n;')) + farShopWGSL() + /* wgsl */`
// x: nearness of the pane being shaded, y: height of the view ray.
var<private> rDayGlass: vec2f;
fn rDayGlassAt(p: vec3f) {
  let rel = p - shU.eye.xyz; let d = max(length(rel), 1e-3);
  // Fades out as the sky darkens toward night, where lit interiors keep their tuned level.
  rDayGlassV = vec4f(rel / d, d);
  rDayGlass = vec2f(${near('d', G)} * smoothstep(0.1, 0.2, shLum(shU.amb.rgb)), rel.y / d);
}
fn rDayGlassW(cosv: f32) -> f32 { return rDayGlass.x * mix(${fl(1 - G.slant)}, 1.0, smoothstep(0.1, 0.6, cosv)); }
fn rDayGlassChroma(c: vec3f) -> f32 {
  let hi = max(c.r, max(c.g, c.b));
  return (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4);
}
/** Rise toward grazing; up close it sets in earlier, as on a double-glazed unit. */
fn rDayGlassRise(cosv: f32, w: f32) -> f32 {
  let u = 1.0 - saturate(cosv); let u2 = u * u;
  return mix(u2 * u2, u2 * mix(u, 1.0, ${fl(G.early)}), w);
}

fn rDayGlassMirror(rad0: vec3f, f0: f32, r: f32, top: f32, w: f32) -> vec3f {
  let rad = rDayGlassFarRad(rad0);
  let l = max(shLum(rad), 1e-4);
  let k = reflShopLevel;
  // The lift on dim light stays as it was: the stand-in street outside coverage is tuned for it.
  let lk = log2(k);
  let g = exp2(clamp((log2(l / ${fl(K.pivot)}) - lk) * rDayGlassEven(${fl(K.slope - 1)}), ${fl(Math.log2(K.lift[0]))}, ${fl(Math.log2(K.lift[1]))}) - lk * ${fl(K.boost)});
  let hi = max(rad.r, max(rad.g, rad.b));
  let warm = saturate(1.0 - 3.0 * (rad.b - max(rad.r, rad.g)) / max(hi, 1e-4));
  let sat = ${pair(G.colour)} * mix(1.0, ${pair(G.vivid)}, warm * smoothstep(0.4, 0.9, rDayGlassChroma(rad)));
  var c = max(mix(vec3f(l), rad, sat), vec3f(0.0)) * ${v3(G.tint)} * g;
  // A smooth sheen, brighter upward, calms the coarse texels of the baked street and keeps dark panes from going black.
  let amb = shU.amb.rgb;
  let sheen = mix(vec3f(shLum(amb)), amb, 0.5) * (mix(${fl(G.sheen[0])}, ${fl(G.sheen[1])}, smoothstep(-0.3, 0.35, rDayGlass.y)) * mix(0.6, 1.0, saturate((k - ${fl(K.least)}) / ${fl(1 - K.least)})));
  c = max(mix(c, sheen, ${fl(G.veil)} * w), sheen * ${pair(G.floor)});
  return reflShopEase(rDayGlassTint(c) * ((f0 + (1.0 - f0) * r * ${pair(G.rise)}) * rDayGlassGain(shLum(rad0))), top * exp2(lk * ${fl(K.cap)}) * rDayGlassTop());
}

fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {
  let up = kind == 1u; let w = rDayGlassW(cosv); let r = rDayGlassRise(cosv, w);
  rDayGlassSet(rDayGlass.x, 1.0);
  let t = rDayGlassPass(saturate(1.0 - r * ${pair(G.fall)}), up);
  let more = 1.0 + ${pair(G.more)} * (1.0 - reflShopLevel);
  let li = shLum(inside);
  let even = exp2(log2(max(li, 2e-3) / ${fl(G.level)}) * -${fl(G.flatten)} * w);
  let ins = mix(vec3f(li), inside, mix(1.0, ${fl(G.inside)}, w)) * mix(vec3f(1.0), ${v3(G.through)}, w) * even;
  let lamp = smoothstep(${fl(K.lamp[0])}, ${fl(K.lamp[1])}, li) * ${fl(K.lamp[2])} * mix(1.0, ${fl(G.lamp)}, w);
  let c = reflShopEase(ins * (t * more * ${pick(G.pass, G.passUp)}), more * ${pick(G.knee, G.kneeUp)} * rDayGlassKnee(up)) + inside * (lamp * t);
  return c + rDayGlassMirror(rad, ${pick(G.f, G.fUp)}, r, ${pick(G.top, G.topUp)}, w);
}

fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {
  let w = rDayGlassW(cosv); let r = rDayGlassRise(cosv, w);
  let b = saturate((body - 0.2) / 0.3);
  rDayGlassSet(rDayGlass.x, rDayGlassClear());
  let far = min((1.0 - r) * (1.0 + ${fl(K.more)} * (1.0 - reflShopLevel)) * mix(${fl(G.clear[0])}, ${fl(G.clearDense[0])}, b), 0.8);
  let t = mix(far, saturate(1.0 - r * ${fl(G.fall[1])}) * mix(${fl(G.clear[1])}, ${fl(G.clearDense[1])}, b), w);
  return vec4f(rDayGlassMirror(rad, ${pair(G.fClear)}, r, ${pair(G.top)}, w), saturate(1.0 - t));
}
`;
}
