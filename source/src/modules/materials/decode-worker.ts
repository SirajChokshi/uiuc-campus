import { decodeSet, type DecodeJob } from './decode.ts';
import { finish, type Job } from './finish.ts';

self.onmessage = async (e: MessageEvent<{ id: number; job: DecodeJob | Job }>) => {
  const { id, job } = e.data, post = (r: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(r, t);
  try {
    const b = 'blobs' in job ? await decodeSet(job) : finish(job).baked;
    post({ id, b }, [b.albedo.buffer, b.normal.buffer, b.orm.buffer] as ArrayBuffer[]);
  } catch (err) { post({ id, err: String(err) }); }
};
