import { upperBase } from './r-glass-upper.js';
// One response for glass outside the shop path: facade panes (family 33), the windows r-dayfront adds (34),
// spandrel infill, greenhouses, glass roofs (r-glass-roof.js) and the baseline's painted and modelled panes (1, 4).
// It follows the game's own glazing: reflectance and hue come from the colour recorded for the glass, the rise
// toward grazing sets in early, every pane leans a little, and one gentle curve holds mirrored light in range.
// ?rglass=0 restores the earlier paths. ?rglk=gain:1.2,tilt:0.03 tunes RGLASS.

import { ROOF_LOOK, roofFacade } from './r-glass-roof.js';
import { HOUSE, HOUSE_LOOK, houseWGSL, markHouses } from './r-glass-house.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const RGLASS = {
  /** Face-on reflectance of plain and coated glass, and the share of the recorded hue each keeps. */
  clear: 0.18, coat: 0.17, hue: 0.35, hueCoat: 0.6,
  /** Gain on the fourth-power rise toward grazing. */
  rise: 1.5,
  /**
   * Mirrored light is eased toward `pivot`, in units of the sky's mean radiance, with exponent `even`, as the
   * game's stand-in street holds dim fronts up and bright sky down. `gain` scales and `colour` saturates it.
   */
  pivot: 0.5, even: 0.7, gain: 1.0, colour: 0.8,
  /** Stops added per unit of sunlight on the wall: fronts opposite a sunlit wall stand in shade. */
  side: 0.6,
  /** Spread of reflectance between panes, rise of light up one pane, lean and bow of a pane in radians. */
  vary: 0.6, grad: 0.2, tilt: 0.04, tiltCoat: 0.035, bow: 0.025,
  /** Transmission of plain and coated glass, and gain on the light of rooms. */
  pass: 0.8, passCoat: 0.4, room: 1.6,
  /** Share of the usual blinds kept, and their brightness. */
  blinds: 0.5, cloth: 0.6,
  /** Spandrel: gain on its colour as a backing, share of hue kept there and in its reflection. */
  body: 0.6, bodyHue: 0.7, backHue: 0.5,
  ...HOUSE_LOOK,
  ...ROOF_LOOK,
};

