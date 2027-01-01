import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { writer } from '../../core/gpu-pixels.ts';
import { patientFetch } from '../../core/net.ts';
import { startupFor } from '../../core/startup.ts';
import type { Ctx } from '../../core/types.ts';
import { unpackSheets, type Sheets } from './damage-unpack.ts';

type N = any;
const T: N = TSL;

export const SHEET = { laminate: 0, relief: 1, abrasion: 2, tempered: 3 } as const;
const ORDER = ['agr', 'rga', 'agr', 'agr'];
const LAYERS = 4, FULL = 1024;

function sheet(levels: Sheets, blocks: boolean) {
  const { data, width } = levels[0];
  const t = blocks ? new THREE.CompressedArrayTexture(levels, width, width, LAYERS, THREE.RGBA_S3TC_DXT5_Format, THREE.UnsignedByteType)
    : new THREE.DataArrayTexture(data, width, width, LAYERS);
  t.name = 'vehicle damage';
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = !blocks; t.anisotropy = 4;
  t.needsUpdate = true;
  return t as THREE.Texture;
}

let tex = sheet([{ data: Uint8Array.from([128, 128, 128, 0, 128, 128, 128, 128, 0, 0, 128, 0, 128, 128, 128, 0]), width: 1, height: 1 }], false);
let loading: Promise<void> | null = null;
const node: N = T.texture(tex);

export const readSheet = (k: number, uv: N, dx: N, dy: N): N => node.sample(uv).depth(T.int(k)).grad(dx, dy)[ORDER[k]];

function unpack(file: Blob, size: number, blocks: boolean): Promise<Sheets | null> {
  return new Promise<Sheets | null>((done) => {
    try {
      const w = new Worker(new URL('./damage-worker.ts', import.meta.url), { type: 'module' });
      const end = (d: Sheets | null) => { w.terminate(); done(d); };
      w.onmessage = (e: MessageEvent<Sheets | null>) => end(e.data);
      w.onerror = () => end(null);
      w.postMessage({ file, size, blocks });
    } catch { done(null); }
  });
}

async function load(r: THREE.WebGPURenderer, size: number, after: Promise<unknown>) {
  await after;
  const res = await patientFetch(new URL('./damage.webp', import.meta.url).href);
  if (!res.ok) throw new Error(`damage sheets: ${res.status}`);
  const file = await res.blob(), gpu = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
  let blocks = r.hasFeature(gpu ? 'texture-compression-bc' : 'texture-compression-s3tc');
  let levels = blocks ? await unpack(file, size, true) : null;
  if (!levels) { blocks = false; levels = (await unpack(file, size / 2, false)) ?? (await unpackSheets(file, size / 2, false)); }
  const old = tex, t = sheet(levels, blocks);
  writer(r, t);
  tex = t; node.value = t;
  old.dispose();
}

export function loadSheets(ctx: Pick<Ctx, 'config' | 'renderer'>) {
  if (typeof document === 'undefined' || typeof OffscreenCanvas === 'undefined') return Promise.resolve();
  const q = ctx.config.quality;
  return (loading ??= load(ctx.renderer, q === 'low' ? FULL / 4 : q === 'medium' ? FULL / 2 : FULL, startupFor(ctx).done).catch((e) => console.warn('[vehicles]', e)));
}
