// Restrained daylight grade for r-post's gi chain: calmer colour, foliage turned toward the olive of real leaves,
// warm sunlight and a firmer step between sun and shade. r-post asks `daygrade(ctx)` once at load.
// ?daygrade=0 restores the earlier look; ?daygrade=post+sky keeps only the parts named (post, sky, glass, wear).
import { fl } from '../shade-gpu.js';
import { GREY } from './r-post-look.js';
import { camCurve, TABLE } from './r-post-cam.js';

/** Whether `part` of the daylight grade is on. */
export function daygrade(ctx, part) {
  // Inside the game the engine sees only `?eng=`, so the page's own query counts too.
  const v = (ctx.Q ?? ctx.app?.Q)?.get('daygrade') ?? (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('daygrade') : null);
  if (v === null) return true;
  if (v === '0' || v === 'off') return false;
  if (v === '' || v === '1') return true;
  return v.split(/[+,]/).includes(part);
}

export const LOOK = {
  tune: { colour: 1, warmth: 1, contrast: 0.85, leaf: 1, calm: 0.4, sun: 0.3, dim: 0.3 },
  gi: {
    balance: { warm: [0.1, 0.16], localWarm: 0.04 },
    local: { openShare: [0.2, 0.3], openMost: [0.45, 1.1], split: 0.16, hold: 1.6, holdShare: 0.4, skyLift: [0, -0.05] },
    form: { gain: [0.4, 0.5], slope: [0.15, 0.26] },
    rich: [0.1, 0.55],
    calm: { from: 0.5, most: 0.8 },
  },
  /** Display value at each stop from mid grey. */
  curve: [[-12, 0], [-8, 3], [-6, 8], [-5, 13], [-4, 20], [-3, 28], [-2, 42], [-1, 70], [0, 119], [1, 181], [2, 222], [3, 241], [4, 249], [6, 253.5], [10, 254.5]],
  /** Share of the per-channel film curve against the hue-keeping one. */
  film: 0.5,
  /** How far primaries are pulled in before the per-channel curve. */
  inset: 0.12,
  sat: 1.18,
  /** Chroma over lightness above which colour is compressed, and the ceiling it approaches. */
  knee: 0.13, most: 0.32,
  /** Foliage: chroma kept in shade and in sun, degrees turned toward yellow in each. */
  leaf: [1.05, 0.64], leafTurn: [-9, -8],
  sky: 0.95, skyTurn: -4, brick: 1.0,
  fade: [1.2, 6],
  /** Stops of warmth on sunlit surfaces, and the share of it foliage takes. */
  warm: 0.24, leafWarm: 0.7,
  /** Absolute levels, in stops from grey, over which a surface goes from shaded to sunlit. */
  sunFrom: [-2.4, -0.6],
  /** Stops added to shaded walls and to sunlit surfaces, and further to sunlit foliage. */
  shadeStops: 0.6, sunStops: 0.05, leafStops: -0.3,
};

const STEPS = 512, SPAN = 24, FROM = -14;
const dir = (d) => `vec2f(${fl(Math.cos((d * Math.PI) / 180))}, ${fl(Math.sin((d * Math.PI) / 180))})`;
const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;

