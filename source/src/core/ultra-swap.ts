import * as THREE from 'three/webgpu';

const files = new WeakMap<object, string>();

export function markImage(t: THREE.Texture, file: string) {
  if (!file) return;
  files.set(t.source, file);
  if (t.image && typeof t.image === 'object') files.set(t.image, file);
}
export function carryImage(from: THREE.Texture, to: THREE.Texture) { const f = imageFile(from); if (f) markImage(to, f); }
export function imageFile(t: THREE.Texture): string | undefined {
  const f = files.get(t.source) ?? (t.image && typeof t.image === 'object' ? files.get(t.image) : undefined) ?? t.userData?.file;
  return typeof f === 'string' ? f : undefined;
}

export function standIn(was: THREE.Texture, sharp: THREE.Texture): THREE.Texture {
  const t = sharp.clone();
  t.channel = was.channel;
  t.offset.copy(was.offset); t.repeat.copy(was.repeat); t.center.copy(was.center); t.rotation = was.rotation;
  t.matrixAutoUpdate = was.matrixAutoUpdate; t.matrix.copy(was.matrix);
  t.wrapS = was.wrapS; t.wrapT = was.wrapT;
  t.colorSpace = was.colorSpace;
  t.anisotropy = Math.max(was.anisotropy, sharp.anisotropy);
  t.userData = { ...was.userData };
  t.name = was.name || sharp.name;
  t.needsUpdate = true;
  return t;
}

export const isSrgb = (t: THREE.Texture) => t.colorSpace === THREE.SRGBColorSpace;
