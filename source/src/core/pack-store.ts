

export const OLD_STORE = 'commons-campus-packs';
const UNLISTED = 'commons-campus-packs-unlisted';
const SHARD = 'commons-campus-packs.';
export const SHARDS = 16;

export const SWEEP = {
  after: 20000,
  group: 8,
  pause: 50,
  bytes: 4 << 20,
};

export function shardOf(key: string) {
  let h = 0x811c9dc5;
  for (let i = key.lastIndexOf('/') + 1; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) % SHARDS;
}

const sleep = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); (t as { unref?: () => void } | undefined)?.unref?.(); });

export class PackStore {
  private all: CacheStorage;
  private shards: Cache[];
  private old?: Cache;
  private fresh = new Set<string>();
  private aged = new Set<string>();
  private blind = false;
  private missed = new Set<string>();
  private moving = new Map<string, Promise<void>>();

  constructor(all: CacheStorage, shards: Cache[]) { this.all = all; this.shards = shards; }

  static async open(all: CacheStorage, keep: (store: Cache, key: string) => boolean | Promise<boolean>): Promise<{ store: PackStore; keys: string[] }> {
    const names = new Set(await all.keys());
    const store = new PackStore(all, await Promise.all(Array.from({ length: SHARDS }, (_, i) => all.open(SHARD + i))));
    const keys: string[] = [];
    const sift = async (c: Cache, list: readonly Request[], into: Set<string>) => {
      for (const k of list) {
        if (await keep(c, k.url)) { into.add(k.url); keys.push(k.url); } else c.delete(k).catch(() => {});
      }
    };
    await Promise.all(store.shards.map(async (c, i) => {
      if (!names.has(SHARD + i)) return;
      let list: readonly Request[];
      try { list = await c.keys(); } catch { await all.delete(SHARD + i); store.shards[i] = await all.open(SHARD + i); return; }
      await sift(c, list, store.fresh);
    }));
    if (names.has(OLD_STORE)) {
      const old = await all.open(OLD_STORE);
      let list: readonly Request[] | undefined;
      if (!names.has(UNLISTED)) try { list = await old.keys(); } catch { await all.open(UNLISTED); }
      if (!list) { store.old = old; store.blind = true; } else {
        const before = keys.length;
        await sift(old, list.filter((k) => !store.fresh.has(k.url)), store.aged);
        if (keys.length > before) store.old = old; else all.delete(OLD_STORE).catch(() => {});
      }
    } else if (names.has(UNLISTED)) all.delete(UNLISTED).catch(() => {});
    return { store, keys };
  }

  mayHold(key: string) { return this.blind && !this.missed.has(key) && !this.fresh.has(key); }
  get unlisted() { return this.blind; }

  async match(key: string): Promise<Response | undefined> {
    if (this.fresh.has(key)) return this.shards[shardOf(key)].match(key);
    if (this.aged.has(key)) return this.old?.match(key);
    if (!this.mayHold(key)) return this.shards[shardOf(key)].match(key);
    const r = await this.old!.match(key);
    if (!r) {
      if (this.moving.has(key)) await this.moving.get(key);
      if (this.fresh.has(key)) return this.shards[shardOf(key)].match(key);
      this.missed.add(key);
    }
    return r;
  }

  async put(key: string, r: Response) {
    await this.shards[shardOf(key)].put(key, r);
    this.fresh.add(key);
    if (this.aged.delete(key)) this.old?.delete(key).catch(() => {});
  }

  async delete(key: string) {
    if (this.aged.delete(key)) return (await this.old?.delete(key)) ?? false;
    this.fresh.delete(key);
    return this.shards[shardOf(key)].delete(key);
  }

  async sweep(live: Iterable<string>, found: (key: string) => void, busy: () => boolean = () => false) {
    if (!this.blind) return;
    await sleep(SWEEP.after);
    const old = this.old!, todo = [...live];
    try {
      for (let i = 0; i < todo.length;) {
        while (busy()) await sleep(Math.max(SWEEP.pause, 500));
        let bytes = 0;
        const group: string[] = [];
        while (i < todo.length && group.length < SWEEP.group) { const k = todo[i++]; if (this.mayHold(k)) group.push(k); }
        await Promise.all(group.map(async (k) => {
          const job = (async () => {
            const r = await old.match(k);
            if (!r) { this.missed.add(k); return; }
            const body = await r.arrayBuffer();
            bytes += body.byteLength;
            if (!this.fresh.has(k)) await this.put(k, new Response(body, { headers: r.headers }));
            found(k);
            await old.delete(k);
          })();
          this.moving.set(k, job.catch(() => {}));
          try { await job; } finally { this.moving.delete(k); }
        }));
        if (bytes) await sleep(SWEEP.pause * Math.max(1, bytes / SWEEP.bytes));
      }
    } catch (e) {
      if ((e as Error)?.name !== 'QuotaExceededError') return;
    }
    this.blind = false; this.old = undefined; this.missed.clear();
    await this.all.delete(OLD_STORE).catch(() => {});
    await this.all.delete(UNLISTED).catch(() => {});
  }
}
