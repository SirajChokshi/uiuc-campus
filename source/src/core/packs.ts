import { CacheGate, fromCache, SKIPPED } from './cache-guard.ts';
import { decode } from './decode.ts';
import { offerShelf } from './seamless/tripready-stash.ts';
import { offerAhead } from './hillclimb/load/ldnet-ahead.ts';
import { busyGap, Carried } from './hillclimb/load/ldnet-carried.ts';
import { SharedLoad } from './net.ts';
import { Along } from './hillclimb/walkin-stall-carry.ts';
import { downloadAway, downloadFailed, downloadMark, downloadWorked } from './outage.ts';
import { along as host, type Along as Joined } from './pack-along.ts';
import { PackAuth, PageError } from './pack-auth.ts';
import { awayOf, awayRef, type AwayRef } from './pack-away.ts';
import { brokeOff, packEnds, retryAfter } from './pack-retry.ts';
import { Parts } from './pack-parts.ts';
import { PackStore } from './pack-store.ts';
import type { Repack } from './repack.ts';
import { measureFiles, noteArrived } from './progress.ts';
import { gapAt, TripGaps } from './seamless/tripgap.ts';
import { isPage as looksLikePage } from './pack-auth.ts';
import { checksum, MISMATCH, Slots } from './pack-slots.ts';
import { wantsEarly } from './image-stream.ts';
import { TRICKLE, trickle } from './trickle.ts';
import { serveTrips, type TripNet } from './seamless/tripload-net.ts';
import { serveSlim, type Slim } from './seamless/tripslim.ts';

export interface PackIndex {
  names: string[];
    index: Record<string, [number, number, number, string?]>;
  slots?: string[]; sums?: string[];
  away?: string[]; awayAt?: string;
}

type Job = { off: number; len: number; ok: (b: ArrayBuffer) => void; fail: (e: unknown) => void; read: Read };
type Read = { key: string; load: SharedLoad; stop: () => boolean; got?: () => number; given?: boolean; early?: boolean;   part?: string;   wide?: boolean; head?: boolean };
type Whole = { body: Promise<ArrayBuffer>; size: number; got: number };
const PART = 'cell-';
const GAP = 96 * 1024, KEEP_BYTES = 64 * 1024 * 1024;
const STREAMS = 12, BUSY_REQUESTS = 400, TIGHT_REQUESTS = 800, WIDE_GAP = 1024 * 1024, MAX_RUN = 8 * 1024 * 1024;

const CUTS = 60, SPARE_BYTES = 8 * 1024 * 1024;

export class Packs {
  private base: string;
  private idx: PackIndex;
  private queue = new Map<number, Job[]>();
  private queued = false;
  private reading = new Map<string, Promise<ArrayBuffer>>();
  private reads = new Map<string, Read>();
  private stashing = new Map<string, Promise<ArrayBuffer>>();
  private cuts = new Map<string, number>();
  private spare = new Map<string, ArrayBuffer>();
  private spareBytes = 0;
  private active = 0;
  private sent: number[] = [];
  private gaps = new TripGaps();
  private whole = new Map<number, Whole>();
  private ranged?: boolean;
  private probing?: Promise<unknown>;
  private root?: string;
  private store?: Promise<PackStore | null>;
  private shelf?: PackStore;
  private gate = new CacheGate();
  private kept = new Set<string>();
  private carried: Carried;
  private parts = new Parts();
  private along: Along;
  private joined?: Joined;
  private auth: PackAuth;
  private ends?: number[];
  private endsOf = 0;
  private slots?: Slots;
  private stale = new Map<string, number>();
  private trips: TripNet;
  private slim: Slim;

