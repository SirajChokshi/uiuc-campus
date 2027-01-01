import type { Assets } from './assets.ts';
import { within } from './together.ts';

type Source = Pick<Assets, 'fetch'>;
const early = new WeakMap<object, Map<string, Promise<Response>>>();

export function fetchAhead(assets: Source, paths: Iterable<string>): () => void {
  let m = early.get(assets);
  if (!m) early.set(assets, (m = new Map()));
  const mine: string[] = [];
  for (const p of new Set(paths)) {
    if (!p || m.has(p)) continue;
    const r = assets.fetch(p);
    r.catch(() => {});
    m.set(p, r); mine.push(p);
  }
  return () => { for (const p of mine) m.delete(p); };
}

export function fetchEarly(assets: Source, path: string): Promise<Response> {
  const m = early.get(assets), r = m?.get(path);
  if (!r) return assets.fetch(path);
  m!.delete(path);
  return r.catch(() => assets.fetch(path));
}

const ROUND = 6 << 20;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Store { size(path: string): number; ordered?(paths: string[]): string[]; readonly crowded: boolean; stash(paths: string[]): Promise<boolean> }

export async function stashModel(assets: Source, store: Store, path: string, extra: string[], resolve: (model: string, uri: string) => string, go: () => boolean) {
  const room = async () => { while (store.crowded && go()) await sleep(500); return go(); };
  if (!(await room())) return false;
  let files = [path, ...extra];
  if (/\.gltf$/i.test(path)) files = await within(path, async (at) => {
    const g = await (await assets.fetch(at)).json() as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
    return [...(g.buffers ?? []), ...(g.images ?? [])].flatMap((d) => (d.uri && !d.uri.startsWith('data:') ? [resolve(at, d.uri)] : [])).concat(extra);
  });
  files = [...new Set(files)];
  files = store.ordered?.(files) ?? files;
  for (let i = 0; i < files.length;) {
    if (!(await room())) return false;
    const round: string[] = [];
    for (let n = 0; i < files.length && n < ROUND; i++) { round.push(files[i]); n += store.size(files[i]); }
    if (!(await store.stash(round))) return false;
  }
  return true;
}
