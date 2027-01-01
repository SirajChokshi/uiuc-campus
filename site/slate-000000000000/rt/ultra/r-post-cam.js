// Camera-like display transform for the `gi` look of r-post, baked once on the GPU into a 3D table.
import { fl } from '../shade-gpu.js';
import { GREY } from './r-post-look.js';

export const CAM = {
  /** Display value (0-255) shown at each stop from mid grey. Firm through the mids, long soft shoulder. */
  curve: [[-12, 0], [-8, 3], [-6, 8], [-5, 14], [-4, 21], [-3, 29], [-2, 43], [-1, 71], [0, 119], [1, 176], [2, 216], [3, 237], [4, 247], [6, 253], [10, 254.5]],
  sat: 1.32,
  /** Further chroma for moderately coloured surfaces, easing off on vivid ones. Neutrals stay neutral. */
  vibrance: 0.55,
  /** Chroma change of near-neutral colours, of leaves, brick and sky. */
  neutral: 0.0, leaf: -0.1, leafTurn: 2, sky: 0.25, brick: -0.1, skyTurn: -5,
  /** Stops above grey over which chroma fades toward white. */
  fade: [1.4, 6.5],
  /** Faint tint in shade and in highlights, Oklab (a, b) at mid lightness. */
  low: [0, 0], high: [0, 0],
};

/** Size of the table and its range in stops from mid grey. */
export const TABLE = { n: 64, lo: -12, hi: 8 };

const decode = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

/** Monotone cubic through the control points, in display values. Returns f(stops) -> linear. */
export function camCurve(pts = CAM.curve) {
  const n = pts.length, x = pts.map((p) => p[0]), y = pts.map((p) => p[1]), h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h.push(x[i + 1] - x[i]); d.push((y[i + 1] - y[i]) / h[i]); }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return (s) => {
    s = Math.min(x[n - 1], Math.max(x[0], s));
    let i = 0; while (i < n - 2 && s > x[i + 1]) i++;
    const t = (s - x[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return decode((2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1]);
  };
}

const STEPS = 512, SPAN = 24, FROM = -14;
const dir = (d) => `vec2f(${fl(Math.cos((d * Math.PI) / 180))}, ${fl(Math.sin((d * Math.PI) / 180))})`;
const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;

/** WGSL that maps exposed colour to table coordinates. */
export const tableLookup = `fn rlookAt(c: vec3f) -> vec3f {
  let q = saturate((log2(max(c, vec3f(1e-7))) - ${fl(GREY + TABLE.lo)}) / ${fl(TABLE.hi - TABLE.lo)});
  return q * ${fl((TABLE.n - 1) / TABLE.n)} + ${fl(0.5 / TABLE.n)};
}
`;

function bakeWGSL(C) {
  const { n, lo, hi } = TABLE;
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
fn show(rgb: vec3f) -> vec3f {
  let y = lum(rgb); let top = peak(rgb) - y;
  let t = saturate((log2(max(y + top * 0.12, 1e-7)) - ${fl(GREY + C.fade[0])}) / ${fl(C.fade[1] - C.fade[0])});
  let fade = pow(max(1.0 - t * t * (3.0 - 2.0 * t), 1e-6), 1.3);
  let n = max(y + top * fade * 0.12, 1e-7);
  let c = rgb * (tone(log2(n) - ${fl(GREY)}) / n);
  let lms = pow(max(vec3f(dot(c, vec3f(0.4122214708, 0.5363325363, 0.0514459929)), dot(c, vec3f(0.2119034982, 0.6806995451, 0.1073969566)), dot(c, vec3f(0.0883024619, 0.2817188376, 0.6299787005))), vec3f(1e-12)), vec3f(1.0 / 3.0));
  let grey = dot(lms, vec3f(0.2104542553, 0.793617785, -0.0040720468));
  let off = (lms - grey) * (${fl(C.sat)} * fade);
  let ab = vec2f(dot(off, vec3f(1.9779984951, -2.428592205, 0.4505937099)), dot(off, vec3f(0.0259040371, 0.7827717662, -0.808675766)));
  let len = sqrt(dot(ab, ab) + 1e-8); let d = ab / len; let rel = len / max(grey, 0.05);
  let coloured = smoothstep(0.04, 0.095, rel);
  let leaf = saturate((dot(d, ${dir(128)}) - 0.82) / 0.13) * coloured;
  let sky = smoothstep(0.8, 1.0, dot(d, ${dir(258)})) * smoothstep(0.55, 0.75, grey) * smoothstep(0.018, 0.048, rel);
  let g = 1.0 + ${fl(C.vibrance)} * coloured * (1.0 - smoothstep(0.08, 0.2, len)) + saturate((dot(d, ${dir(50)}) - 0.8) / 0.16) * coloured * ${fl(C.brick)} + leaf * ${fl(C.leaf)} + sky * ${fl(C.sky)} + (1.0 - coloured) * (1.0 - sky) * ${fl(C.neutral)};
  let tint = mix(${v2(C.low)}, ${v2(C.high)}, smoothstep(0.3, 0.8, grey)) * (2.0 * grey * fade);
  let o2 = (ab + vec2f(-ab.y, ab.x) * radians(leaf * ${fl(C.leafTurn)} + sky * ${fl(C.skyTurn)})) * g + tint;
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

/** Starts compiling the bake. Call the result once pipelines are ready; it returns the table's view. */
export function camTable(G, C = CAM) {
  const P = G.compute('rpost-cam-bake', bakeWGSL(C));
  return () => {
    const d = G.d, n = TABLE.n, f = camCurve(C.curve), data = new Float32Array(STEPS);
    for (let i = 0; i < STEPS; i++) data[i] = f(FROM + (SPAN * i) / (STEPS - 1));
    const buf = d.createBuffer({ size: STEPS * 4, usage: 0x88 });
    d.queue.writeBuffer(buf, 0, data);
    const tex = d.createTexture({ label: 'rpost.cam', size: [n, n, n], dimension: '3d', format: 'rgba16float', usage: 12 });
    const view = tex.createView(), enc = d.createCommandEncoder(), p = enc.beginComputePass();
    p.setPipeline(P.pipe); p.setBindGroup(0, G.bind(P, [buf, view])); p.dispatchWorkgroups(n / 4, n / 4, n / 4); p.end();
    d.queue.submit([enc.finish()]);
    buf.destroy();
    return view;
  };
}