  constructor(base: string, idx: PackIndex) {
    this.base = base; this.idx = idx; this.carried = new Carried(idx.index); this.along = new Along((p, a, b) => this.carried.within(p, a, b), (p, o) => this.kept.has(this.key(p, o))); this.joined = host.make?.(idx.index); this.auth = new PackAuth();
    if (idx.slots) this.slots = new Slots(idx);
    if (idx.away !== undefined) this.followAway();
    measureFiles(this); offerShelf(this);
    offerAhead({ index: idx.index, carried: this.carried, url: (p) => new URL(this.url(p), location.href).href, busy: () => (this.ranged ? this.active + this.queue.size : null), seen: (p, o) => this.kept.has(this.key(p, o)) || !!this.shelf?.mayHold(this.key(p, o)), sent: () => this.sent.push(Date.now()), away: (p) => (this.auth.away ? awayRef(idx, p) : undefined) });
    if (typeof caches !== 'undefined' && typeof location !== 'undefined') {
      this.root = new URL(base, location.href).href;
      this.store = fromCache(() => this.openStore(), null, undefined, (s) => { this.store = Promise.resolve(s); });
    }
    this.slim = serveSlim(this, {
      index: idx.index, names: idx.names, sum: (p, o) => this.slots?.of(p, o), read: (p) => this.readOwn(p), moved: () => !!this.repack?.changedAny,
      part: (p, at, len, sum, id) => this.part(p, at, len, sum, undefined, id), cached: (p) => this.cached(p),
      held: (p, o, id) => { if (id) this.named.set(`${p}:${o}`, PART + id); return this.kept.size > 0 && this.kept.has(this.key(p, o)); },
    });
    this.trips = serveTrips(this, {
      index: idx.index, queue: this.queue, streams: STREAMS, resolve: resolveUri, pump: (more) => this.pump(more), read: (p) => this.read(p), cached: (p) => this.slim.cached(p) ?? this.cached(p), slim: this.slim,
      active: () => this.active, ranged: () => this.ranged === true && !this.probing, moved: () => !!this.repack?.changedAny,
    });
  }

  has(path: string) { return Object.hasOwn(this.idx.index, path); }
  stamp(path: string): string | undefined {
    if (this.repack?.changedAny || (this.repack && this.repack.at(path) !== path)) return undefined;
    if (!this.has(path)) return '';
    const [pack, off, len, codec] = this.idx.index[path], sum = this.slots?.checked(pack) ? this.slots.of(pack, off) : undefined;
    return sum ? `${sum}:${len}:${codec ?? ''}` : `${this.idx.names[pack]}:${off}:${len}${codec ? `:${codec}` : ''}`;
  }
  size(path: string) { return this.has(path) ? this.idx.index[path][2] : 0; }
  cached(path: string) {
    if (!this.has(path)) return false;
    const [pack, off] = this.idx.index[path];
    return this.whole.has(pack) || (this.kept.size > 0 && (this.kept.has(this.key(pack, off)) || this.kept.has(this.key(pack))));
  }
  ordered(paths: string[]) {
    const at = (p: string) => (this.has(p) ? this.idx.index[p] : [Infinity, 0]);
    return [...paths].sort((a, b) => { const A = at(a), B = at(b); return A[0] === B[0] ? A[1] - B[1] : A[0] < B[0] ? -1 : 1; });
  }
  received(path: string) {
    if (!this.reads.size || !this.has(path)) return null;
    const [pack, off, len] = this.idx.index[path], r = this.reads.get(`${pack}:${off}:${len}`);
    return r ? r.got?.() ?? 0 : null;
  }

  private recovery?: Repack;
  get repack() { return this.recovery; }
  set repack(r: Repack | undefined) {
    this.recovery = r;
    if (r) r.slots = () => { const t = (this.slots ??= new Slots(this.idx)); t.followed ??= () => this.followAway(); return t; };
  }
  private followAway() {
    const a = this.auth.away;
    if (a) a.set(this.idx);
    const now = a ? (a.empty ? undefined : a) : awayOf(this.base, this.idx);
    if (now === a && !now) return;
    this.auth.away = now; downloadAway(now);
  }
  awayOf(path: string): AwayRef | undefined { return this.auth.away && this.has(path) ? awayRef(this.idx, this.idx.index[path][0]) : undefined; }