const asked = (Q, k) => {
  const own = Q?.get?.(k);
  if (own != null) return own;
  // Inside the game the engine gets only ?eng=..., so the page's own options count too.
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return page.get(k) ?? new URLSearchParams(page.get('eng') ?? '').get(k);
};
export const rglassOn = (Q) => asked(Q, 'rglass') !== '0';
export function rglassLook(Q) {
  const K = { ...RGLASS };
  for (const kv of (asked(Q, 'rglk') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  return K;
}

/** The shared response. Needs shLum and shU only. */
export const rglassWGSL = (K = RGLASS) => /* wgsl */`
fn rglHue(c: vec3f) -> vec3f { return clamp(c / max(shLum(c), 0.004), vec3f(0.5), vec3f(1.8)); }
/** Face-on reflectance for glass recorded as colour c. */
fn rglF0(c: vec3f, coat: f32) -> vec3f {
  let l = max(shLum(c), 0.004);
  return min(mix(vec3f(1.0), rglHue(c), mix(${fl(K.hue)}, ${fl(K.hueCoat)}, coat)) * (mix(${fl(K.clear)}, ${fl(K.coat)}, coat) * clamp(sqrt(l / 0.05), 0.85, 1.35)), vec3f(0.45));
}
/** Two sheets of glass reflect sooner than one. */
fn rglRise(cosv: f32) -> f32 { let u = 1.0 - saturate(cosv); let u2 = u * u; return min(u2 * u2 * ${fl(K.rise)}, 1.0); }
fn rglFres(f0: vec3f, cosv: f32, seed: f32) -> vec3f { return mix(f0 * (1.0 + (seed - 0.5) * ${fl(K.vary)}), vec3f(1.0), rglRise(cosv)); }
fn rglTrans(c: vec3f, coat: f32) -> vec3f { return mix(vec3f(0.94, 1.0, 0.98), rglHue(c), mix(0.18, 0.4, coat)) * mix(${fl(K.pass)}, ${fl(K.passCoat)}, coat); }
fn rglMirror(rad: vec3f, F: vec3f, k: f32) -> vec3f {
  let l = max(shLum(rad), 1e-5);
  let e = clamp(pow(l / max(shLum(shU.amb.rgb) * ${fl(K.pivot)}, 1e-4), ${fl(K.even - 1)}), 0.4, 3.0);
  return max(mix(vec3f(l), rad, ${fl(K.colour)}), vec3f(0.0)) * F * (e * k * ${fl(K.gain)});
}
/** Lean of one pane. h: three randoms, at: -1..1 in the pane. */
fn rglLean(h: vec3f, at: vec2f, coat: f32) -> vec2f {
  return (h.xy - 0.5) * mix(${fl(K.tilt)}, ${fl(K.tiltCoat)}, coat) + clamp(at, vec2f(-1.0), vec2f(1.0)) * ((h.z - 0.5) * ${fl(K.bow)});
}
`;

/** Marks greenhouse glazing in a facade table, so that it stays with facade instead of taking shop interiors. */
export function rglassMark(Q, t) {
  if (rglassOn(Q)) markHouses(t);
  return t;
}

const swap = (code, a, b) => { if (!code.includes(a)) throw new Error(`r-glass: anchor missing: ${a}`); return code.replace(a, () => b); };

/** Rewrites the facade glass code of r-refl-glass.js to the shared response. Null when that code is unfamiliar. */
export function rglassFacade(code, K = RGLASS, opts = {}) {
  try { return rewrite(code, K, opts); } catch (e) { console.warn('facade: r-glass off:', e.message); return null; }
}
function rewrite(code, K, { added = 0, roof = 0, houses = true }) {
  let c = code;
  // Roof glass (g.use_ 5) shares the layout, trace and shadow lookups below.
  const pick = (was, is) => (roof ? `select(${was}, ${is}, roof)` : was);
  // The recorded colour rides in g.tint for every kind.
  c = swap(c, 'if (g.kind == REFL_COAT) { g.tint = reflGTint(Gl.rgb); }', `g.tint = Gl.rgb;\n  if ((fl & ${HOUSE}u) != 0u) { g.kind = REFL_CLEAR; }`);
  c = swap(c, /fn reflGShare\(g: ReflGPane\) -> f32 \{\n  return /.exec(c)?.[0] ?? '?', `fn reflGShare(g: ReflGPane) -> f32 {\n  return ${fl(K.blinds)} * `);
  c = swap(c, 'return vec4f(cloth * shade * (E * 0.9 + S * turn)', `return vec4f(cloth * shade * ${fl(K.cloth)} * (E * 0.9 + S * turn)`);
  c = c.replaceAll('REFL_G_CLOTH * (E * 0.8 + S * 0.55)', `REFL_G_CLOTH * ${fl(K.cloth)} * (E * 0.8 + S * 0.55)`).replace('inside = REFL_G_CLOTH * (E', `inside = REFL_G_CLOTH * ${fl(K.cloth)} * (E`);

  // Lean and optics.
  const a = c.indexOf('  var n = g.N; var spread = shU.eye.w;'), b = c.indexOf('  var R = reflect(g.V, n);');
  if (a < 0 || b < 0) throw new Error('r-glass: reflGShade changed');
  c = c.slice(0, a) + `  let spread = shU.eye.w;${roof ? ' let roof = g.use_ == 5u;' : ''}
  let kc = select(0.0, 1.0, coat);
  let h = reflGHash(g.seed);
  let keep = 1.0 - smoothstep(0.1, 0.35, g.px / max(min(g.lite.x, g.lite.y), 0.2));
  let w = rglLean(vec3f(mix(g.r.yz, h.xy, 0.5), h.z), g.pane, kc) * select(0.0, keep, high)${roof ? ` * ${pick('1.0', fl(K.roofLean))}` : ''}${houses ? ' * select(1.0, 0.0, g.use_ == 4u)' : ''};
  let n = normalize(g.N + g.T * w.x + ${roof ? 'select(vec3f(0.0, 1.0, 0.0), cross(g.N, g.T), roof) * w.y' : 'vec3f(0.0, w.y, 0.0)'});
  let cosv = saturate(-dot(g.V, n));
  let G = ReflGlass(${pick('rglFres(rglF0(g.tint, kc), cosv, mix(0.5, fract(h.x * 7.3 + h.y), keep))', 'rglRoofF(g.tint, cosv)')}, rglTrans(g.tint, kc) * (1.0 - rglRise(cosv)));
` + c.slice(b);
  c = swap(c, '  var col = rad * G.refl;', `  let opp = clamp(dot(shU.sun.xyz, g.N), -0.7, 0.7) * saturate(shLum(shU.light.rgb) / 3.0);
  ${houses ? 'let was' : 'var col'} = ${pick(`rglMirror(rad, G.refl, exp2(opp * ${fl(K.side)})) * (1.0 + ${fl(K.grad)} * g.pane.y * keep)`, `rglRoofSeen(rad, R) * G.refl * ${fl(K.roofGain)}`)};${houses ? '\n  var col = was;' : ''}`);
  c = swap(c, '  let Tin = reflGIn(g.kind, g.tint);', '  let Tin = rglTrans(g.tint, kc);');
  c = swap(c, '  return col + inside * G.trans;', `  return col + inside * G.trans * ${fl(K.room)};`);

  // Spandrel: the same mirror over a backing lit by the light already read for the pane.
  c = swap(c, '  var body = vec3f(0.0);\n  if (solid) { body = dfacade2Pane(g, Gl.rgb); g.inside = false; g.gain = 0.0; }', `  if (solid) { g.use_ = 3u; } ${houses ? `else if ((fl & ${HOUSE}u) != 0u) { g.use_ = 4u; rglHouseLay(s.uv, c, cell, h * 2.0, B.zw, K.z, (fl & 1u) != 0u); }` : ''}`);
  c = swap(c, '  if (solid) { col = dfacade2Mix(g, body, col); }\n', '');
  c = swap(c, '  // Daylight crosses the glass on the way in as well.', `  if (g.use_ == 3u) {
    let amb = max(reflGAmb(g.P, g.N), shSkyFill() * 0.35) * 1.6;
    let l = shLum(g.tint);
    let back = mix(vec3f(l), g.tint, ${fl(K.bodyHue)}) * ${fl(K.body)} * (amb + shU.light.rgb * (max(nl, 0.0) * vis * g.sun / SH_PI * 0.5));
    let m = shLum(col);
    return (back + m * mix(vec3f(1.0), min(g.tint / max(l, 1e-3), vec3f(2.5)), ${fl(K.backHue)})) * (1.0 + ((h.y - 0.5) * 0.3 + g.pane.y * 0.12) * keep);
  }
${houses ? '  if (g.use_ == 4u) { return rglHouse(g, rad, col - was, vis * g.sun); }\n' : ''}  // Daylight crosses the glass on the way in as well.`);
  c = c.replace(/\/\*\* Light leaving the backing[\s\S]*?\nfn dfacade2Mix[\s\S]*?\n}\n/, '');

  if (added) {
    c = swap(c, 'fn reflGFacade(s0: Surf) -> Surf {\n  var s = s0;\n  let r = s.extra;', `const RGL_ADDED = ${added}u;\nfn reflGFacade(s0: Surf) -> Surf {\n  var s = s0;\n  let r = s.extra + select(0u, RGL_ADDED, (s.family & 255u) == 34u);`);
    c = swap(c, '  if (reflGTaken(s0)) { return s; }', '  rglPlain = r >= RGL_ADDED;\n  if (!rglPlain) { if (reflGTaken(s0)) { return s; } }');
    // Added windows show no furnished room, only light fading with depth.
    const room = 'fn reflGRoom(g: ReflGPane, d: vec3f, fill: vec3f, S: vec3f, L: vec3f, lamp: f32, mean: vec4f) -> vec3f {\n';
    if (c.includes(room)) c = swap(c, room, `${room}  if (rglPlain) {
    let y = saturate(g.at.y / max(g.half.y, 0.1) * 0.5 + 0.5);
    return mean.rgb * fill * (mix(1.2, 0.7, y) * (0.8 + 0.4 * g.r.y)) + REFL_G_BULB * lamp;
  }
`);
    c = 'var<private> rglPlain: bool;\n' + c;
  }
  if (houses) c = houseWGSL(K) + c;
  return roof ? roofFacade(c, K) : c;
}

/** Rows of r-dayfront's added windows, to append to facade's table, or null. */
export async function rglassAdded(ctx) {
  if (!rglassOn(ctx.Q) || !(ctx.app.layers ?? []).some((l) => l.name === 'u-r-dayfront')) return null;
  try {
    const b = await (await ctx.app.get('ultra/r-dayfront/glass.bin')).arrayBuffer();
    const n = Math.floor(b.byteLength / 128);
    return n ? new Float32Array(b, 0, n * 32) : null;
  } catch { return null; }
}

/**
 * Baseline panes (shGlaze) take the same rise, and glazed deck infill the same mirror. Adds the shared response
 * to the base lighting code.
 */
export function rglassBase(code, K = RGLASS) {
  const c = code
    .replace('let fres = mix(F0, vec3f(1.0), min(u4 * 1.5, 1.0));', 'let fres = mix(F0, vec3f(1.0), rglRise(1.0 - u1));')
    .replace(/    let over = textureSampleLevel[\s\S]*?return ShGlass\(vec3f\(0\.02\), 0\.6, passed \+ glaze[^\n]*\n/, () => `    let over = textureSampleLevel(shEnv, shLin, normalize(vec3f(R.x, max(R.y, 0.0) + 0.3, R.z)), 0.5).rgb;
    let hue = mix(vec3f(1.0), f0c / max(shLum(f0c), 1e-3), ${fl(K.backHue)});
    let glaze = rglMirror(scene + over * (0.3 + (1.0 - block) * 0.6), hue * min(shLum(fres), 0.35), 1.0) * (1.0 + ${fl(K.grad)} * pl.y);
    return ShGlass(vec3f(0.02), 0.6, passed + glaze, 0.0, pn);
`);
  return rglassWGSL(K) + upperBase(c);
}
