import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

interface Parsed {
  json?: Record<string, unknown[] | undefined>;
  cache?: { removeAll(): void };
  extensions?: { KHR_binary_glTF?: { content?: string | null; body?: ArrayBuffer | null } };
}

export function shedClipFile<T extends GLTF | null | undefined>(g: T): T {
  const p = g?.parser as unknown as Parsed | undefined, json = p?.json;
  if (!p || !json?.accessors || json.meshes?.length || json.images?.length) return g;
  p.cache?.removeAll();
  json.accessors = []; json.bufferViews = []; json.animations = [];
  const bin = p.extensions?.KHR_binary_glTF;
  if (bin) { bin.content = null; bin.body = null; }
  return g;
}