  private url(pack: number) { return `${this.base}/${this.slots?.slot(pack) ?? this.idx.names[pack]}`; }

  read(path: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    return this.slim.read(path, () => this.readOwn(path, signal), signal) ?? this.readOwn(path, signal);
  }
  private readOwn(path: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    return this.repack ? this.repack.read(path, (p) => this.readAt(p, signal), signal) : this.readAt(path, signal);
  }

  private async readAt(path: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    if (!this.has(path)) throw new Error(`no packed asset ${path}`);
    signal?.throwIfAborted();
    const [pack, off, len, codec] = this.idx.index[path];
    if (!len) return new ArrayBuffer(0);
    const id = `${pack}:${off}:${len}`, spare = this.spare.get(id);
    if (spare) { noteArrived(path); return spare.slice(0); }
    let p = this.reading.get(id), read = this.reads.get(id);
    if (!p || !read) {
      const now: Read = (read = { key: id, load: new SharedLoad(), stop: () => true, early: wantsEarly(path), head: path.endsWith('.gltf') });
      this.reads.set(id, now);
      p = this.load(pack, off, len, now).then((b) => {
        now.got = () => len; noteArrived(path);
        return codec ? decode(b, codec, path, (q) => this.read(q)) : b;
      }).then((b) => { if (!now.load.wanted) this.keepSpare(id, b); return b; }).finally(() => {
        now.load.finish();
        if (this.reads.get(id) === now) { this.reads.delete(id); this.reading.delete(id); }
      });
      this.reading.set(id, p);
    }
    const r = read;
    const leave = () => { if (!r.stop()) return false; this.reads.delete(id); this.reading.delete(id); return true; };
    const b = await r.load.join(p, signal, () => { throw signal!.reason; }, leave);

    if (codec && !r.given) { r.given = true; return b; }
    return b.slice(0);
  }

  under(prefix: string) { const out: string[] = []; for (const k in this.idx.index) if (k.startsWith(prefix)) out.push(k); return out; }

  async part(path: string, at: number, len: number, sum: string, signal?: AbortSignal, id?: string): Promise<ArrayBuffer> {
    if (!this.has(path)) throw new Error(`no packed asset ${path}`);
    signal?.throwIfAborted();
    const [pack, off, size, codec] = this.idx.index[path];
    if (codec || at < 0 || !len || at + len > size) throw new Error(`${path}: no such part`);
    this.slots?.part(pack, off + at, len, sum);
    if (id) this.named.set(`${pack}:${off + at}`, PART + id);
    const read: Read = { key: `${pack}:${off + at}:${len}`, load: new SharedLoad(), stop: () => true, part: sum };
    const b = await read.load.join(this.load(pack, off + at, len, read), signal, () => { throw signal!.reason; });
    if (b.byteLength !== len || (!this.slots?.checked(pack) && checksum(b) !== sum)) throw new Error(`${path}: ${MISMATCH}`);
    return b;
  }

  get busy() { return this.active + this.queue.size; }
  get recent() { const from = Date.now() - 60000; let n = 0; while (n < this.sent.length && this.sent[this.sent.length - 1 - n] >= from) n++; return n; }
  get gap() { const n = this.recent; if (this.ranged && !this.carried.open) return gapAt(n); return n > TIGHT_REQUESTS ? Infinity : busyGap(n, BUSY_REQUESTS, TIGHT_REQUESTS, GAP, WIDE_GAP); }
  spot(path: string) { return this.has(path) ? this.idx.index[path] : undefined; }
  get unready() { return !!this.store && this.ranged !== false; }

  place(path: string): [string, number, number] | null {
    if (!this.has(path)) return null;
    const [pack, off, len] = this.idx.index[path];
    return [this.url(pack), off, len];
  }
  get crowded() { return this.queue.size > 0 || this.active >= STREAMS / 2; }

