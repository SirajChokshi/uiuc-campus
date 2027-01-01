// Shader side of mxvpack.js, and the only place that decodes packed vertices in a shader. `gpVert` and `gpPlain`
// keep the names and calls that gc/wgeo-wgsl.js and gc/wturf-blade.js look for.
import { HEAD, NEW, PAL, BOTH } from './mxvpack.js';

const hex = (n) => `0x${n.toString(16)}u`;

/** Reads `w` bits at bit `b` past word `o` of the array `A`. */
const reader = (A) => /* wgsl */`fn gpAt(o: u32, b: u32, w: u32) -> u32 {
  let j = o + (b >> 5u);
  let s = b & 31u;
  let x = (${A}[j] >> s) | ((${A}[j + 1u] << (31u - s)) << 1u);
  return extractBits(x, 0u, w);
}
fn gpBits(at: u32, b0: u32, d: u32) -> u32 { return gpAt(at + ${HEAD}u, b0 + (d & 255u), (d >> 8u) & 63u); }
fn gpPlain(at: u32, b: u32, d: u32, base: u32) -> u32 {
  var x = gpBits(at, b, d);
  var g = base;
  if (d >= ${hex(PAL)}) {
    let p = at + (base & 0xffffu);
    if (d < ${hex(BOTH)}) { return ${A}[p + x]; }
    let w = (base >> 16u) & 31u;
    g = ${A}[p];
    x = gpAt(p + 1u, x * w, w);
  } else if (d < ${hex(NEW)}) {
    return base + (x << ((d >> 16u) & 31u));
  }
  let q = (bitcast<i32>(g << 8u) >> 8u) + i32(x);
  return bitcast<u32>(f32(q) * bitcast<f32>((g >> 24u) << 23u));
}`;

const halves = /* wgsl */`fn gpHalf(at: u32, b: u32, d: u32, base: u32) -> u32 {
  let x = gpBits(at, b, d);
  if (d >= ${hex(PAL)}) { return gpWords[at + base + x]; }
  if (d < ${hex(NEW)}) { return base + (x << ((d >> 16u) & 31u)); }
  let w = (d >> 14u) & 31u; let s = (d >> 19u) & 15u;
  let lo = (base + (extractBits(x, 0u, w) << s)) & 0xffffu;
  let hi = (base >> 16u) + ((x >> w) << s);
  return lo | (hi << 16u);
}`;

const colours = /* wgsl */`fn gpCol(at: u32, b: u32, d: u32, base: u32) -> u32 {
  let x = gpBits(at, b, d);
  if (d < ${hex(NEW)}) { return base + (x << ((d >> 16u) & 31u)); }
  if (d >= ${hex(BOTH)}) {
    let w = ((d >> 8u) & 63u) - ((d >> 14u) & 15u);
    return gpAt(at + (base & 0xffffu), extractBits(x, 0u, w) * 24u, 24u) | (((base >> 24u) + (x >> w)) << 24u);
  }
  if (d >= ${hex(PAL)}) { return gpWords[at + base + x]; }
  let r = (d >> 14u) & 15u; let g = (d >> 18u) & 15u; let l = (d >> 22u) & 15u;
  return base + extractBits(x, 0u, r) + (extractBits(x, r, g) << 8u) + (extractBits(x, r + g, l) << 16u) + ((x >> (r + g + l)) << 24u);
}`;

const dict = (A) => /* wgsl */`fn gpDict(at: u32, b: u32, d: u32, base: u32) -> u32 {
  let x = gpBits(at, b, d);
  if ((d & ${hex(PAL)}) != 0u) { return ${A}[at + base + x]; }
  return base + (x << ((d >> 16u) & 31u));
}`;

const KIND = ['gpPlain', 'gpPlain', 'gpPlain', 'gpHalf', 'gpPlain', 'gpPlain', 'gpCol', 'gpDict'];
const field = (f, A = 'gpWords') => `${KIND[f]}(at, b, ${A}[at + ${f}u], ${A}[at + ${f + 8}u])`;
const row = (A) => `let b = i * ((${A}[at] >> 21u) & 511u);`;
const position = (A) => `bitcast<vec3f>(vec3u(${[0, 1, 2].map((f) => field(f, A)).join(', ')}))`;

/** Replaces the declaration of `slVerts` in the draw shader. */
export const DECODE = /* wgsl */`var<storage, read> gpWords: array<u32>;
${reader('gpWords')}
${halves}
${colours}
${dict('gpWords')}
fn gpVert(at: u32, i: u32) -> SlV {
  ${row('gpWords')}
  return SlV(vec4u(${[0, 1, 2, 3].map((f) => field(f)).join(', ')}), vec4u(${[4, 5, 6, 7].map((f) => field(f)).join(', ')}));
}`;

/** Position and material of a packed vertex for the compute passes that read the array `vw`. */
export const READERS = /* wgsl */`
${reader('vw')}
${dict('vw')}
fn vert(at: u32, i: u32) -> vec3f {
  ${row('vw')}
  return ${position('vw')};
}
fn gpMat(at: u32, i: u32) -> u32 {
  ${row('vw')}
  return ${field(7, 'vw')} & 0xffffu;
}`;

/** Whether `code` reads packed vertices through the decoder above. */
export const isPacked = (code) => code.includes('fn gpBits(');

/** `fn name(at, i) -> vec3f`, the position alone, for a pass that carries DECODE. Null when `vert` is not its gpVert. */
export const positionOf = (name, vert) => (vert.includes(row('gpWords')) && vert.includes(field(2))
  ? `fn ${name}(at: u32, i: u32) -> vec3f { ${row('gpWords')} return ${position('gpWords')}; }` : null);
