import * as THREE from 'three/webgpu';
import type { MaterialLookup } from '../materials/api.ts';
import { keepUnits } from './realism/fvl/site-masonry/units.ts';
import { packLayers, type NoiseTile, type Pool } from './realism/pack.ts';
import { planBlocks } from './slim/blocks.ts';
import { noteJob, noteSource, wrapped } from './realism/walltex-layers.ts';
import { keepRhythms, type Rhythms } from './hillclimb/mem-bheap-rhythm.ts';
import { LAYERS, NOISE, bakeTexels, recipe, type LayerJob, type Source, type Texels, type TextureJob } from './texels.ts';

function source(t: THREE.Texture | null, n: number): Source | null {
  const img = t?.image as { data?: Uint8Array; width: number; height: number } | undefined;
  if (!t || !img?.width || !img.height) return null;
  if (img.data) return img.data.length < img.width * img.height * 4 ? null : { data: img.data, width: img.width, height: img.height, flipY: t.flipY };
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = n;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    if (t.flipY) { g.translate(0, n); g.scale(1, -1); }
    g.drawImage(img as unknown as CanvasImageSource, 0, 0, n, n);
    return { data: g.getImageData(0, 0, n, n).data, width: n, height: n, flipY: false };
  } catch { return null; }
}

function arrayTex(data: Uint8Array, N: number, aniso: number, layers: number) {
  const t = new THREE.DataArrayTexture(data, N, N, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export interface ScopedLayer { s: number; asset: string; lib: MaterialLookup; like: number; rough: number }

export function planTextures(N: number, lib?: MaterialLookup, used: Set<number> = new Set(), scoped: ScopedLayer[] = []): TextureJob {
  const own = new Map(scoped.map((x) => [x.s, x]));
  const count = Math.max(LAYERS.length, ...scoped.map((x) => x.s + 1), ...[...used].map((s) => s + 1));
  const layers: LayerJob[] = [];
  for (let s = 0; s < count; s++) {
    const r = recipe(s), sc = own.get(s);
    if (!(s < LAYERS.length ? !r.extra || used.has(s) : sc)) continue;
    const [tile, rough] = LAYERS[s] ?? [LAYERS[sc!.like][0], sc!.rough];
    const job: LayerJob = sc && !r.extra ? { s, tile, rough, like: sc.like, floor: 0.6, hue: 1 } : { s, tile, rough, like: r.like, floor: r.floor, hue: r.hue };
    layers.push(job);
    const from = sc?.lib ?? lib, want = sc?.asset ?? r.key, need = sc?.asset ?? r.need;
    if (!want || !from?.info || (need && from.info(want).asset !== need)) continue;
    const mat = from.get(want);
    if (!((mat.map?.image as { width?: number } | undefined)?.width! > 4)) continue;
    const map = source(mat.map, N);
    if (!map) continue;
    const info = from.info(want);
    noteSource(map, info.asset);
    job.from = { map, normal: source(mat.normalMap, N), orm: source(mat.roughnessMap, N), roughness: info.roughness, metalness: info.metalness, tile: [info.tileSize[0], info.tileSize[1]] };
  }
  noteJob(layers, scoped);
  return { N, count, layers };
}

export function bakeLater(job: TextureJob, rhythms = false): Promise<Texels> {
  return new Promise<Texels>((done, fail) => {
    let w: Worker | undefined;
    const here = () => { w?.terminate(); try { done(bakeTexels(job)); } catch (err) { fail(err); } };
    try {
      w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Texels & { rhythms?: Rhythms }>) => { w!.terminate(); const r = e.data.rhythms; delete e.data.rhythms; keepRhythms(e.data, r); done(e.data); };
      w.onerror = (e) => { e.preventDefault?.(); here(); };
      w.onmessageerror = here;
      w.postMessage(rhythms ? { ...job, rhythms } : job);
    } catch { here(); }
  });
}

export type Textures = ReturnType<typeof wrapTexels>;

export function wrapTexels(t: Texels, aniso: number, guest?: NoiseTile, pool?: Pool) {
  const tiles = [{ data: t.noise, n: NOISE }, ...(guest ? [guest] : [])];
  const { surfaces, detail, shift, noise } = planBlocks(packLayers(t, tiles, (d, l) => arrayTex(d, t.N, aniso, l)), t.N, tiles);
  return keepUnits(t, wrapped(t, { surfaces, detail, shift, noise, info: { data: t.table, count: t.table.length / 4, rows: 1 } }, pool));
}
