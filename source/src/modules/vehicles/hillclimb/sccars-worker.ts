import { code, codecReady, type Answer, type Ask } from './sccars-code.ts';

const post = self as unknown as Worker;

self.onmessage = async (e: MessageEvent<Ask>) => {
  let a: Answer = null;
  try { if (await codecReady) a = code(e.data); } catch {   }
  post.postMessage(a, a ? [a.bytes.buffer as ArrayBuffer, a.back.buffer as ArrayBuffer] : []);
};
