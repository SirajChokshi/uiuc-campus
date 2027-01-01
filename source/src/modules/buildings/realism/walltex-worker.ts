import { sharpenJob, type SharpJob } from './walltex-decode.ts';

self.onmessage = async (e: MessageEvent<SharpJob>) => {
  const post = (r: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(r, t);
  try {
    const px = await sharpenJob(e.data);
    post({ px }, px ? [px.buffer as ArrayBuffer] : []);
  } catch (err) { post({ err: String(err) }); }
};
