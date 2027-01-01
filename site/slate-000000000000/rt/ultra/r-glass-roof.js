// Glass roofs and skylights of generated buildings. The building baker keeps the game's glazing on faces that
// lean (`kept/surface13`), with the game's uv in metres. Here that material joins facade's glass (family 33) and
// takes one row appended to facade's table: panes of 1 x 1.5 m between pale bars, as buildings/texels.ts draws
// them, with the response the game gives that surface, six tenths metal of the recorded colour over a matte rest.
import { contentKey, surveyKey } from '../first2-key.js';
import { layerSig } from '../mips.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Bit of the row's flags that marks roof glass, beside 4 (dark at night) and 8 (kept from shops). */
const ROOF = 32;
const KEPT = /^kept\/surface(13|42)$/;

export const ROOF_LOOK = {
  /** Share of the recorded colour that mirrors, share that scatters as a matte body, and gain on mirrored light. */
  roofMirror: 0.6, roofBody: 0.38, roofGain: 1.35,
  /** Share of sunlight the body and bars take, spread of tone between panes, and depth of the mottling. */
  roofSun: 0.8, roofVary: 0.15, roofMottle: 0.7,
  /** Width of a glazing bar in metres, and how far a widened bar gives back the light that adds. */
  roofBar: 0.06, roofKeep: 0.6,
  /** Lean of one pane against that of a wall pane, and blur of the mirrored scene in radians. */
  roofLean: 0.3, roofBlur: 0.012,
  /**
   * The sky mirrored is drawn toward an even dome, `roofDome` times the sky's mean, so that neither the grey glow
   * at the horizon nor the deep blue overhead takes over a whole roof. `roofEven` is how far.
   */
  roofDome: 1.6, roofEven: 0.4,
  /**
   * What the mirrored ray meets: gain on its light, metres over which it gives way to open sky, and the share
   * kept beyond. The game's screen-space mirror mostly catches walls close by and turns them nearly black.
   */
  roofHit: 0.5, roofNear: 2, roofFar: 8, roofLeft: 0.1,
  /** Share of the body left where something stands right beside the glass. */
  roofShade: 0.6,
  /** Saturation of the mirrored sky, and cool cast of the glass. */
  roofSat: 1.3, roofCool: 0.07,
  /**
   * Under a closed sky what stands nearby shows darker and further off. `roofOver` scales the glass and
   * `roofOverBars` the bars then.
   */
  roofOver: 1.0, roofOverHit: 0.15, roofOverNear: 3.5, roofOverFar: 14, roofOverLeft: 0.1, roofOverShade: 0.15, roofOverCool: 0.2, roofOverBars: 1.2,
  /** There the mirrored sky is evened out, and buildings around hide it as in the stock lighting: sky visibility
   *  over which the mirror opens, and the share left where it is shut. */
  roofOverEven: 0.8, roofOpen0: 0.35, roofOpen1: 0.95, roofShut: 0.25,
};

/** Indices of the roof glass materials in a layer's list. None unless the layer also has facade glass. */
export function roofMaterials(L) {
  const M = L?.materials ?? [], out = [];
  if (!M.some((m) => m?.family === 33)) return out;
  M.forEach((m, i) => { if (KEPT.test(m?.name ?? '') && !m.family && !m.flags && !m.param) out.push(i); });
  return out;
}

/** The table row all roof glass shares. Its colour comes from the vertices. */
export const roofRow = () => Float32Array.from([1, 1.5, 1, 1.5, 0, 0, 1, 1, 0.5, 0.5, 0.5, 0.06, 0.3, 0.3, 0.3, 1, 1, 512, 3, 0, 0, 0, 0, -1, 4 | 8 | ROOF, 0.4, 0, 0, 0.3, 0.3, 0.3, 0]);

/**
 * Turns those materials into facade glass in the layer's description, once every plugin has applied its overlay
 * and before pipelines are planned. `param` carries the row. Plans keyed on the old description follow along.
 * Returns a `resize` hook for the plugin.
 */
export function roofHook(ctx, at) {
  const app = ctx.app;
  let done = false;
  return () => {
    const L = app.layers?.find((l) => l.name === 'u-facade');
    if (done || !L || app.renderer || app.loader) return;
    done = true;
    const list = roofMaterials(L);
    if (!list.length) return;
    const mips = app.mipsPlan?.layers?.[L.name];
    const was = contentKey(L), route = surveyKey(L), sig = mips && layerSig(L);
    for (const i of list) L.materials[i] = { name: L.materials[i].name, kind: L.materials[i].kind, family: 33, rough: 0.06, metal: 1, param: at };
    const now = contentKey(L);
    for (const r of [L.dboot, ...(app.first2?.survey?.get()?.layers?.[L.name] ?? [])]) if (r?.key === was) r.key = now;
    if (L.first2?.key === route) L.first2 = { ...L.first2, key: surveyKey(L) };
    if (mips) for (const p of [mips, mips.over]) if (p?.sig === sig) p.sig = layerSig(L);
  };
}

