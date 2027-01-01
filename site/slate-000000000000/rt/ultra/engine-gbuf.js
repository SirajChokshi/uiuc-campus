// G-buffer layouts of the ultra path. Three logical slots, always decoded by uGbuf(a, b, c):
//   0 normal, roughness, family   1 albedo, metal   2 specular weight

import { SHARED as MOTION } from './motion.js';
import { fit } from './motion2.js';

const SLOTS = ['normal', 'albedo', 'weight'];
// Weight reaches about 2.5 on clear-coated paint; sqrt keeps precision where dielectrics sit.
const WMAX = 4;

/** Which slots a set of plugins asks for. gbuffer: true | 'full' | 'lite' | ['normal', 'albedo', 'weight']. */
export function layout(asks) {
  const want = new Set(); let motion = false;
  for (const g of asks) {
    if (!g) continue;
    if (g === 'lite') want.add('normal');
    else if (Array.isArray(g)) for (const k of g) { if (k === 'motion') { motion = true; continue; } if (!SLOTS.includes(k)) throw new Error(`ultra: unknown gbuffer slot ${k}`); want.add(k); }
    else for (const k of SLOTS) want.add(k);
  }
  if (want.size || motion) want.add('normal'); // carries the validity mark
  const on = SLOTS.map((k) => want.has(k));
  const formats = ['rgba8unorm', 'rgba8unorm', 'rgb10a2unorm'];
  return { any: on.some(Boolean), on, formats, motion, live: [...formats.filter((_, i) => on[i]), ...(motion ? ['rg16float'] : [])], bytes: (on.filter(Boolean).length + motion) * 4 };
}

/** The layout for these requests, fitted to the device's attachment limits. */
export const fitted = (asks, ctx) => fit(layout(asks), () => layout(asks.map((g) => (Array.isArray(g) ? g.filter((k) => k !== 'motion') : g)).filter((g) => !Array.isArray(g) || g.length)), ctx);

export const DECODE = /* wgsl */`
struct UGbuf { n: vec3f, rough: f32, albedo: vec3f, metal: f32, weight: vec3f, family: u32, ok: bool };
fn uOct(n: vec3f) -> vec2f {
  let p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z));
  let q = select(p, (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), n.y < 0.0);
  return q * 0.5 + 0.5;
}
fn uUnoct(e: vec2f) -> vec3f {
  let q = e * 2.0 - 1.0; var n = vec3f(q.x, 1.0 - abs(q.x) - abs(q.y), q.y); let t = max(-n.y, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0);
  return normalize(n);
}
/** Decode the three G-buffer texels. */
fn uGbuf(a: vec4f, b: vec4f, c: vec4f) -> UGbuf {
  return UGbuf(uUnoct(a.xy), a.z, b.rgb * b.rgb, b.a, c.rgb * c.rgb * ${WMAX}.0, u32(round(a.w * 255.0)) - 1u, a.w > 0.0);
}
`;

export function encodeWGSL(L) {
  const val = [
    'vec4f(uOct(normalize(s.n)), saturate(s.rough), f32(min(s.family & 255u, 254u) + 1u) / 255.0)',
    'vec4f(sqrt(saturate(s.albedo)), saturate(s.metal))',
    `vec4f(sqrt(saturate(uWeight / ${WMAX}.0)), 1.0)`,
  ];
  const live = [0, 1, 2].filter((i) => L.on[i]), nm = ['a', 'b', 'd'];
  const out = L.pack?.out ?? `struct UOut { @location(0) c: vec4f, ${live.map((i, k) => `@location(${k + 1}) ${nm[i]}: vec4f`).join(', ')}${L.motion ? `, @location(${live.length + 1}) mv: vec2f` : ''} };
fn uOut(c: vec4f) -> UOut { return UOut(c, ${live.map((i) => `uG${i}`).join(', ')}${L.motion ? ', uMotion' : ''}); }`;
  return `${L.motion ? MOTION : ''}var<private> uWeight: vec3f;
${live.map((i) => `var<private> uG${i}: vec4f;`).join(' ')}
${out}
fn light(s: Surf, px: vec2f) -> vec3f {
  uWeight = vec3f(0.0);
  let c = uLight(s, px);
${live.map((i) => `  uG${i} = ${val[i]};`).join('\n')}
  return c;
}
fn uLight(s: Surf, px: vec2f) -> vec3f {`;
}
