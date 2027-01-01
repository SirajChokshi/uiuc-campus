



type Any = any;

export function closed(t: Any): boolean {
  if (t?.isCompressedTexture !== true || t.images || t.isCompressedCubeTexture) return false;
  const d = t.source?.data;
  return !!d && d.width === 0 && typeof d.close === 'function';
}

export function unsent(T: Any, ro: Any): Any[] {
  const out: Any[] = [];
  if (typeof T?.has !== 'function' || typeof T.updateTexture !== 'function') return out;
  for (const g of ro.getBindings()) {
    if (g.bindings[0]?.groupNode?.shared) continue;
    for (const b of g.bindings) {
      const t = b.isSampledTexture ? b.texture : null;
      if (t && !t.isRenderTargetTexture && !T.has(t)) out.push(t);
    }
  }
  return out;
}

export function readsClosed(T: Any, ro: Any): boolean {
  if (typeof T?.has !== 'function') return false;
  for (const g of ro.getBindings()) {
    if (g.bindings[0]?.groupNode?.shared) continue;
    for (const b of g.bindings) if (b.isSampledTexture && closed(b.texture) && !T.has(b.texture)) return true;
  }
  return false;
}
