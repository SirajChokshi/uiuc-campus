

type Any = any;

export function plain(o: Any, k: string): Any {
  if (!o || typeof o !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  return d ? d.value : undefined;
}

export interface GpuLedger {
  of(x: object): number;
  total(): number;
}

export function gpuLedger(renderer: unknown): GpuLedger | null {
  const info = (renderer as Any)?.info;
  if (!(info?.memoryMap instanceof WeakMap) || typeof info.memory?.total !== 'number') return null;
  return { of: (x) => info.memoryMap.get(x)?.size ?? 0, total: () => info.memory.total };
}

export function pixelBytes(t: Any): number {
  const s = t?.source;
  if (!s || s.dataReady === false) return 0;
  if (t.isCompressedTexture) {
    let n = 0;
    for (const m of (t.mipmaps ?? []) as Any[]) n += plain(m, 'data')?.byteLength ?? 0;
    return n;
  }
  const d = s.data;
  if (!d || Array.isArray(d)) return 0;
  if (typeof d.close === 'function') return (d.width || 0) * (d.height || 0) * 4;
  return plain(d, 'data')?.byteLength ?? 0;
}
