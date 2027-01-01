import { Forge, type Done, type Job } from './forge.ts';

const forge = new Forge();
self.onmessage = (e: MessageEvent<Job>) => {
  let d: Done = {};
  try { d = forge.run(e.data); } catch {   }
  (self as unknown as Worker).postMessage(d, (d.pcm?.ch ?? []).map((c) => c.buffer as ArrayBuffer));
};
