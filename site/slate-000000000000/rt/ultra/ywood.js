// ywood: light on ground and trunks inside woods, in r-post's gi chain.
//
// The game holds exposure back as a whole when sun breaks into a shaded frame (grade/daymeter.ts) and spares grass
// much of its local tone mapping, so sun and shade under a canopy stay apart. `RPOST_GI.woods` instead pressed
// sunlit ground down from mid grey up, which flattened it, and counted a frame as woods only while bare earth
// showed. Denser grass cover then handed the frame to the open-country lawn hold.
//
// Here a frame near woodland floor counts as woods when its ground is natural, whether turf or earth, and crowns
// stand over it. Inside woods this one response replaces both holds. Sunlit ground gives up part of the exposure
// that dark crowns opened, mostly as one even offset, so that texture and the step from shade to sun survive.
// Shaded ground keeps xtrail's sink. Sunlit bark and earth get back the warmth that the balance and the daylight
// grade withhold in shaded frames.
// ?off=ywood builds the earlier chain.

import { fl } from '../shade-gpu.js';

export const YWOOD = {
  /** Stops of exposure over which the response sets in. */
  open: [0.8, 1.4],
  /** Share of the ground of natural colour, share of foliage among all surfaces, share of the frame that is sky. */
  natural: [0.55, 0.75], green: [0.25, 0.4], sky: [0.25, 0.12],
  /** Share of bare earth that admits a frame with more sky, as at the edge of woods. */
  earth: [0.06, 0.14],
  /** Absolute level over which ground counts as sunlit. */
  lit: [-3.4, -2.0],
  /** Absolute level over which ground is too bright for earth or turf, as pale paving is. */
  pale: [0.1, 0.8],
  /** Stops sunlit ground gives up per stop of exposure beyond `from`, at most `most`. */
  from: 1.4, take: 1.0, most: 1.7,
  /** Further hold above `top` stops over grey. */
  top: 1.1, share: 0.7, topMost: 1.4,
  /** Share of that hold on sunlit bark above the horizon, and stops added to it. */
  bark: 0.3, lift: 0.35,
  /** Share of the hold for sun behind the eye that ground and bark are spared. */
  spare: 0.5,
  /** Stops of warmth on sunlit earth and bark, and the share of it turf takes. */
  warm: 0.12, turfWarm: 0.2,
  /** Chroma taken off held ground. */
  calm: 0.3,
};

const span = (p) => p.map(fl).join(', ');
const up = (p, x) => (p[0] < p[1] ? `smoothstep(${span(p)}, ${x})` : `(1.0 - smoothstep(${span([p[1], p[0]])}, ${x}))`);

/** Whether this response is built. */
export const ywoodOn = (Q) => !(Q?.get('off') ?? '').split(/[+.,\s]+/).includes('ywood');
let use = false;
/** r-post calls this before it builds the chain, whose builder takes no options of its own. */
export const ywoodUse = (Q) => (use = ywoodOn(Q));
export const on = () => use;

/** Meter: what one sample of ground adds. Natural ground is turf or earth alike. */
export const gatherWGSL = 'if (rpostU.curve.y > 0.0) { let e = rlookEarth(px.rgb, 0.0); soil += vec2f(max(ywoodSoil(px.rgb), rlookEarth(px.rgb, 1.0)), e * (1.0 - turf)) * low; }';

export const headWGSL = /* wgsl */`
// Ground under a canopy by colour: green over blue, as turf, litter and trodden earth all are.
fn ywoodSoil(c: vec3f) -> f32 {
  let hi = max(max(c.r, max(c.g, c.b)), 1e-5);
  return smoothstep(0.04, 0.16, (c.g - c.b) / hi) * smoothstep(-0.6, -0.45, (c.g - c.r) / hi);
}
`;

/** Meter: how far the frame is woods. */
export const groveWGSL = (K = YWOOD) => `let grove = ${up(K.natural, 'cover.x')} * ${up(K.green, 'ground.z / max(ground.w, 1.0)')}
    * max(${up(K.sky, 'hue.w / 8192.0')}, ${up(K.earth, 'cover.y')}) * smoothstep(200.0, 800.0, ground.y) * clear * rpostU.curve.y;`;

/** Grade: strength of the response, declared before local adaptation. */
export const gateWGSL = (C, K = YWOOD) => `let yw = max(rlook.wb.w - 1.0, 0.0) * ${up(K.open, `${fl(C.meter.base)} + rpostEx.z`)} * rpostU.sw.x;`;

/** Grade: factor on the hold for sun behind the eye. */
export const spareWGSL = (K = YWOOD) => ` * (1.0 - ${fl(K.spare)} * yw * ${up([K.pale[1], K.pale[0]], 'l - rpostEx.x')})`;

/**
 * Grade: the response itself. `sink` is xtrail's darkening of shaded ground and `lit` the levels over which it
 * fades, both kept as xtrail set them.
 */
export const gradeWGSL = (W, K = YWOOD) => `  if (yw > 0.0 && sky < 0.5) {
    let raw = c / wb; let rh = max(max(raw.r, max(raw.g, raw.b)), 1e-5);
    let below = i.uv.y - rpostU.a.w;
    let grass = rlookTurf(raw, 1.0);
    // Bark by colour. Crowns keep their own light.
    let bark = (1.0 - smoothstep(-0.02, 0.12, (raw.g - raw.r) / rh)) * smoothstep(-0.1, 0.05, (raw.g - raw.b) / rh);
    let low = smoothstep(-0.03, 0.07, below);
    let lit = smoothstep(${span(K.lit)}, seen);
    let even = rlookLim(max(ev - ${fl(K.from)}, 0.0) * ${fl(K.take)}, ${fl(K.most)});
    let back = even + rlookLim(max(turfL + shift - even - ${fl(K.top)}, 0.0) * ${fl(K.share)}, ${fl(K.topMost)});
    let mine = yw * mix(bark, 1.0, low) * lit * mix(1.0, ${up([K.pale[1], K.pale[0]], 'seen')}, low);
    shift -= mine * (mix(${fl(K.bark)}, 1.0, low) * back - ${fl(K.lift)} * (1.0 - low));
    ${globalThis.xtrailSink !== false ? `shift -= ${fl(W.sink)} * yw * smoothstep(0.0, 0.08, below) * (1.0 - smoothstep(${span(W.lit)}, seen));` : ''}
    // Undo any cooling the balance drew from earth and bark, then warm what the sun reaches.
    let b = log2(max(wb, vec3f(0.05)));
    let w = (max(b.b - b.r, 0.0) + ${fl(K.warm)} * rpostU.tune.y) * mine * mix(1.0, ${fl(K.turfWarm)}, grass) * rpostU.sw.z;
    let e = c * exp2(rlookWarm(w));
    c = mix(e, vec3f(rpostLum(e)), ${fl(K.calm)} * saturate(back) * mine * low);
  }
`;
