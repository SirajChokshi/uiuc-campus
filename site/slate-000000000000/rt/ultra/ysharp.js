// ysharp: the contrast-adaptive luma sharpening of the game's Ultra output (render/features/crisp), carried into
// r-post's last pass after temporal anti-aliasing. The further the browser stretches the canvas, the firmer it is.
// No pass or memory of its own. `off=ysharp` restores r-post's earlier sharpening; `?ysharp=<n>` scales the gain.
import { fl } from '../shade-gpu.js';
import { live, follow } from './yimport.js';
import { FIRM, WIDE, WIDE_NATIVE } from './ysharp2.js';

/** Local contrast over which sharpening fades in, above 8-bit dither. */
export const QUIET = [0.006, 0.02];
/** gain on the difference from the surroundings; x, y offset of the first tap in pixels; ease against contrast;
 * limit the change approaches; over how far the result may pass the neighbourhood's range. */
export const NATIVE = { gain: 0.8, x: 1.5, y: 1.5, ease: 15, limit: 0.05, over: 0.03 };
export const STRETCHED = { gain: 1.8, x: 0, y: 1, ease: 4, limit: 0.1, over: 0.04 };
const RAMP = 0.15;

const OWN = { quiet: QUIET, native: NATIVE, stretched: STRETCHED, curve: null };

function ramp(k, strength, T) {
  const drop = Number.isFinite(k) ? Math.max(0, 1 - k) : 0;
  const x = Math.min(1, drop / RAMP), t = x * (2 - x), s = {};
  for (const f in T.native) s[f] = T.native[f] + (T.stretched[f] - T.native[f]) * t;
  s.gain = (s.gain + 2.5 * Math.min(0.3, Math.max(0, drop - RAMP))) * strength;
  return s;
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const whole = (s) => !!s && Object.keys(NATIVE).every((f) => num(s[f])) && s.limit > 0;

/** The tuning in use: live's where yimport carries it, else the copy above. */
export function tuning(C = live()?.crisp) {
  if (!C) return OWN;
  const take = (own, now) => { const s = {}; for (const f in own) s[f] = follow(own[f], own[f], now?.[f]); return whole(s) ? s : own; };
  const q = follow(QUIET, QUIET, C.QUIET);
  const T = { quiet: q[1] > q[0] ? q : QUIET, native: take(NATIVE, C.NATIVE), stretched: take(STRETCHED, C.STRETCHED), curve: null };
  // The ramp between the two is private to live. Its samples serve once they leave the ramp known here.
  const K = C.sharpeningAt?.k, A = C.sharpeningAt?.at;
  if (Array.isArray(K) && K.length > 1 && A?.length === K.length && K.every((k, i) => num(k) && (!i || k < K[i - 1])) && A.every(whole)) {
    const moved = K.some((k, i) => { const s = ramp(k, 1, T); return Object.keys(NATIVE).some((f) => Math.abs(s[f] - A[i][f]) > 1e-4 * Math.max(1, Math.abs(s[f]))); });
    if (moved) T.curve = { K, A };
  }
  return T;
}

/** Settings for an image holding `k` pixels per display pixel. */
export function sharpeningAt(k, strength = 1, T = tuning()) {
  if (!T.curve) return ramp(k, strength, T);
  const { K, A } = T.curve, x = Number.isFinite(k) ? Math.min(K[0], Math.max(K.at(-1), k)) : 1;
  let i = 1; while (i < K.length - 1 && K[i] > x) i++;
  const t = Math.min(1, Math.max(0, (K[i - 1] - x) / (K[i - 1] - K[i]))), s = {};
  for (const f in NATIVE) s[f] = A[i - 1][f] + (A[i][f] - A[i - 1][f]) * t;
  s.gain *= strength;
  return s;
}


/** The change in luma the shader adds. */
export function lift(c, ring, s = NATIVE) {
  const lo = Math.min(c, ...ring), hi = Math.max(c, ...ring), range = hi - lo, mean = ring.reduce((a, b) => a + b, 0) / ring.length;
  const q = Math.min(1, Math.max(0, (range - QUIET[0]) / (QUIET[1] - QUIET[0])));
  const d = ((c - mean) * s.gain * q * q * (3 - 2 * q)) / (1 + range * s.ease), soft = d / (1 + Math.abs(d) / s.limit);
  return Math.min(hi + s.over, Math.max(lo - s.over, c + soft)) - c;
}

/** Pixels of an image `w` wide per display pixel. The game sizes its canvas to the window, as live measures it. */
export function shownAt(app, w, G = globalThis) {
  const c = app.canvas;
  if (!c?.isConnected) return 1;
  const css = app.embedded ? G.innerWidth || c.clientWidth : c.clientWidth;
  return css > 0 ? w / (css * (G.devicePixelRatio || 1)) : 1;
}

/** Floats this adds to the end of r-post's uniform block, which holds 44. */
export const AT = 44, SIZE = 8;

/** Replaces the body of r-post's sharpening pass. Gain 0 runs the earlier body unchanged. */
export function sharpenWGSL(code, fade = tuning().quiet) {
  const head = '@fragment fn fs(i: FsIn) -> @location(0) vec4f {';
  const decl = /struct RpostU \{([^}]*)\};/.exec(code);
  if (!decl || !code.includes(head)) return code;
  const body = code.slice(code.indexOf(head) + head.length);
  const quiet = `${fl(fade[0])}, ${fl(fade[1])}`;
  return code.slice(0, code.indexOf(head)).replace(decl[0], `struct RpostU {${decl[1]}, sw: vec4f, tune: vec4f, more: vec4f, ytaps: vec4f, yamt: vec4f };`) + /* wgsl */`
@group(0) @binding(2) var yLin: sampler;
fn yTap(st: vec2f) -> f32 { return textureSampleLevel(src, yLin, st, 0.0).a; }
fn yRing(st: vec2f, o: vec2f, px: vec2f) -> vec4f {
  let d = o * px; let e = vec2f(-o.y, o.x) * px;
  return vec4f(yTap(st + d), yTap(st + e), yTap(st - d), yTap(st - e));
}
/** Softened change, and the range of the neighbourhood. */
fn yBand(l: f32, ring: vec4f, gain: f32, ease: f32, inv: f32) -> vec3f {
  let lo = min(l, min(min(ring.x, ring.y), min(ring.z, ring.w))); let hi = max(l, max(max(ring.x, ring.y), max(ring.z, ring.w)));
  let range = hi - lo;
  let k = smoothstep(${quiet}, range) * gain / (range * ease + 1.0);
  let change = (l - dot(ring, vec4f(0.25))) * k;
  return vec3f(change / (abs(change) * inv + 1.0), lo, hi);
}
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let a = rpostU.yamt;
  if (a.x > 0.0) {
    let c = rpostAt(vec2i(i.pos.xy)); let l = c.a;
    let px = 1.0 / vec2f(textureDimensions(src));
    let b = yBand(l, yRing(i.uv, rpostU.ytaps.xy, px), a.x, a.y, a.z);
    var y = clamp(l + b.x, b.y - a.w, b.z + a.w);
    let wide = rpostU.ytaps.z;
    if (wide > 0.0) {
      let g = yBand(l, yRing(i.uv, vec2f(${fl(WIDE.x)}, ${fl(WIDE.y)}), px), wide, ${fl(WIDE.ease)}, ${fl(1 / WIDE.limit)});
      y = clamp(y + g.x, min(g.y, y) - select(0.0, ${fl(WIDE.over)}, g.x < 0.0), max(g.z, y) + select(0.0, ${fl(WIDE.over)}, g.x > 0.0));
    }
    return rpostDither(saturate(c.rgb + (y - l)), i.pos.xy);
  }${body}`;
}

