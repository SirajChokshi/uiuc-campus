import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { lead, type Files, type Hand, type Lead } from '../../../core/hillclimb/load/mats-line.ts';
import { loadAuthored } from '../authored.ts';
import { buffers, finish, glaze, type Job } from '../finish.ts';

export interface SetJob { entry: AssetEntry; size: number; job: Omit<Job, 'baked'>; glass?: boolean }
type Work = { id: number; job: SetJob; files: Files };
export type Order = { lead: Lead<SetJob> } | { join: MessagePort } | { help: MessagePort };

const scope = self as unknown as Worker;

try { new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })?.fillRect(0, 0, 1, 1); } catch {   }
scope.postMessage({ up: true });

async function work({ id, job: { entry, size, job, glass }, files }: Work) {
  const have = new Map(files);
  let whole = true;
  try {
    const assets = { fetch: async (p: string) => { const b = have.get(p); if (!b) whole = false; return b ? new Response(b) : new Response(null, { status: 404 }); } } as unknown as Assets;
    const baked = await loadAuthored(assets, entry, size);
    if (!baked || !whole) throw new Error('incomplete');
    if (glass) glaze(baked);
    const f = finish({ ...job, baked });
    scope.postMessage({ id, f, tile: baked.tile }, buffers(f.baked));
  } catch { scope.postMessage({ id, f: null }); }
}

let join: (h: Hand<SetJob>) => void;
scope.onmessage = ({ data }: MessageEvent<Order>) => {
  if ('help' in data) { const p = data.help; p.onmessage = (e: MessageEvent<Work>) => void work(e.data).then(() => p.postMessage(0)); return; }
  if ('join' in data) { const p = data.join; join((id, job, files, free) => { p.onmessage = free; p.postMessage({ id, job, files }, files.map((f) => f[1])); }); return; }
  const own: Hand<SetJob> = (id, job, files, free) => void work({ id, job, files }).then(free);
  join = lead(data.lead, [], { landed: (run, buf) => scope.postMessage({ run, buf }, buf ? [buf] : []), failed: (id) => scope.postMessage({ id, f: null }) }, own);
};
