import type { Repack } from './repack.ts';

type Resolve = (model: string, uri: string) => string;
let current: Repack | undefined, resolve: Resolve;
export function serveTogether(r: Repack, to: Resolve) { current = r; resolve = to; }

type Read = (path: string) => Promise<ArrayBuffer>;

export function together<T>(path: string, read: Read, load: (at: string, read: Read) => Promise<T>): Promise<T> {
  const r = current;
  if (!r?.slotted) return load(path, read);
  return r.model(path, async (at, uses) => {
    const held = new Map<string, ArrayBuffer>([[at, await read(at)]]);
    if (/\.gltf$/i.test(at)) {
      const g = JSON.parse(new TextDecoder().decode(held.get(at))) as { buffers?: { uri?: string }[] };
      const deps = new Set((g.buffers ?? []).flatMap((b) => (b.uri && !b.uri.startsWith('data:') ? [resolve(at, b.uri)] : [])));
      await Promise.all([...deps].map(async (p) => { uses(p); held.set(p, await read(p)); }));
    }
    return load(at, (p) => { const b = held.get(p); if (b) return Promise.resolve(b.slice(0)); uses(p); return read(p); });
  });
}

export const passOn = (e: unknown) => !!current?.slotted && /: (404|410|pack replaced)$/.test((e as Error)?.message ?? '');

export function within<T>(path: string, load: (at: string, uses: (file: string) => void) => Promise<T>, drop?: (got: T) => void): Promise<T> {
  const r = current;
  if (!r?.slotted) return load(path, () => {});
  let last: { got: T } | undefined;
  const undo = () => { if (last) { drop?.(last.got); last = undefined; } };
  return r.model(path, async (at, uses) => {
    undo();
    const got = await load(at, uses);
    last = { got };
    return got;
  }).catch((e) => { undo(); throw e; });
}