/** Roughness left on roof glass pixels, which tells r-wet that their light is already that of the weather. */
const ROOF_MARK = 0.3;

/** r-wet's surface pass, leaving roof glass as lit. Fits both forms of that pass. */
export function roofWet(code) {
  const f = /fn rwLight\(s: RwIn\)/.test(code) ? 's.f' : 'f';
  return code.replace(/(let cap = shLum\(rw\.air\.rgb\)[^\n]*\n\s*want = [^\n]*\n)/, (m) => `${m}      if (${f} == 33u && abs(g.rough - ${fl(ROOF_MARK)}) < 0.05) { want = src; }\n`);
}

/** Helpers for roof glass. */
const roofWGSL = (K) => /* wgsl */`
/** Cover of glazing bars at c metres from the middle of a pane of half size h. Bars narrower than a pixel are
 * drawn about a pixel wide and give back most of the light that adds; crowded ones settle to their mean cover. */
fn rglRoofBars(c: vec2f, h: vec2f, V: vec3f, N: vec3f, T: vec3f, dist: f32) -> f32 {
  let p = max(dist * shU.eye.w, 1e-4);
  let v = vec2f(dot(V, T), dot(V, cross(N, T)));
  let px = p * (1.0 + (1.0 / max(abs(dot(V, N)), 0.06) - 1.0) * v * v / max(dot(v, v), 1e-4));
  let cell = h * 2.0;
  let w = min(max(vec2f(${fl(K.roofBar)}), px * 0.85), cell);
  let x = (c + h) / cell + 0.5;
  let f = w / cell; let s = px * 0.7 / cell;
  let k = vec2f(shCover(x.x, f.x, s.x), shCover(x.y, f.y, s.y)) * mix(vec2f(1.0), ${fl(K.roofBar)} / w, ${fl(K.roofKeep)});
  return saturate(k.x + k.y - k.x * k.y);
}
/** Reflectance of roof glass recorded as colour c, by Karis' fit of the lobe at the game's roughness of 0.12. */
fn rglRoofF(c: vec3f, cosv: f32) -> vec3f {
  let ab = vec2f(-1.04, 1.04) * (min(0.7744, exp2(-9.28 * cosv)) * 0.88 + 0.0392) + vec2f(0.9714, -0.0374);
  return (c * ${fl(K.roofMirror)} + ${fl(0.04 * (1 - K.roofMirror))}) * ab.x + ab.y;
}
/** Cloud deck by day, from r-env.js. */
fn rglRoofOver() -> f32 { return smoothstep(0.15, 1.0, shU.env[7].z) * (1.0 - smoothstep(0.2, 0.8, shU.env[1].w)); }
// Share of the last mirrored ray that met something, and how far off.
var<private> rglRoofMet: vec2f;
/** How much of what the ray met shows in roof glass. */
fn rglRoofShows() -> f32 {
  let o = rglRoofOver();
  return mix(1.0, mix(${fl(K.roofLeft)}, ${fl(K.roofOverLeft)}, o), smoothstep(mix(${fl(K.roofNear)}, ${fl(K.roofOverNear)}, o), mix(${fl(K.roofFar)}, ${fl(K.roofOverFar)}, o), rglRoofMet.y));
}
/** What roof glass mirrors: open sky, and what stands close by. */
fn rglRoofSeen(rad: vec3f, R: vec3f) -> vec3f {
  let raw = facadeSky(R);
  let dome = shU.amb.rgb * (${fl(K.roofDome)} * mix(1.25, 0.85, saturate(R.y)));
  let o = rglRoofOver();
  let even = mix(raw, dome, mix(${fl(K.roofEven)}, ${fl(K.roofOverEven)}, o));
  let sky = max(mix(vec3f(shLum(even)), even, ${fl(K.roofSat)}), vec3f(0.0));
  let k = rglRoofMet.x;
  let met = min(max(rad - raw * (1.0 - k), vec3f(0.0)) * mix(${fl(K.roofHit)}, ${fl(K.roofOverHit)}, o), sky * k);
  return mix(sky, met + sky * (1.0 - k), rglRoofShows());
}
/** Light leaving roof glass. col: mirrored light, E: irradiance / pi, shut: 0..1 beside a wall. g.gain holds the cover of bars. */
fn rglRoof(g: ReflGPane, col: vec3f, glint: vec3f, open: f32, E: vec3f, tone: f32, shut: f32) -> vec3f {
  let c = g.tint;
  // Weathering over the sheet, as the game's texture and broad noise give it.
  let q = vec2f(dot(g.P, g.T), dot(g.P, cross(g.N, g.T)));
  let lod = log2(max(g.px * 85.0, 1.0));
  let nz = shNoise(q / 3.0, lod).r * 0.6 + shNoise(q * 0.043, max(lod - 3.0, 0.0)).r * 0.4;
  let m = 1.0 + (nz - 0.5) * ${fl(K.roofMottle)} + tone * ${fl(K.roofVary)};
  let over = rglRoofOver();
  let body = c * E * (${fl(K.roofBody)} * 0.96 * m * mix(1.0, mix(${fl(K.roofShade)}, ${fl(K.roofOverShade)}, over), shut));
  let frame = min(c * vec3f(1.45, 1.5, 1.6), vec3f(0.85)) * E * (1.0 - 0.4 * shut);
  let lit = max(col - glint * over, vec3f(0.0)) * mix(1.0, mix(${fl(K.roofShut)}, 1.0, smoothstep(${fl(K.roofOpen0)}, ${fl(K.roofOpen1)}, open)), over);
  return mix((lit * mix(1.0, m, 0.6) + body) * (1.0 + vec3f(-1.0, 0.0, 1.0) * mix(${fl(K.roofCool)}, ${fl(K.roofOverCool)}, over)) * mix(1.0, ${fl(K.roofOver)}, over), frame * mix(1.0, ${fl(K.roofOverBars)}, over), g.gain);
}
`;

