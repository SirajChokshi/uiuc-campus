import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { loadAuthored } from '../authored.ts';
import { buffers, finish, type Job } from '../finish.ts';

export interface LateJob { entry: AssetEntry; size: number; files: [string, ArrayBuffer][]; job: Omit<Job, 'baked'> }

self.onmessage = async (e: MessageEvent<LateJob>) => {
  const { entry, size, files, job } = e.data, have = new Map(files), post = self as unknown as Worker;
  try {
    const assets = { fetch: async (p: string) => (have.has(p) ? new Response(have.get(p)) : new Response(null, { status: 404 })) } as unknown as Assets;
    const baked = await loadAuthored(assets, entry, size);
    if (!baked) { post.postMessage(null); return; }
    const f = finish({ ...job, baked });
    post.postMessage(f, buffers(f.baked));
  } catch { post.postMessage(null); }
};
