// gwbody: takes the milky cast off still water and lets its mirror fade in from a darker foreground.
//
// wpond mirrors sky from beyond the screen at up to 2.5 times the lighting cube and sky seen on screen at 1.3
// times. The drawn dome also eases against auto exposure (r-sky.js) while that cube does not, so under trees,
// where exposure opens, near water turns pale grey.
// This edits a few of wpond's existing expressions, each behind one switch:
// - Sky from beyond the screen comes down to about the level of the drawn dome and follows part of its easing,
//   read from the exposure copied into wpond2's own uniform block.
// - Sky seen on screen is mirrored at its own level, and scenery seen there is lifted a little.
// - The Fresnel gain starts lower and rises with the view's slant.
// - Sunlight in the body spreads through the column, so flecks of dapple no longer show as hard yellow spots:
//   the sunlit body's excess over its shaded colour is held in and greyed, most where trees close in overhead.
// Works with and without the screen trace. Switch: c-wland-lake, shared with gwmirror. ?gwbody=0 leaves it out.
import { fl } from '../shade-gpu.js';

export const BODY = {
  low: 1.6,      // gain on sky from beyond the screen low down, before wpond's own lift at the horizon
  high: 1.0,     // and high up
  knee: 0.7,     // radiance above which that sky is rolled off
  scene: 1.3,    // gain on scenery seen on screen, making up for the sky gaps gwmirror closes
  seen: 1.0,     // gain on sky seen on screen
  rich: 1.4,     // saturation of sky from beyond the screen
  seenRich: 1.3, // and of sky seen on screen
  adapt: 0.9,    // share of the dome's easing against exposure followed
  near: 0.85,    // gain on Fresnel looking down into the water
  far: 2.0,      // and toward grazing angles
  steep: 0.3,    // sine of the view's elevation where the gain starts to rise
  flat: 0.05,    // and where it is whole
  sun: 0.8,      // sunlight returned by the body
  most: 0.07,    // luminance above which the sunlit body's colour is held in
  calm: 0.6,     // saturation kept in the sunlit body
  closed: 0.5,   // share of sunlight the body returns where trees close in overhead
  fill: 1.3,     // sky light returned by the body
};

/** r-sky's easing of the dome against exposure. */
const ADAPT = { pivot: 0.7, share: 0.85, most: 3.6 };
const EV_AT = 80, EASE_AT = 96;
let now = null;
const K = (n) => fl(BODY[n]);
const pick = (was, mine) => `select(${was}, ${mine}, ${now.on})`;

/** Called before the trace and any shader are built. `on` is the WGSL condition of the switch, or null. */
export function useBody(app, ctx, on) {
  now = null;
  if (!on || ctx.Q.get('gwbody') === '0') return null;
  const meta = ctx.shared?.rSky?.source?.meta;
  const num = (n) => { const v = parseFloat(ctx.Q.get(n)); return Number.isFinite(v) && v >= 0 ? v : 1; };
  const eases = !!meta && (app?.switch?.('c-r-sky-adapt')?.fns?.length ?? 0) > 0;
  now = { on, traced: false, graded: !!meta?.day, share: eases ? ADAPT.share * num('rskyadapt') : 0, gain: meta ? num('rskygain') : 1 };
  return now;
}

/** Bytes of wpond2's uniform block, given its own. */
export function bodyBytes(n) {
  if (!now) return n;
  now.traced = true;
  return EASE_AT + 16;
}

/** Writes pivot and share of the easing for this frame. r-env-sky moves both with the hour and the weather. */
export function easing(B, shared, out) {
  let pivot = ADAPT.pivot, share = B.share;
  const E = shared?.rEnv, live = shared?.rEnvSky?.share ?? 0;
  if (share > 0 && E && live > 0) {
    pivot += (E.exposure || 0) * 0.5 * live;
    share *= 1 + ((1 - 0.6 * (E.night || 0)) * (1 - 0.85 * (E.deck || 0)) - 1) * live;
  }
  out[0] = pivot; out[1] = share * BODY.adapt;
}

const EASE = new Float32Array(4);
/** Hands this frame's easing and the last frame's exposure to the lighting. */
export function bodyFrame(ctx, enc, ubuf) {
  if (!now?.traced) return;
  easing(now, ctx.shared, EASE);
  ctx.device.queue.writeBuffer(ubuf, EASE_AT, EASE);
  if (ctx.exposure) enc.copyBufferToBuffer(ctx.exposure, 0, ubuf, EV_AT, 16);
}

