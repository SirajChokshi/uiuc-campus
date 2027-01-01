// Small WebGPU helpers shared by falling rain and lightning.

/** Premultiplied colour over the scene; the scene's alpha stays. */
export const OVER = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } };

export const view = (t) => t?.view ?? t;
export const resource = (r) => (r && typeof r === 'object' && (r instanceof GPUBuffer || (typeof r.mapAsync === 'function' && 'size' in r)) ? { buffer: r } : view(r));

export const HASH = /* wgsl */`
fn rwfHash(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return (h >> 22u) ^ h;
}
fn rwfRand(x: u32) -> f32 { return f32(rwfHash(x) >> 8u) / 16777216.0; }
fn rwfCorner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
`;

/** A pipeline of instanced quads drawn over the resolved image, hidden behind the scene's depth. */
export async function quads(device, label, code, vs, fs, layout = 'auto') {
  const module = device.createShaderModule({ label, code });
  try {
    return await device.createRenderPipelineAsync({
      label, layout,
      vertex: { module, entryPoint: vs },
      fragment: { module, entryPoint: fs, targets: [{ format: 'rgba16float', blend: OVER }] },
      primitive: { topology: 'triangle-strip', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });
  } catch (e) { throw new Error(`${label}: ${e.message}`); }
}

/** A render pass that loads the resolved image and tests against its depth. */
export function overPass() {
  const color = { view: null, loadOp: 'load', storeOp: 'store' }, depth = { view: null, depthReadOnly: true };
  const desc = { label: 'r-wet-fall', colorAttachments: [color], depthStencilAttachment: depth };
  return (enc, T) => { color.view = view(T.out); depth.view = view(T.depth); return enc.beginRenderPass(desc); };
}

/**
 * Bind group entries for bindings another module declared from `first` on. An automatic layout keeps only the
 * bindings the entry points read, so those left unread are dropped.
 */
export function usedEntries(code, group, first, list, entries) {
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fns = new Map();
  for (const m of src.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    let i = src.indexOf('{', m.index), d = 0; const at = m.index;
    for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && !--d) break; }
    fns.set(m[1], src.slice(at, i));
  }
  const seen = new Set(), todo = [...entries];
  while (todo.length) {
    const f = fns.get(todo.pop());
    if (!f) continue;
    for (const [w] of f.matchAll(/\b[A-Za-z_]\w*\b/g)) if (!seen.has(w)) { seen.add(w); if (fns.has(w)) todo.push(w); }
  }
  const names = new Map();
  for (const m of src.matchAll(/((?:@\w+\s*\([^)]*\)\s*)+)var\s*(?:<[^>]*>)?\s*(\w+)/g)) {
    const g = /@group\(\s*(\d+)/.exec(m[1]), b = /@binding\(\s*(\d+)/.exec(m[1]);
    if (g && b && +g[1] === group) names.set(+b[1], m[2]);
  }
  const out = [];
  (list ?? []).forEach((r, i) => {
    const binding = first + i, n = names.get(binding);
    if (r && n && seen.has(n)) out.push({ binding, resource: resource(r) });
  });
  return out;
}

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