  async stash(paths: string[]) {
    if (!this.store || !(await this.store) || this.ranged !== true || this.gate.resting) return false;
    await Promise.all(paths.map((path) => {
      if (!this.has(path)) return;
      const [pack, off, len] = this.idx.index[path], id = `${pack}:${off}:${len}`;
      if (!len || this.kept.has(this.key(pack, off)) || this.shelf?.mayHold(this.key(pack, off)) || this.reads.has(id) || this.stashing.has(id)) return;
      const read: Read = { key: id, load: new SharedLoad(), stop: () => true };
      const p = read.load.join(this.load(pack, off, len, read), undefined, () => new ArrayBuffer(0));
      this.stashing.set(id, p);
      return p.catch(() => {}).finally(() => this.stashing.delete(id));
    }));
    return true;
  }

  private keepSpare(id: string, b: ArrayBuffer) {
    if (b.byteLength > SPARE_BYTES / 2) return;
    this.spare.set(id, b); this.spareBytes += b.byteLength;
    for (const [k, old] of this.spare) {
      if (this.spareBytes <= SPARE_BYTES) break;
      this.spare.delete(k); this.spareBytes -= old.byteLength;
    }
  }

  private mayCut(jobs: Job[]) {
    const now = Date.now();
    for (const [k, t] of this.cuts) if (now - t > 60000) this.cuts.delete(k);
    while (this.sent.length && now - this.sent[0] > 60000) this.sent.shift();
    if (this.cuts.size >= CUTS || this.sent.length >= BUSY_REQUESTS || jobs.some((j) => this.cuts.has(j.read.key))) return false;
    for (const j of jobs) this.cuts.set(j.read.key, now);
    return true;
  }

  private async load(pack: number, off: number, len: number, read: Read): Promise<ArrayBuffer> {
    if (!this.slots?.checked(pack) && !(this.idx.away?.[pack] && read.part !== undefined)) return this.fetchFile(pack, off, len, read);
    const url = this.url(pack);
    for (let again = false; ; again = true) {
      try { return await this.fetchFile(pack, off, len, read); } catch (e) {
        if (!/: (416|short read|pack replaced)$/.test((e as Error)?.message ?? '')) throw e;
        if (again) throw new Error(`${this.url(pack)}: ${MISMATCH}`);
      } finally { if (again) this.stale.set(url, this.stale.get(url)! - 1); }
      read.load.signal.throwIfAborted();
      this.stale.set(url, (this.stale.get(url) ?? 0) + 1);
    }
  }

  private fits(pack: number, off: number, len: number, b: ArrayBuffer, at = 0) { return !this.slots || this.slots.fits(pack, off, len, b, at); }

  private async fetchFile(pack: number, off: number, len: number, read: Read) {
    const stashed = this.stashing.get(read.key);
    if (stashed) { const b = await stashed.catch(() => null); if (b) return b; }
    if (this.store) {
      const store = await this.store, key = this.key(pack, off);
      if (store && (this.kept.has(key) || store.mayHold(key))) {
        const hit = await this.recall(store, key);
        if (hit !== SKIPPED) {
          if (hit?.byteLength === len && this.fits(pack, off, len, hit)) { this.kept.add(key); this.auth.served(this.url(pack)); return hit; }
          this.kept.delete(key);
        }
      }
    }
    const along = (read.part !== undefined ? await this.parts.take(pack, off, len, read.part) : null) ?? (await this.carried.take(pack, off, len)) ?? (this.joined && read.part === undefined ? await this.joined.take(pack, off, len) : null) ?? (this.along.idle ? null : await this.along.take(pack, off, len));
    if (along && this.fits(pack, off, len, along)) { if (this.store) this.keep(this.key(pack, off), new Blob([along])); return along; }
    read.load.signal.throwIfAborted();
    return new Promise<ArrayBuffer>((ok, fail) => {
      const job: Job = { off, len, ok, fail, read };
      const q = this.queue.get(pack);
      if (q) q.push(job); else this.queue.set(pack, [job]);
      read.stop = () => {
        const left = (this.queue.get(pack) ?? []).filter((j) => j !== job);
        if (left.length) this.queue.set(pack, left); else this.queue.delete(pack);
        fail(new DOMException(`${read.key} dropped`, 'AbortError'));
        return true;
      };
      if (!this.queued) { this.queued = true; setTimeout(() => { this.queued = false; this.pump(); }, this.joined?.wait ?? 0); }
    });
  }

