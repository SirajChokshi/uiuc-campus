import type { Any } from './api.ts';

const LIMITS = ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxTextureArrayLayers', 'maxStorageBuffersPerShaderStage', 'maxSampledTexturesPerShaderStage', 'maxColorAttachmentBytesPerSample'];

const FEATURES = ['core-features-and-limits', 'depth-clip-control', 'depth32float-stencil8', 'texture-compression-bc', 'texture-compression-bc-sliced-3d', 'texture-compression-etc2', 'texture-compression-astc', 'texture-compression-astc-sliced-3d', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable', 'clip-distances', 'dual-source-blending', 'subgroups', 'texture-formats-tier1', 'texture-formats-tier2'];

let made: { adapter: Any; device: Any } | null = null;

export async function sharedDevice(): Promise<Any | null> {
  try {
    const adapter = await (navigator as Any).gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    const requiredLimits: Record<string, number> = {};
    for (const k of LIMITS) if (adapter.limits[k] !== undefined) requiredLimits[k] = adapter.limits[k];
    const device = await adapter.requestDevice({ requiredFeatures: FEATURES.filter((k) => adapter.features.has(k)), requiredLimits });
    made = { adapter, device };
    return device;
  } catch (e) { console.warn('[engine] no shared device', e); return null; }
}

export const adapterOf = (device: Any): Any => (made && made.device === device ? made.adapter : null);
