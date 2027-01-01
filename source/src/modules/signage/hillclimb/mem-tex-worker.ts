import { mend, type Mend } from './mem-tex-mend.ts';

self.onmessage = ({ data }: MessageEvent<Mend>) => {
  let db = 0;
  try { db = mend(data); } catch {   }
  (self as unknown as Worker).postMessage({ db, blocks: data.blocks }, [data.blocks.buffer as ArrayBuffer]);
};
