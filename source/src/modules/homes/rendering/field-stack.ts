
import * as THREE from 'three/webgpu';
import { T, type N } from '../hifi-reflect.ts';

interface Host { B: THREE.DataTexture; tB: N }

export interface FieldStack { tex: THREE.DataTexture; data: Uint16Array; node: N; W: number; rows: number }
export interface FieldRows { readonly top: number; readonly rows: number; readonly stack: FieldStack }

const stacks = new WeakMap<object, FieldStack & { w0: number; h0: number }>();

export function claimRows(light: object, width: number, rows: number): FieldRows {
  const L = light as Host, img = L.B.image as unknown as { data: Uint16Array; width: number; height: number };
  const was = stacks.get(L), w0 = was?.w0 ?? img.width, h0 = was?.h0 ?? img.height;
  const W = Math.max(img.width, width), top = img.height, all = top + rows, data = new Uint16Array(W * all * 4);
  for (let j = 0; j < top; j++) data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), j * W * 4);
  L.B.dispose();
  const tex = (L.B = new THREE.DataTexture(data, W, all, THREE.RGBAFormat, THREE.HalfFloatType));
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const node = T.texture(tex), k = T.vec2(w0 / W, h0 / all);
  L.tB = { sample: (st: N) => node.sample(st.mul(k)), value: tex };
  const now = { tex, data, node, W, rows: all, w0, h0 };
  const stack = was ? Object.assign(was, now) : now;
  stacks.set(L, stack);
  return { top, rows, stack };
}

export function emptyField(t: THREE.DataTexture) {
  t.dispose();
  const was = (t.image as unknown as { data: Uint16Array | Uint8Array }).data;
  t.source.data = { data: was instanceof Uint8Array ? new Uint8Array(4) : new Uint16Array(4), width: 1, height: 1 };
}

export function emptyStack(light: object) {
  const s = stacks.get(light);
  if (s) { s.data = new Uint16Array(0); stacks.delete(light); }
}
