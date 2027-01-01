import { finish, type Done, type Job } from './pixels.ts';

self.onmessage = (e: MessageEvent<Job>) => {
  const j = e.data;
  let out: Done = { id: j.id, levels: null, blocks: false, stat: [] };
  try {
    const g = new OffscreenCanvas(j.size, j.size).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(j.image, 0, 0, j.size, j.size);
    const d = g.getImageData(0, 0, j.size, j.size).data;
    out = finish(j, new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
  } catch {   } finally { j.image.close(); }
  (self as unknown as Worker).postMessage(out, (out.levels ?? []).map((l) => l.data.buffer as ArrayBuffer));
};
