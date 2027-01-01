// Glass seen from the street: curtain walls, upper floors and storefronts beyond the near range.
// - Panes that mirror only dim scenery read as flat dark slabs. Such light is opened up and given some of the sky
//   above what it mirrors, shaded by the structure of that scenery so that it does not turn into a flat fill.
// - The shop balance evens out mirrored light and caps it. On coated curtain walls below 8 m, which shops shades,
//   that turns sky and buildings into flat grey, so coated panes keep more contrast and a cooler tint.
// - Infill that the game glazes (negative frame width, fill 4) was baked as an open parking deck and drawn black.
// Follows the `glass` switch of r-daygrade-glass.js. Glass that already mirrors bright light stays nearly as it was.

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const FAR = {
  /** Metres over which the treatment of shop glass comes in. */
  from: 8, to: 20,
  /** Mirrored radiance counted as dim, the share of sky it takes, how far up that sky lies and its saturation. */
  dim: 0.12, sky: 0.4, lean: 0.3, skySat: 0.8,
  /** Exponent of the evening gain on coated glass; plain glass keeps -0.4. */
  evenCoat: -0.15,
  /** Gain on dim reflections of shop glass in open light and in shade, where the balance already lifts them. */
  gain: 2.0, gainShade: 1.1, clear: 0.4,
  /** Cap scale for plain and coated glass, and gain on coated glass. */
  top: 1.5, gainCoat: 1.4, topCoat: 1.3,
  /** Share of the interior kept at grazing angles and extra interior on shop glass. */
  keep: 0.4, inside: 1.5,
  /** Variation between panes and gradient over one pane. */
  vary: 0.1, grad: 0.15,
  /** Upper facade glass: extra reflectance for plain glazing. */
  plain: 1.35,
  /** Glazed infill: share of sky mirrored, gain on mirrored surroundings, most reflectance. */
  deck: 0.3, deckGain: 1.0, deckMost: 0.35,
};
const K = (n) => fl(FAR[n]);

const common = (p) => /* wgsl */`
fn ${p}Day() -> f32 { return smoothstep(0.1, 0.2, shLum(shU.amb.rgb)); }
fn ${p}Dark(l: f32) -> f32 { return 1.0 - smoothstep(${K('dim')} * 0.3, ${K('dim')} * 2.0, l); }
/** Dim mirrored radiance takes some of the sky above what it mirrors. y: -1..1 up the pane. */
fn ${p}Open(rad: vec3f, R: vec3f, amount: f32, y: f32) -> vec3f {
  let l = shLum(rad);
  let dark = ${p}Dark(l) * amount;
  if (dark <= 0.001) { return rad; }
  let up = normalize(vec3f(R.x, max(R.y, 0.0) + ${K('lean')} + 0.08 * y, R.z));
  let s = textureSampleLevel(shEnv, shLin, up, 0.5).rgb;
  // The scenery's own light and shade carries into the borrowed sky.
  let shape = mix(0.45, 1.3, smoothstep(0.0, ${K('dim')}, l)) * (1.0 + ${K('grad')} * y);
  let sky = mix(vec3f(shLum(s)), s, ${K('skySat')}) * shape;
  return mix(rad, max(rad, sky), ${K('sky')} * dark * mix(0.5, 1.0, smoothstep(-0.15, 0.1, R.y)));
}
`;

export const farShopWGSL = () => common('rDayGlassF') + /* wgsl */`
// x random of the pane, y height in the pane -1..1, z 1 when known, w 1 on coated glass.
var<private> rDayGlassPane: vec4f = vec4f(0.5, 0.0, 0.0, 0.0);
var<private> rDayGlassN: vec3f = vec3f(0.0, 0.0, 1.0);
var<private> rDayGlassV: vec4f = vec4f(0.0, 0.0, -1.0, 0.0);
// Weight of the treatment beyond the near range, and of the coated one.
var<private> rDayGlassK: vec3f;
fn rDayGlassPaneAt(seed: f32, y: f32, tint: vec3f) { rDayGlassPane = vec4f(seed, clamp(y, -1.0, 1.0), 1.0, select(0.0, 1.0, tint.r < 0.9)); }
fn rDayGlassSet(near: f32, share: f32) {
  let d = rDayGlassFDay();
  // How much of the open-light gain applies: little in shade, where the balance already lifts reflections.
  let open = smoothstep(0.5, 1.0, reflShopLevel);
  rDayGlassK = vec3f(smoothstep(${K('from')}, ${K('to')}, rDayGlassV.w) * d * share, rDayGlassPane.w * d * (1.0 - 0.6 * near), open);
}
fn rDayGlassClear() -> f32 { return ${K('clear')}; }
fn rDayGlassFarRad(rad: vec3f) -> vec3f {
  let a = max(rDayGlassK.x, rDayGlassK.y);
  if (a <= 0.0) { return rad; }
  return rDayGlassFOpen(rad, reflect(rDayGlassV.xyz, rDayGlassN), a, rDayGlassPane.y);
}
fn rDayGlassEven(e: f32) -> f32 { return mix(e, ${K('evenCoat')}, rDayGlassK.y); }
/** Gain on mirrored light of radiance l. */
fn rDayGlassGain(l: f32) -> f32 {
  let dark = rDayGlassFDark(l);
  let v = 1.0 + (rDayGlassPane.x - 0.5) * 2.0 * ${K('vary')} * rDayGlassPane.z * max(rDayGlassK.x, rDayGlassK.y);
  let g = mix(mix(1.0, mix(${K('gainShade')}, ${K('gain')}, rDayGlassK.z), rDayGlassK.x), ${K('gainCoat')}, rDayGlassK.y);
  return v * mix(1.0, g, dark);
}
fn rDayGlassTop() -> f32 { return mix(mix(1.0, mix(1.2, ${K('top')}, rDayGlassK.z), rDayGlassK.x), ${K('topCoat')}, rDayGlassK.y); }
fn rDayGlassTint(c: vec3f) -> vec3f { return c * mix(vec3f(1.0), vec3f(0.9, 1.0, 1.1), rDayGlassK.y); }
fn rDayGlassPass(t: f32, up: bool) -> f32 {
  let more = select(mix(1.2, ${K('inside')}, rDayGlassK.z), 1.0, up);
  return mix(t, max(t, ${K('keep')}) * more, rDayGlassK.x) * (1.0 - 0.4 * rDayGlassK.y);
}
fn rDayGlassKnee(up: bool) -> f32 { return select(mix(1.0, mix(1.2, ${K('inside')}, rDayGlassK.z), rDayGlassK.x), 1.0, up); }
`;