function bakeWGSL(C) {
  const { n, lo, hi } = TABLE, k = C.inset / 2, m = 1 - C.inset;
  // Inverse of the symmetric inset matrix.
  const s = m - k, ia = (m + k) / s, ib = -k / s;
  return /* wgsl */`
@group(0) @binding(0) var<storage, read> curve: array<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn peak(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }
fn low(v: vec3f) -> f32 { return min(v.x, min(v.y, v.z)); }
fn toRGB(k: vec3f) -> vec3f {
  let c = k * k * k;
  return vec3f(dot(c, vec3f(4.0767416621, -3.3077115913, 0.2309699292)), dot(c, vec3f(-1.2684380046, 2.6097574011, -0.3413193965)), dot(c, vec3f(-0.0041960863, -0.7034186147, 1.707614701)));
}
fn reach(o: vec3f, l: f32) -> f32 { let d = o - l; return max(max(peak(d) / max(1.0 - l, 1e-5), -low(d) / max(l, 1e-5)), 1e-5); }
fn tone(s: f32) -> f32 {
  let x = saturate((s - ${fl(FROM)}) / ${fl(SPAN)}) * ${fl(STEPS - 1)}; let i = min(u32(x), ${STEPS - 2}u);
  return mix(curve[i], curve[i + 1u], x - f32(i));
}
fn tone1(v: f32) -> f32 { return tone(log2(max(v, 1e-7)) - ${fl(GREY)}); }
fn show(rgb: vec3f) -> vec3f {
  let y = lum(rgb); let top = peak(rgb) - y;
  let t = saturate((log2(max(y + top * 0.12, 1e-7)) - ${fl(GREY + C.fade[0])}) / ${fl(C.fade[1] - C.fade[0])});
  let fade = pow(max(1.0 - t * t * (3.0 - 2.0 * t), 1e-6), 1.3);
  let n = max(y + top * fade * 0.12, 1e-7);
  let kept = rgb * (tone(log2(n) - ${fl(GREY)}) / n);
  let w = rgb * ${fl(m - k)} + (rgb.r + rgb.g + rgb.b) * ${fl(k)};
  let f3 = vec3f(tone1(w.r), tone1(w.g), tone1(w.b));
  let film = max(f3 * ${fl(ia - ib)} + (f3.r + f3.g + f3.b) * ${fl(ib)}, vec3f(0.0));
  let c = mix(kept, film, ${fl(C.film)});
  let lms = pow(max(vec3f(dot(c, vec3f(0.4122214708, 0.5363325363, 0.0514459929)), dot(c, vec3f(0.2119034982, 0.6806995451, 0.1073969566)), dot(c, vec3f(0.0883024619, 0.2817188376, 0.6299787005))), vec3f(1e-12)), vec3f(1.0 / 3.0));
  let grey = dot(lms, vec3f(0.2104542553, 0.793617785, -0.0040720468));
  let off = (lms - grey) * (${fl(C.sat)} * mix(fade, 1.0, ${fl(C.film)}));
  let ab = vec2f(dot(off, vec3f(1.9779984951, -2.428592205, 0.4505937099)), dot(off, vec3f(0.0259040371, 0.7827717662, -0.808675766)));
  let len = sqrt(dot(ab, ab) + 1e-8); let d = ab / len; let rel = len / max(grey, 0.05);
  let coloured = smoothstep(0.03, 0.08, rel);
  let leaf = smoothstep(0.86, 0.96, dot(d, ${dir(136)})) * coloured;
  let sky = smoothstep(0.85, 0.98, dot(d, ${dir(255)})) * smoothstep(0.45, 0.65, grey) * coloured;
  let brick = smoothstep(0.8, 0.96, dot(d, ${dir(50)})) * coloured;
  let lit = smoothstep(0.3, 0.6, grey);
  // Greens already near olive keep their hue and more of their colour.
  let cool = smoothstep(0.93, 0.995, dot(d, ${dir(148)}));
  let g = mix(1.0, mix(${v2(C.leaf)}.x, ${v2(C.leaf)}.y, lit), leaf * mix(0.6, 1.0, cool)) * mix(1.0, ${fl(C.sky)}, sky) * mix(1.0, ${fl(C.brick)}, brick);
  let turn = radians(leaf * cool * mix(${v2(C.leafTurn)}.x, ${v2(C.leafTurn)}.y, lit) + sky * ${fl(C.skyTurn)});
  let r1 = rel * g; let over = max(r1 - ${fl(C.knee)}, 0.0);
  let r2 = min(r1, ${fl(C.knee)}) + over / (1.0 + over / ${fl(C.most - C.knee)});
  let cs = vec2f(cos(turn), sin(turn));
  let o2 = vec2f(ab.x * cs.x - ab.y * cs.y, ab.x * cs.y + ab.y * cs.x) * (r2 / rel);
  let tinted = vec3f(0.3963377774, -0.1055613458, -0.0894841775) * o2.x + vec3f(0.2158037573, -0.0638541728, -1.291485548) * o2.y;
  let L = min(grey, 1.0);
  let r = reach(toRGB(tinted + L), L * L * L); let e = max(r - 0.75, 0.0) / 0.25;
  let o = toRGB(tinted * ((min(r, 0.75) + e / (e + 1.0) * 0.25) / r) + L);
  let l = saturate(lum(o));
  let f = saturate((o - l) / max(reach(o, l), 1.0) + l);
  return select(1.055 * pow(f, vec3f(1.0 / 2.4)) - 0.055, f * 12.92, f <= vec3f(0.0031308));
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = exp2(${fl(GREY + lo)} + vec3f(id) / ${fl(n - 1)} * ${fl(hi - lo)});
  textureStore(dst, id, vec4f(show(c), 1.0));
}`;
}

/** Same contract as camTable in r-post-cam.js. */
export function dayTable(G, C = LOOK) {
  const P = G.compute('rdaygrade-bake', bakeWGSL(C));
  return () => {
    const d = G.d, n = TABLE.n, f = camCurve(C.curve), data = new Float32Array(STEPS);
    for (let i = 0; i < STEPS; i++) data[i] = f(FROM + (SPAN * i) / (STEPS - 1));
    const buf = d.createBuffer({ size: STEPS * 4, usage: 0x88 });
    d.queue.writeBuffer(buf, 0, data);
    const tex = d.createTexture({ label: 'rdaygrade.cam', size: [n, n, n], dimension: '3d', format: 'rgba16float', usage: 12 });
    const view = tex.createView(), enc = d.createCommandEncoder(), p = enc.beginComputePass();
    p.setPipeline(P.pipe); p.setBindGroup(0, G.bind(P, [buf, view])); p.dispatchWorkgroups(n / 4, n / 4, n / 4); p.end();
    d.queue.submit([enc.finish()]);
    buf.destroy();
    return view;
  };
}

