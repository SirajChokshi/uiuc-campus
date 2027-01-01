import { drawAtlas, drawMulch } from './atlas.ts';
import { bakeOne, type BakePart, type Baked } from './impostor.ts';
import { bleed, mips, prepare, sizeFor, type Mip, type Pixels, type Recipe } from './pixels.ts';
import { coverOf, occlusionOf, packRelief, type Cover, type Relief } from './realism/sctrees-pixels.ts';

export type Job =
  | { type: 'image'; buf: ArrayBuffer; recipe: Recipe; pack?: boolean;   cover?: boolean }
  | { type: 'relief'; recipe: Relief; bump?: ArrayBuffer; ao?: ArrayBuffer; rough?: ArrayBuffer; pack?: boolean }
  | { type: 'atlas'; size: number; whole: boolean }
  | { type: 'impostor'; parts: BakePart[]; tile: number };
export interface Picture { id?: string; levels: Mip[];
  blocks?: Mip[];
  open?: Pixels;
  cover?: Cover }

let encoder: ((l: Mip[], srgb: boolean) => Mip[] | undefined) | undefined;
export const useEncoder = (e: typeof encoder) => { encoder = e; };
export type Result<J extends Job> = J extends { type: 'impostor' } ? Baked : J extends { type: 'image' | 'relief' } ? Picture : Mip[];

async function digest(buf: ArrayBuffer) {
  const d = globalThis.crypto?.subtle ? await crypto.subtle.digest('SHA-1', buf) : null;
  return d ? Array.from(new Uint32Array(d)).join('.') : undefined;
}

async function decode(buf: ArrayBuffer, max: number) {
  const img = await createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none' });
  const w = sizeFor(img.width, max), h = sizeFor(img.height, max);
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  img.close();
  return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}

export async function run(job: Job): Promise<[Mip[] | Baked | Picture, Transferable[]]> {
  const levels = (l: Mip[]): [Mip[], Transferable[]] => [l, l.map((m) => m.data.buffer as ArrayBuffer)];
  switch (job.type) {
    case 'image': {
      const [id, px] = await Promise.all([digest(job.buf), decode(job.buf, job.recipe.max)]);
      const [l, move] = levels(prepare(px, job.recipe));
      const blocks = job.pack ? encoder?.(l, true) : undefined;
      if (!blocks) return [{ id, levels: l }, move];
      const sent = [move[0], ...levels(blocks)[1]];
      if (!job.cover) return [{ id, levels: [l[0]], blocks }, sent];
      const cover = coverOf({ w: l[0].width, h: l[0].height, data: l[0].data });
      return [{ id, levels: [l[0]], blocks, cover }, [...sent, cover.bits.buffer as ArrayBuffer]];
    }
    case 'relief': {
      const get = (s?: ArrayBuffer) => (s ? decode(s, job.recipe.max) : undefined);
      const same = job.rough && job.rough === job.ao, [b, a, r] = await Promise.all([get(job.bump), get(job.ao), same ? undefined : get(job.rough)]);
      const [l, move] = levels(packRelief(job.recipe, b, a, same ? a : r));
      const blocks = job.pack ? encoder?.(l, false) : undefined;
      if (!blocks) return [{ levels: l }, move];
      const open = job.ao ? occlusionOf(l[0]) : undefined;
      return [{ levels: [], blocks, open }, [...levels(blocks)[1], ...(open ? [open.data.buffer as ArrayBuffer] : [])]];
    }
    case 'atlas': {
      if (!job.whole) return levels(mips(drawMulch(job.size), job.size, false));
      const p = drawAtlas(job.size);
      bleed(p, job.size);
      return levels(mips(p, job.size));
    }
    case 'impostor': {
      const b = bakeOne(job.parts, job.tile), bufs = new Set(levels(b.albedo)[1]);
      bufs.add(b.normal.buffer as ArrayBuffer);
      return [b, [...bufs]];
    }
    default: { const never: never = job; throw new Error(`unknown job ${never}`); }
  }
}