const swap = (code, a, b) => { if (!code.includes(a)) throw new Error(`r-glass: anchor missing: ${a}`); return code.replace(a, () => b); };

/** Adds roof glass to the facade code rewritten by r-glass-facade.js, as g.use_ 5. */
export function roofFacade(code, K) {
  const is = `((fl & ${ROOF}u) != 0u)`;
  let c = code;
  // The row rides in param. Left in s.extra it keeps shops and night lights off.
  c = swap(c, '  let r = s.extra', '  if (s.param != 0u) { s.extra = s.param; }\n  let r = s.extra');
  c = swap(c, 'if (reflGTaken(s0)) { return s; }', 'if (reflGTaken(s)) { return s; }');
  c = c.replace(/(rad = )(refl(?:Either|Trace)\([^;]*\))\.rad;/, (_, a, call) => `{ let met = ${call}; ${a}met.rad; rglRoofMet = vec2f(met.cover * k, met.dist); }`);
  c = swap(c, '    let m = (0.5 - abs(fract(s.uv / vec2f(1.5, 1.75)) - 0.5)) * vec2f(1.5, 1.75);', `    if (${is}) { g.gain = rglRoofBars(c, h, g.V, N, g.T, g.dist); } else {\n    let m = (0.5 - abs(fract(s.uv / vec2f(1.5, 1.75)) - 0.5)) * vec2f(1.5, 1.75);`);
  c = swap(c, '    grid = vec2f(1.0, 2.0);\n', '    grid = vec2f(1.0, 2.0);\n    }\n');
  c = swap(c, '  g.gain = reflGGain(', `  if (!${is}) { g.gain = reflGGain(`);
  c = swap(c, ' * size.y / max(cell.y, 2.6));', ' * size.y / max(cell.y, 2.6)); }');
  c = swap(c, '  if (solid) { g.use_ = 3u; }', `  if (${is}) { g.use_ = 5u; g.kind = REFL_CLEAR; g.tint = min(s.albedo, vec3f(0.78)) * 0.94; }\n  else if (solid) { g.use_ = 3u; }`);
  c = swap(c, 's.metal = 1.0; s.rough = 0.05; return s; }', `s.metal = 1.0; s.rough = select(0.05, ${fl(ROOF_MARK)}, ${is}); return s; }`);
  // The grid passes over walls within 1.2 m of a pane, and a roof may run into one, so its ray starts a metre back.
  c = swap(c, 'rad = facadeMirror(g.P, R, g.N, g.street, g.px, g.dist, spread, far);', `rad = facadeMirror(select(g.P, g.P - R / max(max(abs(R.x), abs(R.z)), 0.25), roof), R, g.N, g.street, g.px, g.dist, select(spread, max(spread, ${fl(K.roofBlur)}), roof), far);`);
  c = swap(c, '  if (g.use_ == 3u) {', `  if (roof) {
    let E = reflGAmb(g.P, g.N) + shU.light.rgb * (max(nl, 0.0) * vis / SH_PI * ${fl(K.roofSun)});
    var open = 1.0;
${c.includes('giIrradiance(P, N)') ? '    if (rglRoofOver() > 0.0) { open = giSkyToward(g.P, R); }\n' : ''}    return rglRoof(g, col, ${c.includes('let was = ') ? 'col - was' : 'vec3f(0.0)'}, open, E, (h.x - 0.5) * keep, rglRoofMet.x * rglRoofShows());
  }
  if (g.use_ == 3u) {`);
  return roofWGSL(K) + c;
}
