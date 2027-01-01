// r-env-cloud: photographed clouds over the restrained daylight sky, treated as the live game treats them.
// bake/r-env-cloud-gen.mjs stores for each texel the share of open sky's colour it keeps (in hue) and its
// brightness over that sky (in level).
import { fl, v3 } from '../shade-gpu.js';
import { META, MATTE } from './r-env-cloud-data.js';

/** Open sky of r-sky's bake, as log2 luminance and blueness over [1, exp(-6y), exp(-2y), cos, cos^4, cos^32] to the sun. */
const LEVEL = [-4.156, -0.947, 2.894, 0.141, 1.301, 0.511], BLUE = [1.754, -1.199, -0.148, -0.084, -0.384, -0.017];
const TINT = [-0.255, 0.001, 0.745];

/** How the fields ride in the texture: hue runs from `open` to `solid` as the sky's share falls, level is `unit`
 * times brightness over open sky. `guard` keeps rounding in 8 bits from leaking cloud into open sky. */
export const CODE = { name: 'cloud2', open: [0.72, 1.0, 1.82], solid: [1.0, 1.0, 1.0], unit: 0.25, least: 0.7, most: 7, guard: 0.04 };

export const LOOK = {
  /** Open sky, near r-daygrade's and a little toward the live game's cyan. */
  chroma: 0.8, lean: [0.91, 1.07, 1.0], ref: 0.2, gain: 1.45, grad: 0.65,
  /** Haze that pales and lifts the lowest sky. */
  haze: 0.2,
  /** The live game's highlight shoulder, scaled to this sky's level and tone curve. */
  knee: 0.5, top: 1.15,
  /** Height over which clouds come in above the horizon. */
  edge: 0.07,
  /** Colour of shaded and of lit cloud. */
  cool: [0.95, 1.0, 1.0], warm: [1.02, 1.0, 0.97],
  /** For other hours without the matte: sky light lost across which cover sets in, heights over which it rises,
   * level of typical cloud. */
  cover: [0.05, 0.65], rise: [0.026, 0.12], typical: 2.1,
};

/** The matte of cover and brightness for other hours (bake/r-env-cloud-relight.mjs): size, and stops it spans. */
export const RELIGHT = { w: 2048, h: 512, stops: [-1.5, 1.5] };

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const unit = (c) => { const l = lum(c); return c.map((v) => v / l); };
const OPEN = unit(CODE.open), SOLID = unit(CODE.solid), blueness = (c) => c[2] - c[0];

/** The texel that carries `share` of open sky and `level`. */
export function encode(share, level, out) {
  const k = CODE.unit * Math.min(CODE.most, Math.max(CODE.least, level)), c = 1 - share;
  const t = c <= 0.002 ? 0 : c >= 0.998 ? 1 : CODE.guard + c * (1 - 2 * CODE.guard);
  for (let i = 0; i < 3; i++) out[i] = (OPEN[i] + (SOLID[i] - OPEN[i]) * t) * k;
  return out;
}

const sum = (k) => `${fl(k[0])} + ${fl(k[1])} * e6 + ${fl(k[2])} * e2 + ${fl(k[3])} * cs + ${fl(k[4])} * g4 + ${fl(k[5])} * g32`;
const decode = (c) => `let cy = max(dot(${c}, vec3f(0.2126, 0.7152, 0.0722)), 1e-4);
    let share = 1.0 - saturate(((${fl(blueness(OPEN))} - (${c}.b - ${c}.r) / cy) / ${fl(blueness(OPEN) - blueness(SOLID))} - ${fl(CODE.guard)}) / ${fl(1 - 2 * CODE.guard)});
    let level = clamp(cy / ${fl(CODE.unit)}, ${fl(CODE.least)}, ${fl(CODE.most)});`;