  private pump(more = 0) {
    if (this.trips.pump()) return;
    while (this.queue.size && this.active < STREAMS + more && !this.probing) {
      const [pack, jobs] = this.queue.entries().next().value!;
      jobs.sort((a, b) => a.off - b.off);
      const now = Date.now();
      while (this.sent.length && now - this.sent[0] > 60000) this.sent.shift();
      const gap = this.ranged === false || this.sent.length > TIGHT_REQUESTS ? Infinity : Math.max(this.joined?.gap ?? 0, busyGap(this.sent.length, BUSY_REQUESTS, TIGHT_REQUESTS, GAP, WIDE_GAP));
      const run = [jobs[0]];
      let end = jobs[0].off + jobs[0].len;
      const chosen = this.ranged && !this.carried.open ? this.gaps.take(jobs, this.queue.values(), this.sent.length, now) : 0;
      for (const j of jobs.slice(1)) {
        if (j.read.part !== undefined && this.ranged !== false) { if (!this.parts.joins(run[0].off, end, j.off, this.sent.length)) break; }
        else if (chosen ? run.length >= chosen : j.off - end > gap || (gap > GAP && gap < Infinity && j.off - run[0].off > MAX_RUN)) break;
        run.push(j); end = Math.max(end, j.off + j.len);
      }
      if (this.ranged && run[0].read.part !== undefined) {
        end = this.parts.reach(pack, end, this.need(pack), this.sent.length);
        for (let j = jobs[run.length]; j && j.off < end; j = jobs[run.length]) { run.push(j); end = Math.max(end, j.off + j.len); }
      }
      let from = run[0].off;
      if (this.joined && this.ranged && !run.some((j) => j.read.part !== undefined)) {
        const seen = (o: number) => this.kept.has(this.key(pack, o));
        end = this.joined.end(pack, end, jobs[run.length]?.off ?? Infinity, seen, from);
        from = this.joined.start?.(pack, from, end, seen) ?? from;
      }
      run[0].read.wide = gap > GAP;
      this.queue.delete(pack);
      if (run.length < jobs.length) this.queue.set(pack, jobs.slice(run.length));
      this.active++; this.sent.push(now);
      const done = this.range(pack, run, end, false, true, 0, from).finally(() => { this.active--; if (this.probing === done) this.probing = undefined; this.pump(); });
      if (this.ranged === undefined) this.probing = done;
    }
  }

  private fetch(url: string, range: string, signal?: AbortSignal, fresh = false) {
    return this.auth.fetch(url, range, signal, fresh || !!this.stale.get(url));
  }

  private named = new Map<string, string>();
  private key(pack: number, off?: number) {
    const own = off !== undefined && this.named.size ? this.named.get(`${pack}:${off}`) : undefined;
    return own ? `${this.root}/${own}` : `${this.root}/${this.idx.names[pack]}${off === undefined ? '' : `?at=${off}`}`;
  }

  private async openStore() {
    const live = new Set(this.idx.names), parts = this.under('prebuilt/').length > 0;
    const { store, keys } = await PackStore.open(caches, (c, key) => {
      const name = new URL(key).pathname.split('/').pop()!;
      if (parts && name.startsWith(PART)) return true;
      return live.has(name) && (key.includes('?at=') || this.auth.stale(c, key).then((bad) => !bad));
    });
    for (const k of keys) this.kept.add(k);
    this.shelf = store;
    if (store.unlisted) {
      const all = new Set(this.idx.names.map((_, p) => this.key(p)));
      for (const path in this.idx.index) { const [p, off, len] = this.idx.index[path]; if (len) all.add(this.key(p, off)); }
      void store.sweep(all, (k) => this.kept.add(k), () => this.crowded || this.gate.resting);
    }
    return store;
  }

