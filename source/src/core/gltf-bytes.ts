import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

interface Internals {
  json: { buffers?: unknown[]; bufferViews?: unknown[] };
  cache: { remove(key: string): void };
  extensions: { KHR_binary_glTF?: { body: ArrayBuffer | null } };
}

export function dropSourceBytes(parser: GLTFParser): GLTFLoaderPlugin {
  const P = parser as unknown as Internals;
  return {
    name: 'COMMONS_drop_source_bytes',
    afterRoot() {
      P.json.buffers?.forEach((_, i) => P.cache.remove(`buffer:${i}`));
      P.json.bufferViews?.forEach((_, i) => P.cache.remove(`bufferView:${i}`));
      const bin = P.extensions.KHR_binary_glTF;
      if (bin) bin.body = null;
      return null;
    },
  };
}
