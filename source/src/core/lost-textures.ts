import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

interface Internals {
  textureLoader?: { isImageBitmapLoader?: boolean };
  loadImageSource(i: number, loader: unknown): Promise<unknown>;
}

export const wholeTextures = (path: string) => (parser: GLTFParser): GLTFLoaderPlugin => {
  const P = parser as unknown as Internals, name = 'COMMONS_whole_textures';
  if (!P.textureLoader?.isImageBitmapLoader && typeof HTMLImageElement === 'undefined') return { name };
  const load = P.loadImageSource.bind(P);
  let lost: Error | undefined;
  P.loadImageSource = (i, loader) => {
    const p = load(i, loader);
    p.catch((e) => { lost ??= new Error(`${path}: image ${i} did not load (${(e as Error)?.message ?? e})`); });
    return p;
  };
  return { name, afterRoot: () => (lost ? Promise.reject(lost) : null) };
};
