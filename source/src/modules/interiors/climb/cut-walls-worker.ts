import { compact, type Job, type Soup } from './cut-walls-merge.ts';

const scope = self as unknown as Worker;
scope.onmessage = (e: MessageEvent<Job>) => {
  let out: Soup | null = null;
  try { out = compact(e.data); } catch { out = null; }
  scope.postMessage(out, out ? [out.t.buffer as ArrayBuffer, out.two.buffer as ArrayBuffer] : []);
};
