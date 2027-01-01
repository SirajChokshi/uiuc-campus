import type { Source } from '../texels.ts';
import { relay, type LayJob } from './mf-palette-lay.ts';
import { sharpen, type CoarseLayer, type FullMaps } from './walltex-fit.ts';

type Bytes = Uint8Array | Uint8ClampedArray;
export interface Relaid { lay: LayJob; metres: number; guide?: FullMaps }

export type SharpJob = { base: CoarseLayer; relaid?: Relaid } & ({ maps: FullMaps } | { n: number; color: Blob; normal?: Blob; ao?: Blob; directX?: boolean });

async function read(b: Blob | undefined, n: number): Promise<Uint8ClampedArray | null> {
  if (!b) return null;
  const img = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
  if (!g) { img.close(); throw new Error('no canvas'); }
  g.setTransform(1, 0, 0, -1, 0, n);
  g.drawImage(img, 0, 0);
  img.close();
  return g.getImageData(0, 0, n, n).data;
}

function relaid(maps: FullMaps, { lay, metres, guide }: Relaid): FullMaps | null {
  const from = ({ n, color, normal, ao }: FullMaps) => {
    const src = (data: Bytes | null): Source | null => (data && data.length === n * n * 4 ? { data, width: n, height: n, flipY: false } : null);
    return { map: src(color)!, normal: src(normal), orm: src(ao), roughness: 1, metalness: 0, tile: [metres, metres] as [number, number] };
  };
  const given = from(maps), out = relay(given, lay, { guide: guide && from(guide) });
  return out === given ? null : { n: maps.n, color: out.map.data, normal: out.normal!.data, ao: out.orm!.data };
}

export async function sharpenJob(j: SharpJob): Promise<Uint8Array | null> {
  if (j.relaid) { const laid = 'maps' in j ? relaid(j.maps, j.relaid) : null; return laid && sharpen(j.base, laid); }
  if ('maps' in j) return sharpen(j.base, j.maps);
  const [color, normal, ao] = await Promise.all([read(j.color, j.n), read(j.normal, j.n), read(j.ao, j.n >> 1)]);
  if (normal && j.directX) for (let i = 1; i < normal.length; i += 4) normal[i] = 255 - normal[i];
  return sharpen(j.base, { n: j.n, color: color!, normal, ao });
}