  async prune(live: Set<string>) {
    const store = await this.store;
    if (!store) return;
    for (const k of this.kept) {
      const name = k.slice(k.lastIndexOf('/') + 1);
      if (name.startsWith(PART) && !live.has(name.slice(PART.length))) { this.kept.delete(k); store.delete(k).catch(() => {}); }
    }
  }

  private recall(store: PackStore, key: string) {
    return this.gate.read(async () => (await store.match(key))?.arrayBuffer());
  }

  private keep(key: string, body: ArrayBuffer | Blob) {
    if (!this.store || this.kept.has(key) || this.gate.resting) return;
    this.kept.add(key);
    this.store.then((s) => s && s.put(key, new Response(body, { headers: { 'cache-control': 'private, max-age=31536000, immutable' } })))
      .catch(() => { this.kept.delete(key); this.store = undefined; });
  }

  private async stored(pack: number, got: Response | null, range: string, seen: (n: number) => void): Promise<ArrayBuffer> {
    const url = this.url(pack);
    const store = await this.store, key = this.key(pack);
    if (!got && store && (this.kept.has(key) || store.mayHold(key))) {
      const hit = await this.recall(store, key);
      if (hit !== SKIPPED) {
        if (hit?.byteLength && hit.byteLength >= this.need(pack) && (!this.slots || this.slots.whole(pack, hit))) return hit;
        this.kept.delete(key);
      }
    }
    const r = got ?? (await this.fetch(url, range));
    if (r.status === 206) { r.body?.cancel().catch(() => {}); this.ranged = undefined; throw new Error(`${url}: not a whole pack`); }
    const body = await this.auth.whole(url, r, seen).catch(brokeOff);
    if (this.slots && !this.slots.whole(pack, body)) throw new Error(`${url}: ${MISMATCH}`);
    if (body.byteLength < this.need(pack)) throw new Error(`${url}: short read`);
    this.ranged = false;
    this.keep(key, body);
    return body;
  }

  private need(pack: number) {
    if (!this.ends || this.endsOf !== this.idx.names.length) { this.ends = packEnds(this.idx.index); this.endsOf = this.idx.names.length; }
    return this.ends[pack] ?? 0;
  }

  private wholePack(pack: number, load: (seen: (n: number) => void) => Promise<ArrayBuffer>) {
    const old = this.whole.get(pack), w: Whole = old ?? { size: 0, got: 0, body: load((n) => (w.got = n)) };
    this.whole.delete(pack); this.whole.set(pack, w);
    if (!old) w.body.then((b) => {
      w.size = b.byteLength;
      let total = 0;
      for (const x of this.whole.values()) total += x.size;
      for (const [k, x] of this.whole) {
        if (total <= KEEP_BYTES) break;
        if (!x.size || x === w) continue;
        this.whole.delete(k); total -= x.size;
      }
    }, () => { if (this.whole.get(pack) === w) this.whole.delete(pack); });
    return w.body;
  }