const merge = (a, b) => {
  const o = { ...a };
  for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k] ?? {}, b[k]) : b[k];
  return o;
};

let active = null;

/** Called by r-post before it builds. Returns the live strengths to start from. */
export function dayTune(ctx, tune) {
  active = daygrade(ctx, 'post') ? LOOK : null;
  return active ? { ...tune, ...active.tune } : tune;
}
/** r-post's settings with the daylight changes laid over them. */
export const dayChain = (C) => (active ? { ...merge(C, active.gi), day: active } : C);

/** Undoes the table's foliage band on people and vehicles, on the displayed colour. */
const bodyLeafWGSL = (C) => {
  const D = C.day;
  if (!D) return '';
  return `fn rlookBodyLeaf(o: vec3f, body: f32) -> vec3f {
  if (body <= 0.0 || o.g <= o.r) { return o; }
  let c = select(pow((o + 0.055) / 1.055, vec3f(2.4)), o / 12.92, o <= vec3f(0.04045));
  let lms = pow(max(vec3f(dot(c, vec3f(0.4122214708, 0.5363325363, 0.0514459929)), dot(c, vec3f(0.2119034982, 0.6806995451, 0.1073969566)), dot(c, vec3f(0.0883024619, 0.2817188376, 0.6299787005))), vec3f(1e-12)), vec3f(1.0 / 3.0));
  let grey = dot(lms, vec3f(0.2104542553, 0.793617785, -0.0040720468));
  let off = lms - grey;
  let ab = vec2f(dot(off, vec3f(1.9779984951, -2.428592205, 0.4505937099)), dot(off, vec3f(0.0259040371, 0.7827717662, -0.808675766)));
  let lit = smoothstep(0.3, 0.6, grey);
  var o2 = ab;
  // The band was judged before it turned the hue.
  for (var r = 0; r < 2; r++) {
    let len = sqrt(dot(o2, o2) + 1e-12); let d = o2 / len;
    let leaf = smoothstep(0.86, 0.96, dot(d, ${dir(136)})) * smoothstep(0.03, 0.08, len / max(grey, 0.05));
    let cool = smoothstep(0.93, 0.995, dot(d, ${dir(148)}));
    let g = mix(1.0, mix(${v2(D.leaf)}.x, ${v2(D.leaf)}.y, lit), leaf * mix(0.6, 1.0, cool));
    let turn = -radians(leaf * cool * mix(${v2(D.leafTurn)}.x, ${v2(D.leafTurn)}.y, lit)) * body;
    let cs = vec2f(cos(turn), sin(turn));
    let was = sqrt(dot(ab, ab) + 1e-12) / max(grey, 0.05); let over = max(was - ${fl(D.knee)}, 0.0);
    let r1 = min(was, ${fl(D.knee)}) + over / max(1.0 - over / ${fl(D.most - D.knee)}, 0.2);
    let over2 = max(r1 / g - ${fl(D.knee)}, 0.0);
    let r2 = min(r1 / g, ${fl(D.knee)}) + over2 / (1.0 + over2 / ${fl(D.most - D.knee)});
    o2 = vec2f(ab.x * cs.x - ab.y * cs.y, ab.x * cs.y + ab.y * cs.x) * mix(1.0, r2 / was, body);
  }
  let k = grey + vec3f(dot(o2, vec2f(0.3963377774, 0.2158037573)), dot(o2, vec2f(-0.1055613458, -0.0638541728)), dot(o2, vec2f(-0.0894841775, -1.291485548)));
  let k3 = k * k * k;
  let r = vec3f(dot(k3, vec3f(4.0767416621, -3.3077115913, 0.2309699292)), dot(k3, vec3f(-1.2684380046, 2.6097574011, -0.3413193965)), dot(k3, vec3f(-0.0041960863, -0.7034186147, 1.707614701)));
  let l = saturate(dot(r, vec3f(0.2126, 0.7152, 0.0722))); let d = r - l;
  let reach = max(max(max(max(d.r, d.g), d.b) / max(1.0 - l, 1e-5), -min(min(d.r, d.g), d.b) / max(l, 1e-5)), 1.0);
  let f = saturate(l + d / reach);
  return select(1.055 * pow(f, vec3f(1.0 / 2.4)) - 0.055, f * 12.92, f <= vec3f(0.0031308));
}
`;
};

