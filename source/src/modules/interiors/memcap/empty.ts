
import type * as THREE from 'three/webgpu';

type Img = { data: THREE.TypedArray; width: number; height: number; depth?: number };

export function empty(o: object) {
  const t = o as THREE.DataTexture & { isDataArrayTexture?: boolean };
  if (!t.isDataTexture && !t.isDataArrayTexture) return;
  const img = t.image as Img | null, d = img && Object.getOwnPropertyDescriptor(img, 'data')?.value as THREE.TypedArray | undefined;
  if (!img || !d || !ArrayBuffer.isView(d) || d.byteLength < 4096) return;
  const layers = img.depth ?? 1, each = Math.max(1, Math.round(d.length / Math.max(1, img.width * img.height * layers)));
  const Make = d.constructor as new (n: number) => THREE.TypedArray;
  t.image = { ...img, data: new Make(each * layers), width: 1, height: 1 } as typeof t.image;
}
