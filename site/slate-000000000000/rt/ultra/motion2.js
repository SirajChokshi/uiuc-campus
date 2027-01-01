// Keeps the G-buffer with motion vectors inside the device's limit on color attachment bytes per sample.
// WebGPU charges 8 bytes for each rgba8unorm or rgb10a2unorm target, so colour, three slots and motion need 36
// against a default of 32. rt/main.js asks for the adapter's own limit. Where that is still too low, slots are
// written as packed integers, which cost half as much, and one pass restores their usual textures before any
// plugin reads them. Where even that fails, motion stays off.
// ?motion2=32 (any number) caps the bytes assumed available, to try the fallbacks.

import { FULLSCREEN } from '../shade-gpu.js';

const COLOR = 'rgba16float', MOTION = 'rg16float';
// [bytes, alignment] per sample as WebGPU counts them.
const COST = { rgba16float: [8, 8], rgba8unorm: [8, 1], rgb10a2unorm: [8, 4], rg16float: [4, 2], r32uint: [4, 4], rg32uint: [8, 4], rgba32uint: [16, 4] };
const WORDS = { 1: ['r32uint', 'u32'], 2: ['rg32uint', 'vec2u'], 4: ['rgba32uint', 'vec4u'] };

const PACK = /* wgsl */`
fn uPack8(v: vec4f) -> u32 { return pack4x8unorm(v); }
fn uPack10(v: vec4f) -> u32 {
  let q = vec4u(round(saturate(v) * vec4f(1023.0, 1023.0, 1023.0, 3.0)));
  return q.x | (q.y << 10u) | (q.z << 20u) | (q.w << 30u);
}
`;
const UNPACK = /* wgsl */`
fn uUnpack8(w: u32) -> vec4f { return unpack4x8unorm(w); }
fn uUnpack10(w: u32) -> vec4f { return vec4f(vec4u(w & 1023u, (w >> 10u) & 1023u, (w >> 20u) & 1023u, w >> 30u)) / vec4f(1023.0, 1023.0, 1023.0, 3.0); }
`;
const KIND = { rgba8unorm: '8', rgb10a2unorm: '10' };

/** Bytes per sample WebGPU charges for these targets, or Infinity for a format not listed. */
export function cost(formats) {
  let n = 0;
  for (const f of formats) {
    if (!COST[f]) return Infinity;
    const [b, a] = COST[f];
    n = Math.ceil(n / a) * a + b;
  }
  return n;
}

/** The attachments that fit, packing as few of the last slots as needed. Motion stays last. */
export function arrange(slots, formats, bytes, count) {
  const fits = (l) => l.length + 1 <= count && cost([COLOR, ...l]) <= bytes;
  const plain = [...slots.map((i) => formats[i]), MOTION];
  if (fits(plain)) return { mode: 'direct', live: plain, bytes: cost([COLOR, ...plain]) };
  for (let k = 1; k <= Math.min(4, slots.length); k++) {
    const keep = slots.slice(0, slots.length - k), held = slots.slice(slots.length - k);
    if (!held.every((i) => KIND[formats[i]])) break;
    const [format, type] = WORDS[k === 3 ? 4 : k];
    const live = [...keep.map((i) => formats[i]), format, MOTION];
    if (fits(live)) return { mode: 'packed', live, bytes: cost([COLOR, ...live]), keep, held, format, type };
  }
  return null;
}

const members = (list) => list.map(([n, t], k) => `@location(${k + 1}) ${n}: ${t}`).join(', ');

/** Declarations replacing struct UOut and fn uOut. */
function outWGSL(P, formats) {
  const words = P.held.map((i) => `uPack${KIND[formats[i]]}(uG${i})`);
  while (P.type === 'vec4u' && words.length < 4) words.push('0u');
  const packed = words.length === 1 ? words[0] : `${P.type}(${words.join(', ')})`;
  return `${PACK}struct UOut { @location(0) c: vec4f, ${members([...P.keep.map((i) => [`g${i}`, 'vec4f']), ['pk', P.type], ['mv', 'vec2f']])} };
fn uOut(c: vec4f) -> UOut { return UOut(c, ${[...P.keep.map((i) => `uG${i}`), packed, 'uMotion'].join(', ')}); }`;
}

