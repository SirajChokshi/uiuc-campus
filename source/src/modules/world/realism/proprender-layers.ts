import * as THREE from 'three/webgpu';
import { arrayTexture, readPixels, type Piece } from '../bake.ts';
import { layerWriter } from '../sparse-layers.ts';

type Mat = THREE.MeshStandardMaterial;

export class Layers {
  tex: THREE.DataArrayTexture;
  private free: number[] = [];
  private next = 0;
  private size: number;
  private write: (i: number, levels: Uint8Array[]) => void;
  constructor(n: number, size = 128) {
    this.size = size;
    const t = (this.tex = arrayTexture([], size));
    t.image = { data: new Uint8Array(size * size * 4 * n), width: size, height: size, depth: n };
    this.tex.needsUpdate = true;
    this.write = layerWriter<Uint8Array>(t, (i, [d]) => { (t.image.data as Uint8Array).set(d, i * size * size * 4); this.touch(i); }, { name: 'props', covered: true });
  }
  take(d: ArrayLike<number>) {
    const i = this.free.pop() ?? (this.next < this.tex.image.depth ? this.next++ : -1);
    if (i >= 0) this.set(i, d);
    return i;
  }
  set(i: number, d: ArrayLike<number>) { this.write(i, [d instanceof Uint8Array ? d : d instanceof Uint8ClampedArray ? new Uint8Array(d.buffer, d.byteOffset, d.length) : Uint8Array.from(d)]); }
  touch(i: number) { this.tex.addLayerUpdate(i); this.tex.needsUpdate = true; }
  give(i: number) { this.free.push(i); }
}

export function layerPixels(mat: Mat, aux: Piece['aux'], n: number) {
  const px = n * n * 4;
  const d = readPixels(mat.map, n) ?? new Uint8ClampedArray(px).fill(255);
  const col = mat.color.clone().convertLinearToSRGB(), tint = mat.color.r * mat.color.g * mat.color.b < 0.98;
  const orm = readPixels(mat.roughnessMap, 32);
  let r = mat.roughness, m = mat.metalness;
  if (orm) {
    let sr = 0, sm = 0;
    for (let i = 0; i < orm.length; i += 4) { sr += orm[i + 1]; sm += orm[i + 2]; }
    r *= sr / (1024 * 255); m = mat.metalnessMap ? m * (sm / (1024 * 255)) : m;
  }
  aux[1] = r; aux[2] = m;
  const cut = mat.alphaTest > 0;
  for (let i = 0; i < px; i += 4) {
    if (tint) { d[i] *= col.r; d[i + 1] *= col.g; d[i + 2] *= col.b; }
    if (!cut) d[i + 3] = 255;
  }
  return d;
}
