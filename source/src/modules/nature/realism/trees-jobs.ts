import { mips, type Mip, type Pixels } from '../pixels.ts';
import { growTree, type Grown, type GrowJob } from './trees-grow.ts';
import { calmSprays, fetchSprays, overlaySprays } from '../exterior/treeleaf-atlas.ts';

export interface AtlasJob {
  width: number;
  files: Record<string, ArrayBuffer>;
}
export interface AtlasPixels { color: Mip[]; detail: Mip[]; bark: Mip[]; barkNormal: Mip[] }
export type TreeJob = { type: 'atlas'; job: AtlasJob } | { type: 'grow'; job: GrowJob };

async function decode(buf: ArrayBuffer, w: number, h: number): Promise<Pixels> {
  const img = await createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  img.close();
  return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}

async function atlas({ width: W, files: f }: AtlasJob): Promise<AtlasPixels> {
  const H = W / 2, D = W / 2, B = Math.max(512, W / 2);
  const [color, mask, detail, bark, barkNormal, sprays] = await Promise.all([
    decode(f.leaf_color, W, H), decode(f.leaf_mask, W, H), decode(f.leaf_detail, D, D / 2), decode(f.bark_color, B, B / 2), decode(f.bark_normal, B, B / 2), fetchSprays(),
  ]);
  const T = W / 8;
  for (let i = 0; i < color.data.length; i += 4) color.data[i + 3] = mask.data[i];
  for (const p of [detail, bark, barkNormal]) for (let i = 3; i < p.data.length; i += 4) p.data[i] = 255;
  await overlaySprays(sprays, color, detail);
  const leaves = mips(color, T, true, 3);
  calmSprays(leaves);
  return {
    color: leaves,
    detail: mips(detail, T / 2, false),
    bark: mips(bark, B / 4, false), barkNormal: mips(barkNormal, B / 4, false),
  };
}

export async function runTreeJob(j: TreeJob): Promise<[AtlasPixels | Grown, ArrayBuffer[]]> {
  const bufs = new Set<ArrayBuffer>();
  if (j.type === 'atlas') {
    const a = await atlas(j.job);
    for (const l of Object.values(a) as Mip[][]) for (const m of l) bufs.add(m.data.buffer as ArrayBuffer);
    return [a, [...bufs]];
  }
  const g = growTree(j.job);
  for (const l of g.lods) for (const m of l) for (const a of Object.values(m)) bufs.add((a as Float32Array).buffer as ArrayBuffer);
  return [g, [...bufs]];
}
