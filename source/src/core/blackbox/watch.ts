
const DB = 'commons-campus-blackbox', NOTES = 'hung';
export interface Note { session: string; ms: number; at: number }

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(NOTES, { keyPath: 'session' });
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => no(r.error);
  });
}

let db: Promise<IDBDatabase> | null = null;
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await (db ??= open());
  return new Promise((ok, no) => {
    const tx = d.transaction(NOTES, mode), r = f(tx.objectStore(NOTES));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

export const note = (n: Note) => run('readwrite', (s) => s.put(n)).then(() => {}, () => {});
export const forget = (session: string) => run('readwrite', (s) => s.delete(session)).then(() => {}, () => {});
export const notes = () => run<Note[]>('readonly', (s) => s.getAll()).catch((): Note[] => []);
