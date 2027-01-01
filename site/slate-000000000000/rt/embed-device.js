// The engine's own handle on a shared GPUDevice. Wrappers the engine puts on device methods stay on this handle,
// so the host's renderer is untouched by them.

/** Whether a measuring tool has replaced pipelines with stand-ins and drops passes. */
export function stubbed(device) {
  if (!globalThis.__m?.skipOn) return false;
  try {
    const module = device.createShaderModule({ code: '@compute @workgroup_size(1) fn main() {}' });
    const p = device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [] }), compute: { module, entryPoint: 'main' } });
    try { p.getBindGroupLayout(0); return false; } catch { return true; }
  } catch { return false; }
}

export function handle(device, { stub = false } = {}) {
  const inner = {}, d = Object.create(inner);
  for (let P = Object.getPrototypeOf(device); P && P !== Object.prototype; P = Object.getPrototypeOf(P)) {
    for (const k of Object.getOwnPropertyNames(P)) {
      if (k === 'constructor' || k in inner) continue;
      const D = Object.getOwnPropertyDescriptor(P, k);
      // Looked up at each call, so that tools wrapping the real device still see the engine's work.
      if (typeof D.value === 'function') inner[k] = function (...a) { return device[k](...a); };
      else if (D.get) Object.defineProperty(inner, k, { configurable: true, get: () => device[k], set: (v) => { device[k] = v; } });
    }
  }
  inner.destroy = () => {};
  Object.defineProperty(d, 'inner', { value: inner });
  Object.defineProperty(d, 'real', { value: device });
  if (stub) {
    const layout = device.createPipelineLayout({ bindGroupLayouts: [] });
    for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) inner[k] = (desc) => {
      // The tool still counts the pipeline; each gets an identity of its own.
      device[k]({ ...desc, layout });
      const p = { label: desc?.label ?? '', getBindGroupLayout: () => ({ label: '' }) };
      return k.endsWith('Async') ? Promise.resolve(p) : p;
    };
    inner.createBindGroup = (desc) => ({ label: desc?.label ?? '' });
  }
  return d;
}