/** The grade's lookup of the display table, with the foliage band undone on people and vehicles. */
export const bodyLeaf = (code, C) => (C.day ? code.replace(/(let\s+o\s*=\s*)(textureSampleLevel\(\s*table\s*,[^;]*;)/, (_, a, b) => `${a}rlookBodyLeaf(${b.slice(0, -1)}, body);`) + bodyLeafWGSL(C) : code);

/**
 * Opens shaded walls and warms
 * what the sun lights, judged per pixel by absolute level. Fades out in shaded frames, at dusk and under cloud.
 */
export function dayWGSL(C) {
  const w = dayWGSLOf(C);
  return w.replace('let wall = ', 'let wall = bodyWall * ');
}
function dayWGSLOf(C) {
  const D = C.day;
  if (!D) return '';
  return `  {
    let lv = log2(max(rpostLum(c), 1e-5)) - rpostEx.x - ${fl(GREY)};
    let sunlit = smoothstep(${fl(D.sunFrom[0])}, ${fl(D.sunFrom[1])}, lv);
    let day = (1.0 - sky) * (1.0 - rlook.k.x) * rpostU.sw.x;
    let bodyWall = 1.0 - body;
    // Shaded walls above the foreground open up; shadows on the near ground and the deepest tones stay.
    let horizon = ${C.mixed ? 'rpostU.a.w' : '0.45'};
    let wall = (1.0 - smoothstep(horizon + 0.02, horizon + 0.2, i.uv.y)) * smoothstep(-5.5, -3.5, lv + rpostEx.x) * (1.0 - smoothstep(-2.5, -0.5, lv + rpostEx.x)) * (1.0 - leafy);
    shift += (mix(${fl(D.shadeStops)} * wall, ${fl(D.sunStops)}, sunlit) + ${fl(D.leafStops)} * leafy * sunlit) * day;
    let k = ${fl(D.warm)} * sunlit * mix(1.0, ${fl(D.leafWarm)}, leafy) * day * rpostU.sw.z * rpostU.tune.y;
    c *= exp2(rlookWarm(k));
  }
`;
}

/** How far people and vehicles are spared the removal of the cool cast and the foliage treatment: by day outdoors in dry weather, where gc-up2 keeps the mark. Switch: off=tone-body. */
export function bodyShare(env, app) {
  if (app?.solo || app?.only || env?.indoors) return 0;
  if (!env?.live) return 1;
  if (env.moon) return 0;
  const t = Math.min(1, Math.max(0, ((Number.isFinite(env.sunElev) ? env.sunElev : 0) + 1) / 3));
  const wet = Math.max(0, env.rain || 0, env.snow || 0, env.storm || 0);
  return t * t * (3 - 2 * t) * Math.max(0, 1 - wet * 5);
}

/** `bodyWGSL` reads `rpostU.m1.z`, which the gi chain leaves unused. */
export const bodyWGSL = /* wgsl */`
// Share of a pixel that is a person or a vehicle. r-taa and gc-up2 mark them with a negative alpha, which only
// textureLoad keeps. The mark reaches a few pixels past them, so near its edge the colour decides.
fn rlookBody(p: vec2i) -> f32 {
  if (rpostU.m1.z <= 0.0) { return 0.0; }
  let src0 = textureLoad(src, p, 0);
  if (src0.a >= 0.0) { return 0.0; }
  let hi = vec2i(textureDimensions(src)) - 1;
  if (textureLoad(src, min(p + vec2i(3, 0), hi), 0).a < 0.0 && textureLoad(src, max(p - vec2i(3, 0), vec2i(0)), 0).a < 0.0
    && textureLoad(src, min(p + vec2i(0, 3), hi), 0).a < 0.0 && textureLoad(src, max(p - vec2i(0, 3), vec2i(0)), 0).a < 0.0) { return rpostU.m1.z; }
  let me = sqrt(max(src0.rgb, vec3f(0.0)));
  var away = 1e3; var near = 1e3; var edge = false;
  for (var k = 0; k < 8; k++) {
    let j = k + select(0, 1, k >= 4);
    let d = vec2i(j % 3 - 1, j / 3 - 1);
    for (var r = 1; r <= 3; r++) {
      let t = textureLoad(src, clamp(p + d * r, vec2i(0), hi), 0);
      if (t.a >= 0.0) {
        edge = true;
        away = min(away, length(sqrt(max(t.rgb, vec3f(0.0))) - me));
        let b = textureLoad(src, clamp(p - d * (4 - r), vec2i(0), hi), 0);
        if (b.a < 0.0) { near = min(near, length(sqrt(max(b.rgb, vec3f(0.0))) - me)); }
        break;
      }
    }
  }
  if (!edge) { return rpostU.m1.z; }
  let body = smoothstep(0.35, 0.65, away / max(away + near, 1e-4));
  return rpostU.m1.z * select(body, 0.0, near > 500.0);
}
`;
