import type { Photo } from '../phone-os/api.ts';

export type Size = 'thumb' | 'full';
export interface Entry { meta: Photo; bytes: number }
export interface Body { full: Blob; thumb: Blob }

export interface Shelf {
  list(): Promise<Entry[]>;
  read(id: string, size: Size): Promise<Blob | undefined>;
  put(e: Entry, body: Body, gone: readonly string[]): Promise<void>;
  mark(e: Entry): Promise<void>;
  drop(ids: readonly string[]): Promise<void>;
  close(): void;
}

export const isQuota = (e: unknown) => {
  const x = e as { name?: string; code?: number; message?: string } | null;
  return !!x && (x.name === 'QuotaExceededError' || x.name === 'NS_ERROR_DOM_QUOTA_REACHED' || x.code === 22 || /quota/i.test(x.message ?? ''));
};

const DB = 'campus-phone-photos', VERSION = 2, META = 'meta', OLD = 'photos', ALL = [META, 'full', 'thumb'];

interface Bytes { type: string; data: ArrayBuffer }
const toBytes = async (b: Blob): Promise<Bytes> => ({ type: b.type, data: await b.arrayBuffer() });
const toBlob = (v: Bytes | Blob | undefined) => (!v ? undefined : v instanceof Blob ? v : v.data ? new Blob([v.data], { type: v.type }) : undefined);
const sizeOf = (v: Bytes | Blob | undefined) => (!v ? 0 : v instanceof Blob ? v.size : v.data?.byteLength ?? 0);

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const ended = (t: IDBTransaction) => new Promise<void>((ok, no) => {
  let why: unknown;
  t.oncomplete = () => ok();
  t.onerror = (e) => { why ??= (e.target as IDBRequest | null)?.error; };
  t.onabort = () => no(t.error ?? why ?? new Error('transaction aborted'));
});

function upgrade(t: IDBTransaction, db: IDBDatabase) {
  if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'meta.id' });
  for (const s of ['full', 'thumb']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
  if (!db.objectStoreNames.contains(OLD)) return;
  const meta = t.objectStore(META), full = t.objectStore('full'), thumb = t.objectStore('thumb');
  const cur = t.objectStore(OLD).openCursor();
  cur.onsuccess = () => {
    const c = cur.result;
    if (!c) { db.deleteObjectStore(OLD); return; }
    const v = c.value as { meta?: Photo; full?: Blob; thumb?: Blob } | undefined;
    if (v?.meta?.id && v.full) {
      const th = v.thumb ?? v.full;
      meta.put({ meta: v.meta, bytes: sizeOf(v.full) + sizeOf(th) });
      full.put(v.full, v.meta.id); thumb.put(th, v.meta.id);
    }
    c.continue();
  };
}

function connect(f: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = f.open(DB, VERSION);
    let gaveUp = false;
    r.onupgradeneeded = () => upgrade(r.transaction!, r.result);
    r.onsuccess = () => { if (gaveUp) r.result.close(); else ok(r.result); };
    r.onerror = () => no(r.error);
    r.onblocked = () => { gaveUp = true; no(new Error('photo store blocked by another tab')); };
  });
}

export async function openShelf(factory?: IDBFactory): Promise<Shelf> {
  const f = factory ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!f) throw new Error('no IndexedDB');
  let db: IDBDatabase | null = null, closed = false;
  const attach = async () => {
    const d = await connect(f);
    if (closed) { d.close(); throw new Error('photo store closed'); }
    d.onversionchange = () => { d.close(); closed = true; db = null; };
    d.onclose = () => { if (db === d) db = null; };
    db = d;
    return d;
  };
  await attach();

  const run = async <T>(stores: string | string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => (() => T) | void): Promise<T> => {
    if (closed) throw new Error('photo store closed');
    let t: IDBTransaction;
    try { t = (db ?? await attach()).transaction(stores, mode); }
    catch (e) {
      if ((e as Error)?.name !== 'InvalidStateError' || closed) throw e;
      t = (await attach()).transaction(stores, mode);
    }
    const over = ended(t);
    let out: (() => T) | void;
    try { out = fn(t); } catch (e) { over.catch(() => {}); try { t.abort(); } catch {   } throw e; }
    await over;
    return (out ? out() : undefined) as T;
  };
  const wipe = (t: IDBTransaction, ids: readonly string[]) => { for (const id of ids) for (const s of ALL) t.objectStore(s).delete(id); };

  return {
    list: () => run(META, 'readonly', (t) => { const r = t.objectStore(META).getAll(); return () => r.result as Entry[]; }),
    read: (id, size) => run(size, 'readonly', (t) => { const r = t.objectStore(size).get(id); return () => toBlob(r.result); }),
    async put(e, body, gone) {
      const [full, thumb] = await Promise.all([toBytes(body.full), toBytes(body.thumb)]);
      await run(ALL, 'readwrite', (t) => {
        wipe(t, gone);
        t.objectStore(META).put(e);
        t.objectStore('full').put(full, e.meta.id);
        t.objectStore('thumb').put(thumb, e.meta.id);
      });
    },
    mark: (e) => run(META, 'readwrite', (t) => {
      const s = t.objectStore(META), r = s.getKey(e.meta.id);
      r.onsuccess = () => { if (r.result !== undefined) s.put(e); };
    }),
    drop: (ids) => (ids.length ? run(ALL, 'readwrite', (t) => wipe(t, ids)) : Promise.resolve()),
    close() { closed = true; db?.close(); db = null; },
  };
}
