import { decodeLate, inTurn, type LateImage } from '../../core/late-image.ts';
import { compress, cutout, type Codec, type Mip } from './blocks.ts';
import { chainOf } from './slim/texpath-chain.ts';
import { overFrame } from './slim/texpath-frame.ts';

interface Job { id: number; image?: ImageBitmap; late?: LateImage; to?: [number, number]; codec: Codec; srgb: boolean; cut: number; skip: number }

const ctx = self as unknown as Worker;
const answer = (id: number, mips: Mip[] | null) => ctx.postMessage({ id, mips }, (mips ?? []).map((m) => m.data.buffer as ArrayBuffer));

function drawn({ id, late, codec, srgb, cut, skip }: Job, image: ImageBitmap) {
  try {
    const { width: w, height: h } = image;
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
    g.drawImage(image, 0, 0);
    if (late) image.close();
    const px = g.getImageData(0, 0, w, h).data;
    answer(id, cut > 0 ? cutout(px, w, h, cut, codec === 'bc3', skip) : compress(px, w, h, codec, srgb));
  } catch (err) { ctx.postMessage({ id, err: String(err) }); }
}

const turn = inTurn(
  ({ image, late, to }: Job) => (late ? decodeLate(late, to?.[0], to?.[1]) : image!),
  (job, image) => {
    if (!image) { ctx.postMessage({ id: job.id }); return; }
    const { codec, srgb } = job;
    if (job.cut > 0 || (codec !== 'bc1' && codec !== 'bc4' && codec !== 'bc5')) return drawn(job, image);
    return overFrame(image, (rows) => chainOf(rows, codec, srgb)).then((mips) => {
      if (mips === undefined) return drawn(job, image);
      if (job.late) image.close();
      answer(job.id, mips);
    });
  },
);
ctx.onmessage = (e: MessageEvent<Job>) => turn(e.data);
