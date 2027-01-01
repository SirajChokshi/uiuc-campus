import { encodeBlocks } from './blocks-encode.ts';
import { run, useEncoder, type Job } from './jobs.ts';

useEncoder(encodeBlocks);

const scope = self as unknown as Worker;
scope.onmessage = async (e: MessageEvent<{ id: number; job: Job }>) => {
  try {
    const [r, move] = await run(e.data.job);
    scope.postMessage({ id: e.data.id, r }, move);
  } catch (err) { scope.postMessage({ id: e.data.id, err: String(err) }); }
};
