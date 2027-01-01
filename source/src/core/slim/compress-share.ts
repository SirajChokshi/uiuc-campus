import type * as THREE from 'three/webgpu';
import type { Offer } from './compress.ts';
import type { Shape } from './compress-gpu.ts';

type Any = any;

export const blocks = new WeakMap<object, { shape: Shape; offer: Offer }>();
let keeper: { share(from: Any, t: Any): Any } | null = null;
let offer: (t: THREE.Texture, o: Offer) => void = () => {};
let heard: (t: Any, from: Any, to: Any) => void = () => {};

export const link = (k: { share(from: Any, t: Any): Any }, f: typeof offer) => { keeper = k; offer = f; };
export function compressKept(list: Iterable<THREE.Texture>) { for (const t of list) if (t?.isTexture) offer(t, { fixed: true }); }
export const moved = (t: Any, from: Any, to: Any) => heard(t, from, to);

export function onMoved(f: (t: Any, from: Any, to: Any) => void) { heard = f; }
export const isBlocks = (gpu: object) => blocks.has(gpu);
export const shareBlocks = (from: object, t: THREE.Texture): object | null => keeper?.share(from, t) ?? null;

export function cloneBlocks(dev: Any, from: Any, s: Shape, label = '') {
  const half = /^bc[14]-/.test(from.format) ? from.format : null;
  const to = dev.createTexture({ label, size: [s.width, s.height, s.layers], mipLevelCount: s.levels, format: half ?? (s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm'), usage: 7 });
  const enc = dev.createCommandEncoder({ label: 'slim.compress' });
  const side = (n: number, l: number) => Math.ceil(Math.max(1, n >> l) / 4) * 4;
  for (let l = 0; l < s.levels; l++) enc.copyTextureToTexture({ texture: from, mipLevel: l }, { texture: to, mipLevel: l }, [side(s.width, l), side(s.height, l), s.layers]);
  dev.queue.submit([enc.finish()]);
  return to;
}

export function compressModel(parts: { mat: THREE.Material }[]) { for (const p of parts) compressKept(Object.values(p.mat) as THREE.Texture[]); }