  private async range(pack: number, jobs: Job[], end: number, fresh = false, again = true, tries = 0, start = jobs[0].off): Promise<void> {
    const url = this.url(pack), range = `bytes=${start}-${end - 1}`;
    const ctl = this.ranged ? new AbortController() : undefined;
    for (const j of jobs) j.read.stop = () => {
      if (!ctl || jobs.some((o) => o !== j && o.read.load.wanted) || !this.mayCut(jobs)) return false;
      ctl.abort();
      for (const o of jobs) if (o !== j && this.reads.get(o.read.key) === o.read) { this.reads.delete(o.read.key); this.reading.delete(o.read.key); }
      return true;
    };
    const land = ctl && this.carried.open ? this.carried.carry(pack, start, end, jobs, () => !ctl.signal.aborted)
      : ctl && this.joined && !jobs.some((j) => j.read.part !== undefined) ? this.joined.carry(pack, start, end, jobs, () => !ctl.signal.aborted)
      : ctl && jobs[0].read.wide ? this.bring(pack, start, end, jobs, ctl.signal) : undefined;
    const bring = ctl && jobs.some((j) => j.read.part !== undefined) ? this.parts.carry(pack, start, end, jobs) : undefined;
    try {
      let buf: ArrayBuffer, at = 0;
      const mark = downloadMark();
      const r = this.ranged === false || this.whole.has(pack) ? null : await this.fetch(url, range, ctl?.signal, fresh);
      if (r?.status === 206) this.ranged = true;
      if (r?.status === 206) {
        let seen = 0;
        at = start;
        for (const j of jobs) j.read.got = () => Math.max(0, Math.min(j.len, start + seen - j.off));
        if (ctl && jobs.length > 1 && end - start >= TRICKLE && r.body && jobs.some((j) => j.read.early)) {
          let k = 0;
          buf = await trickle(r, end - start, (sofar, n) => {
            seen = n;
            for (; k < jobs.length && jobs[k].off - start + jobs[k].len <= n; k++) {
              const j = jobs[k], own = sofar.buffer.slice(j.off - start, j.off - start + j.len) as ArrayBuffer;
              if (j.read.part !== undefined ? !j.read.early || checksum(own) !== j.read.part : this.slots && !this.fits(pack, j.off, j.len, own)) return;
              j.read.stop = () => false;
              if (this.store) this.keep(this.key(pack, j.off), new Blob([own]));
              j.ok(own);
            }
          }).catch(brokeOff);
          if (buf.byteLength >= end - start) this.auth.served(url);
        } else buf = await this.auth.part(url, r, end - start, (n) => (seen = n)).catch(brokeOff);
        downloadWorked(url, mark);
        land?.(buf);
      }
      else {
        land?.(); bring?.(); this.settle(jobs);
        if (r && this.whole.has(pack)) r.body?.cancel().catch(() => {});
        const body = this.wholePack(pack, (got) => this.stored(pack, r, range, got)), w = this.whole.get(pack)!;
        for (const j of jobs) j.read.got = () => Math.max(0, Math.min(j.len, w.got - j.off));
        buf = await body;
        downloadWorked(url, mark);
      }
      this.settle(jobs);
      for (const j of jobs) if (j.off - at + j.len > buf.byteLength) throw new Error(`${url}: short read`);
      if (this.slots && jobs.some((j) => !this.fits(pack, j.off, j.len, buf, j.off - at))) throw looksLikePage(buf) ? new PageError(url) : new Error(`${url}: ${MISMATCH}`);
      bring?.(buf);
      for (const j of jobs) {
        const own = buf.slice(j.off - at, j.off - at + j.len);
        if (r?.status === 206 && this.store) this.keep(this.key(pack, j.off), new Blob([own]));
        j.ok(own);
      }
    } catch (e) {
      land?.(); bring?.(); this.settle(jobs);
      if (again && (await this.auth.waited(e, ctl?.signal))) return this.range(pack, jobs, end, e instanceof PageError, false, tries, start);
      if (!ctl?.signal.aborted && (await retryAfter(e, tries, () => jobs.some((j) => j.read.load.wanted)))) {
        this.sent.push(Date.now());
        return this.range(pack, jobs, end, fresh, again, tries + 1, start);
      }
      downloadFailed(url, e);
      for (const j of jobs) j.fail(e);
    }
  }
  private bring(pack: number, start: number, end: number, jobs: Job[], signal: AbortSignal) {
    const head = jobs.find((j) => j.read.head);
    return head && this.along.carry(pack, start, end, jobs, head.off, () => !signal.aborted);
  }
  private settle(jobs: Job[]) { for (const j of jobs) j.read.stop = () => false; }
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', ktx2: 'image/ktx2', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', gltf: 'model/gltf+json', json: 'application/json' };
export const mime = (path: string) => MIME[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

export function resolveUri(model: string, uri: string) {
  return decodeURIComponent(new URL(uri, `http://x/${model}`).pathname.slice(1));
}
