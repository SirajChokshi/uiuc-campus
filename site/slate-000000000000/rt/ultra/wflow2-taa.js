// Moving water keeps a short history in r-taa and in gc-up2, which builds on r-taa's resolve. wflow marks its pixels
// with one reserved roughness step of ground in the G-buffer and moves every other ground pixel off that step,
// so wet roads, still pools and other glossy ground keep their full history. Without moving water the resolve
// stays as it was.

/** The reserved step, of 255. Close to the 0.1 that lighting gives water. */
const STEP = 25;
const SITE = '  uG0 = vec4f(uOct(normalize(s.n)), saturate(s.rough), f32(min(s.family & 255u, 254u) + 1u) / 255.0);';
const FAMILY = 'fn rtaaFamily(p: vec2i) -> u32 {\n  let g = uGbuf(textureLoad(rtaaGbuf, rtaaAt(p), 0), vec4f(0.0), vec4f(0.0));\n';
// Inside the per-surface tuning, which gc-up2 copies.
const TUNE = '  if (rtaaU.opt.z > 0.5 && cls == RTAA_WORLD) {\n';
// The line after that tuning. gc-up2 copies nothing from here to the detail boost.
const PAST = '  let ext = dev * gam;\n';

/** Whether wflow will move water in this scene. r-taa asks before wflow is installed. */
export function flowWanted(app, Q) {
  if (!app.world?.district || ['wland', 'wflow', 'wflow2'].some((k) => Q.get(k) === '0')) return false;
  if (/(^|[+.,\s])(u-)?wland($|[+.,\s])/.test(`${Q.get('off') ?? ''},${Q.get('without') ?? ''}`)) return false;
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
    const p = (m?.param ?? 0) >>> 0, k = (p >> 8) & 255;
    if (m && (m.family === 'ground' || m.family === 2) && (p & 255) === 7 && k >= 1 && k <= 7 && k !== 6) return true;
  }
  return false;
}

/**
 * r-taa's resolve with the short history. gc-up2 knows moving water by the names rtaaWet and RTAA_WET and gives
 * it a resolve of its own. `up2` is the upscaler that will derive its resolve from this one, if any.
 */
export function flowResolve(src, up2 = null) {
  if (!src.includes(FAMILY) || !src.includes(TUNE) || !src.includes(PAST)) return src;
  src = src.replace(FAMILY, `// Frames of history kept on moving water, whose ripples move with no motion vector.
var<private> rtaaWet: bool;
const RTAA_WET = 4.0;
${FAMILY}  rtaaWet = g.ok && g.family == 2u && abs(g.rough * 255.0 - ${STEP}.0) < 0.5;
`);
  // An upscaler that handles water caps the history itself. One that doesn't takes the cap from the tuning.
  if (up2 && !('wetLen' in (up2.tune ?? {}))) return src.replace(TUNE, `${TUNE}    if (rtaaWet) { age = min(age, RTAA_WET - 1.0); }\n`);
  return src.replace(PAST, `${PAST}  if (rtaaU.opt.z > 0.5 && cls == RTAA_WORLD && rtaaWet) { age = min(age, RTAA_WET - 1.0); }\n`);
}

/** Whether the lighting code can carry the mark. */
export const canMark = (code) => code.includes(SITE);

/** Marks pixels for which the WGSL condition `moves` over `s` holds. */
export const markFlow = (code, moves) => code.replace(SITE, `${SITE}
  if ((s.family & 255u) == 2u) { uG0.z = wflowMark(s, uG0.z); }`) + /* wgsl */`
fn wflowMark(s: Surf, r: f32) -> f32 {
  if (${moves}) { return ${STEP}.0 / 255.0; }
  // A margin of a step either side, since targets may round either way.
  return select(r, ${STEP + 2}.0 / 255.0, abs(r * 255.0 - ${STEP}.0) < 1.5);
}
`;
