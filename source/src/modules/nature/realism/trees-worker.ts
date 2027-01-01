import { runTreeJob, type TreeJob } from './trees-jobs.ts';

const scope = self as unknown as Worker;
scope.onmessage = async (e: MessageEvent<TreeJob>) => {
  try {
    const [r, move] = await runTreeJob(e.data);
    scope.postMessage({ r }, move);
  } catch (err) { scope.postMessage({ err: String(err) }); }
};