function unpackWGSL(P, formats) {
  return `${FULLSCREEN}${UNPACK}
@group(0) @binding(0) var pk: texture_2d<u32>;
struct O { ${P.held.map((i, k) => `@location(${k}) o${k}: vec4f`).join(', ')} };
@fragment fn fs(i: FsIn) -> O {
  let w = textureLoad(pk, vec2i(i.pos.xy), 0);
  return O(${P.held.map((f, k) => `uUnpack${KIND[formats[f]]}(w.${'xyzw'[k]})`).join(', ')});
}`;
}

function probeWGSL(P, formats) {
  return `${FULLSCREEN}var<private> uMotion: vec2f; ${[...P.keep, ...P.held].map((i) => `var<private> uG${i}: vec4f;`).join(' ')}
${outWGSL(P, formats)}
@fragment fn fs(i: FsIn) -> UOut { return uOut(vec4f(i.uv, 0.0, 1.0)); }`;
}

const build = (d, label, code, formats) => {
  const module = d.createShaderModule({ label, code });
  return d.createRenderPipelineAsync({ label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format })) } });
};

function packer(d, G, P, formats, pipe) {
  const layout = pipe.getBindGroupLayout(0), size = COST[P.format][0];
  let group = null, desc = null;
  return {
    out: outWGSL(P, formats),
    /** After the host made T.g and T.live: the packed target takes the place of the slots it holds. */
    attach(T, w, h) {
      const t = G.tex('g-packed', w, h, P.format);
      t.n = t.w * t.h * size;
      group = d.createBindGroup({ layout, entries: [{ binding: 0, resource: t.view }] });
      desc = { label: 'g-unpack', colorAttachments: P.held.map((i) => ({ view: T.g[i].view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) };
      T.live = [...P.keep.map((i) => T.g[i]), t, T.live[T.live.length - 1]];
    },
    /** Between opaque geometry and the first reader of the G-buffer. */
    unpack(enc) {
      const p = enc.beginRenderPass(desc);
      p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(3); p.end();
    },
  };
}

const idle = (fit) => ({ fit, attach() {}, unpack() {} });

/**
 * Returns the layout `L` adjusted to the device. `without()` gives the layout with motion left out.
 * The result carries `fit` ({ mode, bytes, limit, why }) and `pack`, whose hooks the host calls.
 */
export async function fit(L, without, { device: d, G, Q }) {
  if (!L.motion) return L;
  const cap = +Q.get('motion2') || Infinity;
  const limit = Math.min(d.limits?.maxColorAttachmentBytesPerSample ?? 32, cap), count = d.limits?.maxColorAttachments ?? 8;
  const slots = L.on.flatMap((o, i) => (o ? [i] : []));
  const need = cost([COLOR, ...L.live]);
  const P = arrange(slots, L.formats, limit, count);
  let why = P ? '' : `attachments need ${need} bytes, ${limit} allowed`;
  if (P?.mode === 'direct') return { ...L, pack: idle({ mode: 'direct', bytes: need, limit }) };
  if (P) {
    try {
      const [pipe] = await Promise.all([build(d, 'g-unpack', unpackWGSL(P, L.formats), P.held.map((i) => L.formats[i])), build(d, 'g-probe', probeWGSL(P, L.formats), [COLOR, ...P.live])]);
      const pack = packer(d, G, P, L.formats, pipe);
      pack.fit = { mode: 'packed', bytes: P.bytes, need, limit, slots: P.held.join(',') };
      return { ...L, live: P.live, pack };
    } catch (e) { why = `packed attachments failed: ${String(e?.message ?? e).slice(0, 200)}`; }
  }
  console.warn(`motion: off (${why})`);
  return { ...without(), pack: idle({ mode: 'off', need, limit, why }) };
}
