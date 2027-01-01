

import { CacheGate, fromCache, SKIPPED } from './cache-guard.ts';
import { withMoved } from './moved-files.ts';

export type DataHashes = Record<string, Record<string, string>>;
declare const __DATA_HASHES__: DataHashes | null;

const STORE = 'commons-campus-data', CHARS = 16, MARK = 'datahash=';

export async function dataHash(b: ArrayBuffer) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', b), 0, 12);
  return btoa(String.fromCharCode(...d)).slice(0, CHARS);
}

export function cachedFetch(inner: typeof fetch, caches: CacheStorage, base: string, table: DataHashes): typeof fetch {
  const root = new URL(base, location.href);
  const live = new Map<string, { key: string; ok: string[] }>();
  for (const [dir, files] of Object.entries(table)) for (const [name, h] of Object.entries(files)) {
    const url = new URL([...dir.split('/'), name].map(encodeURIComponent).join('/'), root);
    live.set(url.pathname, { key: `${url.href}?${MARK}${encodeURIComponent(h)}`, ok: h.split(',') });
  }
  const drop = () => { store = Promise.resolve(null); }, gate = new CacheGate();
  const prune = async (s: Cache | null) => {
    if (!s) return;
    const keys = new Set([...live.values()].map((v) => v.key));
    for (const k of await s.keys()) if (k.url.startsWith(root.href) && !keys.has(k.url)) void s.delete(k).catch(() => {});
  };
  let store: Promise<Cache | null> = fromCache(() => caches.open(STORE), null, undefined, (s) => { store = Promise.resolve(s); prune(s).catch(() => {}); });
  void store.then(prune).catch(() => {});

  const wrap = (body: ArrayBuffer, type: string | null) => new Response(body, { headers: type ? { 'content-type': type } : {} });
  return async (input, init) => {
    let hit: { key: string; ok: string[] } | undefined;
    if (typeof input === 'string' && !init) {
      try { const u = new URL(input, location.href); if (u.origin === root.origin && !u.search) hit = live.get(u.pathname); } catch {   }
    }
    const s = hit && (await store);
    if (!hit || !s || gate.resting) return inner(input, init);
    const kept = await gate.read(async () => {
      const r = await s.match(hit.key);
      if (!r) return null;
      const body = await r.arrayBuffer(), size = Number(r.headers.get('x-data-bytes'));
      return body.byteLength === size ? wrap(body, r.headers.get('content-type')) : null;
    });
    if (kept === SKIPPED) return inner(input, init);
    if (kept) return kept;
    const r = await inner(input, init);
    if (r.status !== 200) return r;
    const fresh = await r.arrayBuffer(), body = fresh.slice(0), type = r.headers.get('content-type'), { key, ok } = hit;
    void (async () => {
      if (!ok.includes(await dataHash(body))) return;
      const headers: Record<string, string> = { 'x-data-bytes': String(body.byteLength) };
      if (type) headers['content-type'] = type;
      await s.put(key, new Response(body, { headers }));
    })().catch(drop);
    return wrap(fresh, type);
  };
}

export function installDataCache() {
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__;
  const plain = window.fetch.bind(window), base = import.meta.env.BASE_URL;
  const cached = table && typeof caches !== 'undefined' && globalThis.crypto?.subtle ? cachedFetch(plain, caches, base, table) : plain;
  const get = withMoved(cached, base);
  if (get !== plain) window.fetch = get;
}
