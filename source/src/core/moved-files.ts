

import { blockPath, indexPath, type SetIndex } from './prebuilt/format.ts';

export const MOVED_TAG = 'gc-moved';

interface Library {
  has(path: string): boolean;
  read(path: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  part?(path: string, at: number, len: number, sum: string, signal?: AbortSignal, id?: string): Promise<ArrayBuffer>;
}

export function movedList(text: string) {
  const out = new Map<string, string>();
  for (const pair of text.split(',')) {
    const [path, id] = pair.split('=');
    if (path && id) out.set(path, blockPath(id));
  }
  return out;
}

export function movedFetch(inner: typeof fetch, base: string, list: Map<string, string>, library: Promise<Library | null>, early = new Map<string, Promise<ArrayBuffer>>()): typeof fetch {
  const root = new URL(base, location.href), at = new Map<string, string>();
  for (const [path, file] of list) at.set(new URL(path, root).pathname, file);
  return async (input, init) => {
    let file: string | undefined;
    if (!init?.method || init.method.toUpperCase() === 'GET') {
      try {
        const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
        if (u.origin === root.origin) file = at.get(u.pathname);
      } catch {   }
    }
    if (!file) return inner(input, init);
    const lib = await library;
    if (!lib?.has(file)) return new Response(null, { status: 404 });
    const ahead = early.get(file);
    early.delete(file);
    try {
      const body = (ahead && (await ahead.catch(() => null))) || (await lib.read(file, init?.signal ?? undefined));
      return new Response(body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.byteLength) } });
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      throw new TypeError(`Failed to fetch ${file}: ${(e as Error)?.message ?? e}`);
    }
  };
}

export const DIRS_TAG = 'gc-moved-dirs';

export function movedDirs(text: string) {
  const out: { dir: string; set: string; rev: string }[] = [];
  for (const pair of text.split(',')) {
    const [dir, to = ''] = pair.split('='), [set, rev] = to.split('@');
    if (dir && set && rev) out.push({ dir, set, rev });
  }
  return out;
}

async function inflate(b: ArrayBuffer) {
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}

export function dirsFetch(inner: typeof fetch, base: string, dirs: ReturnType<typeof movedDirs>, library: Promise<Library | null>): typeof fetch {
  const root = new URL(base, location.href);
  const all = dirs.map((d) => {
    let index: Promise<SetIndex> | undefined;
    const open = (lib: Library) => (index ??= lib.read(indexPath(d.set)).then((b) => {
      const idx = JSON.parse(new TextDecoder().decode(b)) as SetIndex;
      if (idx.v !== 1 || idx.rev !== d.rev) throw new Error(`${d.dir} belongs to another release`);
      return idx;
    }).catch((e) => { index = undefined; throw e; }));
    return { prefix: new URL(`${d.dir}/`, root).pathname, open };
  });
  return async (input, init) => {
    let hit: (typeof all)[number] | undefined, name = '';
    if (!init?.method || init.method.toUpperCase() === 'GET') {
      try {
        const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
        if (u.origin === root.origin) hit = all.find((d) => u.pathname.startsWith(d.prefix));
        if (hit) name = decodeURIComponent(u.pathname.slice(hit.prefix.length));
      } catch { hit = undefined; }
    }
    if (!hit) return inner(input, init);
    const lib = await library;
    if (!lib?.part) return new Response(null, { status: 404 });
    try {
      const idx = await hit.open(lib);
      if (!Object.hasOwn(idx.cells, name)) return new Response(null, { status: 404 });
      const r = idx.cells[name], stored = await lib.part(blockPath(idx.blocks[r[0]]), r[1], r[2], r[5], init?.signal ?? undefined, r[9]);
      const body = r[4] === 'd' ? await inflate(stored) : stored;
      if (body.byteLength !== r[3]) throw new Error('wrong size');
      return new Response(body, { headers: { 'content-type': 'application/json', 'content-length': String(body.byteLength) } });
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      throw new TypeError(`Failed to fetch ${name}: ${(e as Error)?.message ?? e}`);
    }
  };
}

const EARLY_MS = 60000;
let give: ((lib: Library | null) => void) | undefined;
let listed: Map<string, string> | undefined;
const early = new Map<string, Promise<ArrayBuffer>>();

export function withMoved(inner: typeof fetch, base: string): typeof fetch {
  const tag = (n: string) => (typeof document === 'undefined' ? '' : document.querySelector?.<HTMLMetaElement>(`meta[name="${n}"]`)?.content) || '';
  const text = tag(MOVED_TAG), dirs = movedDirs(tag(DIRS_TAG));
  if (!text && !dirs.length) return inner;
  listed = movedList(text);
  const library = new Promise<Library | null>((ok) => (give = ok));
  if (new URLSearchParams(location.search).has('noassets')) serveMoved(null, '');
  return movedFetch(dirs.length ? dirsFetch(inner, base, dirs, library) : inner, base, listed, library, early);
}

export function serveMoved(lib: Library | null, quality: string) {
  if (!give || !listed) return;
  if (lib) {
    for (const [path, file] of listed) if (path.endsWith(`-${quality}.bin`) && lib.has(file)) {
      const p = lib.read(file);
      p.catch(() => {});
      early.set(file, p);
    }
    setTimeout(() => early.clear(), EARLY_MS);
  }
  give(lib);
  give = undefined;
}