/** The trace with sky seen on screen at its own level. */
export function bodyTrace(src) {
  if (!now) return src;
  return src.replace(/(seen = sat\(c, [^;]* \* )(\(1\.0 - turf \* [\d.]+\));/, (_, a, b) => `${a}${b} * mix(1.0, ${pick('1.0', K('scene'))}, day);`)
    .replace(/(out \+= vec4f\(sat\(c, mix\(1\.0, )([\d.]+)(, day\)\) \* mix\(1\.0, [\d.]+ \* )([\d.]+)(, day\))/,
    (_, a, rich, b, seen, c) => `${a}${pick(rich, fl(rich * BODY.seenRich))}${b}${pick(seen, K('seen'))}${c}`);
}

/**
 * Rewrites what pondPatch returned. The sky from beyond the screen is corrected once per water pixel, where the
 * mirror is read, because wlandCompose is inlined many times over in the grid.
 */
export function bodyPatch(r) {
  if (!now || !r) return r;
  const U = 'struct Wpond2U { m: mat4x4f, k: vec4f };';
  const over = 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpond2Over(wpondGrid(R, rad)); }';
  const alone = 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpondGrid(R, rad); }';
  let code = r.code;
  if (now.traced) code = code.replace(U, () => 'struct Wpond2U { m: mat4x4f, k: vec4f, ev: vec4f, e: vec4f };');
  const at = code.includes(over) ? over : code.includes(alone) ? alone : null;
  if (!at) return { ...r, code };
  // wpond's own gain there, and the one wanted in its place.
  const g = now.gain * (now.graded ? 1 : 0.7);
  const ease = now.traced ? `  let ev = wpond2U.ev;
  let ease = select(1.0, exp2(clamp((wpond2U.e.x - (ev.x - shU.post.z)) * wpond2U.e.y, -${fl(ADAPT.most)}, 1.0)), ev.w > 0.5);
` : '  let ease = 1.0;\n';
  const fn = `fn gwbodySky(R: vec3f, c: vec3f) -> vec3f {
  if (!${now.on}) { return c; }
${ease}  let y = abs(R.y);
  var m = wlandSat(c, ${fl(BODY.rich / 0.8)}) * (mix(${fl(BODY.low * g)}, ${fl(BODY.high * g)}, smoothstep(0.05, 0.3, y)) / mix(2.5, 1.0, smoothstep(0.2, 0.7, y)) * ease);
  m /= 1.0 + max(shLum(m) - ${K('knee')}, 0.0) / ${fl(BODY.knee * 2)};
  // Scenery the grid found is darker than sky and keeps its level.
  return mix(c, m, wlandDay() * smoothstep(0.12, 0.4, shLum(c)));
}
`;
  const mine = at === over ? 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpond2Over(gwbodySky(R, wpondGrid(R, rad))); }'
    : 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return gwbodySky(R, wpondGrid(R, rad)); }';
  return { ...r, code: code.replace(at, () => fn + mine) };
}

/** Edits the Fresnel and body gains in wpond's response. */
export function bodyLight(src) {
  if (!now) return src;
  const sun = /let lit = mix\(s\.albedo, (.+?) \* body \* \(ease \* ([\d.]+)\), day\);/;
  if (!sun.test(src)) return src;
  return src
    .replace(/(let F = min\(wlandFresnel\(seen\) \* )(mix\(([\d.]+), ([\d.]+), smoothstep\(([\d.]+), ([\d.]+), dist\)\))/,
      (_, a, was) => `${a}mix(${was}, mix(${K('far')}, ${K('near')}, smoothstep(${K('flat')}, ${K('steep')}, V.y)), select(0.0, day, ${now.on}))`)
    .replace(sun, (_, c, was) => `var sc = ${c};
  if (${now.on}) {
    // Sunlight spreads through the column. Under trees, where little sky light arrives, flecks fade.
    let open = mix(${K('closed')}, 1.0, smoothstep(0.3, 0.7, shLum(irr) / max(shLum(shU.amb.rgb) * SH_PI, 1e-3)));
    sc = wlandSat(sc, ${K('calm')}) * (min(1.0, ${K('most')} / max(shLum(sc), 1e-4)) * ${K('sun')} * open / ${was});
  }
  let lit = mix(s.albedo, sc * body * (ease * ${was}), day);`)
    .replace(/(let fill = wlandSat\(irr, [\d.]+\) \* mix\([\d.]+, )([\d.]+)/, (_, a, was) => a + pick(was, K('fill')));
}
