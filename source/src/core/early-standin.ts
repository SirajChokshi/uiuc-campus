
import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from './assets.ts';
import { adapt } from './hifi.ts';

type Any = any;

const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const KIND: Record<number, { new (b: ArrayBuffer, o: number, n: number): Any; BYTES_PER_ELEMENT: number }> = {
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
};
const FULL: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const UNREAD = /draco|basisu|meshopt/;
const QUAD = [0, 1, 2, 0, 2, 3];

export function texel(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function shrink(src: Any): { json: Any; bytes: ArrayBuffer } | null {
  if (!src?.meshes || [...(src.extensionsUsed ?? []), ...(src.extensionsRequired ?? [])].some((x: string) => UNREAD.test(x))) return null;
  if (src.skins?.length) return null;
  const g: Any = structuredClone(src), old: Any[] = src.accessors ?? [], views: Any[] = src.bufferViews ?? [];
  delete g.animations; delete g.cameras;
  const accessors: Any[] = [], out: Any[] = [], fills: ((b: ArrayBuffer) => void)[] = [];
  let end = 0;

  const add = (i: number, count: number, fill?: (k: number, c: number) => number) => {
    const a = old[i], n = SIZE[a?.type], K = KIND[a?.componentType];
    if (!n || !K) throw new Error('unknown accessor');
    const B = K.BYTES_PER_ELEMENT, stride: number = a.sparse ? 0 : views[a.bufferView]?.byteStride ?? 0;
    const inter = stride > 0 && stride !== n * B, step = inter ? stride : n * B, lead = inter ? (a.byteOffset ?? 0) % stride : 0;
    const at = end, len = Math.ceil((count * step) / 4) * 4;
    end += len;
    out.push({ buffer: 0, byteOffset: at, byteLength: count * step, ...(stride ? { byteStride: stride } : {}) });
    const def: Any = { bufferView: out.length - 1, byteOffset: lead, componentType: a.componentType, type: a.type, count };
    if (a.normalized) def.normalized = true;
    if (a.min) def.min = a.min;
    if (a.max) def.max = a.max;
    if (fill) fills.push((b) => { for (let k = 0; k < count; k++) { const v = new K(b, at + k * step + lead, n); for (let c = 0; c < n; c++) v[c] = fill(k, c); } });
    return accessors.push(def) - 1;
  };
  const one = (i: number) => (old[i]?.normalized ? FULL[old[i].componentType] ?? 1 : 1);

  try {
    for (const mesh of g.meshes) for (const p of mesh.primitives ?? []) {
      if (p.targets?.length) return null;
      const indexed = p.indices !== undefined, order = indexed ? [0, 1, 2, 3] : QUAD;
      const P = old[p.attributes?.POSITION], lo: number[] = P?.min ?? [0, 0, 0], hi: number[] = P?.max ?? [1, 1, 1], mid = lo.map((v, c) => (v + hi[c]) / 2), ext = lo.map((v, c) => hi[c] - v);
      const flat = ext[1] < 0.12 ? 1 : ext[0] >= ext[2] ? 2 : 0, [u, v] = flat === 1 ? [2, 0] : flat === 2 ? [0, 1] : [1, 2];
      for (const [name, i] of Object.entries<number>(p.attributes ?? {})) {
        if (name === 'POSITION') {
          p.attributes[name] = add(i, order.length, (k, c) => {
            const q = order[k];
            return c === u ? (q === 1 || q === 2 ? hi[c] : lo[c]) : c === v ? (q >= 2 ? hi[c] : lo[c]) : mid[c];
          });
        } else if (name === 'NORMAL') p.attributes[name] = add(i, order.length, (_k, c) => (c === flat ? one(i) : 0));
        else p.attributes[name] = add(i, order.length, () => one(i));
      }
      if (indexed) p.indices = add(p.indices, QUAD.length, (k) => QUAD[k]);
    }
    for (const node of g.nodes ?? []) {
      delete node.camera;
      const I = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
      if (I) for (const k of Object.keys(I)) I[k] = add(I[k], Math.max(1, Math.min(old[I[k]]?.count ?? 1, 4096)), (_k, c) => (k === 'TRANSLATION' || (k === 'ROTATION' && c < 3) ? 0 : one(I[k])));
    }
  } catch { return null; }
  for (const [i, im] of (g.images ?? []).entries()) { if (im.bufferView !== undefined) { delete im.bufferView; im.uri = `standin-${i}`; } }
  g.accessors = accessors; g.bufferViews = out; g.buffers = [{ byteLength: Math.max(4, end) }];
  const bytes = new ArrayBuffer(Math.max(4, end));
  for (const f of fills) f(bytes);
  return { json: g, bytes };
}

export async function standIn(src: Any, entry?: AssetEntry): Promise<GLTF | null> {
  const s = shrink(src);
  if (!s) return null;
  const loader = new GLTFLoader();
  loader.register((parser) => {
    const P: Any = parser;
    P.loadBuffer = () => Promise.resolve(s.bytes);
    P.loadImageSource = (i: number) => {
      const have = P.sourceCache[i];
      if (have) return have.then((t: THREE.Texture) => t.clone());
      const t = texel();
      Object.assign(t.userData, P.json.images[i].extras);
      return (P.sourceCache[i] = Promise.resolve(t));
    };
    return { name: 'COMMONS_stand_in' };
  });
  const g = await loader.parseAsync(JSON.stringify(s.json), '');
  if (entry) adapt(entry, g.scene);
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.castShadow = m.receiveShadow = true; });
  return g;
}

export async function describe(assets: Pick<Assets, 'fetch'>, e: AssetEntry, level = 0): Promise<Any | null> {
  const path = e.lods?.filter((l) => l.path && l.level <= level).pop()?.path ?? e.path;
  if (!path || !/\.gltf$/i.test(path)) return null;
  const r = await assets.fetch(path);
  return r.ok ? JSON.parse(await r.text()) : null;
}

export function ownStandIn(root: THREE.Object3D) {
  const held = new Set<{ dispose(): void }>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    held.add(m.geometry);
    for (const mat of [m.material].flat()) { held.add(mat); for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) held.add(v as THREE.Texture); }
  });
  return () => { root.removeFromParent(); for (const h of held) h.dispose(); held.clear(); };
}