/** Adapts the facade glass code of r-refl-glass.js. */
export function farFacade(code) {
  const at = '  var col = rad * G.refl;';
  if (!code.includes(at)) return code;
  return code.replace(at, '  var col = rDayGlassWMirror(g, rad, R, G.refl);') + common('rDayGlassW') + /* wgsl */`
fn rDayGlassWMirror(g: ReflGPane, rad: vec3f, R: vec3f, F: vec3f) -> vec3f {
  let day = rDayGlassWDay();
  if (day <= 0.0 || !g.mirror) { return rad * F; }
  let keep = 1.0 - smoothstep(0.15, 0.5, g.px / max(min(g.lite.x, g.lite.y), 0.2));
  let c = rDayGlassWOpen(rad, R, day, g.pane.y * keep);
  let v = 1.0 + (fract(g.seed * 0.618034) - 0.5) * 2.0 * ${K('vary')} * keep;
  let more = mix(1.0, select(${K('plain')}, 1.0, g.kind == REFL_COAT), rDayGlassWDark(shLum(rad)));
  return c * min(F * mix(1.0, more * v, day), vec3f(1.0));
}
`;
}

/** Tells the shop balance about each pane. Runs on the composed shader. */
export function farLink(code) {
  if (!code.includes('fn rDayGlassPaneAt(') || code.includes('rDayGlassPaneAt(ph')) return code;
  const site = 'refl = shopsStreet(s.pos, reflect(V, pn), N, px, dist, R.ground);';
  if (!/fn shopsPane\([^)]*ph: vec3f, pl: vec2f[^)]*tint: vec3f\)/.test(code)) return code;
  return code.replace(site, `rDayGlassPaneAt(ph.z, pl.y, tint); ${site}`);
}

/** Reglazes infill baked as parking. Runs on the base lighting code. */
export function farDeck(code) {
  const head = 'fn shWin(param: u32, extra: u32) -> ShWin {';
  const win = 'w.frame = s3.rgb; w.fw = select(clamp(s3.w, 0.02, 0.2), 0.05, s3.w <= 0.0);';
  const ret = /  return ShGlass\(saturate\(\(fres - fr5\)[^\n]*\n/;
  if (!code.includes(head) || !code.includes(win) || !ret.test(code)) return code;
  return code.replace(head, `var<private> rDayGlassDeck: bool;\n${head}\n  rDayGlassDeck = false;`)
    .replace(win, `${win}
    // The baker marks every deck infill as open parking; fill 4 is spandrel glass in the game.
    if (w.kind == 6u && s3.w < -0.5 && (u32(-s3.w + 0.5) & 7u) == 4u) { w.kind = 4u; rDayGlassDeck = true; }`)
    .replace(ret, (m) => `  if (rDayGlassDeck) {
    // Coated infill mirrors its surroundings and some of the sky above them, all of it here in emission.
    let over = textureSampleLevel(shEnv, shLin, normalize(vec3f(R.x, max(R.y, 0.0) + 0.3, R.z)), 0.5).rgb;
    let hue = mix(vec3f(1.0), f0c / max(shLum(f0c), 1e-3), 0.7);
    let wall = mix(vec3f(shLum(scene)), scene, 0.3) * ${K('deckGain')};
    let glaze = (wall + mix(vec3f(shLum(over)), over, 0.8) * (${K('deck')} + (1.0 - block) * 0.6)) * hue * min(shLum(fres), ${K('deckMost')}) * (1.0 + 0.15 * pl.y);
    let q = shLum(glaze) / 0.16;
    return ShGlass(vec3f(0.02), 0.6, passed + glaze * inverseSqrt(1.0 + q * q), 0.0, pn);
  }
${m}`);
}
