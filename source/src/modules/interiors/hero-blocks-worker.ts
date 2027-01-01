import type { Mip } from '../../core/bc7.ts';
import { encodeFast } from '../../core/blocks-fast.ts';
import { readFirst } from '../../core/hillclimb/walkin-encode-read.ts';
import { encodePicture, type PictureJob } from '../../core/blocks-pixels.ts';
import { takeLent } from './hillclimb/walkin-first-lend.ts';
import { decodeLate, type LateImage } from '../../core/late-image.ts';

const answer = (out: Mip[] | null) => (self as unknown as Worker).postMessage(out, out ? out.map((m) => m.data.buffer as ArrayBuffer) : []);

function encode(job: PictureJob) {
  let out: Mip[] | null;
  try { out = encodePicture(job, encodeFast); } catch { out = null; }
  answer(out);
}

self.onmessage = takeLent((e: MessageEvent<PictureJob & { file?: LateImage }>) => {
  const { file, ...job } = e.data;
  if (file) void decodeLate(file).then((picture) => encode({ ...job, picture }), () => answer(null));
  else encode(e.data);
});
readFirst(self as unknown as Worker);
