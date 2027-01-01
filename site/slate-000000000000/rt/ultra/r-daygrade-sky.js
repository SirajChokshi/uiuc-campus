// The sky of the restrained daylight grade. bake/r-daygrade-gen.mjs cleans smudges and dark cloud rims out of
// r-sky's panorama and keeps its levels, so that other readers of that texture see what they expect. Here the
// cleaned sky is drawn paler and brighter, with gentler contrast between cloud and sky.
import { fl, v3 } from '../shade-gpu.js';
import { daygrade } from './r-daygrade-look.js';
import { loadClouds, showWGSL, splitWGSL } from './r-env-cloud.js';

const SKY = {
  /** Loss of blueness, and brightness over open sky, across which cloud cover sets in. */
  cover: [0.08, 0.6], bright: [1.4, 2.8],
  /** Chroma kept in open sky and a lean toward cyan. */
  chroma: 0.75, lean: [0.96, 1.03, 1.0],
  /** Brightness of open sky: `ref` times `gain`, keeping `grad` of each stop of the gradient. */
  ref: 0.2, gain: 1.45, grad: 0.65,
  /** Cloud over sky: `src` in the bake becomes `mid`, each stop of difference scaled by `gamma`. */
  src: 4, mid: 3.3, gamma: 1.15, follow: 0.5, knee: 2.2, top: 4,
  cloudChroma: 0.7, cloudWarm: 0.7,
};
/** Open sky of the bake, as log2 luminance and blueness over [1, exp(-6y), exp(-2y), cos, cos^4, cos^32] to the sun. */
const LEVEL = [-4.156, -0.947, 2.894, 0.141, 1.301, 0.511], BLUE = [1.754, -1.199, -0.148, -0.084, -0.384, -0.017];

/** r-sky's context, reading the cleaned panorama in place of sky.webp where one was made. `day` marks it. */
export function daySky(ctx) {
  if (!daygrade(ctx, 'sky') || !ctx.app?.get) return ctx;
  let mine = null;
  const get = async (f, ...rest) => {
    if (f === 'sky.webp' && mine) return mine;
    const r = await ctx.get(f, ...rest);
    if (f !== 'sky.json') return r;
    const M = await r.json();
    mine = await loadClouds(ctx, M);
    if (!mine) { mine = await ctx.app.get(`ultra/r-daygrade/sky2-${M.w}x${M.h}.webp`).then((x) => (x.ok ? x : null), () => null);
    if (mine) M.day = true; }
    return { json: async () => M };
  };
  return Object.create(ctx, { get: { value: get } });
}

/** WGSL that turns the decoded sky `c` toward `d` into what is shown. */
export function daySkyWGSL(M, S = SKY) {
  if (M.day === 'cloud') return showWGSL(M);
  const sum = (k) => `${fl(k[0])} + ${fl(k[1])} * e6 + ${fl(k[2])} * e2 + ${fl(k[3])} * cs + ${fl(k[4])} * g4 + ${fl(k[5])} * g32`;
  const base = fl(S.ref * S.gain);
  return `{
    let dy = max(d.y, 0.0); let e6 = exp(-6.0 * dy); let e2 = exp(-2.0 * dy);
    let cs = dot(d, ${v3(M.sun)}); let g = saturate(cs); let g2 = g * g; let g4 = g2 * g2; let g8 = g4 * g4; let g16 = g8 * g8; let g32 = g16 * g16;
    let lm = exp2(${sum(LEVEL)}); let bm = max(${sum(BLUE)}, 0.3);
    let y = max(shLum(c), 1e-4);
    let a = max(smoothstep(${fl(S.cover[0])}, ${fl(S.cover[1])}, 1.0 - (c.b - c.r) / y / bm), smoothstep(${fl(S.bright[0])}, ${fl(S.bright[1])}, y / lm));
    let hue = c / y;
    var sh = (1.0 + (hue - 1.0) * ${fl(S.chroma)}) * ${v3(S.lean)}; sh /= shLum(sh);
    let ls = ${base} * pow(mix(y, lm, a) / ${fl(S.ref)}, ${fl(S.grad)});
    c = sh * ls;
    if (a > 0.0) {
      let r = max(y / lm, 1.4) / ${fl(S.src)};
      var lc = max(mix(${base}, ls, ${fl(S.follow)}) * ${fl(S.mid)} * pow(r, ${fl(S.gamma)}), ls * 1.2);
      let o = max(lc - ${fl(S.knee)}, 0.0); lc = min(lc, ${fl(S.knee)}) + o / (1.0 + o / ${fl(S.top - S.knee)});
      let shade = 1.0 - smoothstep(0.7, 1.3, r);
      var ch = (1.0 + (clamp(hue, vec3f(0.7), vec3f(1.4)) - 1.0) * ${fl(S.cloudChroma)}) * (1.0 + vec3f(-0.06, 0.0, 0.1) * shade + vec3f(0.06, 0.0, -0.08) * ((1.0 - shade) * ${fl(S.cloudWarm)}));
      c = mix(c, ch / shLum(ch) * lc, a);
    }
  }
  return c;`;
}

/** For r-env-sky: `fn daySplit(c, d, m) -> vec2f(cover, brightness)`, or null. `m` samples `M.matte` where there is one. */
export const daySplitWGSL = (M) => (M.day === 'cloud' ? splitWGSL(M) : null);
