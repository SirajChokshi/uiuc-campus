import type { AwayJob } from './decode-away.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = async ({ data: { id, blob, opts } }: MessageEvent<AwayJob>) => {
  try {
    const img = await createImageBitmap(blob, opts);
    ctx.postMessage({ id, img }, [img]);
  } catch { ctx.postMessage({ id }); }
};