/** `fn daySplit(c, d, m) -> vec2f(cover, brightness)`, where `m` holds the matte's two halves at that place. */
export const splitWGSL = (M, S = LOOK) => M?.matte ? `fn daySplit(c: vec3f, d: vec3f, m: vec2f) -> vec2f {
  return vec2f(m.x, exp2(${fl(RELIGHT.stops[0])} + ${fl(RELIGHT.stops[1] - RELIGHT.stops[0])} * m.y));
}` : `fn daySplit(c: vec3f, d: vec3f, m: vec2f) -> vec2f {
    ${decode('c')}
  let cover = smoothstep(${fl(S.cover[0])}, ${fl(S.cover[1])}, 1.0 - share * level) * smoothstep(${fl(S.rise[0])}, ${fl(S.rise[1])}, d.y);
  // The cloud's own part of the mix, eased and held near typical where little of it shows.
  let own = clamp(1.0 + 0.75 * ((level - 1.0 + cover) / max(cover, 0.05) / ${fl(S.typical)} - 1.0), 0.55, 2.1);
  return vec2f(cover, mix(1.0, own, smoothstep(0.1, 0.6, cover)));
}`;

/** Body turning decoded texel `c` toward `d` into the sky shown. */
export function showWGSL(M, S = LOOK) {
  return `{
    let dy = max(d.y, 0.0); let e6 = exp(-6.0 * dy); let e2 = exp(-2.0 * dy);
    let cs = dot(d, ${v3(M.sun)}); let g = saturate(cs); let g2 = g * g; let g4 = g2 * g2; let g8 = g4 * g4; let g16 = g8 * g8; let g32 = g16 * g16;
    let lm = exp2(${sum(LEVEL)}); let bm = max(${sum(BLUE)}, 0.3);
    ${decode('c')}
    let hz = ${fl(S.haze)} * exp(-14.0 * dy);
    var sh = (1.0 + ${v3(TINT)} * (bm * ${fl(S.chroma)} * (1.0 - hz))) * ${v3(S.lean)}; sh /= shLum(sh);
    let ls = ${fl(S.ref * S.gain)} * pow(lm / ${fl(S.ref)}, ${fl(S.grad)}) * (1.0 + 0.3 * hz);
    // The lowest sky keeps the air's own level.
    let edge = smoothstep(0.0, ${fl(S.edge)}, dy);
    let hue = mix(mix(${v3(unit(S.cool))}, ${v3(unit(S.warm))}, smoothstep(1.2, 3.0, level)), sh, mix(1.0, share, edge));
    let o = ls * mix(1.0, level, edge);
    // Open sky near the sun stays under the shoulder.
    let knee = max(${fl(S.knee)}, ls); let over = max(o - knee, 0.0);
    c = hue * (min(o, knee) + over / (1.0 + over / ${fl(S.top - S.knee)}));
  }
  return c;`;
}

/** Loads the clouds for r-sky's metadata `M` and marks it. Null where there are none. */
export async function loadClouds(ctx, M) {
  const r = await ctx.app.get(`ultra/r-env-cloud/${CODE.name}-${M.w}x${M.h}.webp`).then((x) => (x.ok ? x : null), () => null);
  if (!r) return r;
  M.day = 'cloud';
  const s = M.sun, n = Math.hypot(...s);
  if ((s[0] * META.sun[0] + s[1] * META.sun[1] + s[2] * META.sun[2]) / n > 0.999) {
    M.matte = await unpack().catch((e) => { console.warn('r-env-cloud: unreadable matte', e?.message ?? e); return null; });
  }
  return r;
}

/** The matte's stacked halves as rgba texels holding cover and brightness. */
async function unpack() {
  const { w, h } = RELIGHT, b = Uint8Array.from(atob(MATTE), (ch) => ch.charCodeAt(0));
  const img = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(w, h * 2).getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0); img.close();
  const px = g.getImageData(0, 0, w, h * 2).data, n = w * h * 4, data = new Uint8Array(n).fill(255);
  for (let i = 0; i < n; i += 4) { data[i] = px[i]; data[i + 1] = px[n + i]; }
  return { w, h, data };
}
