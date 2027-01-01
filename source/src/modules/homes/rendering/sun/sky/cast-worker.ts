import { castShade, type CastJob } from '../../../../render/features/homesun-sky/cast.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = ({ data }: MessageEvent<CastJob>) => {
  try {
    const done = castShade(data);
    ctx.postMessage({ done }, [done.shade.buffer as ArrayBuffer]);
  } catch (e) { ctx.postMessage({ err: String(e) }); }
};