/**
 * State for r-post. `fill(u, w, h)` writes the settings into r-post's uniform array. Null when strength is 0.
 * The image measured is the one r-post draws, which under gc-up2 is the full-size output.
 */
export function ysharp(app, Q) {
  const asked = Q?.get('ysharp'), v = asked ? Number(asked) : NaN;
  const strength = Number.isFinite(v) ? Math.min(3, Math.max(0, v)) : 1;
  if (strength === 0) return null;
  const sw = app.switch?.('ysharp') ?? { on: true }, T = tuning();
  const asked2 = Q?.get('ysharp2'), v2 = asked2 ? Number(asked2) : NaN;
  const more = Number.isFinite(v2) ? Math.min(3, Math.max(0, v2)) : 1;
  const firm = more > 0 ? app.switch?.('ysharp2') ?? { on: true } : { on: false };
  let w = 0, k = 1, gain = 0, wide = 0, boost = 1, age = 0;
  const on = () => sw.on && !app.solo;
  return {
    fill(u) {
      // Layout reads are cheap but not free; the ratio only moves when the canvas or its display changes.
      if (age-- <= 0) {
        age = 30;
        k = shownAt(app, w);
        const s = sharpeningAt(k, strength, T);
        gain = s.gain;
        const t = Math.min(1, Math.max(0, (1 - k) / RAMP)), share = WIDE_NATIVE + (1 - WIDE_NATIVE) * t;
        wide = WIDE.gain * share * more * strength; boost = 1 + (FIRM - 1) * share * Math.min(1, more);
        u[AT] = s.x; u[AT + 1] = s.y;
        u[AT + 5] = s.ease; u[AT + 6] = 1 / s.limit; u[AT + 7] = s.over;
      }
      // While the game composes the frame itself, its own sharpening applies.
      u[AT + 2] = on() && firm.on ? wide : 0;
      u[AT + 4] = on() ? gain * (firm.on ? boost : 1) : 0;
    },
    resize(W) { w = W; age = 0; },
    stats: () => ({ on: !!sw.on, shown: +k.toFixed(3), gain: sw.on ? +(gain * (firm.on ? boost : 1)).toFixed(2) : 0, wide: sw.on && firm.on ? +wide.toFixed(2) : 0 }),
  };
}
